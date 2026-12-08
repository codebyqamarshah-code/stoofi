import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import {
  StudentFeeAssignment,
  FeesInvoice,
  Student,
  Setting
} from '@/lib/models';
import {
  authorizeFeesRequest,
  deriveBillingMonth,
  ensureFeesSystemBootstrapped,
  fromPaisa,
  parseFlexibleDate,
  roundMoney,
  sumMoney,
  toPaisa
} from '@/lib/feesEngine';
import { createAuthoritativeInvoice } from '@/lib/feesInvoiceHelper';

export const dynamic = 'force-dynamic';

/**
 * Filter a student's assigned fee items for a specific billing cycle so that:
 * - 'One Time' items are billed ONLY ONCE per assignment (or when mode === 'One Time' / includeOneTime)
 * - Recurring items match the requested generation cycle or all applicable items
 */
async function resolveApplicableFeeItemsForCycle(assignment, {
  generationMode = 'Monthly', // 'Monthly' | 'Semester' | 'One Time' | 'Custom'
  billingMonth,
  includeOneTime = false
}) {
  const allItems = Array.isArray(assignment.feeItems) ? assignment.feeItems : [];
  if (allItems.length === 0) return [];

  // Check if any non-cancelled invoice for this assignment has already billed One-Time items
  const existingForAssignment = await FeesInvoice.find({
    $or: [
      { assignmentId: assignment._id },
      { admissionNo: assignment.admissionNo, feeStructureId: assignment.feeStructureId }
    ],
    status: { $ne: 'Cancelled' }
  }).select('feeItems billingFrequency').lean();

  const alreadyBilledOneTimeHeads = new Set();
  for (const inv of existingForAssignment) {
    for (const fi of inv.feeItems || []) {
      if (fi.isRecurring === false) {
        alreadyBilledOneTimeHeads.add(String(fi.head || '').toLowerCase().trim());
      }
    }
  }

  return allItems.filter(item => {
    const freq = String(item.billingFrequency || assignment.billingFrequency || 'Monthly').toLowerCase();
    const isOneTime = item.isRecurring === false || freq === 'one time';

    if (generationMode === 'One Time') {
      if (!isOneTime) return false;
      return !alreadyBilledOneTimeHeads.has(String(item.head || '').toLowerCase().trim());
    }

    if (isOneTime) {
      if (!includeOneTime) return false;
      return !alreadyBilledOneTimeHeads.has(String(item.head || '').toLowerCase().trim());
    }

    if (generationMode === 'Semester' || generationMode === 'Semester Wise') {
      return freq === 'semester wise' || freq === 'semester' || freq === 'monthly' || freq === 'custom';
    }

    // Monthly generation picks recurring items (Monthly, or Assignment-level recurring)
    return !isOneTime;
  });
}

function buildPeriodKey(assignment, generationMode, billingMonth, semesterLabel = '') {
  const scope = (generationMode === 'Semester' || generationMode === 'Semester Wise')
    ? (semesterLabel || assignment.semesterLabel || billingMonth)
    : generationMode === 'One Time'
      ? 'ONETIME'
      : billingMonth;
  return `${assignment.admissionNo}::${assignment.feeStructureId || assignment._id}::${generationMode.toUpperCase()}::${scope}`;
}

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'invoice');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const generationMode = searchParams.get('generationMode') || 'Monthly';
    const billingMonth = searchParams.get('billingMonth') || deriveBillingMonth(new Date());
    const programName = searchParams.get('programName') || 'ALL';
    const sessionName = searchParams.get('sessionName') || 'ALL';
    const className = searchParams.get('className') || 'ALL';
    const section = searchParams.get('section') || 'ALL';
    const studentId = searchParams.get('studentId') || '';
    const includeOneTime = searchParams.get('includeOneTime') === 'true';
    const semesterLabel = searchParams.get('semesterLabel') || '';

    const assignQuery = { status: 'Active' };
    if (studentId) assignQuery.studentId = studentId;
    if (programName && programName !== 'ALL') {
      assignQuery.programName = { $regex: `^${programName.trim()}$`, $options: 'i' };
    }
    if (sessionName && sessionName !== 'ALL') {
      assignQuery.sessionName = { $regex: sessionName.trim(), $options: 'i' };
    }

    const assignments = await StudentFeeAssignment.find(assignQuery)
      .populate('studentId', 'fullName firstName lastName className section admissionNo rollNo status')
      .lean();

    const preview = [];
    for (const asg of assignments) {
      const stu = asg.studentId && typeof asg.studentId === 'object' ? asg.studentId : null;
      if (stu?.status === 'Inactive' || stu?.status === 'Disabled') continue;
      if (className && className !== 'ALL' && String(stu?.className || '').toLowerCase() !== className.toLowerCase()) continue;
      if (section && section !== 'ALL' && String(stu?.section || 'A').toLowerCase() !== section.toLowerCase()) continue;

      const items = await resolveApplicableFeeItemsForCycle(asg, {
        generationMode,
        billingMonth,
        includeOneTime
      });
      if (items.length === 0) continue;

      const periodKey = buildPeriodKey(asg, generationMode, billingMonth, semesterLabel);
      const existing = await FeesInvoice.findOne({
        billingPeriodKey: periodKey,
        status: { $ne: 'Cancelled' }
      }).select('invoiceNo status netPayable').lean();

      const subtotal = asg.specialFeeOverride !== null && asg.specialFeeOverride !== undefined && generationMode !== 'One Time'
        ? roundMoney(asg.specialFeeOverride)
        : sumMoney(items.map(i => i.amount));

      let discount = 0;
      if (asg.concessionType === 'Percentage' && (asg.concessionValue || 0) > 0) {
        discount = fromPaisa(Math.round((toPaisa(subtotal) * Math.min(100, asg.concessionValue)) / 100));
      } else if (['Fixed', 'Scholarship', 'Sibling'].includes(asg.concessionType) && (asg.concessionValue || 0) > 0) {
        discount = fromPaisa(Math.min(toPaisa(subtotal), toPaisa(asg.concessionValue)));
      }

      preview.push({
        assignmentId: asg._id,
        studentId: stu?._id || asg.studentId,
        admissionNo: asg.admissionNo,
        studentName: asg.studentName,
        className: stu?.className || asg.programName,
        section: stu?.section || 'A',
        programName: asg.programName,
        sessionName: asg.sessionName,
        feeStructureName: asg.feeStructureName,
        itemsCount: items.length,
        subtotal,
        approvedDiscount: discount,
        estimatedNetPayable: fromPaisa(Math.max(0, toPaisa(subtotal) - toPaisa(discount))),
        alreadyGenerated: Boolean(existing),
        existingInvoiceNo: existing?.invoiceNo || null,
        existingStatus: existing?.status || null
      });
    }

    return NextResponse.json({
      success: true,
      data: preview,
      summary: {
        eligible: preview.filter(p => !p.alreadyGenerated).length,
        alreadyGenerated: preview.filter(p => p.alreadyGenerated).length,
        estimatedTotal: sumMoney(preview.filter(p => !p.alreadyGenerated).map(p => p.estimatedNetPayable))
      }
    });
  } catch (error) {
    console.error('API /fees/generate GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Preview failed' }, { status: 500 });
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
      generationMode = 'Monthly', // 'Monthly' | 'Semester' | 'One Time'
      billingMonth = deriveBillingMonth(new Date()),
      issueDate,
      dueDate,
      programName = 'ALL',
      sessionName = 'ALL',
      className = 'ALL',
      section = 'ALL',
      studentId = '',
      assignmentIds = [],
      semesterLabel = '',
      includeOneTime = false,
      isDraft = false,
      note = ''
    } = body || {};

    const settings = await Setting.findOne({}).select('feeInvoiceSettings').lean().catch(() => null);
    const defaultDueDay = Math.min(28, Math.max(1, Number(settings?.feeInvoiceSettings?.defaultDueDay || 10)));
    const parsedIssueDate = parseFlexibleDate(issueDate || new Date(), new Date());

    let resolvedDueDate = dueDate ? parseFlexibleDate(dueDate, null) : null;
    if (!resolvedDueDate && /^\d{4}-\d{2}$/.test(billingMonth)) {
      const [yStr, mStr] = billingMonth.split('-');
      resolvedDueDate = new Date(Number(yStr), Number(mStr) - 1, defaultDueDay, 23, 59, 59);
    }

    const assignQuery = { status: 'Active' };
    if (Array.isArray(assignmentIds) && assignmentIds.length > 0) {
      assignQuery._id = { $in: assignmentIds };
    } else {
      if (studentId) assignQuery.studentId = studentId;
      if (programName && programName !== 'ALL') {
        assignQuery.programName = { $regex: `^${programName.trim()}$`, $options: 'i' };
      }
      if (sessionName && sessionName !== 'ALL') {
        assignQuery.sessionName = { $regex: sessionName.trim(), $options: 'i' };
      }
    }

    const assignments = await StudentFeeAssignment.find(assignQuery)
      .populate('studentId', 'fullName firstName lastName fatherName rollNo className section admissionNo programName sessionName academicYear status')
      .lean();

    if (assignments.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No active Student Fee Assignments match the selected criteria. Assign Fee Structures first.' },
        { status: 400 }
      );
    }

    const created = [];
    const skipped = [];
    const failed = [];

    for (const asg of assignments) {
      try {
        const stu = asg.studentId && typeof asg.studentId === 'object' ? asg.studentId : null;
        if (stu?.status === 'Inactive' || stu?.status === 'Disabled') {
          skipped.push({ admissionNo: asg.admissionNo, studentName: asg.studentName, reason: 'Inactive student' });
          continue;
        }
        if (className && className !== 'ALL' && String(stu?.className || '').toLowerCase() !== className.toLowerCase()) {
          continue;
        }
        if (section && section !== 'ALL' && String(stu?.section || 'A').toLowerCase() !== section.toLowerCase()) {
          continue;
        }

        const items = await resolveApplicableFeeItemsForCycle(asg, {
          generationMode,
          billingMonth,
          includeOneTime
        });
        if (items.length === 0) {
          skipped.push({
            admissionNo: asg.admissionNo,
            studentName: asg.studentName,
            reason: `No unbilled ${generationMode} fee items in assigned plan`
          });
          continue;
        }

        const periodKey = buildPeriodKey(asg, generationMode, billingMonth, semesterLabel);
        const alreadyExists = await FeesInvoice.findOne({
          billingPeriodKey: periodKey,
          status: { $ne: 'Cancelled' }
        }).select('invoiceNo').lean();

        if (alreadyExists) {
          skipped.push({
            admissionNo: asg.admissionNo,
            studentName: asg.studentName,
            reason: `Already generated (${alreadyExists.invoiceNo})`
          });
          continue;
        }

        // Apply assignment-level override/concession cleanly (unless One Time extra only)
        let cycleItems = items.map(it => ({
          feeTypeId: it.feeTypeId || null,
          head: it.head,
          category: generationMode,
          amount: roundMoney(it.amount),
          isRecurring: it.isRecurring !== undefined ? Boolean(it.isRecurring) : generationMode !== 'One Time'
        }));

        if (
          asg.specialFeeOverride !== null &&
          asg.specialFeeOverride !== undefined &&
          generationMode !== 'One Time' &&
          roundMoney(asg.specialFeeOverride) >= 0
        ) {
          const overrideAmt = roundMoney(asg.specialFeeOverride);
          if (overrideAmt > 0) {
            cycleItems = [{
              feeTypeId: cycleItems[0]?.feeTypeId || null,
              head: `${asg.feeStructureName || 'Program Fee'} (Special Student Plan)`,
              category: generationMode,
              amount: overrideAmt,
              isRecurring: true
            }];
          }
        }

        const cycleSubtotal = sumMoney(cycleItems.map(i => i.amount));
        let approvedDiscount = 0;
        if (generationMode !== 'One Time' || asg.billingFrequency === 'One Time') {
          if (asg.concessionType === 'Percentage' && (asg.concessionValue || 0) > 0) {
            approvedDiscount = fromPaisa(Math.round((toPaisa(cycleSubtotal) * Math.min(100, asg.concessionValue)) / 100));
          } else if (['Fixed', 'Scholarship', 'Sibling'].includes(asg.concessionType) && (asg.concessionValue || 0) > 0) {
            approvedDiscount = fromPaisa(Math.min(toPaisa(cycleSubtotal), toPaisa(asg.concessionValue)));
          }
        }

        const stuIdResolved = stu?._id || asg.studentId;
        const result = await createAuthoritativeInvoice({
          payload: {
            studentId: stuIdResolved,
            admissionNo: asg.admissionNo,
            student: asg.studentName,
            fatherName: stu?.fatherName || '',
            rollNo: stu?.rollNo || '',
            className: stu?.className || asg.programName,
            section: stu?.section || 'A',
            programId: asg.programId,
            programName: asg.programName,
            offeringId: asg.offeringId,
            sessionId: asg.sessionId,
            sessionName: asg.sessionName,
            academicYear: stu?.academicYear || asg.academicYear,
            semesterLabel: semesterLabel || asg.semesterLabel,
            feeStructureId: asg.feeStructureId,
            assignmentId: asg._id,
            feeType: cycleItems.length === 1 ? cycleItems[0].head : `${asg.feeStructureName} (${generationMode})`,
            feeCriteria: generationMode,
            billingFrequency: generationMode === 'Semester' ? 'Semester Wise' : generationMode,
            feePeriod: generationMode === 'Semester' ? (semesterLabel || asg.semesterLabel || '1 Semester') : billingMonth,
            billingMonth,
            billingPeriodKey: periodKey,
            idempotencyKey: periodKey,
            issueDate: parsedIssueDate,
            dueDate: resolvedDueDate,
            feeItems: cycleItems,
            approvedDiscount,
            discountReason: approvedDiscount > 0 ? (asg.concessionReason || `${asg.concessionType} Concession`) : '',
            isDraft,
            note: note || `Generated from Fee Structure: ${asg.feeStructureName}`
          },
          user: auth.user,
          perms: auth.perms,
          allowDuplicate: false,
          allowImmediateCollect: false
        });

        created.push(result.invoice);
      } catch (innerErr) {
        if (innerErr.statusCode === 409) {
          skipped.push({
            admissionNo: asg.admissionNo,
            studentName: asg.studentName,
            reason: innerErr.message
          });
        } else {
          failed.push({
            admissionNo: asg.admissionNo,
            studentName: asg.studentName,
            reason: innerErr.message
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        createdCount: created.length,
        skippedCount: skipped.length,
        failedCount: failed.length,
        created,
        skipped,
        failed
      },
      message: `Generated ${created.length} invoice(s). Skipped ${skipped.length}${failed.length ? `, Failed ${failed.length}` : ''}.`
    });
  } catch (error) {
    console.error('API /fees/generate POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Bulk generation failed' }, { status: 500 });
  }
}
