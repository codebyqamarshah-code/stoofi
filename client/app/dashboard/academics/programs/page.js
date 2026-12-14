'use client';

import React, { useState, useEffect, Component } from 'react';
import Link from 'next/link';
import { 
  GraduationCap, 
  Layers, 
  Award, 
  Building2, 
  Calendar, 
  Users, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  XCircle, 
  Edit3, 
  Trash2, 
  ChevronRight, 
  Loader2, 
  RefreshCw, 
  AlertTriangle, 
  ShieldCheck, 
  BookOpen,
  DollarSign,
  FileCheck,
  CreditCard
} from 'lucide-react';
import academicApi from '@/lib/academicApi';
import {
  AFFILIATION_ORGANIZATION_TYPES,
  AFFILIATION_AUTHORIZATION_STATUSES,
  ACTIVE_AFFILIATION_STATUSES,
  PROGRAM_DURATION_OPTIONS,
  normalizeProgramDuration,
  buildAffiliationPayload,
  getSessionRangeInfo,
  extractYearNumber,
  parseSessionYearPair,
  getSessionYearSpan
} from '@/lib/academicUtils';

function ModalErrorAlert({ message }) {
  if (!message) return null;
  return (
    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function getAffiliationStatusBadgeClass(status) {
  switch (status) {
    case 'Approved':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'Affiliated':
      return 'bg-blue-50 text-[#084A86] border border-blue-200';
    case 'Suspended':
    case 'Expired':
      return 'bg-rose-50 text-rose-700 border border-rose-200';
    default:
      return 'bg-amber-50 text-amber-700 border border-amber-200';
  }
}

function AcademicProgramsPage() {
  const [activeTab, setActiveTab] = useState('offerings');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  // Data collections
  const [categories, setCategories] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [affiliations, setAffiliations] = useState([]);
  const [campuses, setCampuses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [offerings, setOfferings] = useState([]);
  const [batches, setBatches] = useState([]);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('ALL');

  // Modals state
  const [modalType, setModalType] = useState(null); // 'offering' | 'program' | 'category' | 'affiliation' | 'batch'
  const [editingItem, setEditingItem] = useState(null);
  const [modalError, setModalError] = useState('');

  // Quick modals for Offering
  const [quickAffModalOpen, setQuickAffModalOpen] = useState(false);
  const [quickAffForm, setQuickAffForm] = useState({
    name: '',
    code: '',
    type: 'University',
    validityFrom: '',
    validityTo: '',
    approvalReference: ''
  });

  const [quickSessionModalOpen, setQuickSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState(null);
  const [expandedFeeCardId, setExpandedFeeCardId] = useState(null);
  const [quickSessionForm, setQuickSessionForm] = useState({
    name: '2026-2028',
    startYear: 2026,
    endYear: 2028,
    startDate: '2026-08-01',
    endDate: '2028-06-30',
    isCurrent: false
  });

  // Form data for modals
  const [offeringForm, setOfferingForm] = useState({
    programId: '',
    campusId: '',
    affiliationId: '',
    duration: '2 Year',
    sessionStartYear: String(new Date().getFullYear()),
    sessionEndYear: String(new Date().getFullYear() + 2),
    curriculumVersion: 'Standard 2026 v1.0',
    seatCapacity: 60,
    admissionStartDate: '',
    admissionEndDate: '',
    status: 'Approved',
    feePlan: {
      admissionFee: 5000,
      tuitionFeePerTerm: 25000,
      registrationFee: 3000,
      labPracticalFee: 2000,
      examFee: 2000,
      libraryFee: 1000,
      customFees: [],
      totalEstimate: 38000,
      installmentsAllowed: true,
      installmentsCount: 2
    }
  });

  const [programForm, setProgramForm] = useState({
    name: '',
    code: '',
    qualificationName: '',
    category: '',
    department: 'Academics',
    description: '',
    academicPattern: 'Annual',
    defaultDuration: '2 Years',
    totalStages: 2,
    stageType: 'Part',
    status: 'Active'
  });

  const [categoryForm, setCategoryForm] = useState({
    name: '',
    code: '',
    description: '',
    applicableStageType: 'Semester',
    displayOrder: 1,
    status: 'Active'
  });

  const [affiliationForm, setAffiliationForm] = useState({
    name: '',
    code: '',
    type: 'Technical Board',
    approvalReference: '',
    validityFrom: '',
    validityTo: '',
    authorizationStatus: 'Approved',
    contactPerson: '',
    contactPhone: '',
    contactEmail: ''
  });

  const [batchForm, setBatchForm] = useState({
    name: '',
    code: '',
    offeringId: '',
    shift: 'Morning',
    capacity: 60,
    coordinatorName: '',
    roomNumber: '',
    sections: 'A, B'
  });

  const normalizeArray = (res) => {
    if (!res) return [];
    if (Array.isArray(res)) return res;
    if (Array.isArray(res.data)) return res.data;
    return [];
  };

  const loadAllData = async () => {
    try {
      setLoading(true);
      const [catRes, progRes, affRes, campRes, sessRes, offRes, batchRes] = await Promise.allSettled([
        academicApi.getCategories(),
        academicApi.getPrograms(),
        academicApi.getAffiliations(),
        academicApi.getCampuses(),
        academicApi.getSessions(),
        academicApi.getOfferings(),
        academicApi.getBatches()
      ]);

      if (catRes.status === 'fulfilled') setCategories(normalizeArray(catRes.value));
      if (progRes.status === 'fulfilled') setPrograms(normalizeArray(progRes.value));
      if (affRes.status === 'fulfilled') setAffiliations(normalizeArray(affRes.value));
      if (campRes.status === 'fulfilled') setCampuses(normalizeArray(campRes.value));
      if (sessRes.status === 'fulfilled') setSessions(normalizeArray(sessRes.value));
      if (offRes.status === 'fulfilled') setOfferings(normalizeArray(offRes.value));
      if (batchRes.status === 'fulfilled') setBatches(normalizeArray(batchRes.value));
    } catch (err) {
      console.error('Error loading academic data:', err);
      setMessage({ type: 'error', text: 'Failed to load academic data. Please refresh.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  const showMsg = (type, text) => {
    setMessage({ type, text });
    setTimeout(() => setMessage({ type: '', text: '' }), 5000);
  };

  // ── Modals Handlers ────────────────────────────────────────────────────────
  const openOfferingModal = (item = null) => {
    try {
      setModalError('');
      if (item) {
        setEditingItem(item);
        const progId = item.programId?._id ? String(item.programId._id) : (typeof item.programId === 'string' ? item.programId : '');
        const campId = item.campusId?._id ? String(item.campusId._id) : (typeof item.campusId === 'string' ? item.campusId : '');
        const affId = item.affiliationId?._id ? String(item.affiliationId._id) : (typeof item.affiliationId === 'string' ? item.affiliationId : '');
        const sessId = item.sessionId?._id ? String(item.sessionId._id) : (typeof item.sessionId === 'string' ? item.sessionId : '');
        const matchedSess = Array.isArray(sessions) ? sessions.find(s => String(s?._id) === sessId) : null;
        const resolvedDuration = normalizeProgramDuration(item.duration || item.programId?.defaultDuration || '') || '2 Year';
        const finalDur = PROGRAM_DURATION_OPTIONS.includes(resolvedDuration) ? resolvedDuration : '2 Year';
        const pair = parseSessionYearPair(item.sessionName);
        const startYr =
          extractYearNumber(item.sessionStartDate || item.sessionId?.startDate || matchedSess?.startDate) ||
          pair?.startYear ||
          extractYearNumber(item.sessionYear || item.sessionName) ||
          new Date().getFullYear();
        const endYr =
          extractYearNumber(item.sessionEndDate || item.sessionId?.endDate || matchedSess?.endDate) ||
          pair?.endYear ||
          (startYr + getSessionYearSpan(finalDur));

        setOfferingForm({
          programId: progId,
          campusId: campId,
          affiliationId: affId,
          duration: finalDur,
          sessionStartYear: String(startYr),
          sessionEndYear: String(endYr),
          curriculumVersion: item.curriculumVersion || 'Standard 2026 v1.0',
          seatCapacity: item.seatCapacity || 60,
          admissionStartDate: item.admissionStartDate || '',
          admissionEndDate: item.admissionEndDate || '',
          status: item.status || 'Approved',
          feePlan: {
            admissionFee: item.feePlan?.admissionFee ?? 5000,
            tuitionFeePerTerm: item.feePlan?.tuitionFeePerTerm ?? 25000,
            registrationFee: item.feePlan?.registrationFee ?? 3000,
            labPracticalFee: item.feePlan?.labPracticalFee ?? 2000,
            examFee: item.feePlan?.examFee ?? 2000,
            libraryFee: item.feePlan?.libraryFee ?? 1000,
            customFees: Array.isArray(item.feePlan?.customFees) ? item.feePlan.customFees : [],
            totalEstimate: item.feePlan?.totalEstimate ?? 38000,
            installmentsAllowed: item.feePlan?.installmentsAllowed ?? true,
            installmentsCount: item.feePlan?.installmentsCount ?? 2
          }
        });
      } else {
        setEditingItem(null);
        const firstProg = Array.isArray(programs) && programs[0] ? programs[0] : null;
        const normDur = normalizeProgramDuration(firstProg?.defaultDuration || '');
        const defaultDuration = PROGRAM_DURATION_OPTIONS.includes(normDur) ? normDur : '2 Year';
        const defaultAff = Array.isArray(affiliations)
          ? (affiliations.find(a => ACTIVE_AFFILIATION_STATUSES.includes(a?.authorizationStatus)) || affiliations[0])
          : null;
        const defaultYear = new Date().getFullYear();
        setOfferingForm({
          programId: firstProg?._id ? String(firstProg._id) : '',
          campusId: Array.isArray(campuses) && campuses[0]?._id ? String(campuses[0]._id) : '',
          affiliationId: defaultAff?._id ? String(defaultAff._id) : '',
          duration: defaultDuration,
          sessionStartYear: String(defaultYear),
          sessionEndYear: String(defaultYear + getSessionYearSpan(defaultDuration)),
          curriculumVersion: 'Standard 2026 v1.0',
          seatCapacity: 60,
          admissionStartDate: '',
          admissionEndDate: '',
          status: 'Approved',
          feePlan: {
            admissionFee: 5000,
            tuitionFeePerTerm: 25000,
            registrationFee: 3000,
            labPracticalFee: 2000,
            examFee: 2000,
            libraryFee: 1000,
            customFees: [],
            totalEstimate: 38000,
            installmentsAllowed: true,
            installmentsCount: 2
          }
        });
      }
      setModalType('offering');
    } catch (err) {
      console.error('Error opening offering modal:', err);
      showMsg('error', 'Failed to open offering editor: ' + (err.message || ''));
    }
  };

  const calcOfferingTotal = (feePlan) => {
    const fp = feePlan || {};
    const customTotal = (Array.isArray(fp.customFees) ? fp.customFees : []).reduce(
      (acc, curr) => acc + Math.max(0, Number(curr?.amount) || 0),
      0
    );
    return (
      Math.max(0, Number(fp.admissionFee || 0)) +
      Math.max(0, Number(fp.tuitionFeePerTerm || 0)) +
      Math.max(0, Number(fp.registrationFee || 0)) +
      Math.max(0, Number(fp.labPracticalFee || 0)) +
      Math.max(0, Number(fp.examFee || 0)) +
      Math.max(0, Number(fp.libraryFee || 0)) +
      customTotal
    );
  };

  const formatSessionLabel = (s) => {
    if (!s) return '';
    const baseName = String(s.name || '').trim();
    const yr = s.startYear || s.year;
    if (!yr) return baseName;
    if (baseName.includes(`(${yr})`)) return baseName;
    return `${baseName} (${yr})`;
  };

  const handleAddCustomFee = () => {
    setOfferingForm(prev => ({
      ...prev,
      feePlan: {
        ...(prev.feePlan || {}),
        customFees: [...(prev.feePlan?.customFees || []), { name: '', amount: 0 }]
      }
    }));
  };

  const handleCustomFeeChange = (index, field, value) => {
    setOfferingForm(prev => {
      const list = [...(prev.feePlan?.customFees || [])];
      if (field === 'amount') {
        const parsed = parseFloat(value);
        list[index] = {
          ...list[index],
          amount: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
        };
      } else {
        list[index] = {
          ...list[index],
          [field]: value
        };
      }
      return {
        ...prev,
        feePlan: {
          ...(prev.feePlan || {}),
          customFees: list
        }
      };
    });
  };

  const handleRemoveCustomFee = (index) => {
    setOfferingForm(prev => {
      const list = (prev.feePlan?.customFees || []).filter((_, i) => i !== index);
      return {
        ...prev,
        feePlan: {
          ...(prev.feePlan || {}),
          customFees: list
        }
      };
    });
  };

  const validateAffiliationInput = (form, excludeId = null) => {
    const { data, error } = buildAffiliationPayload(form);
    if (error) return { error };

    const duplicate = safeAffiliations.find(a =>
      (!excludeId || String(a._id) !== String(excludeId)) &&
      (a.code?.toUpperCase() === data.code || a.name?.trim().toLowerCase() === data.name.toLowerCase())
    );
    if (duplicate) {
      const field = duplicate.code?.toUpperCase() === data.code ? 'code' : 'name';
      return { error: `An affiliation with this ${field} already exists.` };
    }
    return { data };
  };

  const handleQuickSaveAffiliation = async (e) => {
    e.preventDefault();
<<<<<<< HEAD
    setModalError('');
    const { data, error } = validateAffiliationInput({
      ...quickAffForm,
      type: quickAffForm.type || 'University',
      authorizationStatus: 'Approved'
    });
    if (error) {
      setModalError(error);
      showMsg('error', error);
=======
    const trimmedName = quickAffForm.name?.trim();
    const trimmedCode = quickAffForm.code?.trim().toUpperCase();
    if (!trimmedName || !trimmedCode) {
      showMsg('error', 'University/Affiliation name and code are required.');
      return;
    }
    const dup = affiliations.find(
      a => a.name?.trim().toLowerCase() === trimmedName.toLowerCase() || a.code?.trim().toUpperCase() === trimmedCode
    );
    if (dup) {
      showMsg('error', `Affiliation "${dup.name} (${dup.code})" already exists.`);
>>>>>>> 0b7483f (programs , homework flow)
      return;
    }

    try {
      setActionLoading(true);
<<<<<<< HEAD
      const res = await academicApi.createAffiliation(data);
      showMsg('success', 'Affiliation registered successfully!');
      const newAff = res?.data || res;
      if (newAff?._id) {
        setAffiliations(prev => [...(Array.isArray(prev) ? prev : []), newAff]);
=======
      const res = await academicApi.createAffiliation({
        name: trimmedName,
        code: trimmedCode,
        type: quickAffForm.type || 'University',
        validityFrom: quickAffForm.validityFrom || '',
        validityTo: quickAffForm.validityTo || '',
        approvalReference: quickAffForm.approvalReference || '',
        authorizationStatus: 'Approved'
      });
      showMsg('success', 'Affiliation registered successfully!');
      const newAff = res?.data || res;
      if (newAff?._id) {
        setAffiliations(prev => [...prev, newAff]);
>>>>>>> 0b7483f (programs , homework flow)
        setOfferingForm(prev => ({ ...prev, affiliationId: String(newAff._id) }));
      }
      setQuickAffModalOpen(false);
      setQuickAffForm({ name: '', code: '', type: 'University', validityFrom: '', validityTo: '', approvalReference: '' });
      loadAllData();
    } catch (err) {
<<<<<<< HEAD
      const msg = err?.response?.data?.message || err.message || 'Failed to add affiliation.';
      setModalError(msg);
      showMsg('error', msg);
=======
      showMsg('error', err?.response?.data?.message || err.message || 'Failed to add affiliation.');
>>>>>>> 0b7483f (programs , homework flow)
    } finally {
      setActionLoading(false);
    }
  };

  const openQuickSessionModal = (sess = null) => {
    if (sess) {
      const startYr = parseInt(sess.startYear ?? sess.year, 10) || 2026;
      const rangeMatch = String(sess.name || '').match(/(\d{4})\s*-\s*(\d{4})/);
      const endYr = parseInt(sess.endYear, 10) || (rangeMatch ? parseInt(rangeMatch[2], 10) : startYr + 2);
      setEditingSession(sess);
      setQuickSessionForm({
        name: sess.name || `${startYr}-${endYr}`,
        startYear: startYr,
        endYear: endYr,
        startDate: sess.startDate || `${startYr}-08-01`,
        endDate: sess.endDate || `${endYr}-06-30`,
        isCurrent: !!sess.isCurrent
      });
    } else {
      const startYr = new Date().getFullYear();
      const endYr = startYr + 2;
      setEditingSession(null);
      setQuickSessionForm({
        name: `${startYr}-${endYr}`,
        startYear: startYr,
        endYear: endYr,
        startDate: `${startYr}-08-01`,
        endDate: `${endYr}-06-30`,
        isCurrent: false
      });
    }
    setQuickSessionModalOpen(true);
  };

  const handleQuickSaveSession = async (e) => {
    e.preventDefault();
    const startYr = parseInt(quickSessionForm.startYear, 10);
    const endYr = parseInt(quickSessionForm.endYear, 10);

    if (!startYr || isNaN(startYr) || startYr < 1990 || startYr > 2100) {
      showMsg('error', 'Please enter a valid Start Year.');
      return;
    }
    if (!endYr || isNaN(endYr) || endYr <= startYr) {
      showMsg('error', 'End Year must be greater than Start Year.');
      return;
    }

    const sessName = quickSessionForm.name?.trim() || `${startYr}-${endYr}`;
    const duplicate = sessions.find(s => {
      if (editingSession && String(s._id) === String(editingSession._id)) return false;
      return (
        String(s.name || '').trim().toLowerCase() === sessName.toLowerCase() ||
        (Number(s.year) === startYr && Number(s.endYear) === endYr)
      );
    });
    if (duplicate) {
      showMsg('error', `Academic session "${duplicate.name}" already exists.`);
      return;
    }

    try {
      setActionLoading(true);
      const payload = {
        name: sessName,
        year: startYr,
        startYear: startYr,
        endYear: endYr,
        startDate: quickSessionForm.startDate || `${startYr}-08-01`,
        endDate: quickSessionForm.endDate || `${endYr}-06-30`,
        isCurrent: !!quickSessionForm.isCurrent,
        status: 'Active'
      };

      if (editingSession) {
        const res = await academicApi.updateSession(editingSession._id, payload);
        showMsg('success', 'Academic session updated successfully!');
        const updatedSess = res?.data || res;
        if (updatedSess?._id) {
          setSessions(prev => prev.map(s => (String(s._id) === String(updatedSess._id) ? updatedSess : s)));
        }
      } else {
        const res = await academicApi.createSession(payload);
        showMsg('success', 'Academic session created successfully!');
        const newSess = res?.data || res;
        if (newSess?._id) {
          setSessions(prev => [...prev, newSess]);
          setOfferingForm(prev => ({ ...prev, sessionId: String(newSess._id) }));
        }
      }
      setEditingSession(null);
      const nextStart = new Date().getFullYear();
      setQuickSessionForm({
        name: `${nextStart}-${nextStart + 2}`,
        startYear: nextStart,
        endYear: nextStart + 2,
        startDate: `${nextStart}-08-01`,
        endDate: `${nextStart + 2}-06-30`,
        isCurrent: false
      });
      loadAllData();
    } catch (err) {
      showMsg('error', err?.response?.data?.message || err.message || 'Failed to save session.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteSession = async (sess) => {
    if (!confirm(`Delete academic session "${sess.name}"?`)) return;
    try {
      setActionLoading(true);
      await academicApi.deleteSession(sess._id);
      showMsg('success', 'Academic session deleted.');
      if (String(offeringForm.sessionId) === String(sess._id)) {
        setOfferingForm(prev => ({ ...prev, sessionId: '' }));
      }
      loadAllData();
    } catch (err) {
      showMsg('error', err?.response?.data?.message || err.message || 'Failed to delete session.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAffiliation = async (id, name) => {
    if (!confirm(`Delete affiliation "${name}"?`)) return;
    try {
      setActionLoading(true);
      await academicApi.deleteAffiliation(id);
      showMsg('success', 'Affiliation deleted successfully.');
      loadAllData();
    } catch (err) {
      showMsg('error', err?.response?.data?.message || err.message || 'Cannot delete affiliation.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSaveOffering = async (e) => {
    e.preventDefault();
<<<<<<< HEAD
    setModalError('');
    const sYrNum = extractYearNumber(offeringForm.sessionStartYear);
    const eYrNum = extractYearNumber(offeringForm.sessionEndYear);
    if (!sYrNum || !eYrNum) {
      const msg = 'Please enter valid 4-digit Session Start Year and Session End Year (e.g. 2025 and 2026).';
      setModalError(msg);
      showMsg('error', msg);
      return;
    }
    if (sYrNum > eYrNum) {
      const msg = 'Session Start Year must be before or equal to Session End Year.';
      setModalError(msg);
      showMsg('error', msg);
      return;
    }

=======
    const rawCustomFees = Array.isArray(offeringForm.feePlan?.customFees) ? offeringForm.feePlan.customFees : [];
    for (let i = 0; i < rawCustomFees.length; i++) {
      const cf = rawCustomFees[i];
      const amt = Number(cf?.amount);
      if (!Number.isFinite(amt) || amt < 0) {
        showMsg('error', `Custom fee #${i + 1} amount cannot be negative or invalid.`);
        return;
      }
      if (!String(cf?.name || '').trim() && amt > 0) {
        showMsg('error', `Please enter a name for custom fee #${i + 1}.`);
        return;
      }
    }

    const cleanedCustomFees = rawCustomFees
      .filter(f => String(f?.name || '').trim())
      .map(f => ({
        name: String(f.name).trim(),
        amount: Math.max(0, Number(f.amount) || 0)
      }));

>>>>>>> 0b7483f (programs , homework flow)
    try {
      setActionLoading(true);
      const nextFeePlan = {
        ...offeringForm.feePlan,
        admissionFee: Math.max(0, Number(offeringForm.feePlan?.admissionFee || 0)),
        tuitionFeePerTerm: Math.max(0, Number(offeringForm.feePlan?.tuitionFeePerTerm || 0)),
        registrationFee: Math.max(0, Number(offeringForm.feePlan?.registrationFee || 0)),
        labPracticalFee: Math.max(0, Number(offeringForm.feePlan?.labPracticalFee || 0)),
        examFee: Math.max(0, Number(offeringForm.feePlan?.examFee || 0)),
        libraryFee: Math.max(0, Number(offeringForm.feePlan?.libraryFee || 0)),
        customFees: cleanedCustomFees
      };
      nextFeePlan.totalEstimate = calcOfferingTotal(nextFeePlan);

      const payload = {
        ...offeringForm,
<<<<<<< HEAD
        sessionYear: sYrNum,
        sessionStartDate: String(sYrNum),
        sessionEndDate: String(eYrNum),
        sessionName: eYrNum > sYrNum ? `${sYrNum} - ${eYrNum}` : String(sYrNum),
        feePlan: {
          ...offeringForm.feePlan,
          totalEstimate: total
        }
=======
        feePlan: nextFeePlan
>>>>>>> 0b7483f (programs , homework flow)
      };

      if (editingItem) {
        await academicApi.updateOffering(editingItem._id, payload);
        showMsg('success', 'Program Offering updated successfully!');
      } else {
        await academicApi.createOffering(payload);
        showMsg('success', 'New Program Offering created successfully!');
      }
      setModalType(null);
      setModalError('');
      loadAllData();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Operation failed.';
      setModalError(msg);
      showMsg('error', msg);
    } finally {
      setActionLoading(false);
    }
  };

  const executeDelete = async (confirmText, deleteFn, successMessage) => {
    if (!confirm(confirmText)) return;
    try {
      setActionLoading(true);
      await deleteFn();
      showMsg('success', successMessage);
      loadAllData();
    } catch (err) {
      showMsg('error', err?.response?.data?.message || err.message || 'Delete failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteOffering = (id, title) =>
    executeDelete(`Are you sure you want to delete offering "${title}"?`, () => academicApi.deleteOffering(id), 'Offering deleted successfully.');

  const handleDeleteProgram = (id, name) =>
    executeDelete(`Are you sure you want to delete program "${name}"?`, () => academicApi.deleteProgram(id), 'Program deleted successfully.');

  const handleDeleteCategory = (id, name) =>
    executeDelete(`Are you sure you want to delete category "${name}"?`, () => academicApi.deleteCategory(id), 'Category deleted successfully.');

  // Program Modal
  const openProgramModal = (item = null) => {
    try {
      setModalError('');
      if (item) {
        setEditingItem(item);
        const catId = item.category?._id 
          ? String(item.category._id) 
          : (typeof item.category === 'string' ? item.category : '');
        setProgramForm({
          name: item.name || '',
          code: item.code || '',
          qualificationName: item.qualificationName || '',
          category: catId || (Array.isArray(categories) && categories[0]?._id ? String(categories[0]._id) : ''),
          department: item.department || 'Academics',
          description: item.description || '',
          academicPattern: item.academicPattern || 'Annual',
          defaultDuration: item.defaultDuration || '2 Years',
          totalStages: item.totalStages || 2,
          stageType: item.stageType || 'Part',
          status: item.status || 'Active'
        });
      } else {
        setEditingItem(null);
        setProgramForm({
          name: '',
          code: '',
          qualificationName: '',
          category: Array.isArray(categories) && categories[0]?._id ? String(categories[0]._id) : '',
          department: 'Academics',
          description: '',
          academicPattern: 'Annual',
          defaultDuration: '2 Years',
          totalStages: 2,
          stageType: 'Part',
          status: 'Active'
        });
      }
      setModalType('program');
    } catch (err) {
      console.error('Error opening program modal:', err);
      showMsg('error', 'Failed to open program editor: ' + (err.message || ''));
    }
  };

  const handleSaveProgram = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      const payload = {
        ...programForm,
        category: programForm.category ? String(programForm.category) : undefined
      };
      if (editingItem) {
        await academicApi.updateProgram(editingItem._id, payload);
        showMsg('success', 'Program updated successfully!');
      } else {
        await academicApi.createProgram(payload);
        showMsg('success', 'New Program created successfully!');
      }
      setModalType(null);
      setModalError('');
      loadAllData();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Operation failed.';
      setModalError(msg);
      showMsg('error', msg);
    } finally {
      setActionLoading(false);
    }
  };

  // Category Modal
  const openCategoryModal = (item = null) => {
    setModalError('');
    if (item) {
      setEditingItem(item);
      setCategoryForm({
        name: item.name || '',
        code: item.code || '',
        description: item.description || '',
        applicableStageType: item.applicableStageType || 'Semester',
        displayOrder: item.displayOrder || 1,
        status: item.status || 'Active'
      });
    } else {
      setEditingItem(null);
      setCategoryForm({
        name: '',
        code: '',
        description: '',
        applicableStageType: 'Semester',
        displayOrder: categories.length + 1,
        status: 'Active'
      });
    }
    setModalType('category');
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      setActionLoading(true);
      if (editingItem) {
        await academicApi.updateCategory(editingItem._id, categoryForm);
        showMsg('success', 'Category updated successfully!');
      } else {
        await academicApi.createCategory(categoryForm);
        showMsg('success', 'New Category added successfully!');
      }
      setModalType(null);
      setModalError('');
      loadAllData();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Operation failed.';
      setModalError(msg);
      showMsg('error', msg);
    } finally {
      setActionLoading(false);
    }
  };

  // Affiliation Modal
  const openAffiliationModal = (item = null) => {
    setModalError('');
    if (item) {
      setEditingItem(item);
      setAffiliationForm({
        name: item.name || '',
        code: item.code || '',
        type: item.type || 'Technical Board',
        approvalReference: item.approvalReference || '',
        validityFrom: item.validityFrom || '',
        validityTo: item.validityTo || '',
        authorizationStatus: item.authorizationStatus || 'Approved',
        contactPerson: item.contactPerson || '',
        contactPhone: item.contactPhone || '',
        contactEmail: item.contactEmail || ''
      });
    } else {
      setEditingItem(null);
      setAffiliationForm({
        name: '',
        code: '',
        type: 'Technical Board',
        approvalReference: '',
        validityFrom: '',
        validityTo: '',
        authorizationStatus: 'Approved',
        contactPerson: '',
        contactPhone: '',
        contactEmail: ''
      });
    }
    setModalType('affiliation');
  };

  const handleSaveAffiliation = async (e) => {
    e.preventDefault();
    setModalError('');
    const { data, error } = validateAffiliationInput(affiliationForm, editingItem?._id);
    if (error) {
      setModalError(error);
      showMsg('error', error);
      return;
    }

    try {
      setActionLoading(true);
      if (editingItem) {
        await academicApi.updateAffiliation(editingItem._id, data);
        showMsg('success', 'Affiliation updated successfully!');
      } else {
        await academicApi.createAffiliation(data);
        showMsg('success', 'New Affiliation registered successfully!');
      }
      setModalType(null);
      setModalError('');
      loadAllData();
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Operation failed.';
      setModalError(msg);
      showMsg('error', msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteAffiliation = (id, name) =>
    executeDelete(`Are you sure you want to delete affiliation "${name}"?`, () => academicApi.deleteAffiliation(id), 'Affiliation deleted successfully.');

  // Safe Arrays for defensive rendering
  const safeOfferings = Array.isArray(offerings) ? offerings : [];
  const safePrograms = Array.isArray(programs) ? programs : [];
  const safeCategories = Array.isArray(categories) ? categories : [];
  const safeAffiliations = Array.isArray(affiliations) ? affiliations : [];
  const safeCampuses = Array.isArray(campuses) ? campuses : [];
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const safeBatches = Array.isArray(batches) ? batches : [];

  // Filtered Offerings
  const filteredOfferings = safeOfferings.filter(o => {
    if (!o) return false;
    const matchesSearch = !searchQuery || 
      (o.programName && o.programName.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (o.programCode && o.programCode.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (o.affiliationName && o.affiliationName.toLowerCase().includes(searchQuery.toLowerCase()));
    const catId = o.categoryId?._id ? String(o.categoryId._id) : (typeof o.categoryId === 'string' ? o.categoryId : '');
    const matchesCat = filterCategory === 'ALL' || catId === filterCategory;
    return matchesSearch && matchesCat;
  });

  const totalSeats = safeOfferings.reduce((acc, o) => acc + (o?.seatCapacity || 0), 0);
  const totalEnrolled = safeOfferings.reduce((acc, o) => acc + (o?.enrolledCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-zinc-950 flex items-center gap-2.5">
            <GraduationCap className="h-7 w-7 text-[#084A86]" />
            Academic Programs & Offerings
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 font-medium mt-1">
            Configure Academic Hierarchy: Categories, Degrees, Affiliations, Offerings, Batches & Admission Rules.
          </p>
        </div>
        <div className="flex items-center text-xs sm:text-sm text-zinc-500 font-semibold gap-1.5">
          <Link href="/dashboard" className="hover:text-zinc-800 transition-colors">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
          <span className="text-[#084A86] font-bold">Academics</span>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
          <span className="text-zinc-950 font-bold">Programs & Offerings</span>
        </div>
      </div>

      {/* Alert banner if any */}
      {message.text && (
        <div className={`p-4 rounded-xl border flex items-center justify-between shadow-xs font-semibold text-sm ${
          message.type === 'error' 
            ? 'bg-rose-50 border-rose-200 text-rose-800' 
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <div className="flex items-center gap-2">
            {message.type === 'error' ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage({ type: '', text: '' })} className="text-zinc-500 hover:text-zinc-900 text-xs">✕</button>
        </div>
      )}

      {/* Top Live Statistics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Active Offerings</p>
            <p className="text-2xl font-black text-zinc-950 mt-1">{offerings.length}</p>
            <p className="text-[11px] text-emerald-600 font-bold mt-0.5">Approved for admission</p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-blue-50 text-[#084A86] flex items-center justify-center font-bold">
            <Layers className="h-6 w-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Degrees & Programs</p>
            <p className="text-2xl font-black text-zinc-950 mt-1">{programs.length}</p>
            <p className="text-[11px] text-zinc-600 font-semibold mt-0.5">{categories.length} Academic Categories</p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
            <BookOpen className="h-6 w-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Awarding Bodies</p>
            <p className="text-2xl font-black text-zinc-950 mt-1">{safeAffiliations.length}</p>
            <p className="text-[11px] text-emerald-600 font-bold mt-0.5 line-clamp-1">
              {safeAffiliations.slice(0, 4).map(a => a.code).filter(Boolean).join(', ') || 'No bodies registered'}
            </p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
            <Award className="h-6 w-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Seat Capacity</p>
            <p className="text-2xl font-black text-zinc-950 mt-1">{totalEnrolled} / {totalSeats}</p>
            <p className="text-[11px] text-zinc-600 font-semibold mt-0.5">Across all campuses</p>
          </div>
          <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
            <Users className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs p-1.5 flex flex-wrap gap-1.5">
        {[
          { id: 'offerings', label: 'Program Offerings', icon: Layers, count: offerings.length },
          { id: 'programs', label: 'Programs & Degrees', icon: BookOpen, count: programs.length },
          { id: 'categories', label: 'Academic Categories', icon: GraduationCap, count: categories.length },
          { id: 'affiliations', label: 'Affiliations & Awarding Bodies', icon: Award, count: affiliations.length },
          { id: 'batches', label: 'Batches & Shifts', icon: Users, count: batches.length }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer ${
                isActive
                  ? 'bg-zinc-950 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                isActive ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-800'
              }`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Program Offerings */}
      {activeTab === 'offerings' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-zinc-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[240px]">
                <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search offering or board..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-zinc-50 border border-zinc-200 pl-9 pr-3 py-2 rounded-xl text-xs sm:text-sm text-zinc-950 font-medium focus:outline-none focus:ring-2 focus:ring-[#084A86]"
                />
              </div>
              <select
                value={filterCategory}
                onChange={e => setFilterCategory(e.target.value)}
                className="bg-zinc-50 border border-zinc-200 px-3 py-2 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:outline-none focus:ring-2 focus:ring-[#084A86]"
              >
                <option value="ALL">All Academic Categories</option>
                {safeCategories.map(c => (
                  <option key={c._id} value={c._id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={loadAllData}
                disabled={loading}
                className="p-2.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={() => openOfferingModal()}
                className="bg-[#084A86] hover:bg-[#073d6e] text-white px-4 py-2 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Create Program Offering</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="bg-white p-12 rounded-2xl border border-zinc-200 text-center">
              <Loader2 className="h-8 w-8 text-[#084A86] animate-spin mx-auto" />
              <p className="text-zinc-600 text-sm font-bold mt-2">Loading program offerings...</p>
            </div>
          ) : filteredOfferings.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-zinc-200 text-center">
              <Layers className="h-12 w-12 text-zinc-300 mx-auto" />
              <h3 className="text-base font-bold text-zinc-950 mt-2">No Program Offerings Found</h3>
              <p className="text-xs text-zinc-500 mt-1">Create an offering to connect programs to sessions, fees, and seat capacity.</p>
              <button
                onClick={() => openOfferingModal()}
                className="mt-4 bg-[#084A86] text-white px-4 py-2 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" /> Create First Offering
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredOfferings.map(off => {
                const percent = Math.min(100, Math.round(((off.enrolledCount || 0) / (off.seatCapacity || 60)) * 100));
                return (
                  <div 
                    key={off._id}
                    className="bg-white rounded-2xl border border-zinc-200 shadow-xs hover:shadow-md transition-shadow p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-50 text-[#084A86] border border-blue-100">
                          {off.categoryName || 'Program'}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          off.status === 'Approved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {off.status}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-zinc-950 mt-2.5 line-clamp-1" title={off.title}>
                        {off.programName}
                      </h3>
                      <p className="text-xs font-semibold text-zinc-500 mt-0.5">
                        Code: <span className="font-bold text-zinc-900">{off.programCode}</span> · <span className="font-bold text-[#084A86]">{normalizeProgramDuration(off.duration) || off.duration || '2 Year'}</span> ({off.academicPattern})
                      </p>

                      <div className="mt-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-zinc-700 font-medium">
                          <span className="text-zinc-500">Awarding Body:</span>
                          <span className="font-bold text-zinc-950 text-right line-clamp-1">{off.affiliationName}</span>
                        </div>
                        <div className="flex items-center justify-between text-zinc-700 font-medium">
<<<<<<< HEAD
                          <span className="text-zinc-500">Duration & Campus:</span>
                          <span className="font-bold text-zinc-950">{normalizeProgramDuration(off.duration) || off.duration || '2 Year'} · {off.campusName || 'Main Campus'}</span>
=======
                          <span className="text-zinc-500">Session & Campus:</span>
                          <span className="font-bold text-zinc-950">{off.sessionName} · {off.campusName || 'Main Campus'}</span>
>>>>>>> 0b7483f (programs , homework flow)
                        </div>
                        {(off.sessionStartDate || off.sessionEndDate || off.sessionName || off.sessionYear) && (
                          <div className="flex items-center justify-between text-zinc-700 font-medium">
                            <span className="text-zinc-500">Session:</span>
                            <span className="font-mono font-bold text-[#084A86]">{getSessionRangeInfo(off).yearsText}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-zinc-700 font-medium">
                          <span className="text-zinc-500">Est. Total Fee:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-emerald-700">Rs. {Number(off.feePlan?.totalEstimate ?? calcOfferingTotal(off.feePlan)).toLocaleString()}</span>
                            <button
                              type="button"
                              onClick={() => setExpandedFeeCardId(prev => (prev === off._id ? null : off._id))}
                              className="text-[11px] font-bold text-[#084A86] hover:underline cursor-pointer"
                            >
                              {expandedFeeCardId === off._id ? 'Hide Breakdown' : 'Breakdown'}
                            </button>
                          </div>
                        </div>

                        {expandedFeeCardId === off._id && (
                          <div className="mt-2 p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1 text-[11px]">
                            <div className="flex justify-between"><span className="text-zinc-500">Admission Fee</span><span className="font-bold text-zinc-900">Rs. {Number(off.feePlan?.admissionFee || 0).toLocaleString()}</span></div>
                            <div className="flex justify-between"><span className="text-zinc-500">Tuition Fee / Term</span><span className="font-bold text-zinc-900">Rs. {Number(off.feePlan?.tuitionFeePerTerm || 0).toLocaleString()}</span></div>
                            <div className="flex justify-between"><span className="text-zinc-500">Registration Fee</span><span className="font-bold text-zinc-900">Rs. {Number(off.feePlan?.registrationFee || 0).toLocaleString()}</span></div>
                            <div className="flex justify-between"><span className="text-zinc-500">Lab / Practical Fee</span><span className="font-bold text-zinc-900">Rs. {Number(off.feePlan?.labPracticalFee || 0).toLocaleString()}</span></div>
                            <div className="flex justify-between"><span className="text-zinc-500">Exam Fee</span><span className="font-bold text-zinc-900">Rs. {Number(off.feePlan?.examFee || 0).toLocaleString()}</span></div>
                            <div className="flex justify-between"><span className="text-zinc-500">Library Fee</span><span className="font-bold text-zinc-900">Rs. {Number(off.feePlan?.libraryFee || 0).toLocaleString()}</span></div>
                            {Array.isArray(off.feePlan?.customFees) && off.feePlan.customFees.map((cf, idx) => (
                              <div key={idx} className="flex justify-between text-[#084A86]">
                                <span>{cf.name} (Other)</span>
                                <span className="font-bold">Rs. {Number(cf.amount || 0).toLocaleString()}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Capacity Progress Bar */}
                      <div className="mt-4 pt-3 border-t border-zinc-100">
                        <div className="flex items-center justify-between text-xs font-bold mb-1">
                          <span className="text-zinc-500">Seat Capacity</span>
                          <span className="text-zinc-950">{off.enrolledCount || 0} / {off.seatCapacity || 60} ({percent}%)</span>
                        </div>
                        <div className="w-full bg-zinc-100 rounded-full h-2 overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all ${
                              percent >= 90 ? 'bg-rose-500' : percent >= 60 ? 'bg-amber-500' : 'bg-[#084A86]'
                            }`}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-4 mt-3 border-t border-zinc-100">
                      <button
                        onClick={() => openOfferingModal(off)}
                        className="px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        onClick={() => handleDeleteOffering(off._id, off.title)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-bold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Programs & Degrees */}
      {activeTab === 'programs' && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-950">Academic Programs List</h3>
            <button
              onClick={() => openProgramModal()}
              className="bg-[#084A86] hover:bg-[#073d6e] text-white px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Program
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Program Name</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Duration & Pattern</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {safePrograms.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-zinc-500 font-semibold">
                      No academic programs found. Click &quot;Add Program&quot; to create one.
                    </td>
                  </tr>
                ) : safePrograms.map(p => (
                  <tr key={p._id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="px-4 py-3.5 font-bold text-zinc-950">
                      {p.name}
                      {p.qualificationName && (
                        <p className="text-[11px] font-medium text-zinc-500 mt-0.5">{p.qualificationName}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-[#084A86]">{p.code}</td>
                    <td className="px-4 py-3.5 font-semibold text-zinc-800">{p.categoryName || p.category?.name || '—'}</td>
                    <td className="px-4 py-3.5 font-semibold text-zinc-800">{p.defaultDuration} · {p.academicPattern} ({p.totalStages} {p.stageType}s)</td>
                    <td className="px-4 py-3.5 font-medium text-zinc-600">{p.department}</td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          onClick={() => openProgramModal(p)}
                          className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteProgram(p._id, p.name)}
                          disabled={actionLoading}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-50"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Academic Categories */}
      {activeTab === 'categories' && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-950">Academic Categories</h3>
            <button
              onClick={() => openCategoryModal()}
              className="bg-[#084A86] hover:bg-[#073d6e] text-white px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Category
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Category Name</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Stage Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {safeCategories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-zinc-500 font-semibold">
                      No academic categories found. Click &quot;Add Category&quot; to create one.
                    </td>
                  </tr>
                ) : safeCategories.map(c => (
                  <tr key={c._id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="px-4 py-3.5 font-bold text-zinc-950">{c.name}</td>
                    <td className="px-4 py-3.5 font-mono font-bold text-[#084A86]">{c.code}</td>
                    <td className="px-4 py-3.5 text-zinc-600 max-w-xs">{c.description || '—'}</td>
                    <td className="px-4 py-3.5 font-bold text-zinc-800">{c.applicableStageType}</td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          onClick={() => openCategoryModal(c)}
                          className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(c._id, c.name)}
                          disabled={actionLoading}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-50"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Affiliations & Awarding Bodies */}
      {activeTab === 'affiliations' && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-950">Affiliations & Awarding Bodies</h3>
            <button
              onClick={() => openAffiliationModal()}
              className="bg-[#084A86] hover:bg-[#073d6e] text-white px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Affiliation
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Awarding Body / Board</th>
                  <th className="px-4 py-3">Code & Type</th>
                  <th className="px-4 py-3">Approval Reference</th>
                  <th className="px-4 py-3">Validity Dates</th>
                  <th className="px-4 py-3">Authorization</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {safeAffiliations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-zinc-500 font-semibold">
                      No affiliations or awarding bodies registered yet. Click &quot;Add Affiliation&quot; to register one.
                    </td>
                  </tr>
                ) : safeAffiliations.map(a => (
                  <tr key={a._id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="px-4 py-3.5 font-bold text-zinc-950">{a.name}</td>
                    <td className="px-4 py-3.5">
                      <span className="font-mono font-bold text-[#084A86]">{a.code}</span>
                      <p className="text-[11px] font-semibold text-zinc-500">{a.type}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-zinc-700">{a.approvalReference || '—'}</td>
                    <td className="px-4 py-3.5 font-medium text-zinc-600">
                      {a.validityFrom && a.validityTo ? `${a.validityFrom} to ${a.validityTo}` : 'Active / Permanent'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${getAffiliationStatusBadgeClass(a.authorizationStatus)}`}>
                        {a.authorizationStatus}
                      </span>
                    </td>
<<<<<<< HEAD
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          onClick={() => openAffiliationModal(a)}
                          className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteAffiliation(a._id, a.name)}
                          disabled={actionLoading}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-50"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
=======
                    <td className="px-4 py-3.5 text-right space-x-1">
                      <button
                        onClick={() => openAffiliationModal(a)}
                        className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                        title="Edit"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteAffiliation(a._id, a.name)}
                        className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
>>>>>>> 0b7483f (programs , homework flow)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Batches & Shifts */}
      {activeTab === 'batches' && (
        <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-950">Batches & Sections</h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Batch Name</th>
                  <th className="px-4 py-3">Shift</th>
                  <th className="px-4 py-3">Enrolled / Capacity</th>
                  <th className="px-4 py-3">Sections</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {safeBatches.map(b => (
                  <tr key={b._id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="px-4 py-3.5 font-bold text-zinc-950">{b.name}</td>
                    <td className="px-4 py-3.5 font-bold text-blue-700">{b.shift}</td>
                    <td className="px-4 py-3.5 font-bold text-zinc-900">{b.currentEnrolled || 0} / {b.capacity || 60}</td>
                    <td className="px-4 py-3.5 font-semibold text-zinc-700">
                      {Array.isArray(b.sections) ? b.sections.join(', ') : 'A'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODAL: CREATE / EDIT PROGRAM OFFERING
      ────────────────────────────────────────────────────────────────────────────── */}
      {modalType === 'offering' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-zinc-200 overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <h3 className="text-base font-bold text-zinc-950">
                {editingItem ? 'Edit Program Offering' : 'Create Program Offering'}
              </h3>
              <button onClick={() => setModalType(null)} className="text-zinc-400 hover:text-zinc-900 font-bold">✕</button>
            </div>

            <form onSubmit={handleSaveOffering} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <ModalErrorAlert message={modalError} />
              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Select Program *</label>
                <select
                  value={offeringForm.programId}
                  onChange={e => {
                    const nextProgId = e.target.value;
                    const matchedProg = safePrograms.find(p => String(p._id) === nextProgId);
                    const normDur = normalizeProgramDuration(matchedProg?.defaultDuration || '');
                    setOfferingForm(prev => {
                      const nextDuration = (!editingItem && PROGRAM_DURATION_OPTIONS.includes(normDur)) ? normDur : prev.duration;
                      const startYrNum = extractYearNumber(prev.sessionStartYear);
                      const autoEndYr = (!editingItem && startYrNum) ? String(startYrNum + getSessionYearSpan(nextDuration)) : prev.sessionEndYear;
                      return {
                        ...prev,
                        programId: nextProgId,
                        duration: nextDuration,
                        sessionEndYear: autoEndYr
                      };
                    });
                  }}
                  required
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                >
                  <option value="">-- Choose Program --</option>
                  {safePrograms.map(p => (
                    <option key={p._id} value={p._id}>{p.name} ({p.code})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-zinc-900">Affiliation / Awarding Body *</label>
                    <button
                      type="button"
                      onClick={() => setQuickAffModalOpen(true)}
                      className="text-[11px] font-bold text-[#084A86] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add Affiliation
                    </button>
                  </div>
                  <select
                    value={offeringForm.affiliationId}
                    onChange={e => setOfferingForm(prev => ({ ...prev, affiliationId: e.target.value }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  >
                    <option value="">-- Choose Affiliation --</option>
                    {safeAffiliations.map(a => (
                      <option key={a._id} value={a._id}>
                        {a.name} ({a.code}){!ACTIVE_AFFILIATION_STATUSES.includes(a.authorizationStatus) ? ` — ${a.authorizationStatus}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
<<<<<<< HEAD
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Program Duration *</label>
=======
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-zinc-900">Academic Session *</label>
                    <button
                      type="button"
                      onClick={() => openQuickSessionModal()}
                      className="text-[11px] font-bold text-[#084A86] hover:underline flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add / Manage Session
                    </button>
                  </div>
>>>>>>> 0b7483f (programs , homework flow)
                  <select
                    value={offeringForm.duration}
                    onChange={e => {
                      const nextDuration = e.target.value;
                      setOfferingForm(prev => {
                        const startYrNum = extractYearNumber(prev.sessionStartYear);
                        const autoEndYr = startYrNum ? String(startYrNum + getSessionYearSpan(nextDuration)) : prev.sessionEndYear;
                        return {
                          ...prev,
                          duration: nextDuration,
                          sessionEndYear: autoEndYr
                        };
                      });
                    }}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  >
<<<<<<< HEAD
                    {PROGRAM_DURATION_OPTIONS.map(dur => (
                      <option key={dur} value={dur}>{dur}</option>
=======
                    <option value="">-- Choose Session --</option>
                    {safeSessions.map(s => (
                      <option key={s._id} value={s._id}>{formatSessionLabel(s)} {s.isCurrent ? '★ Current' : ''}</option>
>>>>>>> 0b7483f (programs , homework flow)
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Session Start Year *</label>
                  <input
                    type="number"
                    min="2000"
                    max="2099"
                    placeholder="e.g. 2025"
                    value={offeringForm.sessionStartYear}
                    onChange={e => {
                      const nextStart = e.target.value;
                      setOfferingForm(prev => {
                        const sYr = extractYearNumber(nextStart);
                        const autoEndYr = sYr ? String(sYr + getSessionYearSpan(prev.duration)) : prev.sessionEndYear;
                        return {
                          ...prev,
                          sessionStartYear: nextStart,
                          sessionEndYear: autoEndYr
                        };
                      });
                    }}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold font-mono focus:ring-2 focus:ring-[#084A86]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">
                    Session End Year *
                    {offeringForm.sessionStartYear && offeringForm.sessionEndYear && (
                      <span className="ml-2 text-[10px] font-mono text-[#084A86]">
                        ({offeringForm.sessionStartYear} - {offeringForm.sessionEndYear})
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    min="2000"
                    max="2099"
                    placeholder="e.g. 2026"
                    value={offeringForm.sessionEndYear}
                    onChange={e => setOfferingForm(prev => ({ ...prev, sessionEndYear: e.target.value }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold font-mono focus:ring-2 focus:ring-[#084A86]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Campus</label>
                  <select
                    value={offeringForm.campusId}
                    onChange={e => setOfferingForm(prev => ({ ...prev, campusId: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  >
                    {safeCampuses.map(c => (
                      <option key={c._id} value={c._id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Seat Capacity *</label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={offeringForm.seatCapacity}
                    onChange={e => setOfferingForm(prev => ({ ...prev, seatCapacity: parseInt(e.target.value, 10) || 60 }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Curriculum Version</label>
                  <input
                    type="text"
                    value={offeringForm.curriculumVersion}
                    onChange={e => setOfferingForm(prev => ({ ...prev, curriculumVersion: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  />
                </div>
              </div>

              {/* Fee Plan Configuration */}
              <div className="bg-zinc-50 p-4 rounded-2xl border border-zinc-200 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black uppercase text-zinc-900 tracking-wider flex items-center gap-1.5">
                    <CreditCard className="h-4 w-4 text-emerald-700" />
                    Fee Structure & Plan (PKR)
                  </h4>
                  <button
                    type="button"
                    onClick={handleAddCustomFee}
                    className="px-2.5 py-1 rounded-lg bg-white border border-zinc-200 hover:border-[#084A86] text-[#084A86] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Other Fee
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 mb-1">Admission Fee</label>
                    <input
                      type="number"
                      min="0"
                      value={offeringForm?.feePlan?.admissionFee ?? 0}
                      onChange={e => setOfferingForm(prev => ({
                        ...prev,
                        feePlan: { ...(prev.feePlan || {}), admissionFee: Math.max(0, parseFloat(e.target.value) || 0) }
                      }))}
                      className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 mb-1">Tuition Fee / Term</label>
                    <input
                      type="number"
                      min="0"
                      value={offeringForm?.feePlan?.tuitionFeePerTerm ?? 0}
                      onChange={e => setOfferingForm(prev => ({
                        ...prev,
                        feePlan: { ...(prev.feePlan || {}), tuitionFeePerTerm: Math.max(0, parseFloat(e.target.value) || 0) }
                      }))}
                      className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 mb-1">Registration Fee</label>
                    <input
                      type="number"
                      min="0"
                      value={offeringForm?.feePlan?.registrationFee ?? 0}
                      onChange={e => setOfferingForm(prev => ({
                        ...prev,
                        feePlan: { ...(prev.feePlan || {}), registrationFee: Math.max(0, parseFloat(e.target.value) || 0) }
                      }))}
                      className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 mb-1">Lab / Practical Fee</label>
                    <input
                      type="number"
                      min="0"
                      value={offeringForm?.feePlan?.labPracticalFee ?? 0}
                      onChange={e => setOfferingForm(prev => ({
                        ...prev,
                        feePlan: { ...(prev.feePlan || {}), labPracticalFee: Math.max(0, parseFloat(e.target.value) || 0) }
                      }))}
                      className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 mb-1">Exam Fee</label>
                    <input
                      type="number"
                      min="0"
                      value={offeringForm?.feePlan?.examFee ?? 0}
                      onChange={e => setOfferingForm(prev => ({
                        ...prev,
                        feePlan: { ...(prev.feePlan || {}), examFee: Math.max(0, parseFloat(e.target.value) || 0) }
                      }))}
                      className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 mb-1">Library Fee</label>
                    <input
                      type="number"
                      min="0"
                      value={offeringForm?.feePlan?.libraryFee ?? 0}
                      onChange={e => setOfferingForm(prev => ({
                        ...prev,
                        feePlan: { ...(prev.feePlan || {}), libraryFee: Math.max(0, parseFloat(e.target.value) || 0) }
                      }))}
                      className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                    />
                  </div>
                </div>

                {/* Custom / Additional Fees */}
                {Array.isArray(offeringForm?.feePlan?.customFees) && offeringForm.feePlan.customFees.length > 0 && (
                  <div className="pt-2 border-t border-zinc-200/80 space-y-2">
                    <p className="text-[11px] font-bold text-zinc-600 uppercase tracking-wider">Custom / Additional Fees</p>
                    {offeringForm.feePlan.customFees.map((cf, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-6">
                          <input
                            type="text"
                            placeholder="Fee name (e.g. Clinical / Uniform Fee)"
                            value={cf.name || ''}
                            onChange={e => handleCustomFeeChange(idx, 'name', e.target.value)}
                            className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                          />
                        </div>
                        <div className="col-span-4">
                          <input
                            type="number"
                            min="0"
                            placeholder="Amount (PKR)"
                            value={cf.amount ?? 0}
                            onChange={e => handleCustomFeeChange(idx, 'amount', e.target.value)}
                            className="w-full bg-white border border-zinc-200 px-3 py-2 rounded-xl text-xs font-bold text-zinc-950"
                          />
                        </div>
                        <div className="col-span-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomFee(idx)}
                            className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Remove Fee"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-zinc-200/80 flex items-center justify-between text-xs font-bold">
                  <span className="text-zinc-600">Calculated Total Estimate:</span>
                  <span className="text-sm font-black text-emerald-800">
                    Rs. {calcOfferingTotal(offeringForm?.feePlan).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-[#084A86] hover:bg-[#073d6e] text-white px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Offering'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          QUICK MODAL: ADD AFFILIATION (DIRECT FROM OFFERING)
      ────────────────────────────────────────────────────────────────────────────── */}
      {quickAffModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-zinc-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[#084A86]" />
                Add University / Affiliation
              </h3>
              <button 
                type="button" 
                onClick={() => setQuickAffModalOpen(false)} 
                className="text-zinc-400 hover:text-zinc-900 font-bold"
              >✕</button>
            </div>

            <form onSubmit={handleQuickSaveAffiliation} className="p-6 space-y-4">
              <ModalErrorAlert message={modalError} />
              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">University / Board Name *</label>
                <input
                  type="text"
                  placeholder="e.g. University of the Punjab (PU)"
                  value={quickAffForm.name}
                  onChange={e => setQuickAffForm(prev => ({ ...prev, name: e.target.value }))}
                  required
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Affiliation Code *</label>
                  <input
                    type="text"
                    placeholder="e.g. PU, BISE"
                    value={quickAffForm.code}
                    onChange={e => setQuickAffForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Affiliation Type</label>
                  <select
                    value={quickAffForm.type}
                    onChange={e => setQuickAffForm(prev => ({ ...prev, type: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  >
<<<<<<< HEAD
                    {AFFILIATION_ORGANIZATION_TYPES.map(orgType => (
                      <option key={orgType} value={orgType}>{orgType}</option>
                    ))}
=======
                    <option value="University">University</option>
                    <option value="Board of Intermediate & Secondary Education">BISE Board</option>
                    <option value="Technical Board">Technical Board</option>
                    <option value="Council">Council</option>
                    <option value="Medical Council">Medical Council</option>
                    <option value="Pharmacy Council">Pharmacy Council</option>
                    <option value="Nursing Council">Nursing Council</option>
                    <option value="Autonomous Body">Autonomous Body</option>
>>>>>>> 0b7483f (programs , homework flow)
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={quickAffForm.validityFrom}
                    onChange={e => setQuickAffForm(prev => ({ ...prev, validityFrom: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">End Date</label>
                  <input
                    type="date"
                    value={quickAffForm.validityTo}
                    onChange={e => setQuickAffForm(prev => ({ ...prev, validityTo: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Approval Reference / Notification No.</label>
                <input
                  type="text"
                  placeholder="e.g. PU/REG/AFF/2026/891"
                  value={quickAffForm.approvalReference}
                  onChange={e => setQuickAffForm(prev => ({ ...prev, approvalReference: e.target.value }))}
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQuickAffModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-[#084A86] hover:bg-[#073d6e] text-white px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? 'Saving...' : 'Add Affiliation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          QUICK MODAL: ADD / MANAGE ACADEMIC SESSIONS (FLEXIBLE MULTI-YEAR SUPPORT)
      ────────────────────────────────────────────────────────────────────────────── */}
      {quickSessionModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-zinc-200 overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#084A86]" />
                {editingSession ? 'Edit Academic Session' : 'Manage Academic Sessions'}
              </h3>
              <button 
                type="button" 
                onClick={() => { setQuickSessionModalOpen(false); setEditingSession(null); }} 
                className="text-zinc-400 hover:text-zinc-900 font-bold cursor-pointer"
              >✕</button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              <form onSubmit={handleQuickSaveSession} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-900 mb-1">Start Year *</label>
                    <input
                      type="number"
                      min="1990"
                      max="2100"
                      value={quickSessionForm.startYear}
                      onChange={e => {
                        const startYr = parseInt(e.target.value, 10) || '';
                        const currentEnd = parseInt(quickSessionForm.endYear, 10);
                        const prevStart = parseInt(quickSessionForm.startYear, 10) || 2026;
                        const span = currentEnd > prevStart ? (currentEnd - prevStart) : 2;
                        const nextEnd = startYr ? startYr + span : quickSessionForm.endYear;
                        setQuickSessionForm(prev => ({
                          ...prev,
                          startYear: startYr,
                          endYear: nextEnd,
                          name: startYr && nextEnd ? `${startYr}-${nextEnd}` : prev.name,
                          startDate: startYr ? `${startYr}-08-01` : prev.startDate,
                          endDate: nextEnd ? `${nextEnd}-06-30` : prev.endDate
                        }));
                      }}
                      required
                      className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-900 mb-1">End Year *</label>
                    <input
                      type="number"
                      min="1991"
                      max="2110"
                      value={quickSessionForm.endYear}
                      onChange={e => {
                        const endYr = parseInt(e.target.value, 10) || '';
                        const startYr = parseInt(quickSessionForm.startYear, 10);
                        setQuickSessionForm(prev => ({
                          ...prev,
                          endYear: endYr,
                          name: startYr && endYr ? `${startYr}-${endYr}` : prev.name,
                          endDate: endYr ? `${endYr}-06-30` : prev.endDate
                        }));
                      }}
                      required
                      className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                    />
                  </div>
                </div>

                {/* Quick duration presets */}
                <div>
                  <span className="block text-[11px] font-bold text-zinc-500 mb-1.5">Quick Duration Presets</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5].map(dur => {
                      const sYr = parseInt(quickSessionForm.startYear, 10) || 2026;
                      const isSelected = Number(quickSessionForm.endYear) - sYr === dur;
                      return (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => {
                            const nextEnd = sYr + dur;
                            setQuickSessionForm(prev => ({
                              ...prev,
                              endYear: nextEnd,
                              name: `${sYr}-${nextEnd}`,
                              startDate: `${sYr}-08-01`,
                              endDate: `${nextEnd}-06-30`
                            }));
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#084A86] text-white border-[#084A86]'
                              : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                          }`}
                        >
                          {dur} {dur === 1 ? 'Year' : 'Years'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {Number(quickSessionForm.endYear) <= Number(quickSessionForm.startYear) && (
                  <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    End Year must be greater than Start Year.
                  </p>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-zinc-900">Session Label *</label>
                    {Number(quickSessionForm.endYear) > Number(quickSessionForm.startYear) && (
                      <span className="text-[11px] font-bold text-emerald-700">
                        Dropdown preview: {(quickSessionForm.name || `${quickSessionForm.startYear}-${quickSessionForm.endYear}`)} ({quickSessionForm.startYear}) · {Number(quickSessionForm.endYear) - Number(quickSessionForm.startYear)} yr
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. 2026-2030"
                    value={quickSessionForm.name}
                    onChange={e => setQuickSessionForm(prev => ({ ...prev, name: e.target.value }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-900 mb-1">Start Date</label>
                    <input
                      type="date"
                      value={quickSessionForm.startDate}
                      onChange={e => setQuickSessionForm(prev => ({ ...prev, startDate: e.target.value }))}
                      className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-900 mb-1">End Date</label>
                    <input
                      type="date"
                      value={quickSessionForm.endDate}
                      onChange={e => setQuickSessionForm(prev => ({ ...prev, endDate: e.target.value }))}
                      className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!quickSessionForm.isCurrent}
                    onChange={e => setQuickSessionForm(prev => ({ ...prev, isCurrent: e.target.checked }))}
                    className="h-4 w-4 rounded border-zinc-300 accent-[#084A86]"
                  />
                  Mark as Current Active Session
                </label>

                <div className="pt-1 flex items-center justify-end gap-2">
                  {editingSession && (
                    <button
                      type="button"
                      onClick={() => openQuickSessionModal(null)}
                      className="px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      New Session
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setQuickSessionModalOpen(false); setEditingSession(null); }}
                    className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading || Number(quickSessionForm.endYear) <= Number(quickSessionForm.startYear)}
                    className="bg-[#084A86] hover:bg-[#073d6e] text-white px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {actionLoading ? 'Saving...' : editingSession ? 'Update Session' : 'Add Session'}
                  </button>
                </div>
              </form>

              {/* Existing Sessions List */}
              {safeSessions.length > 0 && (
                <div className="pt-4 border-t border-zinc-200 space-y-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-500">
                    Existing Sessions ({safeSessions.length})
                  </h4>
                  <div className="max-h-44 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-2xl">
                    {safeSessions.map(s => (
                      <div key={s._id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-white">
                        <div>
                          <span className="font-bold text-zinc-950">{formatSessionLabel(s)}</span>
                          {s.isCurrent && (
                            <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openQuickSessionModal(s)}
                            className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                            title="Edit Session"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(s)}
                            className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                            title="Delete Session"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODAL: CREATE / EDIT PROGRAM
      ────────────────────────────────────────────────────────────────────────────── */}
      {modalType === 'program' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-zinc-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <h3 className="text-base font-bold text-zinc-950">
                {editingItem ? 'Edit Program' : 'Add New Program'}
              </h3>
              <button onClick={() => setModalType(null)} className="text-zinc-400 hover:text-zinc-900 font-bold">✕</button>
            </div>

            <form onSubmit={handleSaveProgram} className="p-6 space-y-3.5">
              <ModalErrorAlert message={modalError} />
              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Academic Category *</label>
                <select
                  value={programForm.category}
                  onChange={e => setProgramForm(prev => ({ ...prev, category: e.target.value }))}
                  required
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold focus:ring-2 focus:ring-[#084A86]"
                >
                  <option value="">-- Select Category --</option>
                  {safeCategories.map(c => (
                    <option key={c._id} value={c._id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Program Name *</label>
                <input
                  type="text"
                  placeholder="e.g. F.Sc Operation Theater Technology"
                  value={programForm.name}
                  onChange={e => setProgramForm(prev => ({ ...prev, name: e.target.value }))}
                  required
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Program Code *</label>
                  <input
                    type="text"
                    placeholder="e.g. FSC-OTT"
                    value={programForm.code}
                    onChange={e => setProgramForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Default Duration</label>
                  <input
                    type="text"
                    placeholder="e.g. 2 Years / 4 Years"
                    value={programForm.defaultDuration}
                    onChange={e => setProgramForm(prev => ({ ...prev, defaultDuration: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Academic Pattern</label>
                  <select
                    value={programForm.academicPattern}
                    onChange={e => setProgramForm(prev => ({ ...prev, academicPattern: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950"
                  >
                    <option value="Annual">Annual (Parts)</option>
                    <option value="Semester">Semester (Semesters)</option>
                    <option value="Modular">Modular (Modules)</option>
                    <option value="Term">Term Based</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Total Stages</label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={programForm.totalStages}
                    onChange={e => setProgramForm(prev => ({ ...prev, totalStages: parseInt(e.target.value, 10) || 2 }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-[#084A86] hover:bg-[#073d6e] text-white px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Program'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODAL: CREATE / EDIT CATEGORY
      ────────────────────────────────────────────────────────────────────────────── */}
      {modalType === 'category' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-zinc-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <h3 className="text-base font-bold text-zinc-950">
                {editingItem ? 'Edit Category' : 'Add Category'}
              </h3>
              <button onClick={() => setModalType(null)} className="text-zinc-400 hover:text-zinc-900 font-bold">✕</button>
            </div>

            <form onSubmit={handleSaveCategory} className="p-6 space-y-3.5">
              <ModalErrorAlert message={modalError} />
              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Category Name *</label>
                <input
                  type="text"
                  placeholder="e.g. BS / Undergraduate"
                  value={categoryForm.name}
                  onChange={e => setCategoryForm(prev => ({ ...prev, name: e.target.value }))}
                  required
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Category Code *</label>
                  <input
                    type="text"
                    placeholder="e.g. BS"
                    value={categoryForm.code}
                    onChange={e => setCategoryForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Default Stage</label>
                  <select
                    value={categoryForm.applicableStageType}
                    onChange={e => setCategoryForm(prev => ({ ...prev, applicableStageType: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950"
                  >
                    <option value="Semester">Semester</option>
                    <option value="Part">Part (Annual)</option>
                    <option value="Module">Module</option>
                    <option value="Term">Term</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Description</label>
                <textarea
                  rows="2"
                  value={categoryForm.description}
                  onChange={e => setCategoryForm(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2 rounded-xl text-xs text-zinc-950 font-medium"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-[#084A86] hover:bg-[#073d6e] text-white px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          MODAL: CREATE / EDIT AFFILIATION
      ────────────────────────────────────────────────────────────────────────────── */}
      {modalType === 'affiliation' && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-zinc-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
              <h3 className="text-base font-bold text-zinc-950">
                {editingItem ? 'Edit Affiliation' : 'Register Awarding Body'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setModalType(null);
                }}
                className="text-zinc-400 hover:text-zinc-900 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAffiliation} className="p-6 space-y-3.5">
              <ModalErrorAlert message={modalError} />
              <div>
                <label className="block text-xs font-bold text-zinc-900 mb-1">Awarding Body / University / Board *</label>
                <input
                  type="text"
                  placeholder="e.g. Punjab Board of Technical Education"
                  value={affiliationForm.name}
                  onChange={e => setAffiliationForm(prev => ({ ...prev, name: e.target.value }))}
                  required
                  className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm text-zinc-950 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Code *</label>
                  <input
                    type="text"
                    placeholder="e.g. PBTE"
                    value={affiliationForm.code}
                    onChange={e => setAffiliationForm(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    required
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Organization Type</label>
                  <select
                    value={affiliationForm.type}
                    onChange={e => setAffiliationForm(prev => ({ ...prev, type: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950"
                  >
                    {AFFILIATION_ORGANIZATION_TYPES.map(orgType => (
                      <option key={orgType} value={orgType}>{orgType}</option>
                    ))}
                    {affiliationForm.type && !AFFILIATION_ORGANIZATION_TYPES.includes(affiliationForm.type) && (
                      <option value={affiliationForm.type}>{affiliationForm.type}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Approval Reference</label>
                  <input
                    type="text"
                    placeholder="e.g. PBTE/REG/2024/7712"
                    value={affiliationForm.approvalReference}
                    onChange={e => setAffiliationForm(prev => ({ ...prev, approvalReference: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-900 mb-1">Authorization Status</label>
                  <select
                    value={affiliationForm.authorizationStatus}
                    onChange={e => setAffiliationForm(prev => ({ ...prev, authorizationStatus: e.target.value }))}
                    className="w-full bg-zinc-50 border border-zinc-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-zinc-950"
                  >
                    {AFFILIATION_AUTHORIZATION_STATUSES.map(status => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                    {affiliationForm.authorizationStatus && !AFFILIATION_AUTHORIZATION_STATUSES.includes(affiliationForm.authorizationStatus) && (
                      <option value={affiliationForm.authorizationStatus}>{affiliationForm.authorizationStatus}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalError('');
                    setModalType(null);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-bold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-[#084A86] hover:bg-[#073d6e] text-white px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? 'Saving...' : editingItem ? 'Save Changes' : 'Register Affiliation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

class AcademicProgramsErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('AcademicProgramsErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-3xl border border-rose-200 shadow-lg text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-zinc-950">Academic Programs Temporarily Unavailable</h2>
            <p className="text-xs text-zinc-600 mt-1">
              A temporary display issue occurred while rendering the program hierarchy. Click below to reload cleanly.
            </p>
          </div>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null });
              if (typeof window !== 'undefined') window.location.reload();
            }}
            className="inline-flex items-center gap-2 bg-[#084A86] text-white px-5 py-2.5 rounded-xl text-xs font-bold hover:bg-[#073d6e] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Reload Academic Programs
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AcademicProgramsPageWithBoundary() {
  return (
    <AcademicProgramsErrorBoundary>
      <AcademicProgramsPage />
    </AcademicProgramsErrorBoundary>
  );
}
