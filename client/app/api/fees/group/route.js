import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { FeesGroup, FeesType, FeeStructure } from '@/lib/models';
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
    const status = searchParams.get('status') || 'ALL';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '50', 10));

    const query = {};
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }
    if (status === 'ACTIVE') query.isActive = { $ne: false };
    if (status === 'INACTIVE') query.isActive = false;

    const skip = (page - 1) * limit;
    const [groups, total, allTypes] = await Promise.all([
      FeesGroup.find(query).sort({ sortOrder: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      FeesGroup.countDocuments(query),
      FeesType.find({}).select('name code billingFrequency isRecurring defaultAmount isActive feesGroup').lean()
    ]);

    const typesByGroup = new Map();
    for (const ft of allTypes) {
      const gid = String(ft.feesGroup || '');
      if (!typesByGroup.has(gid)) typesByGroup.set(gid, []);
      typesByGroup.get(gid).push(ft);
    }

    const enriched = groups.map(g => {
      const linked = typesByGroup.get(String(g._id)) || [];
      return {
        ...g,
        isActive: g.isActive !== false,
        feeTypesCount: linked.length,
        feeTypes: linked
      };
    });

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
    console.error('API /fees/group GET error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to fetch fee groups' }, { status: 500 });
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
      return NextResponse.json({ success: false, message: 'Fee group name is required.' }, { status: 400 });
    }

    const cleanCode = String(body.code || `GRP-${slugCode(cleanName, 'GRP')}`)
      .trim()
      .toUpperCase();

    const dup = await FeesGroup.findOne({
      $or: [
        { code: cleanCode },
        { name: { $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }
      ]
    }).lean();
    if (dup) {
      return NextResponse.json(
        { success: false, message: `A Fee Group with name "${dup.name}" or code "${dup.code}" already exists.` },
        { status: 409 }
      );
    }

    const created = await FeesGroup.create({
      name: cleanName,
      code: cleanCode,
      description: String(body.description || '').trim(),
      isActive: body.isActive !== false,
      sortOrder: Number(body.sortOrder) || 0
    });

    // Optional initial feeTypeIds assignment
    if (Array.isArray(body.feeTypeIds) && body.feeTypeIds.length > 0) {
      await FeesType.updateMany(
        { _id: { $in: body.feeTypeIds } },
        { $set: { feesGroup: created._id } }
      );
    }

    await logFinancialAudit({
      action: 'FEE_GROUP_CREATE',
      module: 'FEES',
      user: auth.user,
      referenceId: created._id.toString(),
      notes: `Created Fee Group ${cleanName} (${cleanCode})`
    });

    return NextResponse.json({
      success: true,
      data: created,
      message: 'Fee group created successfully.'
    }, { status: 201 });
  } catch (error) {
    console.error('API /fees/group POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Failed to create fee group' }, { status: 500 });
  }
}
