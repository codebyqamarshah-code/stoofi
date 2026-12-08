import {
  FeesInvoice,
  Student,
  Setting,
  StudentFeeLedger,
  FeesType
} from '@/lib/models';
import {
  computeInvoiceTotals,
  deriveBillingMonth,
  fromPaisa,
  generateNextChallanNo,
  generateNextInvoiceNo,
  generateNextSequenceCode,
  logFinancialAudit,
  parseFlexibleDate,
  recordConfirmedFeePayment,
  roundMoney,
  runSafeFinancialTransaction,
  sumMoney,
  toPaisa
} from '@/lib/feesEngine';

/**
 * Computes prior unpaid/partial/overdue balance for a student (strictly kept separate
 * from current invoice principal so arrears are never double-counted into new invoices).
 */
export async function computeStudentPreviousArrears(studentDoc, admissionNo = '', excludeInvoiceId = null) {
  const stuMatch = [];
  if (studentDoc?._id) stuMatch.push({ studentId: studentDoc._id });
  const adm = String(admissionNo || studentDoc?.admissionNo || '').trim();
  if (adm) stuMatch.push({ admissionNo: adm });
  if (stuMatch.length === 0) return 0;

  const query = {
    $or: stuMatch,
    status: { $nin: ['Cancelled', 'Draft', 'Paid', 'PAID'] }
  };
  if (excludeInvoiceId) {
    query._id = { $ne: excludeInvoiceId };
  }

  const openInvoices = await FeesInvoice.find(query).lean();
  const balances = openInvoices
    .map(inv => computeInvoiceTotals(inv).balance)
    .filter(b => b > 0);
  return sumMoney(balances);
}

/**
 * Shared authoritative invoice creation engine used by manual creation,
 * structured generation, and bulk billing runs.
 */
export async function createAuthoritativeInvoice({
  payload = {},
  user = null,
  perms = {},
  allowDuplicate = false,
  allowImmediateCollect = true
}) {
  const isDraft = Boolean(payload.isDraft || payload.status === 'Draft');

  let stuDoc = null;
  if (payload.studentId && String(payload.studentId).trim()) {
    stuDoc = await Student.findById(payload.studentId).lean().catch(() => null);
  }
  const admInput = String(payload.admissionNo || stuDoc?.admissionNo || '').trim();
  if (!stuDoc && admInput) {
    stuDoc = await Student.findOne({ admissionNo: admInput }).lean().catch(() => null);
  }

  const resolvedAdm = admInput || stuDoc?.admissionNo || '';
  const resolvedStudentName = String(
    payload.student ||
      stuDoc?.fullName ||
      stuDoc?.studentName ||
      [stuDoc?.firstName, stuDoc?.lastName].filter(Boolean).join(' ') ||
      ''
  ).trim();

  if (!resolvedStudentName && !resolvedAdm) {
    const err = new Error('Student selection or Admission Number is required.');
    err.statusCode = 400;
    throw err;
  }

  const issueDate = parseFlexibleDate(payload.issueDate || payload.date || new Date(), new Date());
  const billingMonth = payload.billingMonth && /^\d{4}-\d{2}$/.test(String(payload.billingMonth).trim())
    ? String(payload.billingMonth).trim()
    : deriveBillingMonth(issueDate);

  const settings = await Setting.findOne({}).select('feeInvoiceSettings').lean().catch(() => null);
  const invSettings = settings?.feeInvoiceSettings || {};
  const invoicePrefix = String(invSettings.invoicePrefix || 'INV').trim().toUpperCase() || 'INV';
  const defaultDueDay = Math.min(28, Math.max(1, Number(invSettings.defaultDueDay || 10)));

  let dueDate = null;
  if (payload.dueDate) {
    dueDate = parseFlexibleDate(payload.dueDate, null);
  } else {
    const [yrStr, moStr] = billingMonth.split('-');
    dueDate = new Date(Number(yrStr), Number(moStr) - 1, defaultDueDay, 23, 59, 59);
  }

  // Build validated fee line items
  let cleanItems = [];
  if (Array.isArray(payload.feeItems) && payload.feeItems.length > 0) {
    for (const raw of payload.feeItems) {
      const head = String(raw?.head || raw?.name || '').trim();
      const amt = roundMoney(raw?.amount);
      if (!head) continue;
      if (amt < 0) {
        const err = new Error(`Negative fee amount is not allowed for "${head}".`);
        err.statusCode = 400;
        throw err;
      }
      if (amt === 0) continue;
      cleanItems.push({
        feeTypeId: raw?.feeTypeId || null,
        head,
        category: String(raw?.category || '').trim(),
        amount: amt,
        isRecurring: raw?.isRecurring !== undefined ? Boolean(raw.isRecurring) : true
      });
    }
  }

  if (cleanItems.length === 0) {
    const fallbackAmt = roundMoney(payload.amount ?? payload.subtotal ?? 0);
    if (fallbackAmt > 0) {
      cleanItems.push({
        feeTypeId: null,
        head: String(payload.feeType || 'Tuition Fee').trim(),
        category: String(payload.feeCriteria || 'Monthly'),
        amount: fallbackAmt,
        isRecurring: String(payload.feeCriteria || '').toLowerCase() !== 'one time'
      });
    }
  }

  // Fill missing feeTypeIds from master FeesType catalog when possible
  if (cleanItems.some(i => !i.feeTypeId)) {
    const allTypes = await FeesType.find({}).select('_id name isRecurring').lean().catch(() => []);
    const typeByName = new Map(allTypes.map(t => [String(t.name || '').toLowerCase().trim(), t]));
    cleanItems = cleanItems.map(item => {
      if (item.feeTypeId) return item;
      const match = typeByName.get(item.head.toLowerCase());
      return match
        ? { ...item, feeTypeId: match._id, isRecurring: item.isRecurring ?? match.isRecurring }
        : item;
    });
  }

  const subtotal = sumMoney(cleanItems.map(i => i.amount));
  if (subtotal <= 0) {
    const err = new Error('Invoice subtotal must be greater than 0.');
    err.statusCode = 400;
    throw err;
  }

  const approvedDiscount = Math.max(0, roundMoney(payload.approvedDiscount ?? payload.waiver ?? 0));
  const applicableFine = Math.max(0, roundMoney(payload.applicableFine ?? payload.fine ?? 0));

  if (approvedDiscount > subtotal) {
    const err = new Error(`Approved discount (Rs. ${approvedDiscount.toLocaleString()}) cannot exceed subtotal (Rs. ${subtotal.toLocaleString()}).`);
    err.statusCode = 400;
    throw err;
  }

  if (approvedDiscount > 0) {
    const maxDiscLimit = Number(perms?.maxDiscountAmount ?? 1000000);
    if (approvedDiscount > maxDiscLimit) {
      const err = new Error(`Discount Rs. ${approvedDiscount.toLocaleString()} exceeds your role limit (Rs. ${maxDiscLimit.toLocaleString()}).`);
      err.statusCode = 403;
      throw err;
    }
  }

  const requestedPaid = isDraft ? 0 : Math.max(0, roundMoney(payload.paid ?? 0));
  if (requestedPaid > 0 && allowImmediateCollect && perms && perms.collect === false) {
    const err = new Error('Your role cannot collect immediate payments while issuing an invoice.');
    err.statusCode = 403;
    throw err;
  }

  // Duplicate billing cycle prevention
  const cleanIdem = payload.idempotencyKey ? String(payload.idempotencyKey).trim() : '';
  const periodKey = payload.billingPeriodKey
    ? String(payload.billingPeriodKey).trim()
    : (payload.feeStructureId && resolvedAdm
      ? `${resolvedAdm}::${payload.feeStructureId}::${billingMonth}::${payload.billingFrequency || payload.feeCriteria || 'Monthly'}`
      : '');

  if (cleanIdem) {
    const existingByIdem = await FeesInvoice.findOne({ idempotencyKey: cleanIdem, status: { $ne: 'Cancelled' } }).lean();
    if (existingByIdem) {
      const err = new Error(`Duplicate invoice already exists (${existingByIdem.invoiceNo || existingByIdem.challanNo}).`);
      err.statusCode = 409;
      err.existingInvoice = existingByIdem;
      throw err;
    }
  } else if (!allowDuplicate && periodKey) {
    const existingByPeriod = await FeesInvoice.findOne({ billingPeriodKey: periodKey, status: { $ne: 'Cancelled' } }).lean();
    if (existingByPeriod) {
      const err = new Error(`Invoice for period ${billingMonth} already issued (${existingByPeriod.invoiceNo || existingByPeriod.challanNo}).`);
      err.statusCode = 409;
      err.existingInvoice = existingByPeriod;
      throw err;
    }
  }

  const totals = computeInvoiceTotals({
    subtotal,
    approvedDiscount,
    applicableFine,
    allocatedPaid: 0,
    dueDate,
    status: isDraft ? 'Draft' : 'Unpaid'
  });

  const previousArrears = await computeStudentPreviousArrears(stuDoc, resolvedAdm);
  const feeTypeLabel =
    String(payload.feeType || '').trim() ||
    (cleanItems.length === 1 ? cleanItems[0].head : `${cleanItems[0].head} (+${cleanItems.length - 1} more)`);

  const createdInvoice = await runSafeFinancialTransaction(async (session) => {
    const txOpts = session ? { session } : {};
    const createOpts = session ? { session, ordered: true } : {};
    const { invoiceNo, issueYear, sequenceNumber } = await generateNextInvoiceNo(issueDate, invoicePrefix, session);
    const challanNo = await generateNextChallanNo(issueDate, session);

    const [doc] = await FeesInvoice.create([{
      invoiceNo,
      challanNo,
      issueYear,
      sequenceNumber,
      ...(cleanIdem ? { idempotencyKey: cleanIdem } : {}),
      billingMonth,
      billingPeriodKey: periodKey,
      billingFrequency: String(payload.billingFrequency || payload.feeCriteria || 'Monthly'),
      issueDate,
      dueDate,
      date: issueDate,
      studentId: stuDoc?._id || payload.studentId || null,
      student: resolvedStudentName || stuDoc?.fullName || resolvedAdm,
      fatherName: payload.fatherName || stuDoc?.fatherName || stuDoc?.father?.name || '',
      rollNo: payload.rollNo || stuDoc?.rollNo || '',
      admissionNo: resolvedAdm,
      className: payload.className || stuDoc?.className || '',
      programId: payload.programId || null,
      programName: payload.programName || stuDoc?.programName || stuDoc?.className || '',
      offeringId: payload.offeringId || null,
      sessionId: payload.sessionId || null,
      sessionName: payload.sessionName || stuDoc?.sessionName || '',
      academicYear: payload.academicYear || stuDoc?.academicYear || String(issueYear),
      semesterLabel: payload.semesterLabel || '',
      section: payload.section || stuDoc?.section || 'A',
      feeGroupId: payload.feeGroupId || null,
      feeStructureId: payload.feeStructureId || null,
      assignmentId: payload.assignmentId || null,
      feeType: feeTypeLabel,
      feeCriteria: payload.feeCriteria || payload.billingFrequency || 'Monthly',
      feePeriod: payload.feePeriod || '1 Month',
      feeItems: cleanItems,
      subtotal: totals.subtotal,
      amount: totals.subtotal,
      waiver: totals.approvedDiscount,
      approvedDiscount: totals.approvedDiscount,
      discountReason: String(payload.discountReason || '').trim(),
      fine: totals.applicableFine,
      applicableFine: totals.applicableFine,
      fineReason: String(payload.fineReason || '').trim(),
      netPayable: totals.netPayable,
      paid: 0,
      allocatedPaid: 0,
      creditApplied: 0,
      previousArrears,
      balance: totals.balance,
      outstandingBalance: totals.outstandingBalance,
      paymentMethod: payload.paymentMethod || 'Cash',
      verificationStatus: 'N/A',
      note: String(payload.note || '').trim(),
      status: isDraft ? 'Draft' : totals.status,
      isLocked: !isDraft,
      isCarryForward: Boolean(payload.isCarryForward),
      createdBy: user?._id || null,
      createdByName: user?.fullName || user?.username || 'System'
    }], txOpts);

    if (!isDraft) {
      const ledgerDocs = [];
      const ledNoInv = await generateNextSequenceCode('LED', 6, session);
      ledgerDocs.push({
        entryNo: ledNoInv,
        studentId: stuDoc?._id || null,
        admissionNo: resolvedAdm || resolvedStudentName,
        studentName: resolvedStudentName || resolvedAdm,
        sessionName: doc.sessionName || '',
        academicYear: doc.academicYear || String(issueYear),
        entryDate: issueDate,
        entryType: doc.isCarryForward ? 'CARRY_FORWARD_IN' : 'INVOICE',
        debit: totals.subtotal,
        credit: 0,
        runningBalance: 0,
        description: `${feeTypeLabel} (${billingMonth}) — Invoice ${invoiceNo}`,
        relatedInvoiceId: doc._id,
        relatedInvoiceNo: invoiceNo,
        performedBy: user?._id || null,
        performedByName: user?.fullName || user?.username || 'Billing System',
        sourceKey: `INV::${doc._id}`
      });

      if (totals.approvedDiscount > 0) {
        const ledNoDisc = await generateNextSequenceCode('LED', 6, session);
        ledgerDocs.push({
          entryNo: ledNoDisc,
          studentId: stuDoc?._id || null,
          admissionNo: resolvedAdm || resolvedStudentName,
          studentName: resolvedStudentName || resolvedAdm,
          sessionName: doc.sessionName || '',
          academicYear: doc.academicYear || String(issueYear),
          entryDate: issueDate,
          entryType: 'DISCOUNT',
          debit: 0,
          credit: totals.approvedDiscount,
          runningBalance: 0,
          description: doc.discountReason || `Approved Concession on ${invoiceNo}`,
          relatedInvoiceId: doc._id,
          relatedInvoiceNo: invoiceNo,
          performedBy: user?._id || null,
          performedByName: user?.fullName || user?.username || 'Billing System',
          sourceKey: `INV-DISC::${doc._id}`
        });
      }

      if (totals.applicableFine > 0) {
        const ledNoFine = await generateNextSequenceCode('LED', 6, session);
        ledgerDocs.push({
          entryNo: ledNoFine,
          studentId: stuDoc?._id || null,
          admissionNo: resolvedAdm || resolvedStudentName,
          studentName: resolvedStudentName || resolvedAdm,
          sessionName: doc.sessionName || '',
          academicYear: doc.academicYear || String(issueYear),
          entryDate: issueDate,
          entryType: 'FINE',
          debit: totals.applicableFine,
          credit: 0,
          runningBalance: 0,
          description: doc.fineReason || `Late Fine / Surcharge on ${invoiceNo}`,
          relatedInvoiceId: doc._id,
          relatedInvoiceNo: invoiceNo,
          performedBy: user?._id || null,
          performedByName: user?.fullName || user?.username || 'Billing System',
          sourceKey: `INV-FINE::${doc._id}`
        });
      }

      await StudentFeeLedger.create(ledgerDocs, createOpts);
    }

    await logFinancialAudit({
      action: isDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_ISSUED',
      module: 'FEES',
      user,
      studentId: stuDoc?._id || null,
      referenceId: invoiceNo,
      amount: totals.netPayable,
      newValues: {
        invoiceNo,
        billingMonth,
        subtotal: totals.subtotal,
        approvedDiscount: totals.approvedDiscount,
        applicableFine: totals.applicableFine,
        netPayable: totals.netPayable,
        status: doc.status
      },
      notes: `${isDraft ? 'Draft saved' : 'Invoice issued'} for ${resolvedStudentName} (${resolvedAdm || 'N/A'})`
    }, session);

    return doc;
  });

  // If immediate payment was requested during issuance, record it properly via FeePayment + Receipt + Ledger + Accounts
  let paymentResult = null;
  if (!isDraft && requestedPaid > 0 && allowImmediateCollect) {
    const cappedPaid = fromPaisa(Math.min(toPaisa(requestedPaid), toPaisa(createdInvoice.netPayable)));
    if (cappedPaid > 0) {
      paymentResult = await recordConfirmedFeePayment({
        studentId: stuDoc?._id || createdInvoice.studentId || null,
        admissionNo: resolvedAdm,
        studentName: resolvedStudentName,
        className: createdInvoice.className,
        section: createdInvoice.section,
        invoiceId: createdInvoice._id,
        paidAmount: cappedPaid,
        paymentMethod: payload.paymentMethod || 'Cash',
        bankName: payload.bankName || '',
        bankAccountId: payload.bankAccountId || null,
        transactionRef: payload.transactionRef || '',
        paymentDate: issueDate,
        remarks: payload.note || `Immediate collection upon issuing ${createdInvoice.invoiceNo}`,
        allowAdvanceCredit: false,
        collectedByUser: user
      });
    }
  }

  const finalInvoice = await FeesInvoice.findById(createdInvoice._id).lean();
  return {
    invoice: finalInvoice,
    payment: paymentResult?.payment || null,
    receipt: paymentResult?.receipt || null
  };
}
