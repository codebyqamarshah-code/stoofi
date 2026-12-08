import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  Student,
  FeesInvoice,
  BankPayment,
  FeeCarryForwardBatch,
  StudentFeeLedger,
  AcademicSession,
  Setting
} from '@/lib/models';
import {
  authorizeFeesRequest,
  computeInvoiceTotals,
  ensureFeesSystemBootstrapped,
  fromPaisa,
  generateNextInvoiceNo,
  generateNextSequenceCode,
  logFinancialAudit,
  parseFlexibleDate,
  roundMoney,
  runSafeFinancialTransaction,
  sumMoney,
  toPaisa
} from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'carryForward');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const sourceSession = (searchParams.get('sourceSession') || '').trim();
    const cls = (searchParams.get('class') || '').trim();
    const section = (searchParams.get('section') || '').trim();
    const search = (searchParams.get('search') || '').trim();

    const stuConditions = [{ status: { $nin: ['Disabled'] } }];
    if (cls && cls !== 'ALL') {
      const cleanCls = cls.replace(/^class\s+/i, '').trim();
      stuConditions.push({
        $or: [
          { className: new RegExp(`^${cls}$`, 'i') },
          { programName: new RegExp(`^${cls}$`, 'i') },
          { className: new RegExp(`^Class\\s*${cleanCls}$`, 'i') }
        ]
      });
    }
    if (section && section !== 'ALL') {
      stuConditions.push({ section: new RegExp(`^${section}$`, 'i') });
    }
    if (search) {
      const sReg = new RegExp(search, 'i');
      stuConditions.push({
        $or: [{ firstName: sReg }, { lastName: sReg }, { fullName: sReg }, { admissionNo: sReg }, { rollNo: sReg }]
      });
    }

    const [students, openInvoices, pendingBanks, batches, sessions] = await Promise.all([
      Student.find(stuConditions.length > 1 ? { $and: stuConditions } : stuConditions[0])
        .select('-studentPhoto -photo -document1 -document2 -cnicFront -cnicBack')
        .sort({ admissionNo: 1 })
        .lean(),
      FeesInvoice.find({
        status: { $in: ['Unpaid', 'Partial', 'Overdue', 'UNPAID', 'PARTIAL'] }
      }).lean(),
      BankPayment.find({ status: 'Pending' }).select('studentId admissionNo amount').lean(),
      FeeCarryForwardBatch.find({ status: 'Completed' }).sort({ createdAt: -1 }).limit(50).lean(),
      AcademicSession.find({}).sort({ startDate: -1 }).lean()
    ]);

    const alreadyTransferredInvIds = new Set();
    for (const batch of batches) {
      for (const entry of batch.entries || []) {
        for (const id of entry.sourceInvoiceIds || []) {
          alreadyTransferredInvIds.add(String(id));
        }
      }
    }

    const pendingBankByAdm = new Map();
    for (const bp of pendingBanks) {
      const k = String(bp.admissionNo || bp.studentId || '').trim();
      if (k) pendingBankByAdm.set(k, (pendingBankByAdm.get(k) || 0) + (Number(bp.amount) || 0));
    }

    const rows = students.map(st => {
      const adm = String(st.admissionNo || '').trim();
      const stuOpen = openInvoices
        .filter(inv => {
          const idMatch = String(inv.studentId || '') === String(st._id) || (adm && inv.admissionNo === adm);
          if (!idMatch) return false;
          if (alreadyTransferredInvIds.has(String(inv._id))) return false;
          if (sourceSession && sourceSession !== 'ALL') {
            const matchesSess =
              (inv.sessionName && inv.sessionName.toLowerCase().includes(sourceSession.toLowerCase())) ||
              (inv.academicYear && String(inv.academicYear).toLowerCase() === sourceSession.toLowerCase()) ||
              (inv.billingMonth && inv.billingMonth.startsWith(sourceSession.slice(0, 4)));
            return matchesSess;
          }
          return true;
        })
        .map(inv => ({ ...inv, ...computeInvoiceTotals(inv) }))
        .filter(inv => inv.balance > 0);

      const eligibleBalance = sumMoney(stuOpen.map(i => i.balance));
      const pendingBankAmt = pendingBankByAdm.get(adm) || pendingBankByAdm.get(String(st._id)) || 0;

      return {
        _id: st._id,
        admissionNo: adm,
        rollNo: st.rollNo || '—',
        studentName: st.fullName || `${st.firstName || ''} ${st.lastName || ''}`.trim() || 'Student',
        className: st.className || '',
        programName: st.programName || st.className || '',
        sessionName: st.sessionName || st.academicYear || '',
        section: st.section || 'A',
        fatherName: st.fatherName || '—',
        eligibleInvoiceIds: stuOpen.map(i => i._id),
        eligibleInvoiceCount: stuOpen.length,
        previousBalance: eligibleBalance,
        carryForwardAmount: eligibleBalance,
        existingCarryForwardBalance: Number(st.carryForwardAmount) || 0,
        pendingBankDepositAmount: pendingBankAmt,
        status: eligibleBalance > 0 ? 'Eligible Arrears' : 'Cleared'
      };
    });

    return NextResponse.json({
      success: true,
      data: rows,
      batches,
      sessions
    });
  } catch (error) {
    console.error('API /fees/carry-forward GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch carry forward data' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'carryForward');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();

    const {
      sourceSessionName = 'Previous Session',
      targetSessionName = String(new Date().getFullYear()),
      filterClass = '',
      filterSection = '',
      notes = '',
      items = []
    } = body || {};

    if (!String(targetSessionName).trim()) {
      return NextResponse.json({ success: false, message: 'Target session is required.' }, { status: 400 });
    }
    if (String(sourceSessionName).trim().toLowerCase() === String(targetSessionName).trim().toLowerCase()) {
      return NextResponse.json(
        { success: false, message: 'Source Session and Target Session must be different.' },
        { status: 400 }
      );
    }
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, message: 'Select at least one student to carry forward.' }, { status: 400 });
    }

    // Duplicate rollover guard
    const existingCompletedBatches = await FeeCarryForwardBatch.find({ status: 'Completed' }).lean();
    const rolledKeys = new Set();
    const rolledSourceInvoiceIds = new Set();
    for (const b of existingCompletedBatches) {
      for (const e of b.entries || []) {
        if (e.rolloverKey) rolledKeys.add(e.rolloverKey);
        for (const id of e.sourceInvoiceIds || []) rolledSourceInvoiceIds.add(String(id));
      }
    }

    const settings = await Setting.findOne({}).select('feeInvoiceSettings').lean().catch(() => null);
    const invPrefix = String(settings?.feeInvoiceSettings?.invoicePrefix || 'INV').trim().toUpperCase() || 'INV';

    const batchResult = await runSafeFinancialTransaction(async (session) => {
      const txOpts = session ? { session } : {};
      const batchNo = await generateNextSequenceCode(`CF-${new Date().getFullYear()}`, 4, session);

      const batchEntries = [];
      let totalTransferred = 0;
      let skippedCount = 0;

      for (const item of items) {
        const transferAmt = roundMoney(item.carryForwardAmount ?? item.transferredAmount);
        if (transferAmt <= 0) continue;

        const adm = String(item.admissionNo || '').trim();
        const rolloverKey = `${adm}::${sourceSessionName.trim()}->${targetSessionName.trim()}`;
        const sourceIds = Array.isArray(item.sourceInvoiceIds) ? item.sourceInvoiceIds.map(String) : [];

        if (rolledKeys.has(rolloverKey) || sourceIds.some(id => rolledSourceInvoiceIds.has(id))) {
          skippedCount++;
          continue;
        }

        const stuDoc = item.studentId
          ? await Student.findById(item.studentId, null, txOpts)
          : await Student.findOne({ admissionNo: adm }, null, txOpts);

        // Close eligible source invoices atomically so balances never double-count across sessions
        let totalClosedSourceBal = 0;
        const closedInvoiceDocs = [];
        for (const sInvId of sourceIds) {
          const sInv = await FeesInvoice.findById(sInvId, null, txOpts);
          if (!sInv || sInv.status === 'Cancelled' || sInv.status === 'Paid') continue;
          const sTotals = computeInvoiceTotals(sInv);
          if (sTotals.balance <= 0) continue;

          // Ensure source invoice base entry exists in StudentFeeLedger before crediting CARRY_FORWARD_OUT
          const existingInvLed = await StudentFeeLedger.findOne({ sourceKey: `INV::${sInv._id}` }, null, txOpts);
          if (!existingInvLed) {
            const invLedNo = await generateNextSequenceCode('LED', 6, session);
            await StudentFeeLedger.create([{
              entryNo: invLedNo,
              studentId: stuDoc?._id || sInv.studentId || null,
              admissionNo: adm || sInv.admissionNo || 'N/A',
              studentName: item.studentName || sInv.student || 'Student',
              sessionName: sInv.sessionName || sourceSessionName,
              academicYear: sInv.academicYear || '',
              entryDate: parseFlexibleDate(sInv.issueDate || sInv.date || sInv.createdAt),
              entryType: 'INVOICE',
              debit: sTotals.netPayable,
              credit: 0,
              runningBalance: 0,
              description: `${sInv.feeType || 'Fee Invoice'} (${sInv.invoiceNo || sInv.challanNo || ''})`,
              relatedInvoiceId: sInv._id,
              relatedInvoiceNo: sInv.invoiceNo || sInv.challanNo || '',
              performedBy: auth.user._id,
              performedByName: auth.user.fullName || auth.user.username,
              sourceKey: `INV::${sInv._id}`
            }], txOpts);
          }

          totalClosedSourceBal = fromPaisa(toPaisa(totalClosedSourceBal) + toPaisa(sTotals.balance));
          closedInvoiceDocs.push({ doc: sInv, bal: sTotals.balance });
        }

        const now = new Date();
        const { invoiceNo, issueYear, sequenceNumber } = await generateNextInvoiceNo(now, invPrefix, session);
        const billingMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

        const [targetInvoice] = await FeesInvoice.create([{
          invoiceNo,
          challanNo: `${invoiceNo.replace(/^INV-/i, 'CF-')}`,
          issueYear,
          sequenceNumber,
          billingMonth,
          billingFrequency: 'One Time',
          issueDate: now,
          dueDate: new Date(now.getFullYear(), now.getMonth(), 15),
          date: now,
          studentId: stuDoc?._id || item.studentId || null,
          student: item.studentName || stuDoc?.fullName || adm,
          fatherName: stuDoc?.fatherName || '',
          rollNo: stuDoc?.rollNo || '',
          admissionNo: adm,
          className: item.className || stuDoc?.className || '',
          programName: stuDoc?.programName || item.className || '',
          section: item.section || stuDoc?.section || 'A',
          sessionName: targetSessionName,
          academicYear: String(targetSessionName).slice(0, 4) || String(issueYear),
          feeType: `Previous Balance Carried Forward (${sourceSessionName})`,
          feeCriteria: 'One Time',
          feeItems: [{
            head: `Previous Balance Carried Forward from ${sourceSessionName}`,
            category: 'Carry Forward',
            amount: transferAmt,
            isRecurring: false
          }],
          subtotal: transferAmt,
          amount: transferAmt,
          waiver: 0,
          approvedDiscount: 0,
          fine: 0,
          applicableFine: 0,
          netPayable: transferAmt,
          paid: 0,
          allocatedPaid: 0,
          balance: transferAmt,
          outstandingBalance: transferAmt,
          status: 'Unpaid',
          isLocked: true,
          isCarryForward: true,
          note: notes || `Carried forward under Batch ${batchNo} from ${sourceSessionName} to ${targetSessionName}`,
          createdBy: auth.user._id,
          createdByName: auth.user.fullName || auth.user.username
        }], txOpts);

        // Close source invoices and link carry-forward ledger movement cleanly
        for (const closed of closedInvoiceDocs) {
          closed.doc.status = 'Cancelled';
          closed.doc.cancellationReason = `Carried Forward to ${targetSessionName} (${invoiceNo} / ${batchNo})`;
          closed.doc.balance = 0;
          closed.doc.outstandingBalance = 0;
          closed.doc.isLocked = true;
          await closed.doc.save(txOpts);
        }

        if (totalClosedSourceBal > 0) {
          const outLedNo = await generateNextSequenceCode('LED', 6, session);
          await StudentFeeLedger.create([{
            entryNo: outLedNo,
            studentId: stuDoc?._id || null,
            admissionNo: adm || 'N/A',
            studentName: item.studentName || 'Student',
            sessionName: sourceSessionName,
            entryDate: now,
            entryType: 'CARRY_FORWARD_OUT',
            debit: 0,
            credit: totalClosedSourceBal,
            runningBalance: 0,
            description: `Balance rolled out from ${sourceSessionName} to ${targetSessionName} (${invoiceNo}, Batch ${batchNo})`,
            relatedInvoiceId: closedInvoiceDocs[0]?.doc._id || null,
            relatedInvoiceNo: closedInvoiceDocs.map(c => c.doc.invoiceNo || c.doc.challanNo).join(', '),
            performedBy: auth.user._id,
            performedByName: auth.user.fullName || auth.user.username,
            sourceKey: `CFOUT::${batchNo}::${adm}`
          }], txOpts);
        }

        const inLedNo = await generateNextSequenceCode('LED', 6, session);
        await StudentFeeLedger.create([{
          entryNo: inLedNo,
          studentId: stuDoc?._id || null,
          admissionNo: adm || 'N/A',
          studentName: item.studentName || 'Student',
          sessionName: targetSessionName,
          entryDate: now,
          entryType: 'CARRY_FORWARD_IN',
          debit: transferAmt,
          credit: 0,
          runningBalance: 0,
          description: `Previous Balance Carried Forward from ${sourceSessionName} (${invoiceNo}, Batch ${batchNo})`,
          relatedInvoiceId: targetInvoice._id,
          relatedInvoiceNo: invoiceNo,
          performedBy: auth.user._id,
          performedByName: auth.user.fullName || auth.user.username,
          sourceKey: `INV::${targetInvoice._id}`
        }], txOpts);

        if (stuDoc) {
          stuDoc.carryForwardAmount = fromPaisa(toPaisa(stuDoc.carryForwardAmount || 0) + toPaisa(transferAmt));
          await stuDoc.save(txOpts);
        }

        totalTransferred = fromPaisa(toPaisa(totalTransferred) + toPaisa(transferAmt));
        batchEntries.push({
          studentId: stuDoc?._id || null,
          admissionNo: adm,
          studentName: item.studentName || stuDoc?.fullName || '',
          className: item.className || stuDoc?.className || '',
          section: item.section || stuDoc?.section || 'A',
          sourceInvoiceIds: closedInvoiceDocs.map(c => c.doc._id),
          proposedAmount: roundMoney(item.previousBalance ?? transferAmt),
          transferredAmount: transferAmt,
          targetInvoiceId: targetInvoice._id,
          targetInvoiceNo: invoiceNo,
          rolloverKey
        });
      }

      if (batchEntries.length === 0) {
        const err = new Error(
          skippedCount > 0
            ? 'Selected students/invoices have already been carried forward for this session pair (duplicate rollover blocked).'
            : 'No eligible positive balances selected to carry forward.'
        );
        err.statusCode = 409;
        throw err;
      }

      const [batchDoc] = await FeeCarryForwardBatch.create([{
        batchNo,
        sourceSessionName,
        targetSessionName,
        sourceYear: String(sourceSessionName).slice(0, 4),
        targetYear: String(targetSessionName).slice(0, 4),
        filterClass,
        filterSection,
        totalStudents: batchEntries.length,
        totalAmountTransferred: totalTransferred,
        excludedCount: skippedCount,
        status: 'Completed',
        entries: batchEntries,
        createdBy: auth.user._id,
        createdByName: auth.user.fullName || auth.user.username,
        notes
      }], txOpts);

      // Attach carryForwardBatchId to created invoices
      await FeesInvoice.updateMany(
        { _id: { $in: batchEntries.map(e => e.targetInvoiceId) } },
        { $set: { carryForwardBatchId: batchDoc._id } },
        txOpts
      );

      await logFinancialAudit({
        action: 'CARRY_FORWARD_BATCH',
        module: 'FEES',
        user: auth.user,
        referenceId: batchNo,
        amount: totalTransferred,
        newValues: {
          sourceSessionName,
          targetSessionName,
          studentsCount: batchEntries.length,
          totalTransferred
        },
        notes: `Carried forward Rs. ${totalTransferred.toLocaleString()} for ${batchEntries.length} student(s) from ${sourceSessionName} to ${targetSessionName}.`
      }, session);

      return batchDoc;
    });

    return NextResponse.json({
      success: true,
      data: batchResult,
      message: `Carry-Forward Batch ${batchResult.batchNo} completed: Rs. ${batchResult.totalAmountTransferred.toLocaleString()} transferred across ${batchResult.totalStudents} student(s).`
    }, { status: 201 });
  } catch (error) {
    console.error('API /fees/carry-forward POST error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Carry forward failed' },
      { status: error.statusCode || 500 }
    );
  }
}
