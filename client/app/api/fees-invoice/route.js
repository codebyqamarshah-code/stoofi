import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesInvoice, Student } from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  ensureFeesSystemBootstrapped,
  parseFlexibleDate
} from '@/lib/feesEngine';
import { createAuthoritativeInvoice } from '@/lib/feesInvoiceHelper';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '25', 10)));
    const search = (searchParams.get('search') || '').trim();
    const status = searchParams.get('status') || 'ALL';
    const billingMonth = searchParams.get('billingMonth') || 'ALL';
    const billingFrequency = searchParams.get('billingFrequency') || 'ALL';
    const className = searchParams.get('class') || searchParams.get('className') || 'ALL';
    const programName = searchParams.get('programName') || 'ALL';
    const sessionName = searchParams.get('sessionName') || 'ALL';
    const admissionNo = searchParams.get('admissionNo') || '';
    const studentId = searchParams.get('studentId') || '';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';

    const query = {};

    if (auth.isSelfStudentOnly) {
      if (!auth.user.referenceId) {
        return NextResponse.json({
          success: true,
          data: [],
          summary: { totalBilled: 0, totalPaid: 0, totalBalance: 0 },
          pagination: { total: 0, page: 1, limit, totalPages: 1 }
        });
      }
      const stu = await Student.findById(auth.user.referenceId).select('_id admissionNo').lean().catch(() => null);
      query.$or = [{ studentId: auth.user.referenceId }];
      if (stu?.admissionNo) query.$or.push({ admissionNo: stu.admissionNo });
    } else {
      if (studentId) {
        query.studentId = studentId;
      }
      if (admissionNo) {
        query.admissionNo = admissionNo.trim();
      }
      if (search) {
        query.$or = [
          { student: { $regex: search, $options: 'i' } },
          { admissionNo: { $regex: search, $options: 'i' } },
          { invoiceNo: { $regex: search, $options: 'i' } },
          { challanNo: { $regex: search, $options: 'i' } },
          { feeType: { $regex: search, $options: 'i' } },
          { programName: { $regex: search, $options: 'i' } }
        ];
      }
      if (billingMonth && billingMonth !== 'ALL') {
        query.billingMonth = billingMonth;
      }
      if (billingFrequency && billingFrequency !== 'ALL') {
        query.billingFrequency = { $regex: `^${billingFrequency.trim()}$`, $options: 'i' };
      }
      if (className && className !== 'ALL') {
        query.className = { $regex: `^${className.trim()}$`, $options: 'i' };
      }
      if (programName && programName !== 'ALL') {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { programName: { $regex: `^${programName.trim()}$`, $options: 'i' } },
            { className: { $regex: `^${programName.trim()}$`, $options: 'i' } }
          ]
        });
      }
      if (sessionName && sessionName !== 'ALL') {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { sessionName: { $regex: sessionName.trim(), $options: 'i' } },
            { academicYear: { $regex: sessionName.trim(), $options: 'i' } }
          ]
        });
      }
      if (dateFrom || dateTo) {
        const range = {};
        if (dateFrom) {
          const d1 = parseFlexibleDate(dateFrom, null);
          if (d1) {
            d1.setHours(0, 0, 0, 0);
            range.$gte = d1;
          }
        }
        if (dateTo) {
          const d2 = parseFlexibleDate(dateTo, null);
          if (d2) {
            d2.setHours(23, 59, 59, 999);
            range.$lte = d2;
          }
        }
        if (Object.keys(range).length > 0) {
          query.issueDate = range;
        }
      }
    }

    if (status && status !== 'ALL') {
      const upper = status.toUpperCase();
      if (upper === 'OVERDUE') {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { status: /^Overdue$/i },
            {
              status: { $in: ['Unpaid', 'Partial', 'UNPAID', 'PARTIAL'] },
              balance: { $gt: 0 },
              dueDate: { $lt: todayStart }
            }
          ]
        });
      } else {
        query.status = { $regex: `^${status}$`, $options: 'i' };
      }
    }

    const skip = (page - 1) * limit;
    const [rawRows, total, summaryAgg] = await Promise.all([
      FeesInvoice.find(query).sort({ issueDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      FeesInvoice.countDocuments(query),
      FeesInvoice.aggregate([
        { $match: query },
        {
          $match: {
            status: { $nin: ['Cancelled', 'Draft'] }
          }
        },
        {
          $group: {
            _id: null,
            totalBilled: { $sum: { $ifNull: ['$netPayable', '$amount'] } },
            totalPaid: { $sum: { $ifNull: ['$paid', 0] } },
            totalBalance: { $sum: { $ifNull: ['$balance', 0] } },
            count: { $sum: 1 }
          }
        }
      ])
    ]);

    const data = rawRows.map(inv => {
      const totals = computeInvoiceTotals(inv);
      return {
        ...inv,
        ...totals
      };
    });

    const stats = summaryAgg[0] || { totalBilled: 0, totalPaid: 0, totalBalance: 0, count: 0 };

    return NextResponse.json({
      success: true,
      data,
      summary: {
        totalBilled: Math.round((stats.totalBilled || 0) * 100) / 100,
        totalPaid: Math.round((stats.totalPaid || 0) * 100) / 100,
        totalBalance: Math.round((stats.totalBalance || 0) * 100) / 100,
        activeCount: stats.count || 0
      },
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    });
  } catch (error) {
    console.error('API /fees-invoice GET error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch invoices' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'invoice');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const result = await createAuthoritativeInvoice({
      payload: body,
      user: auth.user,
      perms: auth.perms,
      allowDuplicate: Boolean(body.allowDuplicate ?? true), // manual single creation can specify allowDuplicate=false if period-bound
      allowImmediateCollect: true
    });

    return NextResponse.json(
      {
        success: true,
        data: result.invoice,
        receipt: result.receipt,
        payment: result.payment,
        message: result.invoice.status === 'Draft'
          ? `Draft invoice ${result.invoice.invoiceNo} saved.`
          : `Invoice ${result.invoice.invoiceNo} issued successfully.`
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('API /fees-invoice POST error:', error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Failed to create invoice',
        existingInvoice: error.existingInvoice || null
      },
      { status: error.statusCode || 500 }
    );
  }
}
