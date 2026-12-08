import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { PaymentReceipt, Student } from '@/lib/models';
import { authorizeFeesRequest, parseFlexibleDate } from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const paymentMethod = searchParams.get('paymentMethod') || 'ALL';
    const status = searchParams.get('status') || 'ALL';
    const studentId = searchParams.get('studentId') || '';
    const invoiceId = searchParams.get('invoiceId') || '';
    const dateFrom = searchParams.get('dateFrom') || '';
    const dateTo = searchParams.get('dateTo') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit') || '30', 10)));

    const query = {};
    if (auth.isSelfStudentOnly) {
      if (!auth.user.referenceId) {
        return NextResponse.json({ success: true, data: [], pagination: { total: 0, page: 1, limit, totalPages: 1 } });
      }
      const stu = await Student.findById(auth.user.referenceId).select('_id admissionNo').lean().catch(() => null);
      query.$or = [{ studentId: auth.user.referenceId }];
      if (stu?.admissionNo) query.$or.push({ admissionNo: stu.admissionNo });
    } else {
      if (studentId) query.studentId = studentId;
      if (invoiceId) query.invoiceId = invoiceId;
      if (paymentMethod && paymentMethod !== 'ALL') {
        query.paymentMethod = { $regex: `^${paymentMethod.trim()}$`, $options: 'i' };
      }
      if (status && status !== 'ALL') {
        query.status = status;
      }
      if (search) {
        query.$or = [
          { receiptNo: { $regex: search, $options: 'i' } },
          { studentName: { $regex: search, $options: 'i' } },
          { admissionNo: { $regex: search, $options: 'i' } },
          { invoiceNo: { $regex: search, $options: 'i' } },
          { transactionRef: { $regex: search, $options: 'i' } }
        ];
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
        if (Object.keys(range).length > 0) query.paymentDate = range;
      }
    }

    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      PaymentReceipt.find(query).sort({ paymentDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      PaymentReceipt.countDocuments(query)
    ]);

    return NextResponse.json({
      success: true,
      data,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 }
    });
  } catch (error) {
    console.error('API /fees/receipts GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to load receipts' }, { status: 500 });
  }
}
