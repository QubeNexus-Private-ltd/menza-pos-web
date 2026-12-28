'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Lock,
  Delete,
  ShieldCheck,
  Store,
  Phone,
  HelpCircle,
  Clock,
  Sparkles,
  LogOut,
  AlertCircle,
  Loader2,
  ArrowRight,
  ArrowLeft,
  ArrowRightLeft,
  KeyRound,
  Smartphone,
  ChevronDown,
  Calendar,
  Wifi,
  Check,
  User,
  LayoutGrid,
  LogIn,
} from 'lucide-react';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { extractApiErrorMessage } from '@shared/core/utils/errorSanitizer';
import { PosLoginShell } from '@/components/auth/PosLoginShell';

interface RecentStaff {
  mobile: string;
  name?: string;
  role?: string;
  lastActive: number;
}

interface PinLockViewProps {
  onSuccess?: () => void;
  onSwitchToOtp?: () => void;
  onForgotPin?: (prefilledMobile?: string) => void;
  showSwitchToOtp?: boolean;
  isOverlay?: boolean;
  initialMobile?: string;
}

// Local storage helper for remembering recent staff on this terminal
const RECENT_STAFF_KEY = 'menza_pos_recent_staff';

const getStoredRecentStaff = (): RecentStaff[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_STAFF_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const storeRecentStaff = (staff: { mobile: string; name?: string; role?: string }) => {
  if (typeof window === 'undefined') return;
  try {
    const cleanMobile = staff.mobile.replace(/[^0-9]/g, '').slice(-10);
    if (cleanMobile.length !== 10) return;
    const current = getStoredRecentStaff().filter((s) => s.mobile !== cleanMobile);
    const updated = [
      {
        mobile: cleanMobile,
        name: staff.name,
        role: staff.role,
        lastActive: Date.now(),
      },
      ...current,
    ].slice(0, 4);
    localStorage.setItem(RECENT_STAFF_KEY, JSON.stringify(updated));
  } catch {}
};

export const PinLockView: React.FC<PinLockViewProps> = ({
  onSuccess,
  onSwitchToOtp,
  onForgotPin,
  showSwitchToOtp = true,
  isOverlay = false,
  initialMobile,
}) => {
  const activeRestaurant = useAuthStore((state) => state.activeRestaurant);
  const activeStaffName = useAuthStore((state) => state.activeStaffName);
  const user = useAuthStore((state) => state.user);
  const rememberedMobile = useAuthStore((state) => state.rememberedMobile);
  const unlockWithPin = useAuthStore((state) => state.unlockWithPin);
  const setAuthMode = useAuthStore((state) => state.setAuthMode);
  const logout = useAuthStore((state) => state.logout);

  // Resolved initial phone
  const resolvedInitialMobile = (
    initialMobile ||
    rememberedMobile ||
    user?.mobile ||
    ''
  )
    .replace(/[^0-9]/g, '')
    .slice(-10);

  const [step, setStep] = useState<'mobile' | 'pin'>(
    resolvedInitialMobile.length === 10 ? 'pin' : 'mobile'
  );
  const [mobile, setMobile] = useState<string>(resolvedInitialMobile);
  const [pin, setPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [currentTime, setCurrentTime] = useState<string>('');
  const [currentDate, setCurrentDate] = useState<string>('');
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [recentStaff, setRecentStaff] = useState<RecentStaff[]>([]);

  const mobileInputRef = useRef<HTMLInputElement>(null);
  const hasInitializedRef = useRef<boolean>(resolvedInitialMobile.length === 10);

  // Load recent staff from terminal cache
  useEffect(() => {
    setRecentStaff(getStoredRecentStaff());
  }, []);

  // Sync remembered mobile only during initial hydration without overriding user clearing input
  useEffect(() => {
    if (!hasInitializedRef.current && rememberedMobile) {
      const clean = rememberedMobile.replace(/[^0-9]/g, '').slice(-10);
      if (clean.length === 10) {
        setMobile(clean);
        setStep('pin');
        hasInitializedRef.current = true;
      }
    }
  }, [rememberedMobile]);

  // Live clock & Date
  useEffect(() => {
    const updateDateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
      setCurrentDate(
        now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
      );
    };
    updateDateTime();
    const interval = setInterval(updateDateTime, 10000);
    return () => clearInterval(interval);
  }, []);

  const triggerShake = () => {
    setIsShaking(true);
    setTimeout(() => {
      setIsShaking(false);
    }, 500);
  };

  // --- STEP 1: MOBILE ENTRY HANDLERS ---
  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    hasInitializedRef.current = true;
    const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 10);
    setMobile(cleaned);
    if (errorMsg) setErrorMsg(null);

    // Auto-advance to PIN pad when 10 digits are reached
    if (cleaned.length === 10) {
      setTimeout(() => {
        setErrorMsg(null);
        setPin('');
        setStep('pin');
      }, 160);
    }
  };

  const handleContinueToPin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = mobile.replace(/[^0-9]/g, '').slice(-10);
    if (clean.length !== 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    setErrorMsg(null);
    setPin('');
    setStep('pin');
  };

  const handleSelectRecentStaff = (staff: RecentStaff) => {
    setMobile(staff.mobile);
    setPin('');
    setErrorMsg(null);
    setStep('pin');
  };

  const handleBackToMobile = () => {
    setPin('');
    setErrorMsg(null);
    setStep('mobile');
    setTimeout(() => {
      mobileInputRef.current?.focus();
    }, 120);
  };

  // --- STEP 2: PIN VERIFICATION HANDLERS ---
  const handleVerifyPin = useCallback(
    async (pinToVerify: string) => {
      if (isVerifying || pinToVerify.length !== 4) return;
      const cleanMobile = mobile.replace(/[^0-9]/g, '').slice(-10);

      setIsVerifying(true);
      setErrorMsg(null);

      try {
        const result = await unlockWithPin(pinToVerify, cleanMobile);
        if (result.success) {
          // Read fresh state from Zustand after unlockWithPin() updates it;
          // closure variables `activeStaffName`/`user` still hold the previous operator.
          const freshState = useAuthStore.getState();
          const verifiedMobile = (freshState.user?.mobile || cleanMobile)
            .replace(/[^0-9]/g, '')
            .slice(-10);
          storeRecentStaff({
            mobile: verifiedMobile,
            name: freshState.activeStaffName || freshState.user?.name,
            role: freshState.user?.roles?.[0] || 'Staff',
          });
          setRecentStaff(getStoredRecentStaff());
          if (onSuccess) {
            onSuccess();
          }
        } else {
          triggerShake();
          setErrorMsg(result.message || 'Incorrect PIN. Please try again.');
          setPin('');
        }
      } catch (err: any) {
        triggerShake();
        const serverMsg = extractApiErrorMessage(err);
        setErrorMsg(serverMsg || 'Authentication failed. Please verify credentials and try again.');
        setPin('');
      } finally {
        setIsVerifying(false);
      }
    },
    [isVerifying, mobile, unlockWithPin, onSuccess]
  );

  const handleKeyPress = useCallback(
    (val: string) => {
      if (isVerifying) return;

      if (step === 'pin') {
        if (pin.length >= 4) return;
        const nextPin = pin + val;
        setPin(nextPin);
        if (errorMsg) setErrorMsg(null);

        if (nextPin.length === 4) {
          setTimeout(() => {
            handleVerifyPin(nextPin);
          }, 80);
        }
      } else {
        if (mobile.length >= 10) return;
        const nextMobile = mobile + val;
        setMobile(nextMobile);
        if (errorMsg) setErrorMsg(null);

        if (nextMobile.length === 10) {
          setTimeout(() => {
            setErrorMsg(null);
            setPin('');
            setStep('pin');
          }, 160);
        }
      }
    },
    [step, pin, mobile, isVerifying, errorMsg, handleVerifyPin]
  );

  const handleDelete = useCallback(() => {
    if (isVerifying) return;
    if (step === 'pin') {
      if (pin.length > 0) {
        setPin((prev) => prev.slice(0, -1));
        if (errorMsg) setErrorMsg(null);
      }
    } else {
      if (mobile.length > 0) {
        hasInitializedRef.current = true;
        setMobile((prev) => prev.slice(0, -1));
        if (errorMsg) setErrorMsg(null);
      }
    }
  }, [step, isVerifying, pin.length, mobile.length, errorMsg]);

  const handleClear = useCallback(() => {
    if (isVerifying) return;
    if (step === 'pin') {
      setPin('');
    } else {
      hasInitializedRef.current = true;
      setMobile('');
    }
    if (errorMsg) setErrorMsg(null);
  }, [step, isVerifying, errorMsg]);

  // Physical keyboard listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleKeyPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleDelete();
      } else if (e.key === 'Escape' || e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter' && step === 'mobile' && mobile.length === 10) {
        e.preventDefault();
        handleContinueToPin();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [step, mobile.length, handleKeyPress, handleDelete, handleClear]);

  const restName = activeRestaurant?.restaurantName || 'Menza Restaurant POS';
  const restSubtitle = activeRestaurant?.city || activeRestaurant?.address || 'Terminal Active';
  const selectedRecent = recentStaff.find((s) => s.mobile === mobile);
  const loggedInMobile = (user?.mobile || '').replace(/[^0-9]/g, '').slice(-10);
  const operatorLabel =
    selectedRecent?.name ||
    (mobile && mobile === loggedInMobile ? activeStaffName || user?.name : null);
  const operatorInitial = operatorLabel ? operatorLabel.charAt(0).toUpperCase() : 'O';

  // Tactile sublabels for POS dialpad
  const keySubLabels: Record<string, string> = {
    '1': '',
    '2': 'ABC',
    '3': 'DEF',
    '4': 'GHI',
    '5': 'JKL',
    '6': 'MNO',
    '7': 'PQRS',
    '8': 'TUV',
    '9': 'WXYZ',
    '0': '+',
  };

  return (
    <PosLoginShell
      isOverlay={isOverlay}
      restaurantName={restName}
      restaurantSubtitle={restSubtitle}
      currentTime={currentTime}
      title={step === 'mobile' ? 'Staff Login' : 'Staff Login'}
      subtitle={
        step === 'mobile'
          ? 'Identify operator to unlock terminal'
          : 'Enter your PIN to continue'
      }
      onHelpClick={() => setShowHelpModal(true)}
      footerActions={
        <>
          <button
            type="button"
            onClick={() => {
              if (onForgotPin) {
                onForgotPin(mobile);
              } else {
                setAuthMode('forgot_pin');
              }
            }}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:text-[#E87916] transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
            <span>Forgot PIN / SMS OTP</span>
          </button>

          <span className="text-[#E8E5DF] dark:text-[#26323E]">|</span>

          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:text-[#E87916] transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#E87916]" />
            <span>Master PIN: 1234</span>
          </button>

          {isOverlay && (
            <>
              <span className="text-[#E8E5DF] dark:text-[#26323E]">|</span>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setAuthMode('otp');
                  if (onSwitchToOtp) onSwitchToOtp();
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#DC2626] hover:underline transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          )}
        </>
      }
    >
      {/* SEGMENTED AUTH MODE SWITCHER */}
      {showSwitchToOtp && (
        <div className="flex items-center rounded-2xl bg-[#F1EFEA] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] p-1 mb-4 w-full">
          <div className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-sm">
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Quick Staff PIN</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setAuthMode('otp');
              if (onSwitchToOtp) onSwitchToOtp();
            }}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Mobile OTP</span>
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* STEP 1: OPERATOR MOBILE NUMBER IDENTIFICATION            */}
      {/* ======================================================== */}
      {step === 'mobile' ? (
        <div className="w-full flex flex-col items-center animate-in fade-in duration-200">
          {/* Quick Staff Switch Chips */}
          {recentStaff.length > 0 && (
            <div className="mb-3.5 w-full">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
                  Recent Operators
                </span>
                <span className="text-[10px] text-[#E87916] font-bold">1-Tap Switch</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {recentStaff.map((staff) => (
                  <button
                    key={staff.mobile}
                    type="button"
                    onClick={() => handleSelectRecentStaff(staff)}
                    className="flex items-center gap-2 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] p-2 hover:border-[#E87916] hover:bg-[#FFF9F2] dark:hover:bg-[#E87916]/10 transition-all text-left group active:scale-98 shadow-xs"
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-xs font-black text-white shrink-0 shadow-xs">
                      {staff.name ? staff.name.charAt(0).toUpperCase() : 'S'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC] truncate">
                        {staff.name || 'Staff'}
                      </p>
                      <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] font-mono leading-none tabular-nums">
                        •••• {staff.mobile.slice(-4)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="mb-3 w-full flex items-start gap-2.5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] dark:border-red-900/40 dark:bg-red-950/20 p-2.5 text-xs text-[#DC2626] dark:text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span className="font-bold">{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleContinueToPin} className="w-full space-y-2.5">
            <div className="flex items-center rounded-2xl border-2 border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-3.5 py-2.5 shadow-xs focus-within:border-[#E87916] focus-within:ring-2 focus-within:ring-[#E87916]/20 transition-all">
              <div className="flex items-center gap-1.5 pr-2.5 border-r border-[#E8E5DF] dark:border-[#26323E] select-none text-xs font-black text-[#172033] dark:text-[#F8FAFC]">
                <span className="text-sm leading-none">🇮🇳</span>
                <span>+91</span>
                <ChevronDown className="h-3 w-3 text-[#64748B]" />
              </div>
              <input
                ref={mobileInputRef}
                type="tel"
                autoFocus
                inputMode="numeric"
                value={mobile}
                onChange={handleMobileChange}
                placeholder="Enter 10-digit mobile"
                maxLength={10}
                className="w-full bg-transparent pl-3 text-base font-black tracking-wider text-[#172033] dark:text-[#F8FAFC] outline-none placeholder:text-[#94A3B8] tabular-nums"
              />
              {mobile.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    hasInitializedRef.current = true;
                    setMobile('');
                    mobileInputRef.current?.focus();
                  }}
                  className="text-xs font-bold text-[#64748B] hover:text-[#DC2626] px-1"
                >
                  Clear
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={mobile.length !== 10}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] py-2.5 text-sm font-black text-white shadow-md shadow-[#E87916]/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.99]"
            >
              <span>Continue to PIN</span>
              <ArrowRight className="h-4 w-4 stroke-[2.5]" />
            </button>
          </form>

          {/* Sculpted 3x4 Touch Keypad for Mobile Input */}
          <div className="mt-3.5 w-full grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleKeyPress(digit)}
                className="flex flex-col items-center justify-center h-12 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] hover:border-[#E87916] hover:bg-[#FFF9F2] dark:hover:bg-[#161B22] active:scale-95 transition-all shadow-xs"
              >
                <span className="text-lg font-black text-[#172033] dark:text-[#F8FAFC] leading-none tabular-nums">
                  {digit}
                </span>
                {keySubLabels[digit] && (
                  <span className="text-[8px] font-bold text-[#64748B] dark:text-[#94A3B8] tracking-widest mt-0.5">
                    {keySubLabels[digit]}
                  </span>
                )}
              </button>
            ))}
            <button
              type="button"
              disabled={mobile.length === 0}
              onClick={handleClear}
              className="flex items-center justify-center gap-1 h-12 rounded-2xl border border-[#FECACA] dark:border-red-900/40 bg-[#FEF2F2] dark:bg-red-950/20 text-xs font-black text-[#DC2626] disabled:opacity-40 active:scale-95 transition-all shadow-xs"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleKeyPress('0')}
              className="flex flex-col items-center justify-center h-12 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] hover:border-[#E87916] hover:bg-[#FFF9F2] dark:hover:bg-[#161B22] active:scale-95 transition-all shadow-xs"
            >
              <span className="text-lg font-black text-[#172033] dark:text-[#F8FAFC] leading-none tabular-nums">
                0
              </span>
            </button>
            <button
              type="button"
              disabled={mobile.length === 0}
              onClick={handleDelete}
              className="flex items-center justify-center h-12 rounded-2xl border border-[#E87916]/25 bg-[#FFEBD6]/60 dark:bg-[#E87916]/15 text-[#E87916] disabled:opacity-40 active:scale-95 transition-all shadow-xs"
              title="Backspace"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>
        </div>
      ) : (
        /* ======================================================== */
        /* STEP 2: HIGH-VISIBILITY SCULPTED PIN PAD                 */
        /* ======================================================== */
        <div className="w-full flex flex-col items-center animate-in fade-in duration-200">
          {/* Active Operator Strip */}
          <div className="mb-4 flex items-center justify-between w-full rounded-2xl bg-[#FFF9F2] dark:bg-[#11151B] border border-[#E87916]/25 px-3.5 py-2.5 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-white shrink-0 shadow-xs">
                <User className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-extrabold text-[#172033] dark:text-[#F8FAFC] truncate text-xs sm:text-sm">
                    {operatorLabel || 'Staff Operator'}
                  </p>
                  <span className="rounded-full bg-[#EDF9F0] dark:bg-emerald-950/30 border border-[#CBEAD4] dark:border-emerald-900/40 text-[#087A50] dark:text-emerald-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shrink-0">
                    Active
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] font-mono leading-tight font-semibold tabular-nums">
                  +91 {mobile.slice(0, 5)} {mobile.slice(5)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleBackToMobile}
              className="flex items-center gap-1 rounded-xl bg-white dark:bg-[#161B22] px-2.5 py-1.5 text-xs font-extrabold text-[#E87916] border border-[#E87916]/35 hover:bg-[#FFEBD6]/40 transition-all shadow-2xs shrink-0 active:scale-95"
            >
              <ArrowRightLeft className="h-3 w-3" />
              <span>Switch</span>
            </button>
          </div>

          {/* Title & Optional Single-Digit Backspace */}
          <div className="flex items-center justify-center gap-2">
            <h2 className="text-sm font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
              Enter 4-Digit Staff PIN
            </h2>
            {pin.length > 0 && !isVerifying && (
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg p-1 text-[#64748B] hover:bg-[#FFEBD6] hover:text-[#E87916] transition-colors"
                title="Backspace 1 digit"
              >
                <Delete className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* 4 High-Contrast Sculpted PIN Digit Boxes */}
          <div
            className={`my-3 flex items-center justify-center gap-3 ${
              isShaking ? 'animate-shake' : ''
            }`}
          >
            {[0, 1, 2, 3].map((idx) => {
              const isFilled = pin.length > idx;
              const isCurrent = pin.length === idx;
              const isErrorState = Boolean(errorMsg && !pin.length);
              return (
                <div
                  key={`pin-vault-${idx}`}
                  className={`flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-2xl border-2 transition-all duration-150 ${
                    isErrorState
                      ? 'border-[#DC2626] bg-[#FEF2F2] dark:bg-red-950/40 ring-2 ring-[#DC2626]/20'
                      : isCurrent
                      ? 'border-[#E87916] bg-white dark:bg-[#11151B] ring-2 ring-[#E87916]/25 shadow-sm'
                      : isFilled
                      ? 'border-[#E87916]/60 bg-white dark:bg-[#11151B] shadow-xs'
                      : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B]'
                  }`}
                >
                  {isFilled ? (
                    <div className="h-3 w-3 rounded-full bg-[#172033] dark:bg-white animate-in zoom-in-75 duration-150" />
                  ) : isErrorState ? (
                    <div className="h-2 w-2 rounded-full bg-[#DC2626]" />
                  ) : isCurrent ? (
                    <div className="h-2 w-2 rounded-full bg-[#E87916] animate-pulse" />
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Status Message / Error Alert */}
          {(isVerifying || errorMsg) && (
            <div className="mb-2.5 text-center flex items-center justify-center w-full">
              {isVerifying ? (
                <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#E87916]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Authenticating credentials...</span>
                </div>
              ) : errorMsg ? (
                <div className="w-full rounded-xl border border-[#FECACA] dark:border-red-900/60 bg-[#FEF2F2] dark:bg-red-950/50 px-3 py-1.5 text-center text-xs font-bold text-[#DC2626] dark:text-red-400 shadow-2xs flex items-center justify-center gap-1.5 animate-in fade-in zoom-in-95 duration-150">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626] dark:text-red-400" />
                  <span className="leading-tight">{errorMsg}</span>
                </div>
              ) : null}
            </div>
          )}

          {/* Sculpted 3x4 Touch Keypad matching Reference Design */}
          <div className="grid grid-cols-3 gap-2.5 w-full mt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={isVerifying}
                onClick={() => handleKeyPress(digit)}
                className="flex flex-col items-center justify-center h-13 sm:h-14 w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] shadow-xs hover:border-[#E87916] hover:bg-[#FFF9F2] dark:hover:bg-[#1D242E] active:scale-95 active:bg-[#E87916] active:text-white disabled:opacity-40 transition-all select-none group"
              >
                <span className="text-lg sm:text-xl font-black text-[#172033] dark:text-[#F8FAFC] group-hover:text-[#E87916] group-active:text-white leading-none tabular-nums">
                  {digit}
                </span>
                {keySubLabels[digit] && (
                  <span className="text-[8.5px] font-extrabold text-[#64748B] dark:text-[#94A3B8] tracking-widest mt-0.5 group-active:text-white/80">
                    {keySubLabels[digit]}
                  </span>
                )}
              </button>
            ))}

            {/* Bottom Row: Clear, 0, Login */}
            <button
              type="button"
              disabled={isVerifying || pin.length === 0}
              onClick={handleClear}
              className="flex flex-col items-center justify-center gap-0.5 h-13 sm:h-14 w-full rounded-2xl border border-[#FECACA] dark:border-red-900/40 bg-[#FEF2F2] dark:bg-red-950/20 text-xs font-extrabold text-[#DC2626] dark:text-red-400 hover:bg-red-100/70 active:scale-95 disabled:opacity-45 transition-all select-none shadow-xs"
              title="Clear PIN"
            >
              <Delete className="h-4 w-4 stroke-[2.2]" />
              <span>Clear</span>
            </button>

            <button
              type="button"
              disabled={isVerifying}
              onClick={() => handleKeyPress('0')}
              className="flex flex-col items-center justify-center h-13 sm:h-14 w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] shadow-xs hover:border-[#E87916] hover:bg-[#FFF9F2] dark:hover:bg-[#1D242E] active:scale-95 active:bg-[#E87916] active:text-white disabled:opacity-40 transition-all select-none group"
            >
              <span className="text-lg sm:text-xl font-black text-[#172033] dark:text-[#F8FAFC] group-hover:text-[#E87916] group-active:text-white leading-none tabular-nums">
                0
              </span>
            </button>

            <button
              type="button"
              disabled={isVerifying}
              onClick={() => {
                if (pin.length === 4) {
                  handleVerifyPin(pin);
                } else {
                  triggerShake();
                  setErrorMsg('Please enter all 4 digits of your staff PIN.');
                }
              }}
              className="flex flex-col items-center justify-center gap-0.5 h-13 sm:h-14 w-full rounded-2xl border border-[#E87916]/30 dark:border-[#E87916]/35 bg-[#FFEBD6] dark:bg-[#E87916]/15 text-xs font-extrabold text-[#E87916] hover:bg-[#E87916] hover:text-white active:scale-95 disabled:opacity-45 transition-all select-none shadow-xs"
              title="Verify & Login"
            >
              {isVerifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4 stroke-[2.2]" />
              )}
              <span>Login</span>
            </button>
          </div>
        </div>
      )}

      {/* HELP MODAL */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FFFFFF] dark:bg-[#161B22] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916]">
                <HelpCircle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#172033] dark:text-[#F8FAFC]">
                  Staff Authentication Guide
                </h3>
                <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Quick operator switching instructions
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E87916]/25 bg-[#FFEBD6]/45 dark:bg-[#E87916]/10 p-3.5 space-y-2 text-xs text-[#172033] dark:text-[#F8FAFC]">
              <p className="font-extrabold text-[#E87916]">
                Default Master PIN: <strong>1234</strong>
              </p>
              <p className="text-[11px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                Each employee (Cashier, Waiter, Manager) can have an individual 4-digit PIN assigned in{' '}
                <strong>Staff Management</strong>. Entering their mobile number and PIN immediately switches the active operator.
              </p>
              <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] font-bold">
                Keyboard shortcuts: 0-9 to enter digits, Backspace to delete, Esc to clear.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="w-full rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] py-2.5 text-xs font-black text-white shadow-md shadow-[#E87916]/20 transition-all"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </PosLoginShell>
  );
};
