import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  BankPayment,
  FeePayment,
  FeesInvoice,
  Student,
  PaymentReceipt
} from '@/lib/models';
import {
  authorizeFeesRequest,
  deriveBillingMonth,
  ensureFeesSystemBootstrapped,
  logFinancialAudit,
  parseFlexibleDate,
  roundMoney,
  sumMoney
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const cls = searchParams.get('class');
    const section = searchParams.get('section');
    const status = searchParams.get('status');
    const search = (searchParams.get('search') || '').trim();
    const studentId = searchParams.get('studentId');
    const admissionNo = searchParams.get('admissionNo');
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const limit = Math.min(500, Math.max(1, parseInt(searchParams.get('limit') || '200', 10)));

    const query = {};
    if (auth.isSelfStudentOnly) {
      if (!auth.user.referenceId) {
        return NextResponse.json({ success: true, data: [], summary: {} });
      }
      const stu = await Student.findById(auth.user.referenceId).select('_id admissionNo').lean().catch(() => null);
      query.$or = [{ studentId: auth.user.referenceId }];
      if (stu?.admissionNo) query.$or.push({ admissionNo: stu.admissionNo });
    } else {
      if (studentId) query.studentId = studentId;
      if (admissionNo) query.admissionNo = admissionNo.trim();
      if (cls && cls !== 'ALL') query.className = { $regex: `^${cls.trim()}$`, $options: 'i' };
      if (section && section !== 'ALL') query.section = { $regex: `^${section.trim()}$`, $options: 'i' };
      if (status && status !== 'ALL') query.status = status;
      if (search) {
        query.$or = [
          { studentName: { $regex: search, $options: 'i' } },
          { admissionNo: { $regex: search, $options: 'i' } },
          { transactionId: { $regex: search, $options: 'i' } },
          { bankName: { $regex: search, $options: 'i' } },
          { receiptNo: { $regex: search, $options: 'i' } },
          { note: { $regex: search, $options: 'i' } }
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
        if (Object.keys(range).length > 0) query.createdAt = range;
      }
    }

    const [rows, allForStats] = await Promise.all([
      BankPayment.find(query)
        .populate('invoiceId', 'invoiceNo challanNo billingMonth netPayable balance status')
        .populate('receiptId', 'receiptNo receivedAmount paymentDate status')
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      BankPayment.find(auth.isSelfStudentOnly ? query : {}).select('status amount allocationStatus alreadyCountedInInvoice').lean()
    ]);

    const pending = allForStats.filter(r => r.status === 'Pending');
    const approved = allForStats.filter(r => r.status === 'Approved');
    const rejected = allForStats.filter(r => r.status === 'Rejected');
    const reversed = allForStats.filter(r => r.status === 'Reversed');

    return NextResponse.json({
      success: true,
      data: rows,
      summary: {
        pendingCount: pending.length,
        pendingAmount: sumMoney(pending.map(p => p.amount)),
        approvedCount: approved.length,
        approvedAmount: sumMoney(approved.map(p => p.amount)),
        rejectedCount: rejected.length,
        reversedCount: reversed.length
      }
    });
  } catch (error) {
    console.error('API /bank-payment GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch bank payments' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'collect', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const amountNum = roundMoney(body.amount);
    if (amountNum <= 0) {
      return NextResponse.json({ success: false, message: 'Deposit amount must be greater than 0.' }, { status: 400 });
    }

    const txnRef = String(body.transactionId || '').trim();
    if (!txnRef) {
      return NextResponse.json({ success: false, message: 'Transaction / Deposit Reference ID is required.' }, { status: 400 });
    }

    // Duplicate transaction reference protection across both BankPayment and FeePayment
    const [dupBp, dupPay] = await Promise.all([
      BankPayment.findOne({ transactionId: txnRef, status: { $nin: ['Rejected', 'Reversed'] } }).lean(),
      FeePayment.findOne({ transactionRef: txnRef, verificationStatus: { $ne: 'Reversed' } }).lean()
    ]);
    if (dupBp || dupPay) {
      return NextResponse.json(
        {
          success: false,
          message: `Duplicate transaction reference "${txnRef}" already exists in the system.`
        },
        { status: 409 }
      );
    }

    let stuDoc = null;
    if (auth.isSelfStudentOnly && auth.user.referenceId) {
      stuDoc = await Student.findById(auth.user.referenceId).lean().catch(() => null);
    } else if (body.studentId) {
      stuDoc = await Student.findById(body.studentId).lean().catch(() => null);
    } else if (body.admissionNo) {
      stuDoc = await Student.findOne({ admissionNo: String(body.admissionNo).trim() }).lean().catch(() => null);
    }

    const resolvedName = String(
      body.studentName ||
        stuDoc?.fullName ||
        [stuDoc?.firstName, stuDoc?.lastName].filter(Boolean).join(' ') ||
        ''
    ).trim();
    const resolvedAdm = String(body.admissionNo || stuDoc?.admissionNo || '').trim();
    if (!resolvedName && !resolvedAdm) {
      return NextResponse.json({ success: false, message: 'Student name or Admission No is required.' }, { status: 400 });
    }

    let linkedInv = null;
    if (body.invoiceId) {
      linkedInv = await FeesInvoice.findById(body.invoiceId).select('invoiceNo challanNo billingMonth').lean().catch(() => null);
    }

    const depositDate = parseFlexibleDate(body.date || new Date(), new Date());
    const billingMonth = body.billingMonth || linkedInv?.billingMonth || deriveBillingMonth(depositDate);

    // ALWAYS starts Pending until Finance/Admin verifies — never immediately Approved on submission!
    const created = await BankPayment.create({
      studentId: stuDoc?._id || body.studentId || null,
      studentName: resolvedName || resolvedAdm,
      admissionNo: resolvedAdm,
      className: body.className || stuDoc?.className || '',
      section: body.section || stuDoc?.section || 'A',
      date: body.date ? String(body.date) : depositDate.toISOString().split('T')[0],
      billingMonth,
      amount: amountNum,
      bankName: String(body.bankName || 'Meezan Bank Ltd').trim(),
      bankAccountId: body.bankAccountId || null,
      transactionId: txnRef,
      invoiceId: linkedInv?._id || null,
      invoiceNo: linkedInv?.invoiceNo || linkedInv?.challanNo || body.invoiceNo || '',
      allocationStatus: 'Unallocated',
      note: String(body.note || '').trim(),
      file: body.file || '',
      status: 'Pending'
    });

    await logFinancialAudit({
      action: 'BANK_DEPOSIT_SUBMITTED',
      module: 'FEES',
      user: auth.user,
      studentId: stuDoc?._id || null,
      referenceId: txnRef,
      amount: amountNum,
      paymentMethod: 'Bank Deposit',
      newValues: { status: 'Pending', bankName: created.bankName, invoiceNo: created.invoiceNo },
      notes: `Pending bank deposit slip Rs. ${amountNum.toLocaleString()} submitted for verification (Ref: ${txnRef}).`
    });

    return NextResponse.json(
      {
        success: true,
        data: created,
        message: 'Bank deposit slip submitted as Pending Verification. No receipt is issued until confirmed.'
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('API /bank-payment POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to record bank payment' }, { status: 500 });
  }
}
