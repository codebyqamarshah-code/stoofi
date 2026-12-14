import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Student, User } from '@/lib/models';
import { verifyToken } from '@/lib/jwt-secret';
import { extractYear, generateAdmissionNumber, generateRollNumber } from '@/lib/admissionSequence.service';
import { enrichStudentsWithLiveSession } from '@/lib/liveSession.service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const escapeRegex = (val) => String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function getOptionalSessionUser(req) {
  try {
    let token = null;
    const authHeader = req.headers?.get('authorization') || req.headers?.get('Authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    }
    if (!token && req.cookies && typeof req.cookies.get === 'function') {
      token = req.cookies.get('token')?.value;
    }
    if (!token || token === 'null' || token === 'undefined' || token.startsWith('mock_')) {
      return null;
    }
    const decoded = verifyToken(token);
    if (!decoded?.id) return null;
    return await User.findById(decoded.id).select('-password').lean();
  } catch {
    return null;
  }
}

const extractRollSeq = (r) => {
  if (!r) return 0;
  const str = String(r).trim();
  const prcYearMatch = str.match(/^PRC\d{2}(\d+)$/i);
  if (prcYearMatch) return parseInt(prcYearMatch[1], 10);
  const prcMatch = str.match(/^PRC(\d+)$/i);
  if (prcMatch) return parseInt(prcMatch[1], 10);
  const plain = str.match(/^(\d+)$/);
  if (plain) return parseInt(plain[1], 10);
  return 0;
};

const cleanDateStr = (val) => {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    const dd = String(val.getUTCDate()).padStart(2, '0');
    const mm = String(val.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = val.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  const str = String(val).trim();
  if (!str || str === '—' || str === '-' || str === 'null' || str === 'undefined') return '';

  const excelSerialToDMY = (serial) => {
    if (serial >= 1000 && serial <= 80000) {
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const msPerDay = 24 * 60 * 60 * 1000;
      const date = new Date(excelEpoch.getTime() + serial * msPerDay);
      if (!isNaN(date.getTime()) && date.getUTCFullYear() > 1900 && date.getUTCFullYear() < 2100) {
        const dd = String(date.getUTCDate()).padStart(2, '0');
        const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = date.getUTCFullYear();
        return `${dd}/${mm}/${yyyy}`;
      }
    }
    return null;
  };

  if (/^\d{4,6}(\.\d+)?$/.test(str)) {
    const conv = excelSerialToDMY(Math.floor(parseFloat(str)));
    if (conv) return conv;
  }

  const parts = str.split(/[-/.]/);
  if (parts.length === 3) {
    for (const p of parts) {
      const n = parseInt(p, 10);
      if (n > 2100 && n <= 80000) {
        const conv = excelSerialToDMY(n);
        if (conv) return conv;
      }
    }
  }

  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return `${dd}/${mm}/${yyyy}`;
  }

  return str;
};

export async function GET(req) {
  try {
    await connectDB();

    const sessionUser = await getOptionalSessionUser(req);
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const rawLimit = parseInt(searchParams.get('limit') || '0', 10);
    const view = searchParams.get('view') || searchParams.get('select') || '';
<<<<<<< HEAD
    const isCompact = view === 'compact' || searchParams.get('compact') === 'true' || rawLimit > 30;
    const requestedLimit = rawLimit > 0 ? rawLimit : (isCompact ? 100 : 20);
    const limit = isCompact ? Math.min(Math.max(1, requestedLimit), 1000) : Math.min(Math.max(1, requestedLimit), 25);
    const search = searchParams.get('search') || '';
=======
    const isCompact = view === 'compact' || searchParams.get('compact') === 'true';
    const requestedLimit = rawLimit > 0 ? rawLimit : (isCompact ? 100 : 50);
    const limit = Math.min(Math.max(1, requestedLimit), 200);
    const search = searchParams.get('search') || searchParams.get('q') || '';
>>>>>>> 0b7483f (programs , homework flow)
    const className = searchParams.get('className') || '';
    const section = searchParams.get('section') || '';
    const rollNo = searchParams.get('rollNo') || '';
    const name = searchParams.get('name') || '';
    const academicYear = searchParams.get('academicYear') || searchParams.get('year') || '';

    const andConditions = [];

    // Role restriction: Students can only access their own record
    if (sessionUser?.role === 'Student') {
      const selfConditions = [{ user: sessionUser._id }];
      if (sessionUser.referenceId) selfConditions.push({ _id: sessionUser.referenceId });
      andConditions.push({ $or: selfConditions });
    }

    // 1. Quick global search across ALL authorized records
    if (search && search.trim()) {
      const s = search.trim();
      const escaped = escapeRegex(s);
      const orConditions = [
        { firstName: { $regex: escaped, $options: 'i' } },
        { lastName: { $regex: escaped, $options: 'i' } },
        { studentName: { $regex: escaped, $options: 'i' } },
        { name: { $regex: escaped, $options: 'i' } },
        { fullName: { $regex: escaped, $options: 'i' } },
        { admissionNo: { $regex: escaped, $options: 'i' } },
        { rollNo: { $regex: escaped, $options: 'i' } },
        { studentCode: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
        { whatsapp: { $regex: escaped, $options: 'i' } },
        { fatherPhone: { $regex: escaped, $options: 'i' } },
        { guardianPhone: { $regex: escaped, $options: 'i' } },
        { cnic: { $regex: escaped, $options: 'i' } },
        { bForm: { $regex: escaped, $options: 'i' } },
        { fatherName: { $regex: escaped, $options: 'i' } }
      ];

      const parts = s.split(/\s+/).filter(Boolean);
      if (parts.length > 1) {
        orConditions.push({
          $and: [
            { firstName: { $regex: escapeRegex(parts[0]), $options: 'i' } },
            { lastName: { $regex: escapeRegex(parts.slice(1).join(' ')), $options: 'i' } }
          ]
        });
      }

      andConditions.push({ $or: orConditions });
    }

    // 2. Name search (supports single word or multi-word full names)
    if (name && name.trim()) {
      const n = name.trim();
      const escapedName = escapeRegex(n);
      const parts = n.split(/\s+/).filter(Boolean);
      if (parts.length > 1) {
        andConditions.push({
          $or: [
            {
              $and: [
                { firstName: { $regex: escapeRegex(parts[0]), $options: 'i' } },
                { lastName: { $regex: escapeRegex(parts.slice(1).join(' ')), $options: 'i' } }
              ]
            },
<<<<<<< HEAD
            { studentName: { $regex: n, $options: 'i' } },
            { fullName: { $regex: n, $options: 'i' } },
            { firstName: { $regex: n, $options: 'i' } },
            { lastName: { $regex: n, $options: 'i' } }
=======
            { firstName: { $regex: escapedName, $options: 'i' } },
            { lastName: { $regex: escapedName, $options: 'i' } },
            { studentName: { $regex: escapedName, $options: 'i' } },
            { fullName: { $regex: escapedName, $options: 'i' } }
>>>>>>> 0b7483f (programs , homework flow)
          ]
        });
      } else {
        andConditions.push({
          $or: [
<<<<<<< HEAD
            { studentName: { $regex: n, $options: 'i' } },
            { fullName: { $regex: n, $options: 'i' } },
            { firstName: { $regex: n, $options: 'i' } },
            { lastName: { $regex: n, $options: 'i' } }
=======
            { firstName: { $regex: escapedName, $options: 'i' } },
            { lastName: { $regex: escapedName, $options: 'i' } },
            { studentName: { $regex: escapedName, $options: 'i' } },
            { fullName: { $regex: escapedName, $options: 'i' } }
>>>>>>> 0b7483f (programs , homework flow)
          ]
        });
      }
    }

    // 3. Roll or Admission number filter (allows searching rollNo, admissionNo, or studentCode)
    if (rollNo && rollNo.trim()) {
      const r = escapeRegex(rollNo.trim());
      andConditions.push({
        $or: [
          { rollNo: { $regex: r, $options: 'i' } },
          { admissionNo: { $regex: r, $options: 'i' } },
          { studentCode: { $regex: r, $options: 'i' } }
        ]
      });
    }

    // 4. Class filter
    if (className && className !== 'All Classes' && className !== 'All' && className.trim()) {
      const c = className.replace(/^Class\s+/i, '').trim();
      const escaped = c.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      andConditions.push({
        $or: [
          { className: { $regex: `^${escaped}$`, $options: 'i' } },
          { className: { $regex: escaped, $options: 'i' } }
        ]
      });
    }

    // 5. Section filter
    if (section && section !== 'All Sections' && section !== 'All' && section.trim()) {
      const sec = section.replace(/^Section\s+/i, '').trim();
      andConditions.push({
        section: { $regex: `^${sec}$`, $options: 'i' }
      });
    }

    // 6. Academic Year filter
    if (academicYear && academicYear !== 'All Years' && academicYear !== 'All' && academicYear.trim()) {
      const y = academicYear.replace(/\D/g, '').trim() || academicYear.trim();
      andConditions.push({
        $or: [
          { academicYear: { $regex: y, $options: 'i' } },
          { sessionName: { $regex: y, $options: 'i' } }
        ]
      });
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const skip = (page - 1) * limit;

    // Fetch lightweight metadata first so MongoDB never sorts large base64 photos in memory
    const metaDocs = await Student.find(query)
      .select('_id admissionNo rollNo createdAt')
      .lean();

    metaDocs.sort((a, b) => {
      const admA = String(a.admissionNo || '').trim();
      const admB = String(b.admissionNo || '').trim();
      if (admA && admB && admA !== admB) {
        return admA.localeCompare(admB, undefined, { numeric: true, sensitivity: 'base' });
      }
      const rollA = String(a.rollNo || '').trim();
      const rollB = String(b.rollNo || '').trim();
      if (rollA && rollB && rollA !== rollB) {
        return rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: 'base' });
      }
      return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    });

    const total = metaDocs.length;
    const pageIds = metaDocs.slice(skip, skip + limit).map(m => m._id);

    let studentQuery = Student.find({ _id: { $in: pageIds } });
    if (isCompact) {
      studentQuery = studentQuery.select(
        '_id admissionNo rollNo studentName name fullName firstName lastName className programName section fatherName status phone gender dob type academicYear sessionName sessionStartDate sessionEndDate programDuration monthlyFee admissionFee feeAdmission feeTuition feeTransport feeSecurity feeExam feeLab feeDiscountPercent feeDiscountAmount feeGross netPayable feeNetPayable feeCriteria feePeriodCount totalProgramFee totalSemesters semesterFee feePlan studentPhoto photo'
      );
    } else {
      // Exclude heavy multi-megabyte document uploads and extraneous family photos from list views
      studentQuery = studentQuery.select('-document1 -document2 -document3 -document4 -documents -fatherPhoto -motherPhoto -guardianPhoto');
    }

    const rawStudents = pageIds.length > 0 ? await studentQuery.lean() : [];

    const docMap = new Map(rawStudents.map(st => {
      const hasImg = Boolean((st.studentPhoto && typeof st.studentPhoto === 'string' && st.studentPhoto.trim()) || 
                             (st.photo && typeof st.photo === 'string' && st.photo.trim()));
      const photoUrl = hasImg ? `/api/student/${st._id}/photo` : null;
      return [String(st._id), {
        ...st,
        hasPhoto: hasImg,
        photo: photoUrl,
        studentPhoto: photoUrl
      }];
    }));

    const baseStudents = pageIds
      .map(id => docMap.get(String(id)))
      .filter(Boolean)
      .map(st => ({
        ...st,
        dob: cleanDateStr(st.dob),
        admissionDate: cleanDateStr(st.admissionDate),
        joiningDate: cleanDateStr(st.joiningDate)
      }));

    const students = await enrichStudentsWithLiveSession(baseStudents);

    return NextResponse.json({
      success: true,
      data: students || [],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1
      }
    }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' }
    });
  } catch (error) {
    console.error('API /student GET error:', error);
    return NextResponse.json({
      success: false,
      message: error.message || 'Failed to fetch students'
    }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const dataObj = { ...body };
    const currentYear = new Date().getFullYear();

    if (!dataObj.studentGroup || dataObj.studentGroup === '' || dataObj.studentGroup === 'undefined' || dataObj.studentGroup === 'null') {
      delete dataObj.studentGroup;
    }
    if (!dataObj.classId || dataObj.classId === '' || dataObj.classId === 'undefined' || dataObj.classId === 'null') {
      delete dataObj.classId;
    }

    if (dataObj.name || dataObj.fullName || dataObj.studentName) {
      const rawName = String(dataObj.studentName || dataObj.fullName || dataObj.name).trim();
      if (!dataObj.firstName) dataObj.firstName = rawName;
    }
    if (dataObj.firstName && (!dataObj.lastName || !dataObj.lastName.trim())) {
      const trimmed = String(dataObj.firstName).trim();
      const parts = trimmed.split(/\s+/);
      if (parts.length > 1) {
        dataObj.firstName = parts[0];
        dataObj.lastName = parts.slice(1).join(' ');
      }
    }

    if (!dataObj.firstName || !String(dataObj.firstName).trim()) {
      return NextResponse.json({ success: false, message: 'Student first name is required' }, { status: 400 });
    }

    const targetYear = extractYear(dataObj.admissionYear || dataObj.admissionDate);

    if (!dataObj.admissionNo || String(dataObj.admissionNo).trim() === '') {
      const admRes = await generateAdmissionNumber(targetYear);
      dataObj.admissionNo = admRes.admissionNumber;
    } else {
      const existingAdm = await Student.findOne({ admissionNo: String(dataObj.admissionNo).trim() });
      if (existingAdm) {
        const admRes = await generateAdmissionNumber(targetYear);
        dataObj.admissionNo = admRes.admissionNumber;
      }
    }

    if (!dataObj.rollNo || String(dataObj.rollNo).trim() === '') {
      const rollRes = await generateRollNumber(targetYear);
      dataObj.rollNo = rollRes.rollNumber;
    } else {
      const rollStr = String(dataObj.rollNo).trim();
      const existingRoll = await Student.findOne({
        rollNo: { $regex: '^' + rollStr + '$', $options: 'i' }
      });
      if (existingRoll) {
        return NextResponse.json({
          success: false,
          message: `Roll Number (${rollStr}) is already assigned in system.`
        }, { status: 400 });
      }
    }

    const fName = String(dataObj.firstName).trim();
    const lName = String(dataObj.lastName || '').trim();
    const calculatedFullName = [fName, lName].filter(Boolean).join(' ').trim();
    const finalStudentName = String(dataObj.studentName || dataObj.fullName || dataObj.name || calculatedFullName).trim();

    // Canonical photo handling: store ONLY in photo field to prevent database bloat
    const canonicalPhoto = dataObj.photo || dataObj.studentPhoto || '';
    delete dataObj.studentPhoto;
    dataObj.photo = canonicalPhoto;

    // Construct student object with exact priority sequence:
    // 1. Student Core Details -> 2. Father Details -> 3. Mother Details -> 4. Guardian Details -> 5. Address & Contact Details -> 6. Academic Details
    const orderedStudentData = {
      // 1. Student
      studentName: finalStudentName,
      name: finalStudentName,
      fullName: finalStudentName,
      firstName: fName,
      lastName: lName,
      gender: dataObj.gender || 'Male',
      dob: dataObj.dob || '2008-01-01',
      cnic: dataObj.cnic || '',
      bForm: dataObj.bForm || dataObj.cnic || '',
      bloodGroup: dataObj.bloodGroup || '',
      religion: dataObj.religion || '',
      caste: dataObj.caste || '',
      nationality: dataObj.nationality || 'Pakistani',
      photo: canonicalPhoto,
      medicalHistory: dataObj.medicalHistory || '',

      // 2. Father
      fatherName: dataObj.fatherName || dataObj.father?.name || '',
      fatherCnic: dataObj.fatherCnic || dataObj.father?.cnic || '',
      fatherPhone: dataObj.fatherPhone || dataObj.father?.phone || '',
      fatherOccupation: dataObj.fatherOccupation || dataObj.father?.occupation || '',
      father: {
        name: dataObj.fatherName || dataObj.father?.name || '',
        phone: dataObj.fatherPhone || dataObj.father?.phone || '',
        cnic: dataObj.fatherCnic || dataObj.father?.cnic || '',
        occupation: dataObj.fatherOccupation || dataObj.father?.occupation || ''
      },

      // 3. Mother
      motherName: dataObj.motherName || dataObj.mother?.name || '',
      motherCnic: dataObj.motherCnic || '',
      motherPhone: dataObj.motherPhone || dataObj.mother?.phone || '',
      motherOccupation: dataObj.motherOccupation || dataObj.mother?.occupation || '',
      mother: {
        name: dataObj.motherName || dataObj.mother?.name || '',
        phone: dataObj.motherPhone || dataObj.mother?.phone || '',
        occupation: dataObj.motherOccupation || dataObj.mother?.occupation || ''
      },

      // 4. Guardian
      guardianName: dataObj.guardianName || dataObj.guardian?.name || '',
      guardianRelation: dataObj.guardianRelation || dataObj.guardian?.relation || '',
      guardianPhone: dataObj.guardianPhone || dataObj.guardian?.phone || '',
      guardianCnic: dataObj.guardianCnic || dataObj.guardian?.cnic || '',
      guardianOccupation: dataObj.guardianOccupation || dataObj.guardian?.occupation || '',
      guardianEmail: dataObj.guardianEmail || dataObj.guardian?.email || '',
      guardianAddress: dataObj.guardianAddress || dataObj.guardian?.address || '',
      guardian: {
        name: dataObj.guardianName || dataObj.guardian?.name || '',
        relation: dataObj.guardianRelation || dataObj.guardian?.relation || '',
        phone: dataObj.guardianPhone || dataObj.guardian?.phone || '',
        cnic: dataObj.guardianCnic || dataObj.guardian?.cnic || '',
        occupation: dataObj.guardianOccupation || dataObj.guardian?.occupation || '',
        address: dataObj.guardianAddress || dataObj.guardian?.address || '',
        email: dataObj.guardianEmail || dataObj.guardian?.email || ''
      },

      // 5. Address & Contact
      address: dataObj.address || dataObj.residentialAddress || dataObj.currentAddress || '',
      currentAddress: dataObj.currentAddress || dataObj.residentialAddress || dataObj.address || '',
      permanentAddress: dataObj.permanentAddress || dataObj.address || '',
      city: dataObj.city || '',
      phone: dataObj.phone || '',
      whatsapp: dataObj.whatsapp || '',
      email: dataObj.email || '',
      emergencyContact: typeof dataObj.emergencyContact === 'string' ? dataObj.emergencyContact : (dataObj.emergencyContact?.phone || dataObj.emergencyContactPhone || ''),
      emergencyContactName: dataObj.emergencyContactName || (typeof dataObj.emergencyContact === 'object' ? dataObj.emergencyContact?.name : ''),
      emergencyContactRelation: dataObj.emergencyContactRelation || (typeof dataObj.emergencyContact === 'object' ? dataObj.emergencyContact?.relationship : ''),
      emergencyContactPhone: dataObj.emergencyContactPhone || (typeof dataObj.emergencyContact === 'object' ? dataObj.emergencyContact?.phone : ''),

      // 6. Academic
      admissionNo: String(dataObj.admissionNo).trim(),
      rollNo: String(dataObj.rollNo).trim(),
      academicYear: dataObj.academicYear || `${targetYear}`,
      sessionName: dataObj.sessionName || (() => {
        const yMatch = String(dataObj.academicYear || '').match(/((?:19|20)\d{2})\s*[-–—\/]+\s*(\d{2,4})/);
        if (yMatch) {
          const ey = yMatch[2].length === 2 ? Math.floor(Number(yMatch[1]) / 100) * 100 + Number(yMatch[2]) : Number(yMatch[2]);
          return `${yMatch[1]} - ${ey}`;
        }
        const syMatch = String(dataObj.sessionStartDate || '').match(/(?:19|20)\d{2}/);
        const eyMatch = String(dataObj.sessionEndDate || '').match(/(?:19|20)\d{2}/);
        if (syMatch && eyMatch && Number(eyMatch[0]) > Number(syMatch[0])) return `${syMatch[0]} - ${eyMatch[0]}`;
        const yrNum = Number(String(dataObj.academicYear || '').match(/(?:19|20)\d{2}/)?.[0] || targetYear);
        const durY = String(dataObj.programDuration || '').match(/^(\d+)\s*Year/i);
        const span = durY ? Math.max(1, parseInt(durY[1], 10)) : 1;
        return `${yrNum} - ${yrNum + span}`;
      })(),
      className: dataObj.className || 'FSC OTT',
      section: dataObj.section !== undefined ? String(dataObj.section).trim() : 'A',
      admissionDate: dataObj.admissionDate || '',
      joiningDate: dataObj.joiningDate || '',
      type: dataObj.type || dataObj.admissionType || 'Regular',
      status: dataObj.status || 'Active',
      cardTemplate: dataObj.cardTemplate || 'classic-navy',
      cardLayout: dataObj.cardLayout || 'horizontal',
      themeStyle: dataObj.themeStyle || 'classic-navy',

      // Any remaining fields
      ...dataObj
    };

    const student = await Student.create(orderedStudentData);
    const studentObj = student.toObject ? student.toObject() : { ...student._doc };
    studentObj.studentPhoto = studentObj.photo || '';

    return NextResponse.json({
      success: true,
      data: studentObj,
      message: 'Student created successfully'
    }, { status: 201 });
  } catch (error) {
    console.error('API /student POST error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Error creating student' }, { status: 500 });
  }
}
