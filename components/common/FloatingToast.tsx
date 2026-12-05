'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export type ToastType = 'success' | 'danger' | 'warning' | 'info' | 'loading';

export interface ToastState {
  message: string;
  type: ToastType;
  title?: string;
}

/**
 * Manages floating toast notification state with safe auto-dismiss timer cleanup.
 */
export function useToast(defaultDurationMs = 4000) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    (message: string, type: ToastType = 'success', title?: string, durationMs?: number) => {
      clearTimer();
      setToast({ message, type, title });
      const effectiveDuration = durationMs ?? (type === 'loading' ? 0 : defaultDurationMs);
      if (effectiveDuration > 0) {
        timerRef.current = setTimeout(() => {
          setToast(null);
          timerRef.current = null;
        }, effectiveDuration);
      }
    },
    [clearTimer, defaultDurationMs]
  );

  useEffect(() => clearTimer, [clearTimer]);

  return { toast, showToast, dismissToast };
}

interface FloatingToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

const TOAST_STYLES: Record<ToastType, string> = {
  success:
    'bg-emerald-50/95 dark:bg-emerald-950/95 text-emerald-900 dark:text-emerald-100 border-emerald-300 dark:border-emerald-700',
  danger:
    'bg-rose-50/95 dark:bg-rose-950/95 text-rose-900 dark:text-rose-100 border-rose-300 dark:border-rose-700',
  warning:
    'bg-amber-50/95 dark:bg-amber-950/95 text-amber-900 dark:text-amber-100 border-amber-300 dark:border-amber-700',
  info:
    'bg-blue-50/95 dark:bg-blue-950/95 text-blue-900 dark:text-blue-100 border-blue-300 dark:border-blue-700',
  loading:
    'bg-amber-50/95 dark:bg-[#1B2127]/95 text-[#1E2930] dark:text-[#F3F4F6] border-[#DE8626]/40',
};

function ToastIcon({ type }: { type: ToastType }) {
  switch (type) {
    case 'danger':
      return <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />;
    case 'info':
      return <Info className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />;
    case 'loading':
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#DE8626]" />;
    case 'success':
    default:
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
}

/**
 * Fixed top-right floating toaster banner shown over page content and modals.
 */
export function FloatingToast({ toast, onDismiss }: FloatingToastProps) {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-4 inset-x-3 sm:inset-x-auto sm:right-4 z-[80] sm:max-w-md flex items-start gap-2.5 rounded-2xl px-4 py-3 shadow-xl text-xs font-semibold backdrop-blur-md border animate-in fade-in slide-in-from-top-2 duration-200 ${TOAST_STYLES[toast.type]}`}
    >
      <div className="mt-0.5">
        <ToastIcon type={toast.type} />
      </div>
      <div className="min-w-0 flex-1">
        {toast.title && (
          <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-90">
            {toast.title}
          </p>
        )}
        <p className="leading-snug">{toast.message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ml-1 mt-0.5 rounded-lg p-0.5 opacity-70 hover:opacity-100 transition-opacity"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
