'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import api from '@/services/api';
import {
  ChevronRight,
  Shield,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const PERM_COLUMNS = [
  { key: 'view', label: 'View' },
  { key: 'configure', label: 'Fee Setup' },
  { key: 'assign', label: 'Assign Plan' },
  { key: 'invoice', label: 'Invoices' },
  { key: 'collect', label: 'Collect' },
  { key: 'bankVerify', label: 'Bank Verify' },
  { key: 'discount', label: 'Discount' },
  { key: 'fineWaive', label: 'Waive Fine' },
  { key: 'carryForward', label: 'Carry Fwd' },
  { key: 'cancelInvoice', label: 'Cancel Inv' },
  { key: 'reversePayment', label: 'Reverse Pay' },
  { key: 'reports', label: 'Reports' }
];

const ROLES_ORDER = ['Super Admin', 'Admin', 'Finance Manager', 'Accountant', 'Cashier'];

export default function DueFeesPermissionPage() {
  const [matrix, setMatrix] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [dirty, setDirty] = useState(false);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchPermissions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/role/due-fees-permission');
      if (res?.success && res.matrix) {
        setMatrix(res.matrix);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load fee permissions', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPermissions();
  }, [fetchPermissions]);

  const togglePerm = (role, key) => {
    if (role === 'Super Admin') return;
    setMatrix(prev => ({
      ...prev,
      [role]: {
        ...(prev[role] || {}),
        [key]: !(prev[role]?.[key])
      }
    }));
    setDirty(true);
  };

  const updateMaxDiscount = (role, value) => {
    if (role === 'Super Admin') return;
    setMatrix(prev => ({
      ...prev,
      [role]: {
        ...(prev[role] || {}),
        maxDiscountAmount: Math.max(0, Number(value) || 0)
      }
    }));
    setDirty(true);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      // Also mirror basic dueFeesPermissions list for legacy sidebar widgets
      const legacyPermissions = ROLES_ORDER.map((r, i) => ({
        roleId: String(i + 1),
        roleName: r,
        canViewDueFees: Boolean(matrix[r]?.view),
        canCollectDueFees: Boolean(matrix[r]?.collect),
        canSendReminders: Boolean(matrix[r]?.invoice)
      }));
      const res = await api.post('/role/due-fees-permission', {
        matrix,
        permissions: legacyPermissions
      });
      if (res?.success) {
        showToast('Fees Role Permissions matrix saved and enforced live!');
        setDirty(false);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Only Super Admin / Admin can save permissions', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-white text-xs font-bold ${
          toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
        }`}>
          {toast.type === 'error' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          {toast.msg}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2">
            <Shield className="h-6 w-6 text-[#084A86]" />
            Fees Management Role &amp; Permission Control
          </h1>
          <div className="flex items-center gap-1 text-xs text-zinc-500 mt-1">
            <Link href="/dashboard" className="hover:text-[#084A86]">Dashboard</Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span>Roles</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-zinc-950 font-bold">Fees Permissions</span>
          </div>
        </div>
        <Button
          onClick={handleSave}
          disabled={saving || !dirty}
          style={{ backgroundColor: '#084A86' }}
          className="text-white text-xs font-bold h-9 px-5 rounded-xl cursor-pointer disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Save className="h-4 w-4 mr-1.5" />}
          {saving ? 'Saving...' : 'Save Role Matrix'}
        </Button>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-[#084A86]">
        <strong>Server-Enforced Security:</strong> Every API endpoint under <code className="font-mono">/api/fees*</code>, <code className="font-mono">/api/fees-invoice*</code>, and <code className="font-mono">/api/bank-payment*</code> checks these permissions directly against the database. Cashiers are restricted from configuring structures, cancelling invoices, reversing payments, or applying discounts beyond configured limits.
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
              <tr>
                <th className="px-4 py-3 sticky left-0 bg-zinc-50">ERP Role</th>
                {PERM_COLUMNS.map(col => (
                  <th key={col.key} className="px-3 py-3 text-center whitespace-nowrap">{col.label}</th>
                ))}
                <th className="px-4 py-3 text-right whitespace-nowrap">Max Discount Cap (Rs.)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr><td colSpan={PERM_COLUMNS.length + 2} className="px-4 py-10 text-center text-zinc-400">Loading permissions matrix...</td></tr>
              ) : ROLES_ORDER.map(role => {
                const cfg = matrix[role] || {};
                const isSuper = role === 'Super Admin';
                return (
                  <tr key={role} className="hover:bg-blue-50/30">
                    <td className="px-4 py-3 font-bold text-zinc-950 sticky left-0 bg-white">
                      {role}
                      {isSuper && <div className="text-[9px] text-emerald-700 font-semibold">Full Authority</div>}
                    </td>
                    {PERM_COLUMNS.map(col => (
                      <td key={col.key} className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          disabled={isSuper}
                          checked={Boolean(cfg[col.key])}
                          onChange={() => togglePerm(role, col.key)}
                          className="h-4 w-4 accent-[#084A86] cursor-pointer disabled:opacity-60"
                        />
                      </td>
                    ))}
                    <td className="px-4 py-3 text-right">
                      <Input
                        type="number"
                        min="0"
                        disabled={isSuper}
                        value={cfg.maxDiscountAmount ?? 0}
                        onChange={e => updateMaxDiscount(role, e.target.value)}
                        className="h-8 w-28 ml-auto text-right font-mono text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
