'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ChevronRight, X, Save, Loader2, CheckCircle2, Settings } from 'lucide-react';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const DEFAULT_TAGS = [
  { id: 'prefix', label: 'prefix' },
  { id: 'admission', label: 'Admission No' },
  { id: 'class', label: 'Class' },
  { id: 'section', label: 'Section' }
];

const ALL_METHODS = ['Cash', 'Bank Deposit', 'Bank Transfer', 'Cheque', 'JazzCash', 'Easypaisa', 'Other'];

export default function FeesInvoiceSettingsPage() {
  const [tags, setTags] = useState(DEFAULT_TAGS);
  const [newPosition, setNewPosition] = useState('');
  const [formData, setFormData] = useState({
    uniqueIdStart: '001',
    prefix: 'PRC',
    classLimit: '3',
    sectionLimit: '1',
    admissionNoLimit: '4',
    invoicePrefix: 'INV',
    receiptPrefix: 'REC',
    defaultBillingFrequency: 'Monthly',
    defaultDueDay: 10,
    defaultLateFineAmount: 0,
    currencySymbol: 'Rs.',
    enabledPaymentMethods: ALL_METHODS,
    autoNotifyOnInvoice: true,
    autoNotifyOnReceipt: true
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    const loadSettings = async () => {
      try {
        setLoading(true);
        const res = await api.get('/setting');
        if (res?.success && res.data?.feeInvoiceSettings) {
          const s = res.data.feeInvoiceSettings;
          if (Array.isArray(s.tags) && s.tags.length > 0) setTags(s.tags);
          setFormData(prev => ({
            ...prev,
            uniqueIdStart: s.uniqueIdStart || '001',
            prefix: s.prefix || 'PRC',
            classLimit: s.classLimit || '3',
            sectionLimit: s.sectionLimit || '1',
            admissionNoLimit: s.admissionNoLimit || '4',
            invoicePrefix: s.invoicePrefix || 'INV',
            receiptPrefix: s.receiptPrefix || 'REC',
            defaultBillingFrequency: s.defaultBillingFrequency || 'Monthly',
            defaultDueDay: Number(s.defaultDueDay || 10),
            defaultLateFineAmount: Number(s.defaultLateFineAmount || 0),
            currencySymbol: s.currencySymbol || res.data.currencySymbol || 'Rs.',
            enabledPaymentMethods: Array.isArray(s.enabledPaymentMethods) && s.enabledPaymentMethods.length > 0
              ? s.enabledPaymentMethods
              : ALL_METHODS,
            autoNotifyOnInvoice: s.autoNotifyOnInvoice !== undefined ? Boolean(s.autoNotifyOnInvoice) : true,
            autoNotifyOnReceipt: s.autoNotifyOnReceipt !== undefined ? Boolean(s.autoNotifyOnReceipt) : true
          }));
        }
      } catch (e) {
        console.error('Failed to load fee invoice settings:', e);
      } finally {
        setLoading(false);
      }
    };
    loadSettings();
  }, []);

  const removeTag = (id) => setTags(prev => prev.filter(t => t.id !== id));
  const addTag = (e) => {
    if (e.key === 'Enter' && newPosition.trim()) {
      const label = newPosition.trim();
      setTags(prev => [...prev, { id: label.toLowerCase().replace(/\s+/g, '-') + '-' + Date.now(), label }]);
      setNewPosition('');
    }
  };

  const toggleMethod = (method) => {
    setFormData(prev => {
      const exists = prev.enabledPaymentMethods.includes(method);
      const next = exists
        ? prev.enabledPaymentMethods.filter(m => m !== method)
        : [...prev.enabledPaymentMethods, method];
      return { ...prev, enabledPaymentMethods: next.length > 0 ? next : ['Cash'] };
    });
  };

  const buildPreview = () => {
    const parts = tags.map(t => {
      if (t.id === 'prefix') return formData.prefix || 'PRC';
      if (t.id === 'admission') return formData.uniqueIdStart || '001';
      if (t.id === 'class') return 'OTT';
      if (t.id === 'section') return 'A';
      return t.label;
    });
    return parts.join('-') || '—';
  };

  const handleUpdate = async () => {
    try {
      setSaving(true);
      const res = await api.put('/setting', {
        currencySymbol: formData.currencySymbol,
        feeInvoiceSettings: {
          ...formData,
          tags
        }
      });
      if (res?.success) {
        setSuccessMsg('Fees & Billing Settings saved cleanly!');
        setTimeout(() => setSuccessMsg(''), 3500);
      } else {
        alert(res?.message || 'Failed to update settings');
      }
    } catch (err) {
      alert(err.message || 'Error updating fees invoice settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-zinc-950">
      {successMsg && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-xl text-xs font-bold">
          <CheckCircle2 className="h-4 w-4" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-950 flex items-center gap-2">
            <Settings className="h-6 w-6 text-[#084A86]" />
            Fees Billing &amp; Invoice Settings
          </h1>
          <div className="flex items-center gap-1 text-xs text-zinc-500 mt-1">
            <Link href="/dashboard" className="hover:text-zinc-800">Dashboard</Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <Link href="/dashboard/fees" className="hover:text-zinc-800">Fees</Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-zinc-950 font-bold">Fees Settings</span>
          </div>
        </div>
        <Button
          onClick={handleUpdate}
          disabled={saving}
          style={{ backgroundColor: '#084A86' }}
          className="text-white font-bold text-xs h-10 px-6 rounded-xl cursor-pointer"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Save className="h-4 w-4 mr-1.5" />}
          {saving ? 'Saving...' : 'Save Fees Settings'}
        </Button>
      </div>

      {loading ? (
        <div className="py-16 text-center text-xs text-zinc-400">Loading settings...</div>
      ) : (
        <>
          {/* Sequential Prefixes & Billing Defaults */}
          <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5 shadow-xs">
            <h2 className="text-sm font-bold text-zinc-950 border-b border-zinc-100 pb-2">
              Sequential Numbering, Billing Cycle &amp; Late Fee Policies
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Invoice Prefix (INV-YYYY-000001)</label>
                <Input
                  value={formData.invoicePrefix}
                  onChange={e => setFormData({ ...formData, invoicePrefix: e.target.value.toUpperCase() })}
                  className="h-9 font-mono font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Receipt Prefix (REC-YYYY-000001)</label>
                <Input
                  value={formData.receiptPrefix}
                  onChange={e => setFormData({ ...formData, receiptPrefix: e.target.value.toUpperCase() })}
                  className="h-9 font-mono font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Default Billing Cycle</label>
                <select
                  value={formData.defaultBillingFrequency}
                  onChange={e => setFormData({ ...formData, defaultBillingFrequency: e.target.value })}
                  className="w-full h-9 border border-zinc-200 rounded-lg px-2 bg-white"
                >
                  <option value="Monthly">Monthly</option>
                  <option value="Semester Wise">Semester Wise</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Annual">Annual</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Default Due Day of Month (1–28)</label>
                <Input
                  type="number"
                  min={1}
                  max={28}
                  value={formData.defaultDueDay}
                  onChange={e => setFormData({ ...formData, defaultDueDay: Number(e.target.value) || 10 })}
                  className="h-9 font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Default Late Fine (Rs.)</label>
                <Input
                  type="number"
                  min={0}
                  value={formData.defaultLateFineAmount}
                  onChange={e => setFormData({ ...formData, defaultLateFineAmount: Number(e.target.value) || 0 })}
                  className="h-9 font-mono"
                />
              </div>
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Currency Symbol</label>
                <Input
                  value={formData.currencySymbol}
                  onChange={e => setFormData({ ...formData, currencySymbol: e.target.value })}
                  className="h-9 font-bold"
                />
              </div>
              <div className="sm:col-span-2 flex items-end gap-4 pb-1">
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.autoNotifyOnInvoice}
                    onChange={e => setFormData({ ...formData, autoNotifyOnInvoice: e.target.checked })}
                  />
                  Notify on Invoice Issue
                </label>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.autoNotifyOnReceipt}
                    onChange={e => setFormData({ ...formData, autoNotifyOnReceipt: e.target.checked })}
                  />
                  Notify on Confirmed Receipt
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-100">
              <label className="text-xs font-bold text-zinc-700 block mb-2">Enabled Payment Channels</label>
              <div className="flex flex-wrap gap-2">
                {ALL_METHODS.map(m => {
                  const active = formData.enabledPaymentMethods.includes(m);
                  return (
                    <button
                      type="button"
                      key={m}
                      onClick={() => toggleMethod(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        active ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-zinc-50 text-zinc-500 border-zinc-200'
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Existing Challan Pattern Generator */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-zinc-200 shadow-xs rounded-xl p-6 space-y-4">
              <h2 className="text-sm font-bold text-zinc-950">Challan Reference Pattern Tags</h2>
              <div className="flex flex-wrap gap-2">
                {tags.map(tag => (
                  <span key={tag.id} className="flex items-center gap-1.5 bg-zinc-100 border border-zinc-200 text-xs font-semibold px-2.5 py-1 rounded-md">
                    {tag.label}
                    <button onClick={() => removeTag(tag.id)} className="text-zinc-400 hover:text-rose-600 cursor-pointer"><X size={12} /></button>
                  </span>
                ))}
              </div>
              <Input
                placeholder="Type extra tag keyword and press Enter..."
                value={newPosition}
                onChange={e => setNewPosition(e.target.value)}
                onKeyDown={addTag}
                className="h-9 text-xs"
              />
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Challan Prefix</label>
                  <Input value={formData.prefix} onChange={e => setFormData({ ...formData, prefix: e.target.value })} className="h-9" />
                </div>
                <div>
                  <label className="font-bold text-zinc-700 block mb-1">Unique ID Start</label>
                  <Input value={formData.uniqueIdStart} onChange={e => setFormData({ ...formData, uniqueIdStart: e.target.value })} className="h-9" />
                </div>
              </div>
            </div>

            <div className="bg-white border border-zinc-200 shadow-xs rounded-xl p-6 flex flex-col justify-between">
              <div>
                <h2 className="text-sm font-bold text-zinc-950 mb-4">Generated Pattern Preview</h2>
                <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-5 text-center space-y-2">
                  <div className="text-xs text-zinc-500">Invoice Format: <strong className="font-mono text-[#084A86]">{formData.invoicePrefix || 'INV'}-2026-000001</strong></div>
                  <div className="text-xs text-zinc-500">Official Receipt: <strong className="font-mono text-emerald-700">{formData.receiptPrefix || 'REC'}-2026-000001</strong></div>
                  <div className="text-lg font-black text-zinc-900 font-mono pt-1">Challan Tag: {buildPreview()}</div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
