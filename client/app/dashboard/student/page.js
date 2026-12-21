'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import api from '@/services/api';
import { getKarachiDateString } from '@/lib/attendanceUtils';
import {
  BookOpen, Award, Monitor, Users, BookMarked, ListTodo,
  CalendarCheck, Wallet, Star, Clock, ChevronLeft,
  ChevronRight, Sun, MapPin, Cloud, CloudRain, CloudSnow,
  Wind, CheckCircle2, AlertCircle, XCircle
} from 'lucide-react';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'GOOD MORNING';
  if (h < 17) return 'GOOD AFTERNOON';
  return 'GOOD EVENING';
}

function formatDate() {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
}

function getWeatherIcon(code) {
  if (code === 0) return <Sun className="w-8 h-8 text-amber-400" />;
  if (code <= 3) return <Cloud className="w-8 h-8 text-zinc-950" />;
  if (code <= 67) return <CloudRain className="w-8 h-8 text-blue-300" />;
  if (code <= 77) return <CloudSnow className="w-8 h-8 text-sky-200" />;
  return <Wind className="w-8 h-8 text-zinc-950" />;
}

function getWeatherDesc(code) {
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 67) return 'Rainy';
  if (code <= 77) return 'Snowy';
  return 'Thunderstorm';
}

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const studentName = user?.fullName || user?.name || user?.username || 'Student';
  const [admissionNo, setAdmissionNo] = useState(user?.admissionNo || 'Loading...');
  const [rollNo, setRollNo] = useState(user?.rollNo || '');
  const [studentDetails, setStudentDetails] = useState(null);

  useEffect(() => {
    if (user?.referenceId) {
      api.get('/student/' + user.referenceId)
        .then(d => {
          if (d && (d.success !== false) && (d.data || d.admissionNo)) {
            const data = d.data || d;
            setAdmissionNo(data.admissionNo || user.admissionNo || 'N/A');
            setRollNo(data.rollNo || user.rollNo || '');
            setStudentDetails(data);
          } else {
            setAdmissionNo(user.admissionNo || 'N/A');
            setRollNo(user.rollNo || '');
          }
        })
        .catch(() => {
          setAdmissionNo(user.admissionNo || 'N/A');
          setRollNo(user.rollNo || '');
        });
    } else if (user) {
      setAdmissionNo(user.admissionNo || 'N/A');
      setRollNo(user.rollNo || '');
    }
  }, [user]);

  // Weather state
  const [weather, setWeather] = useState(null);

  useEffect(() => {
    fetch('https://api.open-meteo.com/v1/forecast?latitude=31.5497&longitude=74.3436&current_weather=true&hourly=relativehumidity_2m&timezone=Asia%2FKarachi')
      .then(r => r.json())
      .then(d => {
        if (d?.current_weather) {
          setWeather({
            temp: Math.round(d.current_weather.temperature),
            code: d.current_weather.weathercode,
            wind: Math.round(d.current_weather.windspeed),
          });
        }
      })
      .catch(() => setWeather({ temp: 33, code: 0, wind: 12 }));
  }, []);

  // Calendar
  const today = new Date();
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth()); // 0-indexed
  const monthName = new Date(calYear, calMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calYear, calMonth, 0).getDate();

  const prevMonth = () => {
    if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1); }
    else setCalMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1); }
    else setCalMonth(m => m + 1);
  };
  const goToday = () => { setCalMonth(today.getMonth()); setCalYear(today.getFullYear()); };

  const [pendingHomeworkList, setPendingHomeworkList] = useState([]);

  useEffect(() => {
    const fetchHomeworkList = async () => {
      try {
        const res = await api.get('/homework');
        if (res?.success && Array.isArray(res.data)) {
          const normalize = (val) => String(val || '').replace(/^(Class|Section)\s*/i, '').trim().toLowerCase();
          const filtered = res.data.filter(h => {
            const cls = studentDetails?.className || user?.className;
            const sec = studentDetails?.section || user?.section;
            if (cls) {
              const classMatch = normalize(h.className) === normalize(cls);
              const sectionMatch = !sec || !h.section || h.section === 'All' || normalize(h.section) === normalize(sec);
              if (!classMatch || !sectionMatch) return false;
            }
            return true;
          });
          const pending = filtered.filter(h => {
            const isCompleted = h.completedBy && h.completedBy.some(id => String(id) === String(user?._id));
            return !isCompleted;
          });
          setPendingHomeworkList(pending);
        }
      } catch (e) {
        console.error('Failed to fetch homework for student dashboard:', e);
      }
    };
    if (user) {
      fetchHomeworkList();
    }
  }, [user, studentDetails?.className, studentDetails?.section]);

  // LIVE ATTENDANCE DATA
  const [attendanceSummary, setAttendanceSummary] = useState({
    present: 0,
    late: 0,
    absent: 0,
    halfDay: 0,
    holiday: 0,
    total: 0,
    percentage: 0
  });
  const [attendanceDays, setAttendanceDays] = useState({});
  const [attendanceLoading, setAttendanceLoading] = useState(false);

  const fetchMonthlyAttendance = useCallback(async () => {
    if (!user) return;
    try {
      setAttendanceLoading(true);
      const sId = studentDetails?._id || user.referenceId || user.studentId || user._id;
      const res = await api.get(`/student-attendance?studentId=${encodeURIComponent(sId || '')}&year=${calYear}&month=${calMonth + 1}`);
      if (res?.success) {
        if (res.summary) setAttendanceSummary(res.summary);
        if (res.days) setAttendanceDays(res.days);
      }
    } catch (err) {
      console.error('Failed to fetch student attendance:', err);
    } finally {
      setAttendanceLoading(false);
    }
  }, [user, studentDetails?._id, calYear, calMonth]);

  useEffect(() => {
    fetchMonthlyAttendance();
    const interval = setInterval(fetchMonthlyAttendance, 20000);
    const onRefresh = () => fetchMonthlyAttendance();
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) fetchMonthlyAttendance();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('stoofi_attendance_updated', onRefresh);
      window.addEventListener('focus', onRefresh);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      clearInterval(interval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('stoofi_attendance_updated', onRefresh);
        window.removeEventListener('focus', onRefresh);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [fetchMonthlyAttendance]);

  // LIVE FEES DATA (Current month + month-by-month paid/unpaid)
  const [feesData, setFeesData] = useState(null);
  const [feesLoading, setFeesLoading] = useState(true);

  const fetchStudentFees = useCallback(async () => {
    if (!user) return;
    try {
      setFeesLoading(true);
      const stuId = studentDetails?._id || user.referenceId || '';
      const adm = studentDetails?.admissionNo || user.admissionNo || '';
      const res = await api.get('/fees/collect', {
        params: {
          ledger: '1',
          ...(stuId ? { studentId: stuId } : {}),
          ...(adm ? { admissionNo: adm } : {})
        }
      }).catch(() => null);
      if (res?.success && res.data) {
        setFeesData(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch student fees:', err);
    } finally {
      setFeesLoading(false);
    }
  }, [user, studentDetails?._id, studentDetails?.admissionNo]);

  useEffect(() => {
    fetchStudentFees();
  }, [fetchStudentFees]);

  const currentBillingMonth = useMemo(() => {
    return getKarachiDateString(new Date()).slice(0, 7); // YYYY-MM
  }, []);

  const monthlyFeesBreakdown = useMemo(() => {
    const rawInvoices = Array.isArray(feesData?.invoices) ? feesData.invoices : [];
    const activeInvoices = rawInvoices.filter((inv) => inv && inv.status !== 'Cancelled' && inv.status !== 'Draft');
    const byMonth = new Map();

    for (const inv of activeInvoices) {
      let monthKey = String(inv.billingMonth || '').trim();
      if (!/^\d{4}-\d{2}$/.test(monthKey)) {
        const dStr = getKarachiDateString(inv.dueDate || inv.issueDate || inv.date || inv.createdAt || new Date());
        monthKey = dStr.slice(0, 7);
      }

      if (!byMonth.has(monthKey)) {
        const [yStr, mStr] = monthKey.split('-');
        const label = new Date(Number(yStr), Number(mStr) - 1, 1).toLocaleString('en-US', {
          month: 'long',
          year: 'numeric'
        });
        byMonth.set(monthKey, {
          monthKey,
          label,
          billed: 0,
          paid: 0,
          balance: 0,
          hasOverdue: false,
          count: 0
        });
      }

      const row = byMonth.get(monthKey);
      const net = Number(inv.netPayable ?? inv.amount ?? 0) || 0;
      const paid = Number(inv.paid ?? inv.allocatedPaid ?? 0) || 0;
      const bal = Math.max(0, Number(inv.balance ?? (net - paid)) || 0);
      row.billed += net;
      row.paid += paid;
      row.balance += bal;
      row.count += 1;
      if (String(inv.status || '').toLowerCase() === 'overdue' && bal > 0) {
        row.hasOverdue = true;
      }
    }

    const list = Array.from(byMonth.values()).map((row) => {
      let status = 'Unpaid';
      if (row.balance <= 0 && (row.paid > 0 || row.billed === 0)) status = 'Paid';
      else if (row.paid > 0 && row.balance > 0) status = 'Partial';
      else if (row.hasOverdue) status = 'Overdue';
      return { ...row, status };
    });

    list.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    return list;
  }, [feesData]);

  const currentMonthFee = useMemo(
    () => monthlyFeesBreakdown.find((m) => m.monthKey === currentBillingMonth) || null,
    [monthlyFeesBreakdown, currentBillingMonth]
  );

  const currentMonthLabel = useMemo(() => {
    const [yStr, mStr] = currentBillingMonth.split('-');
    return new Date(Number(yStr), Number(mStr) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  }, [currentBillingMonth]);

  const totalDueFees = Number(feesData?.summary?.totalOutstanding ?? studentDetails?.dueFees ?? 0) || 0;

  const statCards = [
    { label: 'TOTAL SUBJECT', value: studentDetails?.subjects?.length || user?.subjects?.length || '0', icon: BookOpen, href: '/dashboard/student/subjects' },
    { label: 'TOTAL EXAM', value: studentDetails?.exams?.length || '0', icon: Award, href: '/dashboard/student/examinations/schedule' },
    { label: 'TOTAL ONLINE EXAM', value: studentDetails?.onlineExams?.length || '0', icon: Monitor, href: '/dashboard/student/online-exam/active' },
    { label: 'TOTAL TEACHERS', value: studentDetails?.teachers?.length || '0', icon: Users, href: '/dashboard/student/teachers' },
    { label: 'TOTAL ISSUED BOOK', value: studentDetails?.issuedBooks?.length || '0', icon: BookMarked, href: '/dashboard/student/library/book-issue' },
    { label: 'PENDING HOMEWORK', value: String(pendingHomeworkList.length), icon: ListTodo, href: '/dashboard/student/homework' },
    { label: 'ATTENDANCE THIS MONTH', value: attendanceSummary.total > 0 ? `${attendanceSummary.present}/${attendanceSummary.total} (${attendanceSummary.percentage}%)` : '0 Days', icon: CalendarCheck, href: '/dashboard/student/attendance' },
    { label: 'TOTAL DUE FEES', value: `Rs. ${totalDueFees.toLocaleString()}`, icon: Wallet, href: '/dashboard/student/fees' },
    { label: 'BEHAVIOUR POINTS', value: studentDetails?.behaviourPoints || '0', icon: Star, href: '/dashboard/student' },
  ];

  const [events] = useState([]);

  // LIVE LEAVE DATA
  const [leaveData, setLeaveData] = useState([]);

  useEffect(() => {
    const fetchLeaves = async () => {
      try {
        const [typesRes, leavesRes] = await Promise.all([
          api.get('/leave-type').catch(() => ({ data: [] })),
          api.get('/leave').catch(() => ({ data: [] }))
        ]);

        let types = typesRes.data?.data || typesRes.data || [];
        let leaves = leavesRes.data?.data || leavesRes.data || [];

        if (Array.isArray(types)) {
          const processed = types.map(t => {
            const maxDays = t.maxDays || 0;
            const myLeaves = Array.isArray(leaves) ? leaves.filter(l => l.leaveTypeId === t._id && l.status === 'Approved') : [];
            let taken = 0;
            myLeaves.forEach(l => {
              const start = new Date(l.fromDate);
              const end = new Date(l.toDate);
              const diff = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
              taken += (diff > 0 ? diff : 0);
            });
            return {
              id: t._id,
              type: t.name,
              rem: Math.max(0, maxDays - taken),
              extra: Math.max(0, taken - maxDays),
              taken: taken,
              total: maxDays
            };
          });
          setLeaveData(processed);
        }
      } catch (err) {
        console.error('Failed to fetch live leave data', err);
      }
    };
    if (user) {
      fetchLeaves();
    }
  }, [events, user]);

  return (
    <div className="space-y-6 pb-12 relative">

      {/* ── TOP HEADER BANNER ── */}
      <div
        className="relative overflow-hidden rounded-3xl p-6 sm:p-8 shadow-xl border border-[#084A86]/15"
        style={{ backgroundColor: '#ffffff' }}
      >
        <div className="absolute right-0 top-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-[#084A86]/5 blur-3xl pointer-events-none" />
        <div className="absolute left-1/3 bottom-0 -mb-16 h-48 w-48 rounded-full bg-sky-400/5 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider rounded-full bg-[#084A86]/10 text-[#084A86] border border-[#084A86]/20 shadow-xs">
                {getGreeting()}
              </span>
              <span className="px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider rounded-full bg-[#084A86] text-white border border-[#084A86]/30">
                STUDENT
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#084A86] capitalize drop-shadow-xs">
              {studentName}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#084A86]">
              <div className="flex items-center gap-1.5 bg-[#084A86]/8 text-[#084A86] px-3 py-1.5 rounded-lg border border-[#084A86]/20 shadow-xs">
                <span className="text-[#084A86]/70">Admission No:</span>
                <span className="font-black text-[#084A86]">{admissionNo}</span>
              </div>
              {rollNo && (
                <div className="flex items-center gap-1.5 bg-[#084A86]/8 text-[#084A86] px-3 py-1.5 rounded-lg border border-[#084A86]/20 shadow-xs">
                  <span className="text-[#084A86]/70">Roll No:</span>
                  <span className="font-black text-[#084A86]">{rollNo}</span>
                </div>
              )}
              {(studentDetails?.className || user?.className) && (
                <div className="flex items-center gap-1.5 bg-[#084A86]/8 text-[#084A86] px-3 py-1.5 rounded-lg border border-[#084A86]/20 shadow-xs">
                  <span className="text-[#084A86]/70">Class:</span>
                  <span className="font-black text-[#084A86]">{studentDetails?.className || user?.className} ({studentDetails?.section || user?.section || 'A'})</span>
                </div>
              )}
              <div className="flex items-center gap-1.5 bg-[#084A86]/8 text-[#084A86] px-3 py-1.5 rounded-lg border border-[#084A86]/20 shadow-xs">
                <Clock className="w-3.5 h-3.5 text-[#084A86]/70" />
                <span>{formatDate()}</span>
              </div>
            </div>

            {/* Quick Links */}
            <div className="pt-2 flex flex-wrap gap-2">
              {[
                { name: 'Class Routine', href: '/dashboard/student/class-routine' },
                { name: 'Homework', href: '/dashboard/student/homework' },
                { name: 'Attendance', href: '/dashboard/student/attendance' },
                { name: 'My Fees', href: '/dashboard/student/fees' },
                { name: 'Exam Schedule', href: '/dashboard/student/examinations/schedule' },
              ].map((act, idx) => (
                <Link key={idx} href={act.href}>
                  <button className="px-3.5 py-1.5 rounded-xl bg-[#084A86] hover:bg-[#063968] border border-[#084A86] text-white text-xs font-bold transition-all cursor-pointer shadow-xs">
                    {act.name}
                  </button>
                </Link>
              ))}
            </div>
          </div>

          {/* Live Weather Widget */}
          <div className="bg-[#084A86]/8 border border-[#084A86]/20 rounded-2xl p-4 sm:p-5 flex items-center gap-5 min-w-[240px] shadow-sm">
            <div className="flex-1">
              <div className="flex items-center gap-1 text-xs font-semibold text-[#084A86]/70 mb-1">
                <MapPin className="w-3.5 h-3.5 text-[#084A86]" />
                <span>Lahore, Pakistan</span>
              </div>
              <div className="text-4xl font-black text-[#084A86] tracking-tight">
                {weather ? `${weather.temp}°C` : '33°C'}
              </div>
              <div className="text-xs text-[#084A86]/70 font-medium mt-0.5">
                {weather ? getWeatherDesc(weather.code) : 'Clear Sky'}
              </div>
              {weather && (
                <div className="flex items-center gap-1 text-[11px] text-[#084A86]/60 mt-1">
                  <Wind className="w-3 h-3 text-[#084A86]/70" />
                  <span>{weather?.wind || 12} km/h</span>
                </div>
              )}
            </div>
            <div className="p-3 bg-[#084A86]/10 rounded-2xl border border-[#084A86]/20 shadow-xs">
              {weather ? getWeatherIcon(weather.code) : <Sun className="w-8 h-8 text-[#084A86]" />}
            </div>
          </div>
        </div>
      </div>

      {/* ── STAT CARDS ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {statCards.map((card, idx) => {
          const IconComp = card.icon;
          return (
            <Link key={idx} href={card.href}>
              <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center gap-4 cursor-pointer group">
                <div className="p-3 rounded-2xl bg-zinc-100 group-hover:bg-zinc-50/80 transition-colors">
                  <IconComp className="w-5 h-5 text-zinc-700 group-hover:text-zinc-950 transition-colors" />
                </div>
                <div>
                  <div className="text-lg font-black text-zinc-900">{card.value}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 leading-tight">{card.label}</div>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* ── ASSIGNED HOMEWORK ── */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ListTodo className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-bold text-zinc-900">Assigned Homework</h2>
            {pendingHomeworkList.length > 0 && (
              <span className="px-2 py-0.5 text-xs font-bold bg-amber-100 text-amber-800 rounded-full border border-amber-200">
                {pendingHomeworkList.length} Pending
              </span>
            )}
          </div>
          <Link href="/dashboard/student/homework" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition-colors">
            View All Tasks →
          </Link>
        </div>

        {pendingHomeworkList.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pendingHomeworkList.slice(0, 3).map((hw, idx) => (
              <div key={idx} className="border border-zinc-200 rounded-xl p-4 bg-zinc-50/50 hover:bg-zinc-50 transition-colors flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                      {hw.subject}
                    </span>
                    <span className="text-[11px] font-semibold text-rose-600">
                      Due: {hw.submissionDate ? new Date(hw.submissionDate).toLocaleDateString('en-GB') : 'N/A'}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-700 font-medium mt-2 line-clamp-2">
                    {hw.description}
                  </p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-200/80">
                  <span className="text-[11px] text-zinc-500 font-medium">
                    {hw.marks ? `${hw.marks} Marks` : 'Unmarked'}
                  </span>
                  <Link href="/dashboard/student/homework" className="text-xs font-bold text-indigo-600 hover:underline">
                    Complete →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center border-2 border-dashed border-zinc-200 rounded-xl bg-zinc-50/50">
            <ListTodo className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-zinc-700">No Pending Homework!</p>
            <p className="text-xs text-zinc-500 mt-1">You are all caught up on your assignments for your class.</p>
          </div>
        )}
      </div>

      {/* ── MONTHLY ATTENDANCE ── */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
          <div className="flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-[#084A86]" />
            <h2 className="text-base font-bold text-zinc-900">Monthly Attendance Report ({monthName})</h2>
            {attendanceLoading && <span className="text-[10px] font-semibold text-zinc-400">Syncing...</span>}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-zinc-600">
            <span>Present: <strong className="text-emerald-600">P ({attendanceSummary.present})</strong></span>
            <span>Late: <strong className="text-amber-600">L ({attendanceSummary.late})</strong></span>
            <span>Absent: <strong className="text-rose-600">A ({attendanceSummary.absent})</strong></span>
            <span>Half: <strong className="text-zinc-500">F ({attendanceSummary.halfDay})</strong></span>
            <span>Holiday: <strong className="text-blue-600">H ({attendanceSummary.holiday})</strong></span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs border border-zinc-200 rounded-xl overflow-hidden">
            <thead className="bg-zinc-50 text-zinc-600 font-bold border-b border-zinc-200">
              <tr>
                {['P', 'L', 'A', 'F', 'H', '%', ...Array.from({ length: daysInMonth }, (_, i) => i + 1)].map((h, i) => (
                  <th key={i} className="py-2 px-1 border-r border-zinc-200 min-w-[28px]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-2.5 px-1 border-r font-bold text-emerald-600">{attendanceSummary.present}</td>
                <td className="py-2.5 px-1 border-r font-bold text-amber-600">{attendanceSummary.late}</td>
                <td className="py-2.5 px-1 border-r font-bold text-rose-600">{attendanceSummary.absent}</td>
                <td className="py-2.5 px-1 border-r font-bold text-zinc-500">{attendanceSummary.halfDay}</td>
                <td className="py-2.5 px-1 border-r font-bold text-blue-600">{attendanceSummary.holiday}</td>
                <td className="py-2.5 px-1 border-r font-bold text-zinc-900">{attendanceSummary.percentage}%</td>
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const dayRecord = attendanceDays[day];
                  const code = dayRecord?.code || dayRecord?.status?.charAt(0) || '-';
                  let colorClass = 'text-zinc-400 font-medium';
                  let bgClass = '';
                  if (code === 'P') {
                    colorClass = 'text-emerald-700 font-bold';
                    bgClass = 'bg-emerald-50';
                  } else if (code === 'A') {
                    colorClass = 'text-rose-700 font-bold';
                    bgClass = 'bg-rose-50';
                  } else if (code === 'L') {
                    colorClass = 'text-amber-700 font-bold';
                    bgClass = 'bg-amber-50';
                  } else if (code === 'F') {
                    colorClass = 'text-zinc-700 font-bold';
                    bgClass = 'bg-zinc-100';
                  } else if (code === 'H') {
                    colorClass = 'text-blue-700 font-bold';
                    bgClass = 'bg-blue-50';
                  }
                  return (
                    <td
                      key={i}
                      title={dayRecord?.status ? `Day ${day}: ${dayRecord.status}${dayRecord.note ? ` (${dayRecord.note})` : ''}` : `Day ${day}: No record`}
                      className={`py-2.5 px-1 border-r ${colorClass} ${bgClass}`}
                    >
                      {code}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── MONTHLY FEES & EXAM ROUTINE ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#084A86]" />
              <h2 className="text-base font-bold text-zinc-900">Monthly Fees Status</h2>
            </div>
            <Link href="/dashboard/student/fees" className="text-xs font-semibold text-[#084A86] hover:underline">
              View Invoices →
            </Link>
          </div>

          {feesLoading ? (
            <div className="p-6 text-center text-xs text-zinc-400 border border-zinc-100 rounded-xl bg-zinc-50/50">
              Loading live fee status...
            </div>
          ) : (
            <div className="space-y-4">
              {/* Current Month Status Highlight */}
              <div className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                !currentMonthFee
                  ? 'bg-zinc-50 border-zinc-200'
                  : currentMonthFee.status === 'Paid'
                  ? 'bg-emerald-50 border-emerald-200'
                  : currentMonthFee.status === 'Partial'
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-rose-50 border-rose-200'
              }`}>
                <div className="flex items-center gap-2.5">
                  {!currentMonthFee ? (
                    <Clock className="w-5 h-5 text-zinc-500 shrink-0" />
                  ) : currentMonthFee.status === 'Paid' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : currentMonthFee.status === 'Partial' ? (
                    <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  )}
                  <div>
                    <div className="text-xs font-bold text-zinc-900">
                      This Month ({currentMonthLabel})
                    </div>
                    <div className="text-[11px] font-medium text-zinc-600">
                      {!currentMonthFee
                        ? 'No fee invoice generated for this month yet.'
                        : currentMonthFee.status === 'Paid'
                        ? `Paid in full (Rs. ${currentMonthFee.paid.toLocaleString()})`
                        : currentMonthFee.status === 'Partial'
                        ? `Paid Rs. ${currentMonthFee.paid.toLocaleString()} · Remaining Rs. ${currentMonthFee.balance.toLocaleString()}`
                        : `Unpaid · Amount Due: Rs. ${currentMonthFee.balance.toLocaleString()}`}
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider self-start sm:self-auto ${
                  !currentMonthFee
                    ? 'bg-zinc-200 text-zinc-700'
                    : currentMonthFee.status === 'Paid'
                    ? 'bg-emerald-600 text-white'
                    : currentMonthFee.status === 'Partial'
                    ? 'bg-amber-500 text-white'
                    : 'bg-rose-600 text-white'
                }`}>
                  {currentMonthFee ? currentMonthFee.status : 'Not Billed'}
                </span>
              </div>

              {/* Month-by-Month Paid / Unpaid Breakdown */}
              {monthlyFeesBreakdown.length > 0 ? (
                <div className="overflow-x-auto border border-zinc-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase font-bold text-zinc-600">
                      <tr>
                        <th className="px-3 py-2.5">Month</th>
                        <th className="px-3 py-2.5 text-right">Billed</th>
                        <th className="px-3 py-2.5 text-right">Paid</th>
                        <th className="px-3 py-2.5 text-right">Due</th>
                        <th className="px-3 py-2.5 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {monthlyFeesBreakdown.map((m) => (
                        <tr key={m.monthKey} className="hover:bg-zinc-50">
                          <td className="px-3 py-2.5 font-bold text-zinc-900">
                            {m.label}
                            {m.monthKey === currentBillingMonth && (
                              <span className="ml-1.5 text-[9px] font-bold text-[#084A86] bg-blue-50 px-1.5 py-0.5 rounded">Current</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">Rs. {m.billed.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-emerald-700 font-bold">Rs. {m.paid.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-rose-700 font-bold">Rs. {m.balance.toLocaleString()}</td>
                          <td className="px-3 py-2.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              m.status === 'Paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : m.status === 'Partial'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}>
                              {m.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 text-center border-2 border-dashed border-zinc-200 rounded-xl bg-zinc-50/50">
                  <p className="text-sm font-semibold text-zinc-500">No Fee Invoices Found Yet</p>
                  <p className="text-xs text-zinc-400 mt-1">Once your monthly fee voucher is generated, it will appear here.</p>
                </div>
              )}

              {/* Quick Totals Row */}
              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-2">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Total Billed</div>
                  <div className="text-xs font-black font-mono text-zinc-900">Rs. {Number(feesData?.summary?.totalNetPayable || 0).toLocaleString()}</div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Total Paid</div>
                  <div className="text-xs font-black font-mono text-emerald-700">Rs. {Number(feesData?.summary?.totalPaid || 0).toLocaleString()}</div>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-lg p-2">
                  <div className="text-[10px] font-bold uppercase text-rose-700">Total Due</div>
                  <div className="text-xs font-black font-mono text-rose-700">Rs. {totalDueFees.toLocaleString()}</div>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-zinc-900">Exam Routine</h2>
            <Link href="/dashboard/student/examinations/schedule" className="text-xs font-semibold text-zinc-500 hover:text-zinc-900">View →</Link>
          </div>
          <div className="p-6 text-center border-2 border-dashed border-zinc-200 rounded-xl bg-zinc-50/50">
            <p className="text-sm font-semibold text-zinc-500">No Exam Routine Published</p>
            <p className="text-xs text-zinc-400 mt-1">Upcoming test schedules will appear here.</p>
          </div>
        </div>
      </div>

      {/* ── TEACHERS & LEAVE ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-zinc-900">Teachers List</h2>
          <div className="p-6 text-center border-2 border-dashed border-zinc-200 rounded-xl bg-zinc-50/50">
            <p className="text-sm font-semibold text-zinc-500">No Assigned Teachers Found</p>
          </div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-zinc-900">Leave Types</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-zinc-50 text-zinc-600 font-bold border-b border-zinc-200">
                <tr>
                  {['TYPE', 'REMAINING', 'EXTRA', 'TAKEN', 'TOTAL'].map(h => (
                    <th key={h} className="py-2.5 px-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {leaveData.length > 0 ? leaveData.map((l, i) => (
                  <tr key={i} className="hover:bg-zinc-50">
                    <td className="py-2.5 px-3 font-semibold text-zinc-900">{l.type}</td>
                    <td className="py-2.5 px-3 text-emerald-600 font-bold">{l.rem}</td>
                    <td className="py-2.5 px-3 text-zinc-500">{l.extra}</td>
                    <td className="py-2.5 px-3 text-zinc-500">{l.taken}</td>
                    <td className="py-2.5 px-3 text-zinc-900 font-bold">{l.total}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-zinc-700 font-medium">
                      No Leave Types configured by Admin.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── FULL CALENDAR ── */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2">
            <button onClick={prevMonth} className="p-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-100 text-zinc-700">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button onClick={nextMonth} className="p-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-100 text-zinc-700">
              <ChevronRight className="w-4 h-4" />
            </button>
            <button onClick={goToday} className="px-3 py-1 rounded-lg bg-zinc-900 text-white font-bold text-xs">Today</button>
            <span className="text-lg font-black text-zinc-900 ml-2">{monthName}</span>
          </div>
          <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl">
            {['Month', 'Week', 'Day', 'List'].map((mode, i) => (
              <button key={i} className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${i === 0 ? 'bg-zinc-900 text-white shadow-sm' : 'text-zinc-600 hover:text-zinc-900'}`}>
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-extrabold text-zinc-500 uppercase tracking-wider pb-2 border-b border-zinc-100 notranslate" translate="no">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d}>{d}</div>)}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: firstDay }, (_, i) => (
            <div key={`prev-${i}`} className="p-2 border border-zinc-100 rounded-xl bg-zinc-50/30 text-xs font-semibold text-zinc-950 min-h-[44px]">
              {prevMonthDays - firstDay + i + 1}
            </div>
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1;
            const isToday = day === today.getDate() && calMonth === today.getMonth() && calYear === today.getFullYear();
            const dayEvent = events.find(e => e.date === day);

            return (
              <div key={day} className={`p-2 border rounded-xl text-xs font-bold min-h-[60px] transition-all relative ${
                isToday
                  ? 'border-zinc-900 bg-zinc-900 text-white shadow-md'
                  : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
              }`}>
                <span>{day}</span>
                {isToday && <div className="mt-1 text-[9px] font-semibold opacity-75">Today</div>}

                {dayEvent && (
                  <div className={`mt-2 p-1 text-[9px] font-bold rounded text-white truncate ${dayEvent.color}`}>
                    {dayEvent.title}
                  </div>
                )}

                {attendanceDays[day] && (
                  <div className={`mt-1.5 px-1 py-0.5 text-[9px] font-black rounded text-center truncate ${
                    attendanceDays[day].code === 'P'
                      ? 'bg-emerald-500 text-white'
                      : attendanceDays[day].code === 'A'
                      ? 'bg-rose-500 text-white'
                      : attendanceDays[day].code === 'L'
                      ? 'bg-amber-500 text-white'
                      : attendanceDays[day].code === 'H'
                      ? 'bg-blue-500 text-white'
                      : 'bg-zinc-600 text-white'
                  }`}>
                    {attendanceDays[day].status || (attendanceDays[day].code === 'P' ? 'Present' : 'Absent')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
}
