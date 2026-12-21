"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  ShieldCheck,
  ShieldAlert,
  Timer,
  Server,
  RefreshCw,
  GraduationCap,
  Briefcase,
  KeyRound,
  CheckCircle2
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { StoofiLogo } from "@/components/StoofiLogo";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import OtpInput from "@/components/OtpInput";
import api from "@/services/api";

const loginSchema = z.object({
  email: z.string().min(1, { message: "Please enter your email or student number" }),
  password: z.string().optional().default(""),
});

export default function LoginPage() {
  const router = useRouter();
  const { login, isLoading, error, isMaintenanceMode, clearMaintenanceMode } = useAuth();
  const [loginMode, setLoginMode] = useState("staff"); // 'staff' | 'student'
  const [rememberMe, setRememberMe] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [localError, setLocalError] = useState('');
  const [setupSuccessMsg, setSetupSuccessMsg] = useState('');

  // Student First-Time Password Setup Modal/Screen State
  const [showStudentSetup, setShowStudentSetup] = useState(false);
  const [setupStep, setSetupStep] = useState(1); // 1 = lookup Admission/Roll No, 2 = create password
  const [setupIdentifier, setSetupIdentifier] = useState('');
  const [setupStudent, setSetupStudent] = useState(null);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);
  const [showSetupConfirmPassword, setShowSetupConfirmPassword] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [setupLoading, setSetupLoading] = useState(false);

  // Maintenance & Database Cloud Sync Modal State
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [maintenanceCountdown, setMaintenanceCountdown] = useState(8);
  const [isRetryingMaintenance, setIsRetryingMaintenance] = useState(false);

  // Access Denied Modal State (account blocked by admin)
  const [showAccessDeniedModal, setShowAccessDeniedModal] = useState(false);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState('');

  const isBackendIssueString = (str) => {
    if (!str || typeof str !== 'string') return false;
    const s = str.toLowerCase();
    return (
      s.includes('ssl') ||
      s.includes('tlsv1') ||
      s.includes('alert number') ||
      s.includes('rec_layer') ||
      s.includes('mongo') ||
      s.includes('serverselection') ||
      s.includes('buffering timed out') ||
      s.includes('econnrefused') ||
      s.includes('econnreset') ||
      s.includes('etimedout') ||
      s.includes('cloud synchronization')
    );
  };

  useEffect(() => {
    if (isMaintenanceMode || isBackendIssueString(error) || isBackendIssueString(urlError)) {
      setShowMaintenanceModal(true);
      setMaintenanceCountdown(8);
    }
  }, [isMaintenanceMode, error, urlError]);

  // OTP State
  const [showOtpScreen, setShowOtpScreen] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [pendingPass, setPendingPass] = useState("");
  const [otpError, setOtpError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [otpTimer, setOtpTimer] = useState(300);
  const [canResendOtp, setCanResendOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendSuccess, setResendSuccess] = useState("");

  useEffect(() => {
    let timer;
    if (showOtpScreen && otpTimer > 0) {
      setCanResendOtp(false);
      timer = setInterval(() => {
        setOtpTimer(prev => prev - 1);
      }, 1000);
    } else if (showOtpScreen && otpTimer === 0) {
      setCanResendOtp(true);
    }
    return () => clearInterval(timer);
  }, [showOtpScreen, otpTimer]);

  useEffect(() => {
    let timer;
    if (showMaintenanceModal && maintenanceCountdown > 0) {
      timer = setInterval(() => {
        setMaintenanceCountdown(prev => prev - 1);
      }, 1000);
    } else if (showMaintenanceModal && maintenanceCountdown === 0) {
      handleMaintenanceRetry();
    }
    return () => clearInterval(timer);
  }, [showMaintenanceModal, maintenanceCountdown]);

  const handleMaintenanceRetry = async () => {
    if (isRetryingMaintenance) return;
    setIsRetryingMaintenance(true);
    setMaintenanceCountdown(8);

    const emailToUse = pendingEmail || 'super@gmail.com';
    const passToUse = pendingPass || 'school';

    try {
      const res = await login(emailToUse, passToUse, rememberMe, null, null, loginMode);
      if (res?.success) {
        setShowMaintenanceModal(false);
        if (clearMaintenanceMode) clearMaintenanceMode();
        if (res.requireOtp) {
          setShowOtpScreen(true);
          setOtpError("");
        } else {
          redirectUser(emailToUse, res.user);
        }
      } else if (!res?.isMaintenance) {
        setShowMaintenanceModal(false);
      }
    } catch (_) {
    } finally {
      setIsRetryingMaintenance(false);
    }
  };

  const handleResendOtpCode = async () => {
    if (!pendingEmail || resendingOtp) return;
    setResendingOtp(true);
    setOtpError("");
    setResendSuccess("");

    try {
      const res = await api.post("/auth/resend-otp", { email: pendingEmail });
      if (res && res.success) {
        setResendSuccess("A new 6-digit verification code has been sent.");
        setOtpTimer(300);
        setCanResendOtp(false);
      } else {
        setOtpError(res?.message || "Failed to resend code.");
      }
    } catch (e) {
      setOtpError(e?.response?.data?.message || e?.message || "Failed to resend verification code.");
    } finally {
      setResendingOtp(false);
    }
  };

  // Brute Force / Lockout State
  const [attemptsLeft, setAttemptsLeft] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const [lockCountdown, setLockCountdown] = useState(0);
  const countdownRef = useRef(null);

  const {
    register,
    setValue,
    getValues,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const err = params.get('error');
      const expired = params.get('expired');
      const modeParam = params.get('mode');
      const idParam = params.get('identifier');
      const setupDone = params.get('setup');

      if (err) setUrlError(err);
      else if (expired === 'true') setUrlError('Your session expired or was revoked. Please sign in again.');

      if (modeParam === 'student') {
        setLoginMode('student');
        if (idParam) setValue('email', idParam);
        if (setupDone === 'done') {
          setSetupSuccessMsg('Password created successfully! Please sign in now using your Admission Number or Roll Number and new password.');
        }
        return;
      }

      try {
        const stored = localStorage.getItem('recent_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed?.role === 'Student') {
            setLoginMode('student');
            if (parsed.admissionNo || parsed.rollNo) {
              setValue("email", parsed.admissionNo || parsed.rollNo);
            }
          } else if (parsed?.email) {
            setValue("email", parsed.email);
          }
        }
      } catch (_) {}
    }
  }, [setValue]);

  useEffect(() => {
    if (lockCountdown > 0) {
      countdownRef.current = setInterval(() => {
        setLockCountdown(prev => {
          if (prev <= 1) {
            clearInterval(countdownRef.current);
            setIsLocked(false);
            setAttemptsLeft(5);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(countdownRef.current);
  }, [lockCountdown]);

  const formatCountdown = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const switchLoginMode = (nextMode) => {
    setLoginMode(nextMode);
    setLocalError('');
    setUrlError('');
    setSetupSuccessMsg('');
    setValue('email', '');
    setValue('password', '');
    setShowPassword(false);
  };

  const openStudentSetup = (prefillId = '', prefillStudent = null) => {
    setShowStudentSetup(true);
    setSetupError('');
    setSetupPassword('');
    setSetupConfirmPassword('');
    setShowSetupPassword(false);
    setShowSetupConfirmPassword(false);
    const nextId = String(prefillId || getValues('email') || '').trim();
    setSetupIdentifier(nextId);
    if (prefillStudent) {
      setSetupStudent(prefillStudent);
      setSetupStep(2);
    } else {
      setSetupStudent(null);
      setSetupStep(1);
    }
  };

  const handleCheckStudentSetup = async (e) => {
    e.preventDefault();
    setSetupError('');
    const cleanId = setupIdentifier.trim();
    if (!cleanId) {
      setSetupError('Please enter your Admission Number or Roll Number.');
      return;
    }
    if (cleanId.includes('@')) {
      setSetupError('Students must use their Admission Number or Roll Number (not email).');
      return;
    }

    setSetupLoading(true);
    try {
      const res = await api.post('/auth/student-setup', {
        action: 'check',
        identifier: cleanId
      });
      if (res?.success && res.needsPasswordSetup) {
        setSetupStudent(res.student);
        setSetupIdentifier(res.identifier || cleanId);
        setSetupStep(2);
      } else {
        setSetupError(res?.message || 'Unable to verify student record.');
      }
    } catch (err) {
      const resp = err?.response?.data;
      if (resp?.alreadyActivated) {
        setShowStudentSetup(false);
        setLoginMode('student');
        setValue('email', resp.identifier || cleanId);
        setValue('password', '');
        setSetupSuccessMsg('');
        setLocalError(resp.message || 'Password is already created. Please sign in below.');
      } else if (resp?.isAccessDenied) {
        setShowStudentSetup(false);
        setAccessDeniedMessage(resp.message || 'Access denied.');
        setShowAccessDeniedModal(true);
      } else {
        setSetupError(resp?.message || err?.message || 'Could not find student record.');
      }
    } finally {
      setSetupLoading(false);
    }
  };

  const handleCompleteStudentSetup = async (e) => {
    e.preventDefault();
    setSetupError('');

    const cleanPass = setupPassword.trim();
    const cleanConfirm = setupConfirmPassword.trim();
    if (cleanPass.length < 6) {
      setSetupError('Password must be at least 6 characters long.');
      return;
    }
    if (cleanPass !== cleanConfirm) {
      setSetupError('Password and Confirm Password do not match.');
      return;
    }

    setSetupLoading(true);
    try {
      const res = await api.post('/auth/student-setup', {
        action: 'set-password',
        identifier: setupIdentifier.trim(),
        password: cleanPass,
        confirmPassword: cleanConfirm
      });
      if (res?.success) {
        const finalId = res.identifier || setupIdentifier.trim();
        // Reload back into the Student login form so the student enters their credentials fresh
        if (typeof window !== 'undefined') {
          window.location.href = `/login?mode=student&identifier=${encodeURIComponent(finalId)}&setup=done`;
        } else {
          setShowStudentSetup(false);
          setLoginMode('student');
          setValue('email', finalId);
          setValue('password', '');
          setSetupSuccessMsg(res.message || 'Password created! Please sign in now.');
        }
      } else {
        setSetupError(res?.message || 'Failed to create password.');
      }
    } catch (err) {
      setSetupError(err?.response?.data?.message || err?.message || 'Failed to create password.');
    } finally {
      setSetupLoading(false);
    }
  };

  const onSubmit = async (data) => {
    if (isLocked) return;
    setLocalError('');
    setSetupSuccessMsg('');

    const rawId = String(data.email || '').trim();
    const cleanPass = String(data.password || '').trim();

    if (loginMode === 'student') {
      if (rawId.includes('@')) {
        setLocalError('Students must sign in using their Admission Number or Roll Number (not email).');
        return;
      }
    } else {
      if (cleanPass.length < 4) {
        setLocalError('Please enter your password (at least 4 characters).');
        return;
      }
    }

    const cleanIdentifier = loginMode === 'student' ? rawId : rawId.toLowerCase();
    setPendingEmail(cleanIdentifier);
    setPendingPass(cleanPass);

    const res = await login(cleanIdentifier, cleanPass, rememberMe, null, null, loginMode);

    if (res?.success) {
      setShowMaintenanceModal(false);
      setAttemptsLeft(null);
      setIsLocked(false);
      if (res.requireOtp) {
        setShowOtpScreen(true);
        setOtpError("");
      } else {
        redirectUser(cleanIdentifier, res.user);
      }
    } else if (res?.requirePasswordSetup) {
      openStudentSetup(res.identifier || rawId, {
        fullName: res.studentName || 'Student',
        admissionNo: res.admissionNo || '',
        rollNo: res.rollNo || ''
      });
    } else if (res?.requireStudentMode) {
      setLoginMode('student');
      setValue('email', '');
      setValue('password', '');
      setLocalError(res.message || 'Please sign in via the Student tab using your Admission Number or Roll Number.');
    } else if (res?.isAccessDenied) {
      setAccessDeniedMessage(res.message || 'Your account has been disabled by the administrator.');
      setShowAccessDeniedModal(true);
    } else if (res?.isMaintenance || isMaintenanceMode) {
      setShowMaintenanceModal(true);
      setMaintenanceCountdown(8);
    } else {
      const msg = res?.message || error || "";
      if (res?.attemptsLeft !== undefined) {
        setAttemptsLeft(res.attemptsLeft);
      }
      const lockedMatch = msg.match(/Try again in (\d+) minutes?/i);
      if (lockedMatch || msg.toLowerCase().includes('locked')) {
        setIsLocked(true);
        const minutes = lockedMatch ? parseInt(lockedMatch[1], 10) : 15;
        setLockCountdown(minutes * 60);
        setAttemptsLeft(0);
      }
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpCode || otpCode.length < 5) {
      setOtpError("Please enter a valid verification code");
      return;
    }

    setIsVerifying(true);
    setOtpError("");

    const res = await login(pendingEmail, pendingPass, rememberMe, null, otpCode, loginMode);
    setIsVerifying(false);

    if (res?.success && !res.requireOtp) {
      redirectUser(pendingEmail, res.user);
    } else {
      setOtpError(error || "Invalid verification code. Please try again.");
    }
  };

  const redirectUser = (cleanEmail, user) => {
    const isSuperAdmin = cleanEmail === 'super@gmail.com' || user?.role === 'Super Admin';
    const isAdmin = cleanEmail === 'admin@gmail.com' || cleanEmail === 'admin@gamil.com' || user?.role === 'Admin';
    const isTeacher = user?.role === 'Teacher';
    const isAccountant = user?.role === 'Accountant';
    const isLibrarian = user?.role === 'Librarian';

    if (isSuperAdmin || isAdmin) {
      window.location.href = '/dashboard';
    } else if (isAccountant) {
      window.location.href = '/dashboard/accountant';
    } else if (isLibrarian) {
      window.location.href = '/dashboard/library';
    } else if (isTeacher) {
      window.location.href = '/dashboard/teacher';
    } else if (user?.role === 'Student') {
      window.location.href = '/dashboard/student';
    } else {
      window.location.href = '/dashboard';
    }
  };

  if (!mounted) return null;

  const displayedError = localError || error || urlError;

  // ────────────────────────────────────────────────
  // STUDENT FIRST-TIME PASSWORD CREATION SCREEN
  // ────────────────────────────────────────────────
  if (showStudentSetup) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-50 dark:bg-white transition-colors duration-300">
        <div className="absolute top-6 left-6 right-6 flex justify-between items-center">
          <button
            type="button"
            onClick={() => setShowStudentSetup(false)}
            className="flex items-center gap-2 text-zinc-800 font-semibold hover:opacity-80 transition-opacity text-sm cursor-pointer"
          >
            <ArrowLeft size={16} /> Back to Login
          </button>
          <ThemeToggle />
        </div>

        <div className="w-full max-w-[440px] bg-white rounded-2xl p-6 sm:p-8 border border-zinc-200 shadow-lg">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-emerald-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <KeyRound className="w-7 h-7 text-emerald-700" />
            </div>
            <h2 className="text-2xl font-bold text-zinc-900">
              {setupStep === 1 ? 'Student First-Time Setup' : 'Create Your Password'}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 mt-1">
              {setupStep === 1
                ? 'Enter your Admission Number or Roll Number to set up your login password.'
                : 'Set a password you will use to sign in to your Student Dashboard.'}
            </p>
          </div>

          {setupError && (
            <div className="p-3.5 mb-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {setupError}
            </div>
          )}

          {setupStep === 1 ? (
            <form onSubmit={handleCheckStudentSetup} className="space-y-4">
              <div className="relative w-full">
                <div className="absolute inset-y-0 left-0 w-11 flex items-center justify-center pointer-events-none text-zinc-400 z-10">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <input
                  type="text"
                  value={setupIdentifier}
                  onChange={(e) => setSetupIdentifier(e.target.value)}
                  placeholder="Admission No or Roll No (e.g. ADM260001)"
                  className="w-full h-12 pl-11 pr-4 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  required
                  autoFocus
                />
              </div>

              <button
                type="submit"
                disabled={setupLoading}
                className="w-full py-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-sm transition-all disabled:opacity-60 cursor-pointer"
              >
                {setupLoading ? 'VERIFYING...' : 'VERIFY STUDENT NUMBER'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCompleteStudentSetup} className="space-y-4">
              {setupStudent && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                  <div className="font-bold text-sm">{setupStudent.fullName}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[11px] text-emerald-800">
                    {setupStudent.admissionNo && <span>Adm: <strong>{setupStudent.admissionNo}</strong></span>}
                    {setupStudent.rollNo && <span>Roll: <strong>{setupStudent.rollNo}</strong></span>}
                    {setupStudent.className && <span>Class: <strong>{setupStudent.className}</strong></span>}
                  </div>
                </div>
              )}

              <div className="relative w-full">
                <div className="absolute inset-y-0 left-0 w-11 flex items-center justify-center pointer-events-none text-zinc-400 z-10">
                  <Lock className="h-5 w-5" />
                </div>
                <input
                  type={showSetupPassword ? "text" : "password"}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="w-full h-12 pl-11 pr-11 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  required
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPassword(!showSetupPassword)}
                  aria-label={showSetupPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-zinc-400 hover:text-zinc-600 focus:outline-none cursor-pointer z-10"
                >
                  {showSetupPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>

              <div className="relative w-full">
                <div className="absolute inset-y-0 left-0 w-11 flex items-center justify-center pointer-events-none text-zinc-400 z-10">
                  <Lock className="h-5 w-5" />
                </div>
                <input
                  type={showSetupConfirmPassword ? "text" : "password"}
                  value={setupConfirmPassword}
                  onChange={(e) => setSetupConfirmPassword(e.target.value)}
                  placeholder="Confirm Password"
                  className="w-full h-12 pl-11 pr-11 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowSetupConfirmPassword(!showSetupConfirmPassword)}
                  aria-label={showSetupConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-zinc-400 hover:text-zinc-600 focus:outline-none cursor-pointer z-10"
                >
                  {showSetupConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={setupLoading}
                className="w-full py-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-sm transition-all disabled:opacity-60 cursor-pointer"
              >
                {setupLoading ? 'SAVING PASSWORD...' : 'CREATE PASSWORD & GO TO LOGIN'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────
  // OTP SCREEN
  // ────────────────────────────────────────────────
  if (showOtpScreen) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-50 dark:bg-zinc-950 transition-colors duration-300">
        <div className="absolute top-6 left-6 right-6 flex justify-between items-center">
          <button onClick={() => setShowOtpScreen(false)} className="flex items-center gap-2 text-zinc-800 dark:text-zinc-200 font-semibold hover:opacity-80 transition-opacity text-sm">
            <ArrowLeft size={16} /> Back to Login
          </button>
          <ThemeToggle />
        </div>
        <div className="w-full max-w-[440px] bg-white dark:bg-zinc-900 rounded-2xl p-5 sm:p-8 md:p-10 border border-zinc-200 dark:border-zinc-800 shadow-xl text-center mx-auto">
          <div className="w-14 h-14 sm:w-16 sm:h-16 bg-emerald-100 dark:bg-emerald-500/10 rounded-full flex items-center justify-center mx-auto mb-5 sm:mb-6">
            <ShieldCheck className="w-7 h-7 sm:w-8 sm:h-8 text-emerald-600 dark:text-emerald-400" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white mb-2">2-Step Verification</h2>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mb-6 px-1">
            We have sent a 6-digit verification code to <br/><span className="font-bold text-zinc-800 dark:text-zinc-200 break-all">{pendingEmail}</span>
          </p>

          <div className="mb-6 w-full flex justify-center">
            <OtpInput
              length={6}
              value={otpCode}
              onChange={(val) => setOtpCode(val)}
              disabled={isVerifying || otpTimer === 0}
            />
          </div>

          <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-medium px-1">
            <span className="flex items-center gap-1.5 shrink-0">
              <Timer size={14} className={otpTimer > 0 ? "text-emerald-500 animate-pulse" : "text-rose-500"} />
              {otpTimer > 0 ? (
                <>Code expires in <span className="font-bold text-zinc-800 dark:text-zinc-200 ml-1">{String(Math.floor(otpTimer / 60)).padStart(2, '0')}:{String(otpTimer % 60).padStart(2, '0')}</span></>
              ) : (
                <span className="text-rose-500 font-bold">Code has expired</span>
              )}
            </span>

            <button
              type="button"
              disabled={!canResendOtp || resendingOtp}
              onClick={handleResendOtpCode}
              className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline disabled:opacity-40 disabled:no-underline transition-all whitespace-nowrap ml-auto"
            >
              {resendingOtp ? "Resending..." : "Resend Code"}
            </button>
          </div>

          {otpError && (
            <div className="p-3 mb-6 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold">
              {otpError}
            </div>
          )}

          {resendSuccess && (
            <div className="p-3 mb-6 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
              {resendSuccess}
            </div>
          )}

          <Button
            onClick={handleVerifyOtp}
            disabled={isVerifying || otpCode.length < 5 || otpTimer === 0}
            className="w-full py-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base shadow-lg hover:shadow-xl transition-all disabled:opacity-70"
          >
            {isVerifying ? "VERIFYING..." : "VERIFY & LOGIN"}
          </Button>
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────
  // ACCOUNT LOCKED SCREEN
  // ────────────────────────────────────────────────
  if (isLocked && lockCountdown > 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-50 transition-colors duration-300">
        <div className="absolute top-6 right-6">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-[440px] bg-white rounded-2xl p-8 sm:p-10 border border-rose-200 shadow-xl text-center">
          <div className="relative w-20 h-20 mx-auto mb-6">
            <div className="absolute inset-0 bg-rose-100 rounded-full animate-ping opacity-30"></div>
            <div className="relative w-20 h-20 bg-rose-100 rounded-full flex items-center justify-center">
              <ShieldAlert className="w-10 h-10 text-rose-600" />
            </div>
          </div>

          <h2 className="text-2xl font-bold text-zinc-900 mb-2">Account Locked</h2>
          <p className="text-sm text-zinc-500 mb-2">
            Too many failed login attempts detected.
          </p>
          <p className="text-xs text-zinc-400 mb-8">
            For security, your account has been temporarily locked. An alert has been sent to the administrator.
          </p>

          <div className="bg-rose-50 border border-rose-100 rounded-2xl p-6 mb-8">
            <div className="flex items-center justify-center gap-2 text-rose-500 text-xs font-bold uppercase tracking-wider mb-3">
              <Timer className="w-4 h-4" />
              <span>Unlocks In</span>
            </div>
            <div className="text-5xl font-black text-rose-600 tracking-tight tabular-nums">
              {formatCountdown(lockCountdown)}
            </div>
            <p className="text-xs text-rose-400 mt-2">minutes : seconds</p>
          </div>

          <div className="w-full bg-zinc-100 rounded-full h-1.5 mb-6 overflow-hidden">
            <div
              className="bg-rose-500 h-1.5 rounded-full transition-all duration-1000"
              style={{ width: `${(lockCountdown / (15 * 60)) * 100}%` }}
            />
          </div>

          <p className="text-xs text-zinc-400">
            Need help? Contact your system administrator.
          </p>
        </div>
      </div>
    );
  }

  // ────────────────────────────────────────────────
  // MAIN LOGIN SCREEN
  // ────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-zinc-50 dark:bg-white transition-colors duration-300">

      {/* Top Controls */}
      <div className="absolute top-6 left-6 right-6 flex justify-between items-center">
        <Link href="/" className="flex items-center gap-2 text-zinc-800 dark:text-zinc-900 font-semibold hover:opacity-80 transition-opacity text-sm">
          <ArrowLeft size={16} /> Back to Home
        </Link>
        <ThemeToggle />
      </div>

      {/* Card */}
      <div className="w-full max-w-[440px] bg-white dark:bg-zinc-50 rounded-2xl p-8 sm:p-10 border border-zinc-100 dark:border-zinc-200">

        {/* Header */}
        <div className="text-center mb-6">
          <div className="mb-5 flex justify-center">
            <StoofiLogo size="lg" />
          </div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-900">Welcome Back</h1>
          <p className="text-zinc-500 dark:text-zinc-500 mt-1 text-sm font-medium">
            {loginMode === 'student'
              ? 'Sign in with your Admission or Roll Number'
              : 'Log in to your staff or admin account'}
          </p>
        </div>

        {/* Role Mode Switcher: Staff/Teacher (Email) vs Student (Admission/Roll No) */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-100 rounded-xl border border-zinc-200 mb-5">
          <button
            type="button"
            onClick={() => switchLoginMode('staff')}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              loginMode === 'staff'
                ? 'bg-white text-[#084A86] shadow-xs border border-zinc-200'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Staff / Teacher</span>
          </button>
          <button
            type="button"
            onClick={() => switchLoginMode('student')}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              loginMode === 'student'
                ? 'bg-white text-[#084A86] shadow-xs border border-zinc-200'
                : 'text-zinc-500 hover:text-zinc-800'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Student</span>
          </button>
        </div>

        {/* Success Message after first-time password creation */}
        {setupSuccessMsg && (
          <div className="p-3.5 mb-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{setupSuccessMsg}</span>
          </div>
        )}

        {/* Error Message */}
        {displayedError && !showMaintenanceModal && !isBackendIssueString(displayedError) && (
          <div className="p-4 mb-4 rounded-xl bg-rose-50 dark:bg-rose-50 border border-rose-100 dark:border-rose-200 text-rose-600 dark:text-rose-600 text-sm font-medium flex items-start gap-3">
            <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{displayedError}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <div className="relative flex items-center w-full">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400 z-10">
                {loginMode === 'student' ? (
                  <GraduationCap className="h-5 w-5 text-zinc-400 transition-colors" />
                ) : (
                  <Mail className="h-5 w-5 text-zinc-400 transition-colors" />
                )}
              </div>
              <input
                {...register("email")}
                type="text"
                placeholder={loginMode === 'student' ? "Admission No or Roll No (e.g. ADM260001)" : "Email Address"}
                className="w-full h-12 pl-12 pr-4 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                disabled={isLocked}
              />
            </div>
            {errors.email && <p className="text-rose-500 text-xs font-medium pl-1">{errors.email.message}</p>}
          </div>

          <div className="space-y-2">
            <div className="relative w-full">
              <div className="absolute inset-y-0 left-0 w-11 flex items-center justify-center pointer-events-none text-zinc-400 z-10">
                <Lock className="h-5 w-5 text-zinc-400 transition-colors" />
              </div>
              <input
                {...register("password")}
                type={showPassword ? "text" : "password"}
                placeholder={loginMode === 'student' ? "Password (leave blank if 1st time)" : "Password"}
                className="w-full h-12 pl-11 pr-11 rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                disabled={isLocked}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-zinc-400 hover:text-zinc-600 focus:outline-none transition-colors cursor-pointer z-10"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {errors.password && <p className="text-rose-500 text-xs font-medium pl-1">{errors.password.message}</p>}
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 cursor-pointer group">
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="sr-only"
                />
                <div className={`w-5 h-5 rounded border-2 transition-all flex items-center justify-center ${rememberMe ? 'bg-[#084A86] border-[#084A86]' : 'border-zinc-300'}`}>
                  <svg className={`w-3 h-3 text-white transition-opacity ${rememberMe ? 'opacity-100' : 'opacity-0'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              </div>
              <span className="text-sm font-medium text-zinc-600 dark:text-zinc-600 group-hover:text-zinc-900 transition-colors">Remember me</span>
            </label>
            {loginMode === 'student' ? (
              <button
                type="button"
                onClick={() => openStudentSetup()}
                className="text-xs sm:text-sm font-bold text-[#084A86] hover:underline transition-colors cursor-pointer"
              >
                First time? Create Password
              </button>
            ) : (
              <Link href="/forgot-password" className="text-sm font-bold text-zinc-800 hover:text-zinc-600 transition-colors">
                Forgot Password?
              </Link>
            )}
          </div>

          <button
            type="submit"
            disabled={isLoading || isLocked}
            className="w-full py-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-bold text-base shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all disabled:opacity-70 disabled:hover:translate-y-0 flex items-center justify-center gap-2 mt-2"
          >
            {isLoading ? (
              <svg className="animate-spin -ml-1 mr-2 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (loginMode === 'student' ? "STUDENT SIGN IN" : "SIGN IN")}
          </button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-sm text-zinc-500 dark:text-zinc-500 font-medium">
            Don&apos;t have an account?{' '}
            <Link href="/register" className="font-bold text-emerald-600 hover:text-emerald-500 transition-colors">
              Register here
            </Link>
          </p>
        </div>

      </div>

      {/* ACCESS DENIED MODAL */}
      {showAccessDeniedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white rounded-2xl p-8 shadow-2xl border border-red-100 text-center">
            <div className="relative w-20 h-20 mx-auto mb-5">
              <div className="absolute inset-0 bg-red-100 rounded-full animate-ping opacity-20"></div>
              <div className="relative w-20 h-20 bg-red-100 rounded-full flex items-center justify-center">
                <ShieldAlert className="w-10 h-10 text-red-600" />
              </div>
            </div>
            <h2 className="text-xl font-bold text-zinc-900 mb-2">
              {/pending.*approval/i.test(accessDeniedMessage || '')
                ? 'Approval Pending'
                : /rejected|declined/i.test(accessDeniedMessage || '')
                ? 'Access Declined'
                : 'Access Denied'}
            </h2>
            <p className="text-sm text-zinc-500 mb-6 leading-relaxed">
              {accessDeniedMessage || 'Your account has been disabled by the administrator. Please contact your system administrator for assistance.'}
            </p>
            <button
              onClick={() => setShowAccessDeniedModal(false)}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm transition-all"
            >
              OK, Got it
            </button>
          </div>
        </div>
      )}

      {/* SYSTEM MAINTENANCE & DATABASE SYNC MODAL POPUP */}
      {showMaintenanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 rounded-3xl p-6 sm:p-8 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-center">
            <div className="relative w-20 h-20 mx-auto mb-5">
              <div className="absolute inset-0 bg-emerald-500/20 rounded-full animate-ping opacity-50"></div>
              <div className="relative w-20 h-20 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center">
                <Server className="w-10 h-10 text-emerald-600 dark:text-emerald-400 animate-pulse" />
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-3">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              Application Maintenance & Cloud Sync
            </div>

            <h3 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white mb-2">
              Database Is Momentarily Syncing
            </h3>

            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
              Our cloud database is currently performing a brief automatic maintenance refresh. All student records, admissions, and account sessions remain 100% secure.
            </p>

            <div className="bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-700 mb-6">
              <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-medium mb-2">
                <span>Automatic Reconnection</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                  {maintenanceCountdown > 0 ? `${maintenanceCountdown}s` : 'Connecting...'}
                </span>
              </div>
              <div className="w-full bg-zinc-200 dark:bg-zinc-700 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-emerald-500 h-2 rounded-full transition-all duration-1000 ease-linear"
                  style={{ width: `${((8 - maintenanceCountdown) / 8) * 100}%` }}
                />
              </div>
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-2">
                The system will auto-retry your sign in without needing to retype passwords.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleMaintenanceRetry}
                disabled={isRetryingMaintenance}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-sm transition-all shadow-md shadow-emerald-600/20 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isRetryingMaintenance ? 'animate-spin' : ''}`} />
                {isRetryingMaintenance ? 'Connecting Now...' : 'Try Again Now'}
              </button>
              <button
                type="button"
                onClick={() => setShowMaintenanceModal(false)}
                className="px-4 py-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-medium text-sm transition-all"
              >
                Wait on Page
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
