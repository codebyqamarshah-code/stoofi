'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { ChevronRight, FileSpreadsheet, FileText, Download, Printer, Upload, CheckCircle, Search, Filter, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { sortClassesAcademic, extractYearNumber } from '@/lib/academicUtils';
import api from '@/services/api';
import { exportToCSV, exportToExcel, exportToPDF, printData } from '@/lib/exportUtils';
import { formatDateDMY } from '@/lib/utils';
import StudentImportModal from '@/components/StudentImportModal';

const ACADEMIC_YEARS = [
  { label: 'All Academic Years', value: '' },
  { label: '2027', value: '2027' },
  { label: '2026', value: '2026' },
  { label: '2025', value: '2025' },
  { label: '2024', value: '2024' },
  { label: '2023', value: '2023' },
];

const FALLBACK_CLASSES = [
  { _id: 'c-bs-psych', name: 'BS Psychology' },
  { _id: 'c-bs-rit', name: 'BS RIT' },
  { _id: 'c-dpt', name: 'DPT' },
  { _id: 'c-fsc-dental', name: 'FSC Dental' },
  { _id: 'c-fsc-nursing', name: 'FSC NURSING' },
  { _id: 'c-fsc-ott', name: 'FSC OTT' },
];

const FALLBACK_SECTIONS = [
  { _id: 's-a', name: 'A' },
  { _id: 's-b', name: 'B' },
  { _id: 's-c', name: 'C' },
  { _id: 's-d', name: 'D' },
  { _id: 's-e', name: 'E' },
];

export default function StudentExportPage() {
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  useEffect(() => {
    const fetchDynamicClasses = async () => {
      try {
        const res = await api.get('/class');
        if (res && res.success) {
          setClasses(sortClassesAcademic(res.data));
        }
      } catch (err) {
        console.error('Failed to load classes', err);
      }
    };
    fetchDynamicClasses();
  }, []);

  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters (default to All Academic Years so all students load & filter predictably)
  const [academicYear, setAcademicYear] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Import modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Column export options
  const [includeParents, setIncludeParents] = useState(true);
  const [includeContact, setIncludeContact] = useState(true);
  const [includeAddress, setIncludeAddress] = useState(true);

  const fetchStudents = async () => {
    try {
      setLoading(true);
      const [firstStuRes, classRes, secRes] = await Promise.all([
        api.get('/student', { params: { view: 'compact', limit: 1000, page: 1 } }).catch(() => null),
        api.get('/class').catch(() => null),
        api.get('/section').catch(() => null),
      ]);

      const extractList = (res) => {
        if (Array.isArray(res?.data)) return res.data;
        if (Array.isArray(res?.students)) return res.students;
        if (Array.isArray(res)) return res;
        return [];
      };

      let list = extractList(firstStuRes);
      const totalPages = firstStuRes?.pagination?.totalPages || 1;
      if (totalPages > 1) {
        const extraReqs = [];
        for (let p = 2; p <= totalPages; p++) {
          extraReqs.push(
            api.get('/student', { params: { view: 'compact', limit: 1000, page: p } }).catch(() => null)
          );
        }
        const extraResults = await Promise.all(extraReqs);
        extraResults.forEach((r) => {
          list = list.concat(extractList(r));
        });
      }

      setStudents(list);

      // Merge DB classes + classes found on loaded students so filters never miss a student's class
      const classMap = new Map();
      const apiClasses = classRes?.success && Array.isArray(classRes.data) && classRes.data.length > 0
        ? classRes.data
        : FALLBACK_CLASSES;
      apiClasses.forEach(c => {
        const nm = String(c?.name || c || '').trim();
        if (nm) classMap.set(nm.toLowerCase(), { _id: c?._id || nm, name: nm });
      });
      list.forEach(s => {
        const nm = String(s?.className || '').trim();
        if (nm && !classMap.has(nm.toLowerCase())) {
          classMap.set(nm.toLowerCase(), { _id: `stu-${nm}`, name: nm });
        }
      });
      setClasses(sortClassesAcademic(Array.from(classMap.values())));

      // Merge DB sections + sections found on loaded students (normalized without "Section " prefix)
      const secMap = new Map();
      const apiSecs = secRes?.success && Array.isArray(secRes.data) && secRes.data.length > 0
        ? secRes.data
        : FALLBACK_SECTIONS;
      apiSecs.forEach(s => {
        const nm = String(s?.name || s || '').replace(/^Section\s+/i, '').trim();
        if (nm) secMap.set(nm.toLowerCase(), { _id: s?._id || nm, name: nm });
      });
      list.forEach(s => {
        const nm = String(s?.section || '').replace(/^Section\s+/i, '').trim();
        if (nm && !secMap.has(nm.toLowerCase())) {
          secMap.set(nm.toLowerCase(), { _id: `sec-${nm}`, name: nm });
        }
      });
      setSections(Array.from(secMap.values()));
    } catch (err) {
      console.error(err);
      setStudents([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  // Filtered dataset
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const targetYear = academicYear ? String(academicYear).trim() : '';
    const normClassFilter = classFilter ? String(classFilter).replace(/^Class\s+/i, '').trim().toLowerCase() : '';
    const normSecFilter = sectionFilter ? String(sectionFilter).replace(/^Section\s+/i, '').trim().toLowerCase() : '';
    const normGenderFilter = genderFilter ? String(genderFilter).trim().toLowerCase() : '';

    return students.filter(s => {
      if (normClassFilter) {
        const stuClass = String(s.className || '').replace(/^Class\s+/i, '').trim().toLowerCase();
        if (stuClass !== normClassFilter && !stuClass.includes(normClassFilter)) return false;
      }
      if (normSecFilter) {
        const stuSec = String(s.section || '').replace(/^Section\s+/i, '').trim().toLowerCase();
        if (stuSec !== normSecFilter) return false;
      }
      if (normGenderFilter) {
        if (String(s.gender || '').trim().toLowerCase() !== normGenderFilter) return false;
      }
      if (targetYear) {
        const stuYear =
          extractYearNumber(s.academicYear) ||
          extractYearNumber(s.sessionName) ||
          extractYearNumber(s.admissionNo, { allowAdmPrefix: true });
        if (String(stuYear || '') !== targetYear && !String(s.academicYear || '').includes(targetYear) && !String(s.sessionName || '').includes(targetYear)) {
          return false;
        }
      }
      if (q) {
        const fullName = `${s.firstName || ''} ${s.lastName || ''}`.trim().toLowerCase();
        const studentName = String(s.studentName || s.fullName || '').toLowerCase();
        const matchAdm = String(s.admissionNo || '').toLowerCase().includes(q);
        const matchRoll = String(s.rollNo || '').toLowerCase().includes(q);
        const matchCode = String(s.studentCode || '').toLowerCase().includes(q);
        const matchFather = String(s.fatherName || '').toLowerCase().includes(q);
        const matchClass = String(s.className || '').toLowerCase().includes(q);
        const matchPhone = String(s.phone || '').toLowerCase().includes(q);
        if (!fullName.includes(q) && !studentName.includes(q) && !matchAdm && !matchRoll && !matchCode && !matchFather && !matchClass && !matchPhone) {
          return false;
        }
      }
      return true;
    });
  }, [students, classFilter, sectionFilter, genderFilter, academicYear, searchQuery]);

  // Prepared data for exports
  const formattedExportData = useMemo(() => {
    return filteredStudents.map((s, idx) => {
      const row = {
        '#': idx + 1,
        'Roll No': s.rollNo || '-',
        'Admission No': s.admissionNo || '-',
        'Student Name': `${s.firstName || ''} ${s.lastName || ''}`.trim(),
        'Class': s.className || '-',
        'Section': s.section || '-',
        'Gender': s.gender || '-',
        'Date of Birth': formatDateDMY(s.dob),
        'Joining Date': formatDateDMY(s.joiningDate || s.admissionDate),
      };

      if (includeParents) {
        row['Father Name'] = s.fatherName || '-';
        row['Guardian Name'] = s.guardianName || s.fatherName || '-';
      }

      if (includeContact) {
        row['Student Phone'] = s.phone || '-';
        row['Father Phone'] = s.fatherPhone || '-';
        row['Emergency Contact'] = s.emergencyContact || '-';
      }

      if (includeAddress) {
        row['Current Address'] = s.currentAddress || s.address || '-';
      }

      row['Academic Session'] = s.academicYear || '2026';
      return row;
    });
  }, [filteredStudents, includeParents, includeContact, includeAddress]);

  const handleExportExcel = () => {
    exportToExcel(formattedExportData, 'PakRoyal_Students_Official_Export', 'Students');
  };

  const handleExportCSV = () => {
    exportToCSV(formattedExportData, 'PakRoyal_Students_Official_Export');
  };

  const handleExportPDF = () => {
    exportToPDF(formattedExportData, 'PakRoyal_Students_Report', 'OFFICIAL STUDENT DIRECTORY REPORT');
  };

  const handlePrint = () => {
    printData('OFFICIAL STUDENT DIRECTORY REPORT', formattedExportData);
  };

  const handleResetFilters = () => {
    setClassFilter('');
    setSectionFilter('');
    setGenderFilter('');
    setSearchQuery('');
    setAcademicYear('');
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 tracking-tight">Student Export & Import Center</h1>
          <p className="text-xs text-zinc-400 mt-1">Export filtered student directories or bulk import new students via Excel & CSV</p>
        </div>
        <div className="flex items-center text-sm text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-950 transition-colors">Dashboard</Link>
          <ChevronRight className="h-4 w-4 mx-1 text-zinc-600" />
          <Link href="/dashboard/students" className="hover:text-zinc-950 transition-colors">Student Info</Link>
          <ChevronRight className="h-4 w-4 mx-1 text-zinc-600" />
          <span className="text-zinc-950 font-medium">Export & Import</span>
        </div>
      </div>

      {/* Top Action Bar: Quick Import & Template */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Import Banner */}
        <div className="p-4 sm:p-5 rounded-xl bg-white border border-zinc-200 shadow-xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-10 w-10 rounded-lg bg-white border border-zinc-200 shadow-xs flex items-center justify-center text-zinc-950 shrink-0">
              <Upload className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-950">Import Students from Excel</h3>
              <p className="text-xs text-zinc-400">Bulk upload student records with auto column matching</p>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="bg-zinc-950 hover:bg-zinc-800 text-white font-bold py-2 rounded-lg shadow-xs text-xs shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <Upload className="h-3.5 w-3.5" /> IMPORT NOW
          </Button>
        </div>

        {/* Total Summary */}
        <div className="p-4 sm:p-5 rounded-xl bg-white border border-zinc-200 shadow-xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-10 w-10 rounded-lg bg-white border border-zinc-200 shadow-xs flex items-center justify-center text-zinc-950 shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-950">Matching Students</h3>
              <p className="text-xs text-zinc-400">
                {loading ? 'Counting...' : `Ready to export ${filteredStudents.length} of ${students.length} total students`}
              </p>
            </div>
          </div>
          <div className="text-xl font-extrabold text-zinc-950 bg-white border border-zinc-200 shadow-xs px-3 py-1.5 rounded-lg shrink-0">
            {filteredStudents.length}
          </div>
        </div>
      </div>

      {/* Filter Section */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-zinc-100 bg-zinc-50/50 flex items-center justify-between">
          <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
            <Filter className="h-4 w-4 text-zinc-400" /> Filter Criteria
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="text-xs text-zinc-400 hover:text-zinc-950 cursor-pointer flex items-center gap-1"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
          </Button>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Academic Year</Label>
            <SearchableSelect
              name="academicYear"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="All Academic Years"
              options={ACADEMIC_YEARS}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Class</Label>
            <SearchableSelect
              name="classFilter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              placeholder="All Classes"
              options={[{ label: 'All Classes', value: '' }, ...classes.map(c => ({ label: c.name, value: c.name }))]}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Section</Label>
            <SearchableSelect
              name="sectionFilter"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              placeholder="All Sections"
              options={[{ label: 'All Sections', value: '' }, ...sections.map(s => ({ label: s.name, value: s.name }))]}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Gender</Label>
            <select
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm text-zinc-950 focus:outline-none focus:ring-1 focus:ring-zinc-600"
            >
              <option value="">All Genders</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-800 uppercase tracking-wider">Search by Keyword</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
              <Input
                name="student-export-keyword"
                autoComplete="off"
                placeholder="Name / Roll / Adm No"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 bg-white border-zinc-300 text-zinc-950 text-xs font-medium"
              />
            </div>
          </div>
        </div>

        {/* Column Inclusion Checkboxes */}
        <div className="px-4 py-3 border-t border-zinc-100 bg-white flex flex-wrap items-center gap-6 text-xs text-zinc-950">
          <span className="font-semibold text-zinc-700 uppercase font-bold">Include in Export:</span>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeParents}
              onChange={(e) => setIncludeParents(e.target.checked)}
              className="rounded border-zinc-200 bg-zinc-900 text-white cursor-pointer"
            />
            <span>Parent / Guardian Name</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeContact}
              onChange={(e) => setIncludeContact(e.target.checked)}
              className="rounded border-zinc-200 bg-zinc-900 text-white cursor-pointer"
            />
            <span>Phone Numbers</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAddress}
              onChange={(e) => setIncludeAddress(e.target.checked)}
              className="rounded border-zinc-200 bg-zinc-900 text-white cursor-pointer"
            />
            <span>Residential Address</span>
          </label>
        </div>
      </div>

      {/* Export Actions Panel */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-xs p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <h2 className="text-base font-bold text-zinc-950 tracking-tight">Export Selected Student Records</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Export {filteredStudents.length} student records in professional industry-standard formats.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={handleExportExcel}
              className="bg-black hover:bg-zinc-800 text-white font-bold text-xs px-5 py-2.5 flex items-center gap-2 cursor-pointer transition-all shadow-xs"
            >
              <FileSpreadsheet className="h-4 w-4 text-zinc-950" />
              EXPORT TO EXCEL (.XLSX)
            </Button>

            <Button
              type="button"
              onClick={handleExportCSV}
              className="bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 font-bold text-xs px-5 py-2.5 flex items-center gap-2 cursor-pointer transition-all shadow-xs"
            >
              <Download className="h-4 w-4 text-zinc-900" />
              EXPORT TO CSV (.CSV)
            </Button>

            <Button
              type="button"
              onClick={handleExportPDF}
              className="bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 font-bold text-xs px-5 py-2.5 flex items-center gap-2 cursor-pointer transition-all shadow-xs"
            >
              <FileText className="h-4 w-4 text-zinc-900" />
              EXPORT TO PDF (.PDF)
            </Button>

            <Button
              type="button"
              onClick={handlePrint}
              className="bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 font-bold text-xs px-5 py-2.5 flex items-center gap-2 cursor-pointer transition-all shadow-xs"
            >
              <Printer className="h-4 w-4 text-zinc-900" />
              PRINT OFFICIAL RECORDS
            </Button>
          </div>
        </div>
      </div>

      {/* Live Preview Table */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
        <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
            Export Preview ({filteredStudents.length} Students)
          </h3>
          <span className="text-xs text-zinc-500">
            Showing first {Math.min(10, filteredStudents.length)} records
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-100/80 text-zinc-700 uppercase font-bold border-b border-zinc-200">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Roll No / Adm No</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Class (Sec)</th>
                <th className="px-4 py-3">Gender</th>
                <th className="px-4 py-3">Father Name</th>
                <th className="px-4 py-3">Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan="7" className="px-4 py-8 text-center text-zinc-500">Loading student directory...</td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-4 py-8 text-center text-zinc-500">No students match the current filter criteria.</td>
                </tr>
              ) : (
                filteredStudents.slice(0, 10).map((stu, idx) => (
                  <tr key={stu._id || idx} className="hover:bg-zinc-100/70 transition-colors border-b border-zinc-100">
                    <td className="px-4 py-2.5 font-bold text-zinc-500">{idx + 1}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-zinc-900 font-mono">{stu.rollNo || '-'}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">Adm: {stu.admissionNo || '-'}</div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-zinc-900">{stu.firstName} {stu.lastName}</td>
                    <td className="px-4 py-2.5 text-zinc-800">{stu.className || '-'} ({stu.section || '-'})</td>
                    <td className="px-4 py-2.5 text-zinc-800">{stu.gender || '-'}</td>
                    <td className="px-4 py-2.5 text-zinc-800">{stu.fatherName || '-'}</td>
                    <td className="px-4 py-2.5 text-zinc-800">{stu.phone || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Import Modal Component */}
      <StudentImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={async (updatedList) => {
          if (Array.isArray(updatedList) && updatedList.length > 0) {
            setStudents(prev => [...updatedList, ...prev]);
          }
          await fetchStudents();
        }}
        availableClasses={classes}
      />
    </div>
  );
}
