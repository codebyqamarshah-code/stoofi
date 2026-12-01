'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ChevronRight, Search, LayoutGrid, List, Download,
  Phone, Mail, Users, Filter, X, Eye, Plus, UserCheck, Upload,
  Pencil, Trash2, Loader2, CheckCircle2, AlertCircle, AlertTriangle, RefreshCw, Camera
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api from '@/services/api';
import { formatDateDMY, getPhotoUrl } from '@/lib/utils';
import StaffAvatar from '@/components/staff/StaffAvatar';
import StaffImportModal from '@/components/StaffImportModal';
import {
  HR_ROLES,
  DEFAULT_DEPARTMENTS,
  DEFAULT_DESIGNATIONS,
  extractHrArray,
  findHrEntityMatch
} from '@/lib/hrUtils';

const toDateInput = (val) => {
  if (!val) return '';
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return '';
};

const compressPhotoFile = (file) =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 420;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width > height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(ev.target?.result || '');
      img.src = ev.target?.result || '';
    };
    reader.readAsDataURL(file);
  });

function StaffDirectoryContent() {
  const searchParams = useSearchParams();
  const initialRole = searchParams.get('role') || '';
  const [staff, setStaff] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('grid');
  const [filters, setFilters] = useState({ department: '', designation: '', role: initialRole, search: '' });
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Toast Feedback
  const [toast, setToast] = useState({ type: '', text: '' });
  const showToast = useCallback((text, isError = false) => {
    setToast({ type: isError ? 'error' : 'success', text });
    setTimeout(() => setToast({ type: '', text: '' }), isError ? 5000 : 3500);
  }, []);

  // Edit Staff Modal State
  const [editingMember, setEditingMember] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    staffNo: '',
    firstName: '',
    lastName: '',
    fatherName: '',
    role: 'Teacher',
    departmentId: '',
    department: '',
    departmentCode: '',
    designationId: '',
    designation: '',
    designationCode: '',
    mobile: '',
    emergencyMobile: '',
    email: '',
    cnic: '',
    gender: 'Male',
    dateOfBirth: '',
    dateOfJoining: '',
    basicSalary: '',
    allowances: '',
    deductions: '',
    qualifications: '',
    experience: '',
    currentAddress: '',
    status: 'Active',
    photo: ''
  });

  // Delete Confirmation Modal State
  const [confirmDeleteMember, setConfirmDeleteMember] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialRole) {
      setFilters(f => ({ ...f, role: initialRole }));
    }
  }, [initialRole]);

  const fetchAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [staffRes, deptRes, desigRes] = await Promise.allSettled([
        api.get('/staff?limit=1000'),
        api.get('/department'),
        api.get('/designation'),
      ]);

      // 1. Departments lookup
      let deptsList = extractHrArray(deptRes);
      if (deptsList.length === 0) {
        try {
          const direct = await fetch('/api/department').then(r => r.json());
          deptsList = extractHrArray(direct);
        } catch (_) {}
      }
      setDepartments(deptsList);
      const deptMap = {};
      const deptCodeMap = {};
      (deptsList || []).forEach(d => {
        if (d?._id && d?.name) {
          deptMap[String(d._id)] = d.name;
          deptCodeMap[String(d._id)] = d.code || '';
        }
        if (d?.id && d?.name) {
          deptMap[String(d.id)] = d.name;
          deptCodeMap[String(d.id)] = d.code || '';
        }
      });

      // 2. Designations lookup
      let desigsList = extractHrArray(desigRes);
      if (desigsList.length === 0) {
        try {
          const direct = await fetch('/api/designation').then(r => r.json());
          desigsList = extractHrArray(direct);
        } catch (_) {}
      }
      setDesignations(desigsList);
      const desigMap = {};
      const desigCodeMap = {};
      (desigsList || []).forEach(d => {
        if (d?._id && d?.name) {
          desigMap[String(d._id)] = d.name;
          desigCodeMap[String(d._id)] = d.code || '';
        }
        if (d?.id && d?.name) {
          desigMap[String(d.id)] = d.name;
          desigCodeMap[String(d.id)] = d.code || '';
        }
      });

      // 3. Staff records
      let fetchedStaff = [];
      const raw = extractHrArray(staffRes);
      if (raw.length > 0) {
        fetchedStaff = raw.map((s, idx) => {
          const id = (s._id || s.id || `staff-${idx}`).toString();
          const firstName = s.firstName || '';
          const lastName = s.lastName || '';
          const fullName = s.name || `${firstName} ${lastName}`.trim() || 'Staff Member';
          const phone = s.mobile || s.phone || s.emergencyMobile || '';
          const photo = s.staffPhoto || s.photo || s.avatar || null;
          const department = s.department || deptMap[String(s.departmentId)] || (s.role === 'Super Admin' || s.role === 'Admin' ? 'Administration' : 'Academics');
          const departmentCode = s.departmentCode || deptCodeMap[String(s.departmentId)] || '';
          const designation = s.designation || desigMap[String(s.designationId)] || s.role || 'Staff Member';
          const designationCode = s.designationCode || desigCodeMap[String(s.designationId)] || '';

          return {
            ...s,
            id,
            _id: id,
            name: fullName,
            fullName,
            firstName: firstName || fullName.split(' ')[0] || '',
            lastName: lastName || fullName.split(' ').slice(1).join(' ') || '',
            phone,
            mobile: phone,
            department,
            departmentCode,
            designation,
            designationCode,
            photo,
            staffPhoto: photo,
            status: s.status || 'Active',
          };
        });
      }

      setStaff(fetchedStaff);
    } catch (_) {
      setStaff([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const handleFocus = () => fetchAll({ silent: true });
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchAll]);

  // Merged Department & Designation options for dropdowns
  const availableDepartmentList = useMemo(() => {
    const merged = [...departments];
    DEFAULT_DEPARTMENTS.forEach(def => {
      if (!merged.some(d => String(d.name || '').trim().toLowerCase() === def.name.toLowerCase())) {
        merged.push(def);
      }
    });
    return merged;
  }, [departments]);

  const availableDesignationList = useMemo(() => {
    const merged = [...designations];
    DEFAULT_DESIGNATIONS.forEach(def => {
      if (!merged.some(d => String(d.name || '').trim().toLowerCase() === def.name.toLowerCase())) {
        merged.push(def);
      }
    });
    return merged;
  }, [designations]);

  const handleOpenEdit = (member) => {
    const matchedDept = findHrEntityMatch(availableDepartmentList, member.departmentId, member.department);
    const matchedDesig = findHrEntityMatch(availableDesignationList, member.designationId, member.designation);

    setEditingMember(member);
    setEditForm({
      staffNo: member.staffNo || '',
      firstName: member.firstName || '',
      lastName: member.lastName || '',
      fatherName: member.fatherName || '',
      role: member.role || 'Teacher',
      departmentId: matchedDept ? String(matchedDept._id || matchedDept.id) : String(member.departmentId || ''),
      department: matchedDept ? matchedDept.name : (member.department || ''),
      departmentCode: matchedDept ? (matchedDept.code || '') : (member.departmentCode || ''),
      designationId: matchedDesig ? String(matchedDesig._id || matchedDesig.id) : String(member.designationId || ''),
      designation: matchedDesig ? matchedDesig.name : (member.designation || ''),
      designationCode: matchedDesig ? (matchedDesig.code || '') : (member.designationCode || ''),
      mobile: member.mobile || member.phone || '',
      emergencyMobile: member.emergencyMobile || '',
      email: member.email || '',
      cnic: member.cnic || '',
      gender: member.gender || 'Male',
      dateOfBirth: toDateInput(member.dateOfBirth || member.dob),
      dateOfJoining: toDateInput(member.dateOfJoining || member.joiningDate || member.joinDate),
      basicSalary: member.basicSalary ?? member.salary ?? '',
      allowances: member.allowances ?? '',
      deductions: member.deductions ?? '',
      qualifications: member.qualifications || '',
      experience: member.experience || '',
      currentAddress: member.currentAddress || '',
      status: member.status || 'Active',
      photo: ''
    });
  };

  const handleEditPhotoSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Photo size must be under 10MB.', true);
      return;
    }
    const compressed = await compressPhotoFile(file);
    setEditForm(prev => ({ ...prev, photo: compressed }));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingMember) return;
    if (!editForm.firstName.trim()) {
      showToast('First Name is required.', true);
      return;
    }

    setSavingEdit(true);
    try {
      const targetId = editingMember._id || editingMember.id;
      const matchedDept = findHrEntityMatch(availableDepartmentList, editForm.departmentId, editForm.department);
      const matchedDesig = findHrEntityMatch(availableDesignationList, editForm.designationId, editForm.designation);

      const payload = {
        staffNo: editForm.staffNo.trim(),
        firstName: editForm.firstName.trim(),
        lastName: editForm.lastName.trim(),
        fatherName: editForm.fatherName.trim(),
        role: editForm.role,
        departmentId: matchedDept ? String(matchedDept._id || matchedDept.id) : '',
        department: matchedDept ? matchedDept.name : editForm.department.trim(),
        departmentCode: matchedDept ? (matchedDept.code || '') : '',
        designationId: matchedDesig ? String(matchedDesig._id || matchedDesig.id) : '',
        designation: matchedDesig ? matchedDesig.name : editForm.designation.trim(),
        designationCode: matchedDesig ? (matchedDesig.code || '') : '',
        mobile: editForm.mobile.trim(),
        phone: editForm.mobile.trim(),
        emergencyMobile: editForm.emergencyMobile.trim(),
        email: editForm.email.trim(),
        cnic: editForm.cnic.trim(),
        gender: editForm.gender,
        dateOfBirth: editForm.dateOfBirth,
        dob: editForm.dateOfBirth,
        dateOfJoining: editForm.dateOfJoining,
        basicSalary: editForm.basicSalary !== '' ? Number(editForm.basicSalary) : 0,
        allowances: editForm.allowances !== '' ? Number(editForm.allowances) : 0,
        deductions: editForm.deductions !== '' ? Number(editForm.deductions) : 0,
        qualifications: editForm.qualifications.trim(),
        experience: editForm.experience.trim(),
        currentAddress: editForm.currentAddress.trim(),
        status: editForm.status
      };

      if (editForm.photo) {
        payload.photo = editForm.photo;
      }

      const res = await api.put(`/staff/${targetId}`, payload);
      if (res?.success === false) {
        throw new Error(res.message || 'Failed to update staff record.');
      }

      showToast(`${payload.firstName} ${payload.lastName}`.trim() + ' updated successfully!');
      setEditingMember(null);
      await fetchAll({ silent: true });
    } catch (err) {
      showToast(err?.response?.data?.message || err?.message || 'Failed to update staff member.', true);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteMember) return;
    const targetId = confirmDeleteMember._id || confirmDeleteMember.id;
    setDeleting(true);
    try {
      const res = await api.delete(`/staff/${targetId}`);
      if (res?.success === false) {
        throw new Error(res.message || 'Failed to delete staff member.');
      }
      showToast(`${confirmDeleteMember.name} removed from Staff Directory.`);
      setConfirmDeleteMember(null);
      await fetchAll({ silent: true });
    } catch (err) {
      showToast(err?.response?.data?.message || err?.message || 'Failed to delete staff member.', true);
      setConfirmDeleteMember(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleFilterChange = (key, val) => setFilters(f => ({ ...f, [key]: val }));
  const clearFilters = () => setFilters({ department: '', designation: '', role: '', search: '' });

  const filtered = useMemo(() => staff.filter(s => {
    const q = (filters.search || '').toLowerCase().trim();
    const deptMatch = !filters.department || s.department === filters.department;
    const desigMatch = !filters.designation || s.designation === filters.designation;
    const roleMatch = !filters.role || s.role === filters.role;

    if (!q) return deptMatch && desigMatch && roleMatch;

    const nameStr = (s.name || `${s.firstName || ''} ${s.lastName || ''}`).toLowerCase();
    const emailStr = (s.email || '').toLowerCase();
    const phoneStr = (s.phone || s.mobile || '').toLowerCase();
    const staffNoStr = (s.staffNo || '').toLowerCase();
    const deptCodeStr = (s.departmentCode || '').toLowerCase();
    const desigCodeStr = (s.designationCode || '').toLowerCase();
    const qMatch =
      nameStr.includes(q) ||
      emailStr.includes(q) ||
      phoneStr.includes(q) ||
      staffNoStr.includes(q) ||
      deptCodeStr.includes(q) ||
      desigCodeStr.includes(q);

    return deptMatch && desigMatch && roleMatch && qMatch;
  }), [staff, filters]);

  const deptOptions = useMemo(() => {
    const fromDepts = (departments || []).map(d => typeof d === 'string' ? d : d.name).filter(Boolean);
    const fromStaff = (staff || []).map(s => s.department).filter(Boolean);
    const defaults = DEFAULT_DEPARTMENTS.map(d => d.name);
    return Array.from(new Set([...fromDepts, ...fromStaff, ...defaults])).filter(Boolean);
  }, [departments, staff]);

  const desigOptions = useMemo(() => {
    const fromDesigs = (designations || []).map(d => typeof d === 'string' ? d : d.name).filter(Boolean);
    const fromStaff = (staff || []).map(s => s.designation).filter(Boolean);
    const defaults = [...DEFAULT_DESIGNATIONS.map(d => d.name), 'Staff Member'];
    return Array.from(new Set([...fromDesigs, ...fromStaff, ...defaults])).filter(Boolean);
  }, [designations, staff]);

  const roleOptions = [...new Set(staff.map(s => s.role).filter(Boolean))];

  const handleExportCSV = () => {
    const headers = ['Staff ID', 'Name', 'Designation', 'Department', 'Role', 'Phone', 'Email', 'Status', 'Join Date'];
    const rows = filtered.map(s => [
      s.staffNo || '—',
      s.name,
      s.designation || '—',
      s.department || '—',
      s.role || '—',
      s.phone || s.mobile || '—',
      s.email || '—',
      s.status || 'Active',
      formatDateDMY(s.dateOfJoining || s.joinDate)
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff-directory-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeFiltersCount = Object.values(filters).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950">Staff Directory</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Browse, edit, and manage all school staff members</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchAll()}
            disabled={loading}
            className="border-zinc-300 text-zinc-700 hover:bg-zinc-100 text-xs h-9 px-3 gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button
            type="button"
            onClick={() => setIsImportOpen(true)}
            variant="outline"
            className="border-zinc-300 text-zinc-700 hover:bg-zinc-100 font-semibold text-xs h-9 px-3.5 flex items-center gap-1.5 shadow-2xs"
          >
            <Upload className="h-4 w-4" /> Import Staff
          </Button>
          <Link href="/dashboard/hr/add-staff">
            <Button className="bg-[#009966] hover:bg-[#008055] text-white font-semibold text-xs h-9 px-4 flex items-center gap-2 shadow-sm">
              <Plus className="h-4 w-4 stroke-[2.5]" /> Add Staff Member
            </Button>
          </Link>
          <div className="hidden md:flex items-center text-sm text-zinc-400">
            <Link href="/dashboard" className="hover:text-zinc-600 transition-colors">Dashboard</Link>
            <ChevronRight className="h-4 w-4 mx-1" />
            <Link href="/dashboard/hr" className="hover:text-zinc-600 transition-colors">HR</Link>
            <ChevronRight className="h-4 w-4 mx-1" />
            <span className="text-zinc-950 font-semibold">Staff Directory</span>
          </div>
        </div>
      </div>

      {/* Live Toast */}
      {toast.text && (
        <div className={`flex items-center justify-between gap-2 px-4 py-3 rounded-lg text-sm font-medium border ${
          toast.type === 'error'
            ? 'bg-red-50 border-red-200 text-red-700'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
        }`}>
          <div className="flex items-center gap-2">
            {toast.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast({ type: '', text: '' })} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter bar */}
      <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-4">
        <div className="flex flex-col lg:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <Input
              value={filters.search}
              onChange={e => handleFilterChange('search', e.target.value)}
              placeholder="Search by name, ID, email, phone or code..."
              className="pl-9 border-zinc-300 focus-visible:ring-[#009966]"
            />
          </div>

          {/* Department */}
          <select
            value={filters.department}
            onChange={e => handleFilterChange('department', e.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#009966] min-w-[160px]"
          >
            <option value="">All Departments</option>
            {deptOptions.map(d => <option key={d} value={d}>{d}</option>)}
          </select>

          {/* Designation */}
          <select
            value={filters.designation}
            onChange={e => handleFilterChange('designation', e.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#009966] min-w-[160px]"
          >
            <option value="">All Designations</option>
            {desigOptions.map(d => <option key={d} value={d}>{d}</option>)}
          </select>

          {/* Role */}
          <select
            value={filters.role}
            onChange={e => handleFilterChange('role', e.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#009966] min-w-[120px]"
          >
            <option value="">All Roles</option>
            {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
          </select>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={clearFilters}
                className="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-700 px-2 py-1.5 rounded-md hover:bg-zinc-100 transition-colors"
              >
                <X className="h-3.5 w-3.5" /> Clear ({activeFiltersCount})
              </button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="gap-1.5 border-zinc-300 text-zinc-600 hover:border-[#009966] hover:text-[#009966] text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
            {/* View Toggle */}
            <div className="flex items-center bg-zinc-100 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setView('grid')}
                className={`p-1.5 rounded-md transition-colors ${view === 'grid' ? 'bg-white shadow-sm text-[#009966]' : 'text-zinc-500 hover:text-zinc-700'}`}
                title="Grid View"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                className={`p-1.5 rounded-md transition-colors ${view === 'list' ? 'bg-white shadow-sm text-[#009966]' : 'text-zinc-500 hover:text-zinc-700'}`}
                title="List View"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Results count */}
        <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5" />
            Showing <strong className="text-zinc-900">{filtered.length}</strong> of <strong className="text-zinc-900">{staff.length}</strong> staff members
          </div>
          <div className="flex items-center gap-1.5 text-zinc-400">
            <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Active: {staff.filter(s => s.status === 'Active').length}</span>
          </div>
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="bg-white border border-zinc-200 rounded-xl p-5 animate-pulse">
              <div className="flex items-center gap-3 mb-3">
                <div className="h-16 w-16 rounded-full bg-zinc-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-zinc-200 rounded w-3/4" />
                  <div className="h-3 bg-zinc-100 rounded w-1/2" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="h-3 bg-zinc-100 rounded" />
                <div className="h-3 bg-zinc-100 rounded w-4/5" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* No results */}
      {!loading && filtered.length === 0 && (
        <div className="bg-white border border-zinc-200 rounded-xl p-12 text-center">
          <Users className="h-12 w-12 text-zinc-300 mx-auto mb-3" />
          <p className="text-zinc-700 font-bold text-base">No staff members found</p>
          <p className="text-zinc-400 text-sm mt-1">Try adjusting your search query or clear your filters</p>
          <div className="flex items-center justify-center gap-3 mt-4">
            <Button variant="outline" size="sm" onClick={clearFilters} className="border-zinc-300 text-zinc-700">
              Clear Filters
            </Button>
            <Link href="/dashboard/hr/add-staff">
              <Button size="sm" className="bg-[#009966] hover:bg-[#008055] text-white">
                <Plus className="h-4 w-4 mr-1.5" /> Add New Staff
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* GRID VIEW */}
      {!loading && view === 'grid' && filtered.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((member) => {
            const memberId = member.id || member._id;
            return (
              <div
                key={memberId}
                className="bg-white border border-zinc-200 rounded-xl shadow-sm hover:shadow-md transition-all group overflow-hidden flex flex-col justify-between"
              >
                {/* Status stripe */}
                <div className={`h-1.5 w-full ${member.status === 'Active' ? 'bg-[#009966]' : 'bg-zinc-300'}`} />
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between mb-4">
                    <StaffAvatar
                      photo={member.photo || member.staffPhoto}
                      name={member.name}
                      firstName={member.firstName}
                      lastName={member.lastName}
                      size="lg"
                    />
                    <span className={`mt-1 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                      member.status === 'Active'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-zinc-100 text-zinc-500 border border-zinc-200'
                    }`}>
                      {member.status || 'Active'}
                    </span>
                  </div>

                  <h3 className="font-bold text-zinc-900 text-base leading-snug group-hover:text-[#009966] transition-colors">
                    {member.name}
                  </h3>
                  <p className="text-xs text-[#009966] font-semibold mt-1">
                    {member.designation || 'Staff Member'}
                    {member.designationCode ? <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.2 bg-emerald-50 border border-emerald-200 rounded">{member.designationCode}</span> : null}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {member.department || 'Academics'}
                    {member.departmentCode ? <span className="ml-1.5 font-mono text-[10px] text-zinc-400">({member.departmentCode})</span> : null}
                  </p>

                  <div className="mt-4 space-y-1.5 border-t border-zinc-100 pt-3 flex-1">
                    {member.staffNo && (
                      <div className="text-[11px] font-mono font-bold text-zinc-500">
                        Staff ID: <span className="text-zinc-700">{member.staffNo}</span>
                      </div>
                    )}
                    {(member.phone || member.mobile) && (
                      <div className="flex items-center gap-2 text-xs text-zinc-600">
                        <Phone className="h-3.5 w-3.5 text-zinc-400 flex-shrink-0" />
                        <span className="truncate">{member.phone || member.mobile}</span>
                      </div>
                    )}
                    {member.email && (
                      <div className="flex items-center gap-2 text-xs text-zinc-600">
                        <Mail className="h-3.5 w-3.5 text-zinc-400 flex-shrink-0" />
                        <span className="truncate">{member.email}</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center gap-2">
                    <Link href={`/dashboard/hr/staff-directory/${memberId}`} className="flex-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full h-8 text-xs font-semibold border-zinc-200 text-zinc-700 hover:border-[#009966] hover:text-[#009966] hover:bg-emerald-50 gap-1.5 transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Profile
                      </Button>
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenEdit(member)}
                      title="Edit Staff Member"
                      className="h-8 px-2.5 text-xs font-semibold border-zinc-200 text-zinc-600 hover:border-[#084A86] hover:text-[#084A86] hover:bg-blue-50 transition-colors cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmDeleteMember(member)}
                      title="Delete Staff Member"
                      className="h-8 px-2.5 text-xs font-semibold border-zinc-200 text-zinc-600 hover:border-rose-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LIST VIEW */}
      {!loading && view === 'list' && filtered.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-100">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">#</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Staff Member</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Designation</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Department</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Phone</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Email</th>
                  <th className="px-5 py-3 text-left text-xs font-semibold text-zinc-500 uppercase">Status</th>
                  <th className="px-5 py-3 text-center text-xs font-semibold text-zinc-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                {filtered.map((member, idx) => {
                  const memberId = member.id || member._id;
                  return (
                    <tr key={memberId} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="px-5 py-3.5 text-zinc-400 text-xs font-mono">{idx + 1}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <StaffAvatar
                            photo={member.photo || member.staffPhoto}
                            name={member.name}
                            firstName={member.firstName}
                            lastName={member.lastName}
                            size="sm"
                          />
                          <div>
                            <p className="font-bold text-zinc-900">{member.name}</p>
                            <p className="text-xs text-zinc-500 font-mono">
                              {member.staffNo ? `ID: ${member.staffNo}` : (member.role || 'Teacher')}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-zinc-700 text-sm font-medium">
                        {member.designation || '—'}
                        {member.designationCode && <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 border border-zinc-200">{member.designationCode}</span>}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-emerald-50 text-[#009966] font-semibold border border-emerald-100">
                          {member.department || 'Academics'}{member.departmentCode ? ` (${member.departmentCode})` : ''}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-zinc-600 text-xs font-mono">{member.phone || member.mobile || '—'}</td>
                      <td className="px-5 py-3.5 text-zinc-600 text-xs truncate max-w-[180px]">{member.email || '—'}</td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          member.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-zinc-100 text-zinc-500 border border-zinc-200'
                        }`}>
                          {member.status || 'Active'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <Link href={`/dashboard/hr/staff-directory/${memberId}`}>
                            <button
                              type="button"
                              className="p-1.5 rounded-md text-zinc-400 hover:text-[#009966] hover:bg-emerald-50 transition-colors cursor-pointer"
                              title="View Profile"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(member)}
                            className="p-1.5 rounded-md text-zinc-400 hover:text-[#084A86] hover:bg-blue-50 transition-colors cursor-pointer"
                            title="Edit Staff"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMember(member)}
                            className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Delete Staff"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EDIT STAFF MODAL */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-zinc-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <StaffAvatar
                  photo={editForm.photo || getPhotoUrl(editingMember.photo || editingMember.staffPhoto)}
                  name={`${editForm.firstName} ${editForm.lastName}`.trim() || editingMember.name}
                  firstName={editForm.firstName}
                  lastName={editForm.lastName}
                  size="md"
                />
                <div>
                  <h2 className="text-base font-bold text-zinc-950">Edit Staff Member</h2>
                  <p className="text-xs text-zinc-500">
                    {editingMember.name} {editForm.staffNo ? `(${editForm.staffNo})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="flex-1 overflow-y-auto p-6 space-y-4">
              {/* Photo Upload Row */}
              <div className="flex items-center gap-4 p-3 bg-zinc-50 rounded-xl border border-zinc-200">
                <StaffAvatar
                  photo={editForm.photo || getPhotoUrl(editingMember.photo || editingMember.staffPhoto)}
                  name={`${editForm.firstName} ${editForm.lastName}`.trim() || editingMember.name}
                  firstName={editForm.firstName}
                  lastName={editForm.lastName}
                  size="lg"
                />
                <div className="flex-1">
                  <Label className="text-xs font-bold text-zinc-700 block mb-1">Update Profile Photo</Label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-800 cursor-pointer">
                    <Camera className="h-3.5 w-3.5" /> Choose Image
                    <input type="file" accept="image/*" onChange={handleEditPhotoSelect} className="hidden" />
                  </label>
                  {editForm.photo && (
                    <button
                      type="button"
                      onClick={() => setEditForm(p => ({ ...p, photo: '' }))}
                      className="ml-2 text-xs text-rose-600 font-semibold hover:underline"
                    >
                      Undo Photo Change
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Staff ID / No</Label>
                  <Input
                    value={editForm.staffNo}
                    onChange={e => setEditForm({ ...editForm, staffNo: e.target.value })}
                    placeholder="PRCS0001"
                    className="text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Role *</Label>
                  <select
                    value={editForm.role}
                    onChange={e => setEditForm({ ...editForm, role: e.target.value })}
                    className="flex h-9 w-full rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-900"
                  >
                    {HR_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Status</Label>
                  <select
                    value={editForm.status}
                    onChange={e => setEditForm({ ...editForm, status: e.target.value })}
                    className="flex h-9 w-full rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-900"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Department</Label>
                  <select
                    value={editForm.departmentId}
                    onChange={e => {
                      const val = e.target.value;
                      const found = availableDepartmentList.find(d => String(d._id || d.id) === val);
                      setEditForm(prev => ({
                        ...prev,
                        departmentId: val,
                        department: found ? found.name : '',
                        departmentCode: found ? (found.code || '') : ''
                      }));
                    }}
                    className="flex h-9 w-full rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-900"
                  >
                    <option value="">-- Select Department --</option>
                    {availableDepartmentList.map(d => {
                      const dId = String(d._id || d.id);
                      return (
                        <option key={dId} value={dId}>
                          {d.code ? `${d.name} (${d.code})` : d.name}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Designation</Label>
                  <select
                    value={editForm.designationId}
                    onChange={e => {
                      const val = e.target.value;
                      const found = availableDesignationList.find(d => String(d._id || d.id) === val);
                      setEditForm(prev => ({
                        ...prev,
                        designationId: val,
                        designation: found ? found.name : '',
                        designationCode: found ? (found.code || '') : ''
                      }));
                    }}
                    className="flex h-9 w-full rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-900"
                  >
                    <option value="">-- Select Designation --</option>
                    {availableDesignationList.map(d => {
                      const dId = String(d._id || d.id);
                      return (
                        <option key={dId} value={dId}>
                          {d.code ? `${d.name} (${d.code})` : d.name}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">First Name *</Label>
                  <Input
                    required
                    value={editForm.firstName}
                    onChange={e => setEditForm({ ...editForm, firstName: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Last Name</Label>
                  <Input
                    value={editForm.lastName}
                    onChange={e => setEditForm({ ...editForm, lastName: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Father Name</Label>
                  <Input
                    value={editForm.fatherName}
                    onChange={e => setEditForm({ ...editForm, fatherName: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Mobile / Phone</Label>
                  <Input
                    value={editForm.mobile}
                    onChange={e => setEditForm({ ...editForm, mobile: e.target.value })}
                    placeholder="0300-1234567"
                    className="text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Email</Label>
                  <Input
                    type="email"
                    value={editForm.email}
                    onChange={e => setEditForm({ ...editForm, email: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">CNIC</Label>
                  <Input
                    value={editForm.cnic}
                    onChange={e => setEditForm({ ...editForm, cnic: e.target.value })}
                    className="text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Gender</Label>
                  <select
                    value={editForm.gender}
                    onChange={e => setEditForm({ ...editForm, gender: e.target.value })}
                    className="flex h-9 w-full rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-semibold text-zinc-900"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Date of Birth</Label>
                  <Input
                    type="date"
                    value={editForm.dateOfBirth}
                    onChange={e => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Joining Date</Label>
                  <Input
                    type="date"
                    value={editForm.dateOfJoining}
                    onChange={e => setEditForm({ ...editForm, dateOfJoining: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Basic Salary (PKR)</Label>
                  <Input
                    type="number"
                    value={editForm.basicSalary}
                    onChange={e => setEditForm({ ...editForm, basicSalary: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Allowances (PKR)</Label>
                  <Input
                    type="number"
                    value={editForm.allowances}
                    onChange={e => setEditForm({ ...editForm, allowances: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Deductions (PKR)</Label>
                  <Input
                    type="number"
                    value={editForm.deductions}
                    onChange={e => setEditForm({ ...editForm, deductions: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Qualifications</Label>
                  <Input
                    value={editForm.qualifications}
                    onChange={e => setEditForm({ ...editForm, qualifications: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-zinc-700">Experience</Label>
                  <Input
                    value={editForm.experience}
                    onChange={e => setEditForm({ ...editForm, experience: e.target.value })}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-zinc-700">Current Address</Label>
                <textarea
                  value={editForm.currentAddress}
                  onChange={e => setEditForm({ ...editForm, currentAddress: e.target.value })}
                  rows={2}
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 resize-none focus:outline-none focus:ring-2 focus:ring-[#084A86]"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-zinc-200">
                <Link
                  href={`/dashboard/hr/add-staff?edit=${editingMember._id || editingMember.id}`}
                  className="text-xs font-semibold text-[#084A86] hover:underline"
                >
                  Open Full Form (Bank & Documents)
                </Link>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditingMember(null)} disabled={savingEdit} className="text-xs font-semibold">
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingEdit} className="bg-[#084A86] hover:bg-[#073b6b] text-white text-xs font-semibold gap-1.5">
                    {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    Save Changes
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {confirmDeleteMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-zinc-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="h-10 w-10 rounded-full bg-rose-50 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-950">Delete Staff Member?</h3>
                <p className="text-xs text-zinc-500">This action permanently removes the staff record.</p>
              </div>
            </div>
            <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 text-xs space-y-1">
              <p className="font-bold text-zinc-900">{confirmDeleteMember.name}</p>
              <p className="text-zinc-600">
                {confirmDeleteMember.designation} • {confirmDeleteMember.department}
              </p>
              {confirmDeleteMember.staffNo && (
                <p className="font-mono text-zinc-500">Staff ID: {confirmDeleteMember.staffNo}</p>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmDeleteMember(null)}
                disabled={deleting}
                className="flex-1 text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold gap-1.5"
              >
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Delete Staff
              </Button>
            </div>
          </div>
        </div>
      )}

      <StaffImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={fetchAll}
        availableDepartments={departments}
        availableDesignations={designations}
      />
    </div>
  );
}

export default function StaffDirectoryPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-zinc-500">Loading staff directory...</div>}>
      <StaffDirectoryContent />
    </Suspense>
  );
}
