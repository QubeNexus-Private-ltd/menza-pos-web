'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck, X, Loader2, AlertCircle } from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import { isNonDineInFulfillmentOrder } from '@/lib/utils/orderStatusEngine';
import { DeliveryDetailsCard } from './DeliveryDetailsCard';
import { CustomerContactBar } from './CustomerContactBar';

export interface HandoverOtpModalProps {
  order: OrderMaster | null;
  targetStatus: string;
  isOpen: boolean;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (otp: string) => Promise<void> | void;
}

export const HandoverOtpModal: React.FC<HandoverOtpModalProps> = ({
  order,
  targetStatus,
  isOpen,
  isSubmitting = false,
  errorMessage,
  onClose,
  onConfirm,
}) => {
  const [otp, setOtp] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setOtp('');
      setLocalError(null);
    }
  }, [isOpen, order?.id, targetStatus]);

  if (!isOpen || !order) return null;

  const isDelivery =
    order.isDeliveryOrder === true ||
    Number(order.orderTypeId) === 3 ||
    String(order.orderTypeName || '').toUpperCase().includes('DELIVER');
  const isPickup = !isDelivery && isNonDineInFulfillmentOrder(order);
  const channelLabel = isDelivery ? 'Delivery Handover' : isPickup ? 'Self-Pickup Handover' : 'Order Handover';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otp.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setLocalError('Please enter the 4-digit customer verification PIN.');
      return;
    }
    setLocalError(null);
    await onConfirm(clean);
  };

  const displayError = localError || errorMessage;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/20 text-[#E87916]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                Verify Customer Handover OTP
              </h3>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Order #{order.id} • {channelLabel} → {targetStatus}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isDelivery && <DeliveryDetailsCard order={order} variant="compact" />}
          {isPickup && <CustomerContactBar order={order} variant="compact" />}

          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
            Ask <span className="font-bold text-[#172033] dark:text-[#F8FAFC]">{order.customerName || 'the customer'}</span>{' '}
            for the 4-digit handover PIN shown on their Menza order tracking screen before completing{' '}
            <span className="font-semibold">{targetStatus}</span>.
          </p>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
              4-Digit Customer PIN
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoFocus
              maxLength={4}
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 4));
                setLocalError(null);
              }}
              placeholder="••••"
              className="w-full h-12 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-4 text-center font-mono text-2xl font-black tracking-[0.4em] text-[#172033] dark:text-[#F8FAFC] focus:border-[#E87916] focus:outline-none"
            />
          </div>

          {displayError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/30 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{displayError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 text-xs font-bold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || otp.length !== 4}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] px-4 py-2 text-xs font-bold text-white shadow-xs hover:brightness-110 disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{isSubmitting ? 'Verifying...' : `Verify & Mark ${targetStatus}`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
