import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Student } from '@/lib/models';
import { extractYear, generateAdmissionNumber, generateRollNumber } from '@/lib/admissionSequence.service';

export async function POST(req) {
  try {
    await connectDB();
    const body = await req.json();
    const { firstName, lastName, gender, dateOfBirth, contactNumber, email, className, section, academicYear } = body;

    if (!firstName) {
      return NextResponse.json({ success: false, message: 'First name is required' }, { status: 400 });
    }

    const targetYear = extractYear(academicYear || new Date());
    const [admRes, rollRes] = await Promise.all([
      generateAdmissionNumber(targetYear),
      generateRollNumber(targetYear)
    ]);

    const student = await Student.create({
      academicYear: academicYear || String(targetYear),
      className: className || 'FSC OTT',
      section: section || 'A',
      admissionNo: admRes.admissionNumber,
      rollNo: rollRes.rollNumber,
      firstName,
      lastName: lastName || '',
      studentName: `${firstName} ${lastName || ''}`.trim(),
      fullName: `${firstName} ${lastName || ''}`.trim(),
      name: `${firstName} ${lastName || ''}`.trim(),
      gender: gender || 'Male',
      dob: dateOfBirth ? new Date(dateOfBirth).toISOString().split('T')[0] : '2012-01-01',
      phone: contactNumber || '',
      email: email || '',
      currentAddress: email ? `Email: ${email}` : '',
      status: 'Active'
    });

    return NextResponse.json({ success: true, data: student }, { status: 201 });
  } catch (error) {
    console.error('API /dashboard/admission error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Error processing admission' }, { status: 500 });
  }
}
