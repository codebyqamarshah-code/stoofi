import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesType, FeesGroup, FeesInvoice } from '@/lib/models';
import { authorizeFeesRequest, ensureFeesSystemBootstrapped, logFinancialAudit, slugCode } from '@/lib/feesEngine';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'view', { allowSelfStudentRead: true });
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const groupId = searchParams.get('feesGroup') || '';
    const frequency = searchParams.get('billingFrequency') || '';
    const status = searchParams.get('status') || 'ALL';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '100', 10));

    const query = {};
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }
    if (groupId && groupId !== 'ALL') query.feesGroup = groupId;
    if (frequency && frequency !== 'ALL') query.billingFrequency = frequency;
    if (status === 'ACTIVE') query.isActive = { $ne: false };
    if (status === 'INACTIVE') query.isActive = false;

    const skip = (page - 1) * limit;
    const [types, total] = await Promise.all([
      FeesType.find(query).populate('feesGroup').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      FeesType.countDocuments(query)
    ]);

    // Check which fee types are referenced by historical invoices
    const invoiceHeadsAgg = await FeesInvoice.aggregate([
      {
        $project: {
          heads: {
            $concatArrays: [
              [{ $ifNull: ['$feeType', ''] }],
              { $map: { input: { $ifNull: ['$feeItems', []] }, as: 'it', in: { $ifNull: ['$$it.head', ''] } } }
            ]
          }
        }
      },
      { $unwind: '$heads' },
      { $group: { _id: { $toLower: '$heads' }, count: { $sum: 1 } } }
    ]);

    const invoiceUsageMap = new Map(invoiceHeadsAgg.map(r => [String(r._id || '').trim(), r.count]));

    const enriched = types.map(t => ({
      ...t,
      isActive: t.isActive !== false,
      isRecurring: t.billingFrequency === 'One Time' ? false : (t.isRecurring !== false),
      invoiceUsageCount: invoiceUsageMap.get(String(t.name || '').trim().toLowerCase()) || 0
    }));

    return NextResponse.json({
      success: true,
      data: enriched,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    });
  } catch (error) {
    console.error('API /fees/type GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch fee types' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const auth = await authorizeFeesRequest(req, 'configure');
    if (auth.error) return auth.error;

    await connectDB();
    await ensureFeesSystemBootstrapped();
    const body = await req.json();
    const cleanName = String(body.name || '').trim();
    if (!cleanName) {
      return NextResponse.json({ success: false, message: 'Fee type name is required.' }, { status: 400 });
    }
    if (!body.feesGroup) {
      return NextResponse.json({ success: false, message: 'Fees Group is required.' }, { status: 400 });
    }

    const grpDoc = await FeesGroup.findById(body.feesGroup).lean();
    if (!grpDoc) {
      return NextResponse.json({ success: false, message: 'Selected Fees Group does not exist.' }, { status: 404 });
    }

    const cleanCode = String(body.code || `FT-${slugCode(cleanName, 'TYPE')}`)
      .trim()
      .toUpperCase();

    const dup = await FeesType.findOne({
      $or: [
        { code: cleanCode },
        { name: { $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }
      ]
    }).lean();
    if (dup) {
      return NextResponse.json(
        { success: false, message: `Duplicate Fee Type: "${dup.name}" (${dup.code || 'existing'}) already exists.` },
        { status: 409 }
      );
    }

    const freq = body.billingFrequency || 'Monthly';
    const isRecurring = freq === 'One Time' ? false : (body.isRecurring !== undefined ? Boolean(body.isRecurring) : true);

    const created = await FeesType.create({
      name: cleanName,
      code: cleanCode,
      feesGroup: body.feesGroup,
      billingFrequency: freq,
      isRecurring,
      defaultAmount: Math.max(0, Number(body.defaultAmount) || 0),
      isActive: body.isActive !== false,
      description: String(body.description || '').trim()
    });

    const populated = await FeesType.findById(created._id).populate('feesGroup').lean();

    await logFinancialAudit({
      action: 'FEE_TYPE_CREATE',
      module: 'FEES',
      user: auth.user,
      referenceId: created._id.toString(),
      amount: created.defaultAmount,
      notes: `Created Fee Type ${cleanName} (${cleanCode}) under ${grpDoc.name}`
    });

    return NextResponse.json({
      success: true,
      data: populated || created,
      message: 'Fee type created successfully.'
    }, { status: 201 });
  } catch (error) {
    console.error('API /fees/type POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to create fee type' }, { status: 500 });
  }
}
