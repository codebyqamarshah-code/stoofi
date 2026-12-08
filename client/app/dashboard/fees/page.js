'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Layers,
  Tag,
  FileText,
  Building,
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  Search,
  Wallet,
  Sparkles,
  UserCheck,
  FileBarChart,
  Settings,
  Shield
} from 'lucide-react';
import api from '@/services/api';
import TableExportToolbar from '@/components/ui/TableExportToolbar';
import { Input } from '@/components/ui/input';

export default function FeesDashboardPage() {
  const [invoices, setInvoices] = useState([]);
  const [reportSummary, setReportSummary] = useState({
    totalInvoiced: 0,
    totalCollected: 0,
    totalOutstanding: 0,
    pendingBankCount: 0,
    totalInvoices: 0
  });
  const [counts, setCounts] = useState({ groups: 0, types: 0, structures: 0, assignments: 0 });
  const [loading, setLoading] = useState(true);
  const [searchTxn, setSearchTxn] = useState('');

  useEffect(() => {
    const fetchFeesData = async () => {
      try {
        setLoading(true);
        const [invRes, repRes, grpRes, typeRes, strRes, asgRes] = await Promise.all([
          api.get('/fees-invoice?limit=25').catch(() => null),
          api.get('/report/fees?type=overview').catch(() => null),
          api.get('/fees/group').catch(() => null),
          api.get('/fees/type').catch(() => null),
          api.get('/fees/structure').catch(() => null),
          api.get('/fees/assignments').catch(() => null)
        ]);

        if (invRes?.success && Array.isArray(invRes.data)) setInvoices(invRes.data);
        if (repRes?.success && repRes.summary) setReportSummary(repRes.summary);
        setCounts({
          groups: grpRes?.data?.length || 0,
          types: typeRes?.data?.length || 0,
          structures: strRes?.data?.length || 0,
          assignments: asgRes?.data?.length || 0
        });
      } catch (e) {
        console.error('Fees overview fetch error:', e);
      } finally {
        setLoading(false);
      }
    };
    fetchFeesData();
  }, []);

  const filteredRecent = useMemo(() => {
    if (!searchTxn.trim()) return invoices.slice(0, 10);
    const q = searchTxn.toLowerCase().trim();
    return invoices.filter(inv =>
      (inv.student || '').toLowerCase().includes(q) ||
      (inv.admissionNo || '').toLowerCase().includes(q) ||
      (inv.invoiceNo || '').toLowerCase().includes(q) ||
      (inv.feeType || '').toLowerCase().includes(q)
    ).slice(0, 10);
  }, [invoices, searchTxn]);

  const modules = [
    { title: 'Fees Collection', desc: 'Collect payments, issue receipts & ledgers', href: '/dashboard/fees/collection', icon: Wallet, badge: `${reportSummary.totalInvoices || 0} Invoices` },
    { title: 'Fees Invoice', desc: 'Manual, bulk Monthly/Semester & Drafts', href: '/dashboard/fees/invoice', icon: FileText, badge: 'INV Billing' },
    { title: 'Fee Structures', desc: 'Program & Session tuition fee plans', href: '/dashboard/fees/structure', icon: Sparkles, badge: `${counts.structures} Plans` },
    { title: 'Student Assignments', desc: 'Assign structures & approved concessions', href: '/dashboard/fees/assignments', icon: UserCheck, badge: `${counts.assignments} Assigned` },
    { title: 'Fee Groups', desc: 'Logical academic & hostel packages', href: '/dashboard/fees/group', icon: Layers, badge: `${counts.groups} Groups` },
    { title: 'Fee Types', desc: 'Recurring & One-Time fee heads', href: '/dashboard/fees/type', icon: Tag, badge: `${counts.types} Heads` },
    { title: 'Bank Verification', desc: 'Verify deposits, reject or allocate safely', href: '/dashboard/fees/bank-payment', icon: Building, badge: `${reportSummary.pendingBankCount || 0} Pending` },
    { title: 'Carry Forward', desc: 'Session-to-session safe balance rollover', href: '/dashboard/fees/carry-forward', icon: ArrowRightLeft, badge: 'Arrears' },
    { title: 'Fees Reports', desc: 'Collections, defaulters, waivers & fines', href: '/dashboard/report/fees', icon: FileBarChart, badge: 'Analytics' },
    { title: 'Fees Settings', desc: 'Invoice/Receipt prefixes, due day & rules', href: '/dashboard/settings/fees/fees-invoice-settings', icon: Settings, badge: 'Config' },
    { title: 'Role Permissions', desc: 'Cashier, Accountant & Manager caps', href: '/dashboard/roles/due-fees-permission', icon: Shield, badge: 'RBAC' }
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Fees Management ERP Hub</h1>
          <p className="text-xs text-zinc-500 mt-1">
            Authoritative fee structures, student assignments, verified collections, bank reconciliation, and carry-forward reporting.
          </p>
        </div>
        <div className="flex items-center text-xs text-zinc-500">
          <Link href="/dashboard" className="hover:text-zinc-900">Dashboard</Link>
          <ChevronRight className="h-3.5 w-3.5 mx-1" />
          <span className="font-semibold text-zinc-950">Fees Overview</span>
        </div>
      </div>

      {/* Authoritative Live KPI Cards (NO double counting BankPayments!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Confirmed Collected</span>
            <div className="text-2xl font-black text-emerald-600 mt-1 font-mono">
              Rs. {(reportSummary.totalCollected || 0).toLocaleString()}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400 mt-0.5">
              Verified receipts &amp; counter payments
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Outstanding Dues</span>
            <div className="text-2xl font-black text-rose-600 mt-1 font-mono">
              Rs. {(reportSummary.totalOutstanding || 0).toLocaleString()}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400 mt-0.5">
              Across {reportSummary.defaultersCount || 0} student account(s)
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600">
            <AlertCircle className="h-6 w-6" />
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Total Net Billed</span>
            <div className="text-2xl font-black text-[#084A86] mt-1 font-mono">
              Rs. {(reportSummary.totalInvoiced || 0).toLocaleString()}
            </div>
            <div className="text-[11px] font-semibold text-zinc-400 mt-0.5">
              {reportSummary.totalInvoices || 0} active issued invoices
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#084A86]">
            <FileText className="h-6 w-6" />
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Pending Bank Slips</span>
            <div className="text-2xl font-black text-amber-600 mt-1">
              {reportSummary.pendingBankCount || 0} Pending
            </div>
            <div className="text-[11px] font-semibold text-zinc-400 mt-0.5">
              Rs. {(reportSummary.pendingBankAmount || 0).toLocaleString()} awaiting clearance
            </div>
          </div>
          <div className="h-12 w-12 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
            <Building className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Modules Grid */}
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-800 mb-3">Fees ERP Modules</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {modules.map(m => {
            const Icon = m.icon;
            return (
              <Link
                key={m.href}
                href={m.href}
                className="bg-white border border-zinc-200 rounded-2xl p-4 hover:border-[#084A86] hover:shadow-md transition-all group"
              >
                <div className="flex items-start justify-between">
                  <div className="h-10 w-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#084A86] group-hover:bg-[#084A86] group-hover:text-white transition-colors">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 border border-zinc-200">
                    {m.badge}
                  </span>
                </div>
                <div className="mt-3 font-bold text-sm text-zinc-950">{m.title}</div>
                <div className="text-xs text-zinc-500 mt-0.5">{m.desc}</div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Recent Issued Invoices */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">Recent Invoices</h2>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTxn}
                onChange={e => setSearchTxn(e.target.value)}
                placeholder="Quick search student / invoice..."
                className="pl-8 h-8 text-xs rounded-lg"
              />
            </div>
            <TableExportToolbar
              data={filteredRecent}
              columns={[
                { key: 'invoiceNo', label: 'Invoice No' },
                { key: 'student', label: 'Student' },
                { key: 'feeType', label: 'Fee Head' },
                { key: 'netPayable', label: 'Net Payable' },
                { key: 'paid', label: 'Paid' },
                { key: 'balance', label: 'Balance' },
                { key: 'status', label: 'Status' }
              ]}
              title="Recent Invoices"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
              <tr>
                <th className="px-3 py-2.5">Invoice No</th>
                <th className="px-3 py-2.5">Student &amp; Adm</th>
                <th className="px-3 py-2.5">Fee Head / Period</th>
                <th className="px-3 py-2.5 text-right">Net Payable</th>
                <th className="px-3 py-2.5 text-right">Paid</th>
                <th className="px-3 py-2.5 text-right">Balance</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr><td colSpan="7" className="px-3 py-8 text-center text-zinc-400">Loading...</td></tr>
              ) : filteredRecent.map(inv => (
                <tr key={inv._id} className="hover:bg-zinc-50">
                  <td className="px-3 py-2.5 font-mono font-bold text-[#084A86]">{inv.invoiceNo || inv.challanNo}</td>
                  <td className="px-3 py-2.5 font-semibold">{inv.student} ({inv.admissionNo})</td>
                  <td className="px-3 py-2.5 text-zinc-600">{inv.feeType} ({inv.billingMonth || '—'})</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold">Rs. {Number(inv.netPayable ?? inv.amount).toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-emerald-700">Rs. {Number(inv.paid || 0).toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-rose-700 font-bold">Rs. {Number(inv.balance || 0).toLocaleString()}</td>
                  <td className="px-3 py-2.5 font-bold">{inv.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
