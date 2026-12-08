'use client';

import Link from 'next/link';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ChevronRight,
  Search,
  RotateCcw,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Users,
  DollarSign,
  History,
  X
} from 'lucide-react';
import { formatDateDMY } from '@/lib/utils';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import TableExportToolbar from '@/components/ui/TableExportToolbar';

export default function FeesCarryForwardPage() {
  const [activeTab, setActiveTab] = useState('wizard'); // 'wizard' | 'history'
  const [sourceSession, setSourceSession] = useState('2025');
  const [targetSession, setTargetSession] = useState('2026');
  const [filterClass, setFilterClass] = useState('ALL');
  const [filterSection, setFilterSection] = useState('ALL');
  const [search, setSearch] = useState('');

  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [rows, setRows] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const [carryAmounts, setCarryAmounts] = useState({});
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    api.get('/class').then(r => r?.success && Array.isArray(r.data) && setClasses(r.data)).catch(() => {});
  }, []);

  const fetchCarryData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/fees/carry-forward', {
        params: { sourceSession, class: filterClass, section: filterSection, search }
      });
      if (res?.success) {
        const list = res.data || [];
        setRows(list);
        if (Array.isArray(res.batches)) setBatches(res.batches);
        if (Array.isArray(res.sessions)) setSessions(res.sessions);

        const amts = {};
        const sel = new Set();
        for (const r of list) {
          amts[r._id] = r.previousBalance || 0;
          if ((r.previousBalance || 0) > 0) sel.add(r._id);
        }
        setCarryAmounts(amts);
        setSelectedIds(sel);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load carry forward candidates', 'error');
    } finally {
      setLoading(false);
    }
  }, [sourceSession, filterClass, filterSection, search]);

  useEffect(() => {
    const t = setTimeout(() => fetchCarryData(), 200);
    return () => clearTimeout(t);
  }, [fetchCarryData]);

  const toggleSelect = (id) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleAllEligible = () => {
    const eligible = rows.filter(r => r.previousBalance > 0);
    if (selectedIds.size === eligible.length && eligible.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(eligible.map(r => r._id)));
    }
  };

  const selectedItems = useMemo(() => {
    return rows
      .filter(r => selectedIds.has(r._id))
      .map(r => ({
        studentId: r._id,
        admissionNo: r.admissionNo,
        studentName: r.studentName,
        className: r.className,
        section: r.section,
        sourceInvoiceIds: r.eligibleInvoiceIds || [],
        previousBalance: r.previousBalance,
        carryForwardAmount: Math.max(0, Number(carryAmounts[r._id] ?? r.previousBalance) || 0)
      }))
      .filter(i => i.carryForwardAmount > 0);
  }, [rows, selectedIds, carryAmounts]);

  const totalProposedTransfer = useMemo(() => {
    return selectedItems.reduce((s, i) => s + i.carryForwardAmount, 0);
  }, [selectedItems]);

  const handleConfirmExecute = async () => {
    if (sourceSession.trim().toLowerCase() === targetSession.trim().toLowerCase()) {
      showToast('Source and Target sessions must be different.', 'error');
      return;
    }
    try {
      setSubmitting(true);
      const res = await api.post('/fees/carry-forward', {
        sourceSessionName: sourceSession,
        targetSessionName: targetSession,
        filterClass: filterClass === 'ALL' ? '' : filterClass,
        filterSection: filterSection === 'ALL' ? '' : filterSection,
        notes,
        items: selectedItems
      });
      if (res?.success) {
        showToast(res.message || 'Carry forward completed cleanly.');
        setConfirmOpen(false);
        setNotes('');
        fetchCarryData();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Carry forward failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-5 right-5 z-[60] flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold ${
          toast.type === 'error' ? 'bg-rose-600 text-white border-rose-700' : 'bg-emerald-600 text-white border-emerald-700'
        }`}>
          {toast.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 tracking-tight flex items-center gap-2">
            <ArrowRight className="h-6 w-6 text-[#084A86]" />
            Fees Carry Forward &amp; Session Rollover
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Safely transfer verified unpaid balances from a source academic session to a target session with duplicate rollover protection and full Student Ledger audit trail.
          </p>
        </div>
        <div className="flex items-center text-xs text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-600">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <Link href="/dashboard/fees" className="hover:text-zinc-600">Fees</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="text-zinc-950 font-bold">Carry Forward</span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex bg-zinc-100 p-1 rounded-xl border border-zinc-200">
        <button
          onClick={() => setActiveTab('wizard')}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
            activeTab === 'wizard' ? 'bg-[#084A86] text-white' : 'text-zinc-600'
          }`}
        >
          Rollover Eligibility &amp; Transfer
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
            activeTab === 'history' ? 'bg-[#084A86] text-white' : 'text-zinc-600'
          }`}
        >
          Carry-Forward Batch History ({batches.length})
        </button>
      </div>

      {activeTab === 'wizard' ? (
        <>
          {/* Source -> Target Config + Filters */}
          <div className="bg-white border border-zinc-200 rounded-xl p-4 space-y-4 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Source Session / Year</label>
                <Input
                  value={sourceSession}
                  onChange={e => setSourceSession(e.target.value)}
                  placeholder="e.g. 2025 or Session 2025-26"
                  className="h-9 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Target Session / Year</label>
                <Input
                  value={targetSession}
                  onChange={e => setTargetSession(e.target.value)}
                  placeholder="e.g. 2026 or Session 2026-27"
                  className="h-9 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Class / Program</label>
                <select
                  value={filterClass}
                  onChange={e => setFilterClass(e.target.value)}
                  className="w-full h-9 text-xs border border-zinc-200 rounded-lg px-2 bg-white"
                >
                  <option value="ALL">All Programs / Classes</option>
                  {classes.map(c => <option key={c._id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Search Student</label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Name / Admission No..."
                    className="pl-8 h-9 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-end gap-2">
                <Button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={selectedItems.length === 0}
                  style={{ backgroundColor: '#084A86' }}
                  className="w-full h-9 text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  Preview &amp; Carry Forward ({selectedItems.length})
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-zinc-600">
                  Selected Students: <strong className="text-zinc-950">{selectedItems.length}</strong>
                </span>
                <span className="text-zinc-600">
                  Total Transfer Value: <strong className="font-mono text-rose-700 text-sm">Rs. {totalProposedTransfer.toLocaleString()}</strong>
                </span>
              </div>
              <TableExportToolbar
                data={rows}
                columns={[
                  { key: 'admissionNo', label: 'Adm No' },
                  { key: 'studentName', label: 'Student' },
                  { key: 'className', label: 'Program' },
                  { key: 'previousBalance', label: 'Eligible Balance' },
                  { key: 'status', label: 'Status' }
                ]}
                title="Carry Forward Eligibility"
              />
            </div>
          </div>

          {/* Students Table */}
          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                  <tr>
                    <th className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={rows.filter(r => r.previousBalance > 0).length > 0 && selectedIds.size === rows.filter(r => r.previousBalance > 0).length}
                        onChange={toggleAllEligible}
                      />
                    </th>
                    <th className="px-4 py-3">Student &amp; Adm No</th>
                    <th className="px-4 py-3">Program &amp; Session</th>
                    <th className="px-4 py-3 text-right">Eligible Open Invoices</th>
                    <th className="px-4 py-3 text-right">Source Balance</th>
                    <th className="px-4 py-3 text-right">Editable Transfer Amt</th>
                    <th className="px-4 py-3">Notes / Pending Slips</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    <tr><td colSpan="7" className="px-4 py-10 text-center text-zinc-400">Checking eligible arrears...</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan="7" className="px-4 py-10 text-center text-zinc-400">No students found for this filter.</td></tr>
                  ) : rows.map(st => (
                    <tr key={st._id} className="hover:bg-blue-50/30">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          disabled={st.previousBalance <= 0}
                          checked={selectedIds.has(st._id)}
                          onChange={() => toggleSelect(st._id)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-zinc-950">{st.studentName}</div>
                        <div className="text-[10px] font-mono text-zinc-500">{st.admissionNo}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{st.programName || st.className} ({st.section})</div>
                        <div className="text-[10px] text-zinc-500">{st.sessionName}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{st.eligibleInvoiceCount || 0}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-rose-700">
                        Rs. {Number(st.previousBalance || 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Input
                          type="number"
                          min="0"
                          disabled={st.previousBalance <= 0}
                          value={carryAmounts[st._id] ?? st.previousBalance}
                          onChange={e => setCarryAmounts({ ...carryAmounts, [st._id]: e.target.value })}
                          className="h-8 w-28 ml-auto text-right font-mono font-bold text-xs"
                        />
                      </td>
                      <td className="px-4 py-3">
                        {st.pendingBankDepositAmount > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                            Rs. {st.pendingBankDepositAmount.toLocaleString()} Pending Bank Slip Excluded
                          </span>
                        ) : (
                          <span className="text-zinc-400 text-[11px]">{st.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* BATCH HISTORY */
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Batch No &amp; Date</th>
                  <th className="px-4 py-3">Rollover Transition</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  <th className="px-4 py-3 text-right">Amount Transferred</th>
                  <th className="px-4 py-3">Executed By</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {batches.length === 0 ? (
                  <tr><td colSpan="6" className="px-4 py-10 text-center text-zinc-400">No carry-forward rollover batches executed yet.</td></tr>
                ) : batches.map(b => (
                  <tr key={b._id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-[#084A86]">{b.batchNo}</div>
                      <div className="text-[10px] text-zinc-500">{formatDateDMY(b.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-zinc-900">
                      {b.sourceSessionName} &rarr; {b.targetSessionName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">{b.totalStudents}</td>
                    <td className="px-4 py-3 text-right font-mono font-black text-rose-700">
                      Rs. {Number(b.totalAmountTransferred || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-zinc-600">{b.createdByName}</td>
                    <td className="px-4 py-3 text-zinc-500">{b.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PREVIEW CONFIRMATION MODAL */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 bg-[#084A86] text-white">
              <h3 className="text-base font-bold">Confirm Carry Forward Transfer</h3>
              <button onClick={() => setConfirmOpen(false)} className="p-1 rounded hover:bg-white/15 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-1">
                <div><strong>Source Session:</strong> {sourceSession} &rarr; <strong>Target Session:</strong> {targetSession}</div>
                <div><strong>Students Selected:</strong> {selectedItems.length}</div>
                <div><strong>Total Carry-Forward Amount:</strong> <span className="font-mono font-black text-[#084A86]">Rs. {totalProposedTransfer.toLocaleString()}</span></div>
              </div>
              <p className="text-zinc-600">
                Executing this batch creates labeled carry-forward invoices in <strong>{targetSession}</strong>, marks source open invoices as rolled over to prevent double counting, and posts balanced Student Ledger entries.
              </p>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Batch Audit Notes (Optional)</label>
                <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Annual year-end dues rollover" className="h-9 text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
                <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)} className="text-xs cursor-pointer">Cancel</Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmExecute}
                  style={{ backgroundColor: '#084A86' }}
                  className="text-white text-xs font-bold cursor-pointer"
                >
                  {submitting ? 'Transferring...' : 'Execute Carry-Forward Batch'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
