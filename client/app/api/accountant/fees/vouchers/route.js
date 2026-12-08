import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesInvoice, Student } from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  deriveBillingMonth,
  ensureFeesSystemBootstrapped,
  parseFlexibleDate,
  roundMoney,
  sumMoney
} from '@/lib/feesEngine';
import { createAuthoritativeInvoice } from '@/lib/feesInvoiceHelper';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const className = searchParams.get('class');
    const billingMonth = searchParams.get('billingMonth');
    const status = searchParams.get('status');
    const search = searchParams.get('search');

    const filter = { status: { $ne: 'Cancelled' } };
    if (className && className !== 'ALL' && className !== 'All') {
      filter.className = new RegExp(`^${className.trim()}$`, 'i');
    }
    if (billingMonth && billingMonth !== 'ALL' && billingMonth !== 'All') {
      filter.billingMonth = billingMonth;
    }
    if (status && status !== 'ALL' && status !== 'All') {
      filter.status = new RegExp(`^${status.trim()}$`, 'i');
    }
    if (search) {
      filter.$or = [
        { student: { $regex: search, $options: 'i' } },
        { admissionNo: { $regex: search, $options: 'i' } },
        { invoiceNo: { $regex: search, $options: 'i' } },
        { challanNo: { $regex: search, $options: 'i' } }
      ];
    }

    const vouchers = await FeesInvoice.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    return NextResponse.json({
      success: true,
      data: vouchers.map(v => ({ ...v, ...computeInvoiceTotals(v) }))
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'invoice');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const {
      mode = 'single',
      studentId,
      studentName,
      admissionNo,
      className,
      section,
      feeType = 'Tuition Fee',
      dueDate,
      billingMonth,
      heads = [],
      totalAmount = 0
    } = body || {};

    const cleanHeads = Array.isArray(heads) && heads.length > 0
      ? heads.filter(h => h && h.head && roundMoney(h.amount) > 0).map(h => ({ head: h.head, amount: roundMoney(h.amount), isRecurring: true }))
      : [{ head: feeType, amount: roundMoney(totalAmount), isRecurring: true }];

    const computedTotal = sumMoney(cleanHeads.map(h => h.amount));
    if (computedTotal <= 0) {
      return NextResponse.json({ success: false, message: 'Fee heads total must be greater than 0.' }, { status: 400 });
    }

    const targetMonth = billingMonth || deriveBillingMonth(new Date());
    const targetDueDate = dueDate ? parseFlexibleDate(dueDate, null) : null;

    if (mode === 'class') {
      if (!className) {
        return NextResponse.json({ success: false, message: 'Class/Program is required for class voucher generation.' }, { status: 400 });
      }
      // Fixed: Student schema uses `className` and `programName` (previously queried non-existent `class`!)
      const stuQuery = {
        status: { $nin: ['Disabled'] },
        $or: [
          { className: { $regex: `^${className.trim()}$`, $options: 'i' } },
          { programName: { $regex: `^${className.trim()}$`, $options: 'i' } }
        ]
      };
      if (section && section !== 'ALL' && section !== 'All') {
        stuQuery.section = { $regex: `^${section.trim()}$`, $options: 'i' };
      }

      const students = await Student.find(stuQuery).lean();
      if (students.length === 0) {
        return NextResponse.json({ success: false, message: `No active students found in Class ${className}` }, { status: 404 });
      }

      const createdVouchers = [];
      for (const st of students) {
        try {
          const res = await createAuthoritativeInvoice({
            payload: {
              studentId: st._id,
              admissionNo: st.admissionNo || '',
              student: st.fullName || `${st.firstName || ''} ${st.lastName || ''}`.trim() || 'Student',
              fatherName: st.fatherName || '',
              rollNo: st.rollNo || '',
              className: st.className || className,
              section: st.section || section || 'A',
              programName: st.programName || st.className || className,
              sessionName: st.sessionName || st.academicYear || '',
              billingMonth: targetMonth,
              billingPeriodKey: `${st.admissionNo}::CLASS-VOUCHER::${targetMonth}`,
              dueDate: targetDueDate,
              feeType,
              feeItems: cleanHeads,
              note: `Generated batch voucher for ${targetMonth}`
            },
            user: auth.user,
            perms: auth.perms,
            allowDuplicate: false,
            allowImmediateCollect: false
          });
          createdVouchers.push(res.invoice);
        } catch (err) {
          if (err.statusCode !== 409) throw err;
        }
      }

      return NextResponse.json({
        success: true,
        message: `Successfully generated ${createdVouchers.length} voucher(s) for ${className}`,
        count: createdVouchers.length,
        vouchers: createdVouchers
      });
    }

    const res = await createAuthoritativeInvoice({
      payload: {
        studentId,
        admissionNo,
        student: studentName || 'Student',
        className: className || '',
        section: section || 'A',
        billingMonth: targetMonth,
        dueDate: targetDueDate,
        feeType,
        feeItems: cleanHeads,
        note: `Voucher generated for ${targetMonth}`
      },
      user: auth.user,
      perms: auth.perms,
      allowDuplicate: true,
      allowImmediateCollect: false
    });

    return NextResponse.json({
      success: true,
      message: 'Fee voucher created successfully',
      voucher: res.invoice
    });
  } catch (error) {
    console.error('API /accountant/fees/vouchers POST error:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: error.statusCode || 500 });
  }
}
