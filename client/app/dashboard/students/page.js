'use client';

import TableExportToolbar from '@/components/ui/TableExportToolbar';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronRight, Search, Download, Printer, FileText, Plus, Edit, Trash2, X, Save, Upload, RotateCcw, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import Link from 'next/link';
import { sortClassesAcademic } from '@/lib/academicUtils';
import { formatDateDMY, getPhotoUrl } from '@/lib/utils';
import api from '@/services/api';
import { exportToCSV, exportToExcel, exportToPDF, printData } from '@/lib/exportUtils';
import StudentAvatar from '@/components/student/StudentAvatar';
import dynamic from 'next/dynamic';

const StudentImportModal = dynamic(() => import('@/components/StudentImportModal'), { ssr: false });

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

const ACADEMIC_YEARS = [
  { label: 'All Academic Years', value: '' },
  { label: '2026', value: '2026' },
  { label: '2025', value: '2025' },
  { label: '2024', value: '2024' },
  { label: '2023', value: '2023' },
  { label: '2027', value: '2027' },
];

export default function StudentListPage() {
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);

  const [quickSearch, setQuickSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [apiError, setApiError] = useState('');
  
  // Filters
  const [academicYear, setAcademicYear] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [nameFilter, setNameFilter] = useState('');
  const [rollFilter, setRollFilter] = useState('');

  const [appliedFilters, setAppliedFilters] = useState({
    academicYear: '', classFilter: '', sectionFilter: '', nameFilter: '', rollFilter: ''
  });

  const fetchReqId = useRef(0);

  useEffect(() => {
    const fetchDynamicClasses = async () => {
      try {
        const res = await api.get('/class');
        if (res && res.success) {
          setClasses(res.data);
        }
      } catch (err) {
        console.error('Failed to load classes', err);
      }
    };
    fetchDynamicClasses();
  }, []);

  // Edit modal state
  const [editModal, setEditModal] = useState(false);
  const [editStudent, setEditStudent] = useState(null);
  const [editLoading, setEditLoading] = useState(false);

  // Pagination state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);

  // Import modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Selection & Bulk Action state
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const isFirstSearchRender = useRef(true);

  const displayStudents = students;

  const isAllSelected = displayStudents.length > 0 && displayStudents.every(s => selectedStudentIds.includes(s._id));

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(displayStudents.map(s => s._id));
    }
  };

  const toggleSelectStudent = (id) => {
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (!selectedStudentIds.length) return;
    const count = selectedStudentIds.length;
    if (!window.confirm(`Are you sure you want to permanently delete ${count} selected student${count > 1 ? 's' : ''}? This action cannot be undone.`)) {
      return;
    }
    setBulkDeleting(true);
    try {
      await api.post('/student/bulk-delete', { ids: selectedStudentIds });
      setStudents(prev => prev.filter(s => !selectedStudentIds.includes(s._id)));
      setSelectedStudentIds([]);
      await fetchData();
    } catch (err) {
      console.error('Bulk delete error:', err);
      alert('Failed to delete selected students: ' + (err.response?.data?.message || err.message));
    } finally {
      setBulkDeleting(false);
    }
  };

  const fetchData = async (overrideFilters, targetPage, overrideSearch) => {
    const curId = ++fetchReqId.current;
    setLoading(true);
    setApiError('');
    const active = overrideFilters !== undefined ? overrideFilters : appliedFilters;
    const curPage = targetPage !== undefined ? targetPage : page;
    const activeSearch = overrideSearch !== undefined ? overrideSearch : debouncedSearch;
    try {
      const params = { page: curPage, limit };
      if (activeSearch && activeSearch.trim()) {
        params.search = activeSearch.trim();
      }
      if (active.academicYear && active.academicYear !== 'All' && active.academicYear !== 'All Years') {
        params.academicYear = active.academicYear;
      }
      if (active.classFilter && active.classFilter !== 'All Classes') params.className = active.classFilter;
      if (active.sectionFilter && active.sectionFilter !== 'All Sections') params.section = active.sectionFilter;
      if (active.nameFilter && active.nameFilter.trim()) params.name = active.nameFilter.trim();
      if (active.rollFilter && active.rollFilter.trim()) params.rollNo = active.rollFilter.trim();

      let stuError = null;
      let [stuRes, classRes, secRes] = await Promise.all([
        api.get('/student', { params }).catch(err => {
          console.error('Fetch students error:', err);
          stuError = err;
          return null;
        }),
        api.get('/class').catch(() => null),
        api.get('/section').catch(() => null)
      ]);

      // If a newer request was dispatched while this was in flight, ignore this response
      if (curId !== fetchReqId.current) return;

      // Retry once if transient network / cold-start error occurred
      if (!stuRes) {
        await new Promise(r => setTimeout(r, 600));
        if (curId !== fetchReqId.current) return;
        stuRes = await api.get('/student', { params }).catch(err => {
          stuError = err;
          return null;
        });
      }

      if (curId !== fetchReqId.current) return;

      if (stuRes) {
        let list = [];
        if (Array.isArray(stuRes?.data)) list = stuRes.data;
        else if (Array.isArray(stuRes?.students)) list = stuRes.students;
        else if (Array.isArray(stuRes)) list = stuRes;

        // Natural sequential sort by admissionNo (ADM260001, ADM260002, ADM260003...)
        list.sort((a, b) => {
          const admA = String(a.admissionNo || '').trim();
          const admB = String(b.admissionNo || '').trim();
          if (admA && admB) {
            return admA.localeCompare(admB, undefined, { numeric: true, sensitivity: 'base' });
          }
          if (admA) return -1;
          if (admB) return 1;
          return 0;
        });

        setStudents(list);
        if (stuRes?.pagination) {
          setTotalPages(stuRes.pagination.totalPages || 1);
          setTotalRecords(stuRes.pagination.total ?? list.length);
        } else {
          setTotalRecords(list.length);
          setTotalPages(Math.ceil(list.length / limit) || 1);
        }
      } else {
        setStudents([]);
        setTotalRecords(0);
        setTotalPages(1);
        setApiError(stuError?.response?.data?.message || stuError?.message || 'Failed to load student records. Please try again.');
      }

      if (classRes?.success && Array.isArray(classRes.data) && classRes.data.length > 0) {
        setClasses(sortClassesAcademic(classRes.data));
      } else {
        setClasses(FALLBACK_CLASSES);
      }
      if (secRes?.success && Array.isArray(secRes.data) && secRes.data.length > 0) {
        setSections(secRes.data);
      } else {
        setSections(FALLBACK_SECTIONS);
      }
    } catch (error) {
      if (curId === fetchReqId.current) {
        console.error('Student fetch error:', error);
        setApiError(error?.message || 'Unexpected error while fetching students.');
      }
    } finally {
      if (curId === fetchReqId.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchData();
  }, [page, limit, appliedFilters, debouncedSearch]);

  useEffect(() => {
    if (isFirstSearchRender.current) {
      isFirstSearchRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(quickSearch);
    }, 350);
    return () => clearTimeout(timer);
  }, [quickSearch]);

  const handleSearch = () => {
    setPage(1);
    setDebouncedSearch(quickSearch);
    const newFilters = { academicYear, classFilter, sectionFilter, nameFilter, rollFilter };
    setAppliedFilters(newFilters);
  };

  const handleReset = () => {
    setAcademicYear('');
    setClassFilter('');
    setSectionFilter('');
    setNameFilter('');
    setRollFilter('');
    setQuickSearch('');
    setDebouncedSearch('');
    setPage(1);
    setAppliedFilters({ academicYear: '', classFilter: '', sectionFilter: '', nameFilter: '', rollFilter: '' });
  };

  const handleDelete = async (id) => {
    if(confirm('Are you sure you want to delete this student?')) {
      try {
        await api.delete(`/student/${id}`);
        setStudents(prev => prev.filter(s => s._id !== id));
        setSelectedStudentIds(prev => prev.filter(item => item !== id));
      } catch (error) {
        console.error('API delete error:', error.message);
        alert('Failed to delete student.');
      }
    }
  };

  const openEdit = (student) => {
    setEditStudent({ ...student });
    setEditModal(true);
  };

  const closeEdit = () => {
    setEditModal(false);
    setEditStudent(null);
  };

  const handleEditChange = (e) => {
    const { name, value } = e.target;
    setEditStudent(prev => ({ ...prev, [name]: value }));
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editStudent.firstName) {
      alert('First Name is required');
      return;
    }
    setEditLoading(true);
    
    try {
      await api.put(`/student/${editStudent._id}`, editStudent);
      setStudents(prev => prev.map(s => s._id === editStudent._id ? { ...s, ...editStudent } : s));
      closeEdit();
    } catch (error) {
      console.error('API update error:', error.message);
      alert('Failed to update student.');
    } finally {
      setEditLoading(false);
    }
  };

  const exportData = displayStudents.map(s => ({
    'Roll No': s.rollNo || '-',
    'Admission No': s.admissionNo || '-',
    Name: `${s.firstName} ${s.lastName || ''}`.trim(),
    'Father Name': s.fatherName || '-',
    'Date of Birth': formatDateDMY(s.dob),
    'Class(Section)': `${s.className || ''} (${s.section || ''})`,
    Gender: s.gender || '-',
    Phone: s.phone || '-'
  }));

  return (
    <div className="space-y-6">


      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-bold text-zinc-950">Manage Student</h1>
        <div className="flex items-center text-sm text-zinc-500">
          <Link href="/dashboard" className="hover:text-zinc-900 transition-colors">Dashboard</Link>
          <ChevronRight className="h-4 w-4 mx-1" />
          <Link href="/dashboard/students" className="hover:text-zinc-900 transition-colors">Student Info</Link>
          <ChevronRight className="h-4 w-4 mx-1" />
          <span className="font-semibold text-zinc-900">Student List</span>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/50">
          <h2 className="text-base font-bold text-zinc-900">Select Criteria</h2>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button 
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="flex-1 sm:flex-initial justify-center whitespace-nowrap bg-zinc-100 hover:bg-zinc-200 text-zinc-900 border border-zinc-300 font-bold flex items-center gap-1.5 cursor-pointer text-xs h-9 px-3 shadow-xs"
            >
              <Upload className="h-4 w-4 text-zinc-900 shrink-0" /> IMPORT STUDENTS
            </Button>
            <Link href="/dashboard/students/add" className="flex-1 sm:flex-initial">
              <Button 
                type="button"
                className="w-full justify-center whitespace-nowrap bg-black hover:bg-zinc-800 text-white font-bold flex items-center gap-1.5 cursor-pointer text-xs h-9 px-3.5 shadow-sm"
              >
                <Plus className="h-4 w-4 text-white shrink-0" /> ADD STUDENT
              </Button>
            </Link>
          </div>
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Academic Year <span className="text-rose-500">*</span></Label>
            <SearchableSelect 
              name="academicYear" 
              value={academicYear} 
              onChange={(e) => {
                const val = e.target.value;
                setAcademicYear(val);
                setPage(1);
                setAppliedFilters(prev => ({ ...prev, academicYear: val }));
              }} 
              placeholder="Select Year"
              options={ACADEMIC_YEARS} 
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Class</Label>
            <SearchableSelect 
              name="classFilter" 
              value={classFilter} 
              onChange={(e) => {
                const val = e.target.value;
                setClassFilter(val);
                setPage(1);
                setAppliedFilters(prev => ({ ...prev, classFilter: val }));
              }} 
              placeholder="Select Class"
              options={[{ label: 'All Classes', value: '' }, ...classes.map(c => ({ label: c.name, value: c.name }))]} 
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Section</Label>
            <SearchableSelect 
              name="sectionFilter" 
              value={sectionFilter} 
              onChange={(e) => {
                const val = e.target.value;
                setSectionFilter(val);
                setPage(1);
                setAppliedFilters(prev => ({ ...prev, sectionFilter: val }));
              }} 
              placeholder="Select Section"
              options={[{ label: 'All Sections', value: '' }, ...sections.map(s => ({ label: s.name, value: s.name }))]} 
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Search by Name</Label>
            <Input 
              placeholder="Name" 
              value={nameFilter}
              onChange={(e) => setNameFilter(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
              className="bg-white border-zinc-200 text-zinc-900 rounded-xl" 
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-zinc-700 uppercase">Search by Roll/Admission</Label>
            <Input 
              placeholder="Roll or Admission No" 
              value={rollFilter}
              onChange={(e) => setRollFilter(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
              className="bg-white border-zinc-200 text-zinc-900 rounded-xl" 
            />
          </div>
          <div className="flex items-end justify-end gap-2 flex-wrap">
            <Button 
              type="button"
              variant="outline"
              onClick={handleReset}
              className="border-zinc-200 bg-white text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer text-xs flex items-center gap-1.5 rounded-xl font-bold"
            >
              <RotateCcw className="h-3.5 w-3.5" /> RESET
            </Button>
            <Button 
              type="button"
              onClick={handleSearch} 
              disabled={loading}
              className="bg-zinc-950 hover:bg-zinc-800 text-white font-bold flex items-center gap-2 cursor-pointer text-xs rounded-xl"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {loading ? 'SEARCHING...' : 'SEARCH'}
            </Button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs h-full flex flex-col">
        <div className="p-4 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/50">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-zinc-900">Student List</h2>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-zinc-100 text-zinc-700 border border-zinc-200">
              {totalRecords} {totalRecords === 1 ? 'Record' : 'Records'}
            </span>
          </div>
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <Input 
                placeholder="QUICK SEARCH (Name, ID, Email, Phone)" 
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                className="pl-9 pr-8 w-full sm:w-[250px] bg-white border-zinc-200 text-zinc-900 text-xs font-semibold rounded-xl"
              />
              {quickSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickSearch('');
                    setDebouncedSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  title="Clear Search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            
            <div className="flex justify-end max-w-full overflow-x-auto">
              <TableExportToolbar data={exportData} filename="PakRoyal_Students" title="Student Directory Report" />
            </div>
          </div>
        </div>

        {apiError && (
          <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-xs font-bold text-rose-700 flex items-center justify-between">
            <span>{apiError}</span>
            <button type="button" onClick={() => fetchData()} className="underline cursor-pointer">Retry</button>
          </div>
        )}
        
        {/* Bulk Action Bar */}
        {selectedStudentIds.length > 0 && (
          <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-4 flex-wrap">
            <span className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
              <span className="h-5 w-5 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center font-black">{selectedStudentIds.length}</span>
              {selectedStudentIds.length === 1 ? 'Student Selected' : 'Students Selected'}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedStudentIds([])}
                className="text-xs text-zinc-500 hover:text-zinc-900 h-8 px-3 cursor-pointer"
              >
                Clear Selection
              </Button>
              <Button
                type="button"
                onClick={handleBulkDelete}
                disabled={bulkDeleting}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs h-8 px-4 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {bulkDeleting ? 'Deleting...' : `Delete Selected (${selectedStudentIds.length})`}
              </Button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-zinc-600 uppercase bg-zinc-100/70 border-b border-zinc-200 font-bold">
              <tr>
                <th className="px-3 py-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 cursor-pointer"
                    title={isAllSelected ? 'Deselect All' : 'Select All'}
                  />
                </th>
                <th className="px-4 py-3.5">Roll No / Adm No</th>
                <th className="px-4 py-3.5">Name</th>
                <th className="px-4 py-3.5">Father Name</th>
                <th className="px-4 py-3.5">Date Of Birth</th>
                <th className="px-4 py-3.5">Class(Section)</th>
                <th className="px-4 py-3.5">Gender</th>
                <th className="px-4 py-3.5">Type</th>
                <th className="px-4 py-3.5">Phone</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-medium">
              {loading ? (
                <tr>
                  <td colSpan="10" className="px-4 py-8 text-center text-zinc-500">
                    <div className="flex items-center justify-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-zinc-600" />
                      <span>Loading students...</span>
                    </div>
                  </td>
                </tr>
              ) : displayStudents.length === 0 ? (
                <tr>
                  <td colSpan="10" className="px-4 py-8 text-center text-zinc-500">
                    No Data Available In Table
                  </td>
                </tr>
              ) : (
                displayStudents.map((student) => {
                  const isSelected = selectedStudentIds.includes(student._id);
                  return (
                    <tr key={student._id} className={`hover:bg-zinc-50/80 transition-colors ${isSelected ? 'bg-zinc-100/80 border-l-2 border-l-zinc-900' : ''}`}>
                      <td className="px-3 py-3.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectStudent(student._id)}
                          className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-zinc-900 font-mono leading-tight">{student.rollNo || '-'}</div>
                        <div className="text-[11px] font-medium text-zinc-500 font-mono mt-0.5">Adm: {student.admissionNo || '-'}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <Link href={`/dashboard/students/${student._id}`} className="flex items-center gap-3 group">
                          <StudentAvatar
                            photo={getPhotoUrl(student)}
                            firstName={student.firstName}
                            lastName={student.lastName}
                            size="md"
                          />
                          <span className="font-bold text-zinc-900 group-hover:text-emerald-700 cursor-pointer">{student.firstName} {student.lastName}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-zinc-700">{student.fatherName || '-'}</td>
                      <td className="px-4 py-3.5 text-zinc-700">{formatDateDMY(student.dob)}</td>
                      <td className="px-4 py-3.5 text-zinc-800 font-semibold">{student.className}({student.section})</td>
                      <td className="px-4 py-3.5 text-zinc-700">{student.gender || '-'}</td>
                      <td className="px-4 py-3.5 text-zinc-700">{student.type || 'Regular'}</td>
                      <td className="px-4 py-3.5 text-zinc-700">{student.phone || '-'}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/dashboard/students/${student._id}`}>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 cursor-pointer rounded-lg" title="View Profile">
                              <FileText className="h-4 w-4" />
                            </Button>
                          </Link>
                          <Link href={`/dashboard/students/${student._id}/edit`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-zinc-500 hover:text-emerald-600 hover:bg-zinc-100 cursor-pointer rounded-lg"
                              title="Edit Full Profile"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </Link>
                          <Button
                            onClick={() => handleDelete(student._id)}
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-zinc-500 hover:text-rose-600 hover:bg-zinc-100 cursor-pointer rounded-lg"
                            title="Delete Student"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          <Button
                            onClick={() => {
                              const row = {
                                'Roll No': student.rollNo || '—',
                                'Admission No': student.admissionNo || '—',
                                'Full Name': `${student.firstName || ''} ${student.lastName || ''}`.trim(),
                                'Father Name': student.fatherName || '—',
                                'Mother Name': student.motherName || '—',
                                'Date of Birth': formatDateDMY(student.dob),
                                'Class': student.className || '—',
                                'Section': student.section || '—',
                                'Gender': student.gender || '—',
                                'Type': student.type || 'Regular',
                                'Phone': student.phone || '—',
                                'Email': student.email || '—',
                                'Address': student.currentAddress || student.address || '—',
                                'Blood Group': student.bloodGroup || '—',
                                'Religion': student.religion || '—',
                                'Father Phone': student.fatherPhone || '—',
                                'Emergency Contact': student.emergencyContact || '—',
                                'Joining Date': formatDateDMY(student.joiningDate || student.admissionDate),
                                'CNIC / B-Form': student.cnic || student.bForm || '—',
                              };
                              exportToExcel([row], `Student_${student.firstName}_${student.admissionNo || 'export'}`, 'Student Profile');
                            }}
                            variant="ghost" size="icon" className="h-8 w-8 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200 cursor-pointer" title="Export to Excel"
                          >
                            <Download className="h-4 w-4" />
                          </Button>

                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-zinc-200 flex items-center justify-between text-xs text-zinc-600 font-medium">
          <div>Showing {totalRecords === 0 ? 0 : (page - 1) * limit + 1} to {Math.min(page * limit, totalRecords)} of {totalRecords} entries</div>
          <div className="flex items-center gap-1">
            <Button 
              variant="outline" 
              size="sm" 
              className="h-7 w-7 p-0 border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 cursor-pointer" 
              disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}
            >
              <ChevronRight className="h-4 w-4 rotate-180" />
            </Button>
            <div className="flex items-center justify-center h-7 px-2 border border-zinc-200 bg-zinc-50 rounded text-zinc-700 font-bold">
              {page} / {totalPages}
            </div>
            <Button 
              variant="outline" 
              size="sm" 
              className="h-7 w-7 p-0 border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 cursor-pointer" 
              disabled={page >= totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Bulk Student Import Modal */}
      <StudentImportModal 
        isOpen={isImportModalOpen} 
        onClose={() => setIsImportModalOpen(false)} 
        onSuccess={async () => {
          setPage(1);
          await fetchData();
        }}
        availableClasses={classes}
      />
    </div>
  );
}