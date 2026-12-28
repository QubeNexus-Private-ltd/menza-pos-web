'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  RotateCcw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  IndianRupee,
} from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import { OrderRefundDTO, OrderService } from '@/services/orderService';

export interface OrderRefundModalProps {
  isOpen: boolean;
  order: OrderMaster | null;
  onClose: () => void;
  onRefundSuccess?: (orderId: number, remainingBalance: number, status: string) => void;
}

const REASON_PRESETS = [
  'Customer cancelled before preparation',
  'Item out of stock / unavailable',
  'Store closed unexpectedly',
  'Missing or wrong item delivered',
  'Food quality issue',
  'Duplicate payment',
];

export const OrderRefundModal: React.FC<OrderRefundModalProps> = ({
  isOpen,
  order,
  onClose,
  onRefundSuccess,
}) => {
  const [history, setHistory] = useState<OrderRefundDTO[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [refundType, setRefundType] = useState<'FULL' | 'PARTIAL'>('FULL');
  const [amountInput, setAmountInput] = useState('');
  const [refundMode, setRefundMode] = useState<'ONLINE' | 'CASH'>('ONLINE');
  const [refundSpeed, setRefundSpeed] = useState<'STANDARD' | 'INSTANT'>('STANDARD');
  const [reason, setReason] = useState(REASON_PRESETS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isOnlineOrder = useMemo(() => {
    const mode = String(order?.paymentMode || '').toUpperCase();
    return ['RAZORPAY', 'CASHFREE', 'ONLINE', 'UPI', 'CARD', 'RAZORPAY_OAUTH'].some((k) =>
      mode.includes(k)
    );
  }, [order?.paymentMode]);

  const reservedAmount = useMemo(
    () =>
      history
        .filter((r) =>
          ['SUCCESS', 'PENDING', 'INITIATED', 'PROCESSED'].includes(
            String(r.refundStatus || '').toUpperCase()
          )
        )
        .reduce((sum, r) => sum + Number(r.refundAmount || 0), 0),
    [history]
  );

  const remainingBalance = Math.max(
    0,
    Number(((Number(order?.totalAmount || 0)) - reservedAmount).toFixed(2))
  );

  useEffect(() => {
    if (!isOpen || !order) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setRefundType('FULL');
    setRefundMode(isOnlineOrder ? 'ONLINE' : 'CASH');
    setRefundSpeed('STANDARD');
    setReason(REASON_PRESETS[0]);
    setLoadingHistory(true);

    OrderService.getOrderRefunds(order.id)
      .then((list) => {
        setHistory(list);
        const used = list
          .filter((r) =>
            ['SUCCESS', 'PENDING', 'INITIATED', 'PROCESSED'].includes(
              String(r.refundStatus || '').toUpperCase()
            )
          )
          .reduce((sum, r) => sum + Number(r.refundAmount || 0), 0);
        const rem = Math.max(0, Number(((Number(order.totalAmount || 0)) - used).toFixed(2)));
        setAmountInput(rem.toFixed(2));
      })
      .finally(() => setLoadingHistory(false));
  }, [isOpen, order, isOnlineOrder]);

  useEffect(() => {
    if (refundType === 'FULL') {
      setAmountInput(remainingBalance.toFixed(2));
    }
  }, [refundType, remainingBalance]);

  if (!isOpen || !order) return null;

  const parsedAmount = parseFloat(amountInput) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (parsedAmount <= 0) {
      setErrorMsg('Refund amount must be greater than ₹0.');
      return;
    }
    if (parsedAmount > remainingBalance + 0.001) {
      setErrorMsg(`Amount exceeds refundable balance of ₹${remainingBalance.toFixed(2)}.`);
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Please provide a reason for the refund.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await OrderService.refundOrder(order.id, {
        orderId: order.id,
        refundAmount: parsedAmount,
        refundMode,
        refundSpeed,
        reason: reason.trim(),
      });

      if (!res?.success) {
        setErrorMsg(res?.message || 'Refund failed. Please verify payment gateway status.');
        return;
      }

      setSuccessMsg(
        `Refund of ₹${parsedAmount.toFixed(2)} processed (${res.refundStatus || 'INITIATED'}).`
      );
      const refreshed = await OrderService.getOrderRefunds(order.id);
      setHistory(refreshed);
      if (onRefundSuccess) {
        onRefundSuccess(
          order.id,
          Number(res.remainingOrderBalance ?? Math.max(0, remainingBalance - parsedAmount)),
          String(res.refundStatus || 'PENDING')
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message || err?.message || 'Failed to initiate refund.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 flex items-center justify-center text-[#E87916]">
              <RotateCcw className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                Issue Refund • Order #{order.orderNumber || order.id}
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Total ₹{Number(order.totalAmount || 0).toFixed(2)} • Mode: {order.paymentMode || 'N/A'} • Status: {order.paymentStatus || 'N/A'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] p-3 flex items-center justify-between text-xs">
          <span className="font-semibold text-[#64748B]">Refundable Balance (incl. pending)</span>
          <span className="text-sm font-black text-[#172033] dark:text-[#F8FAFC]">
            ₹{remainingBalance.toFixed(2)}
          </span>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] dark:bg-red-950/20 p-3 text-xs font-semibold text-[#DC2626] flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl border border-[#CBEAD4] bg-[#EDF9F0] dark:bg-emerald-950/20 p-3 text-xs font-semibold text-[#087A50] flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {remainingBalance > 0 && (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['FULL', 'PARTIAL'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRefundType(t)}
                  className={`rounded-xl py-2 text-xs font-extrabold border transition-colors ${
                    refundType === t
                      ? 'bg-[#E87916] text-white border-[#E87916]'
                      : 'bg-white dark:bg-[#11151B] text-[#64748B] border-[#E8E5DF] dark:border-[#26323E]'
                  }`}
                >
                  {t === 'FULL' ? `Full (₹${remainingBalance.toFixed(2)})` : 'Partial Refund'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#64748B] mb-1">
                  Refund Amount (₹)
                </label>
                <div className="relative">
                  <IndianRupee className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={remainingBalance}
                    disabled={refundType === 'FULL'}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] pl-8 pr-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase text-[#64748B] mb-1">
                  Refund Channel
                </label>
                <select
                  value={refundMode}
                  onChange={(e) => setRefundMode(e.target.value as 'ONLINE' | 'CASH')}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                >
                  <option value="ONLINE">Original Source (PG)</option>
                  <option value="CASH">Cash Drawer (Manual)</option>
                </select>
              </div>
            </div>

            {refundMode === 'ONLINE' && (
              <div className="grid grid-cols-2 gap-2">
                {(['STANDARD', 'INSTANT'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setRefundSpeed(sp)}
                    className={`rounded-xl py-1.5 text-[11px] font-bold border transition-colors ${
                      refundSpeed === sp
                        ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/30 text-[#1D4ED8] dark:text-blue-300'
                        : 'border-[#E8E5DF] dark:border-[#26323E] text-[#64748B]'
                    }`}
                  >
                    {sp === 'STANDARD' ? 'Standard (5–7 days)' : 'Instant Refund'}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label className="block text-[10px] font-extrabold uppercase text-[#64748B] mb-1">
                Reason *
              </label>
              <select
                value={REASON_PRESETS.includes(reason) ? reason : 'CUSTOM'}
                onChange={(e) => setReason(e.target.value === 'CUSTOM' ? '' : e.target.value)}
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-3 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] mb-2"
              >
                {REASON_PRESETS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value="CUSTOM">Other (enter below)</option>
              </select>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Enter refund reason..."
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || parsedAmount <= 0 || parsedAmount > remainingBalance + 0.001}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#DC2626] hover:bg-red-700 disabled:opacity-50 py-2.5 text-xs font-extrabold text-white transition-colors"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4" />
              )}
              <span>
                {submitting ? 'Processing Refund...' : `Confirm Refund ₹${parsedAmount.toFixed(2)}`}
              </span>
            </button>
          </form>
        )}

        {/* Refund History Timeline */}
        <div className="border-t border-[#E8E5DF] dark:border-[#26323E] pt-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-[#64748B]">
            <Clock className="h-3.5 w-3.5" />
            <span>Refund History ({history.length})</span>
          </div>
          {loadingHistory ? (
            <div className="flex items-center gap-2 text-xs text-[#64748B] py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading refunds...
            </div>
          ) : history.length === 0 ? (
            <p className="text-[11px] text-[#94A3B8]">No refunds recorded for this order.</p>
          ) : (
            <div className="space-y-2">
              {history.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] p-2.5 text-[11px] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                      ₹{Number(r.refundAmount).toFixed(2)} • {r.refundMode} ({r.refundType})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold ${
                        r.refundStatus === 'SUCCESS'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.refundStatus === 'FAILED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {r.refundStatus}
                    </span>
                  </div>
                  <p className="text-[#64748B]">{r.reason || '—'}</p>
                  <p className="text-[10px] text-[#94A3B8] font-mono">
                    Ref: {r.cfRefundId || r.refundId} • {new Date(r.createdDateUtc).toLocaleString('en-IN')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
