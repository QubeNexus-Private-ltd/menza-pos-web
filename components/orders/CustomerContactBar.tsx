'use client';

import React, { useState } from 'react';
import {
  Phone,
  MessageCircle,
  Copy,
  Check,
  ShoppingBag,
  User,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import { isSelfPickupOrder } from '@shared/domain/utils/deliveryHelpers';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import {
  canViewCustomerContact,
  isMaskedPhone,
  extractUnmaskedMobile10,
  buildTakeawayCustomerMessage,
  openCustomerWhatsAppChat,
  useRevealCustomerPhone,
} from '@/lib/utils/customerContact';

interface CustomerContactBarProps {
  order: Partial<OrderMaster> | null | undefined;
  variant?: 'full' | 'compact';
  className?: string;
}

/**
 * Role-gated customer contact bar for Takeaway / Self-Pickup orders.
 * Owner & Cashier can reveal the masked mobile number on demand (audited) to Call, WhatsApp, or Copy.
 * Other roles (Chef / Kitchen / Waiter) see a masked number without reveal or contact buttons.
 */
export const CustomerContactBar: React.FC<CustomerContactBarProps> = ({
  order,
  variant = 'full',
  className = '',
}) => {
  const { user, activeRestaurant } = useAuthStore();
  const [copied, setCopied] = useState(false);
  const canViewContact = canViewCustomerContact(user, activeRestaurant);
  const phoneState = useRevealCustomerPhone(order?.id, order?.mobileNumber, canViewContact);

  if (!order || !isSelfPickupOrder(order)) return null;

  const displayPhone = phoneState.displayPhone;
  const unmaskedPhone =
    canViewContact && phoneState.phone && !isMaskedPhone(phoneState.phone)
      ? phoneState.phone
      : '';
  const hasValidUnmasked = canViewContact && Boolean(extractUnmaskedMobile10(unmaskedPhone));

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  const handleReveal = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await phoneState.reveal();
  };

  const handleHide = (e: React.MouseEvent) => {
    e.stopPropagation();
    phoneState.hide();
  };

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canViewContact || !unmaskedPhone) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(unmaskedPhone);
      } else {
        const ta = document.createElement('textarea');
        ta.value = unmaskedPhone;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleWhatsApp = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canViewContact) return;
    let targetPhone = unmaskedPhone;
    if (!targetPhone && phoneState.canReveal) {
      targetPhone = (await phoneState.reveal()) || '';
    }
    if (extractUnmaskedMobile10(targetPhone)) {
      openCustomerWhatsAppChat(targetPhone, buildTakeawayCustomerMessage(order));
    }
  };

  if (variant === 'compact') {
    return (
      <div
        className={`rounded-xl border border-purple-500/25 bg-purple-50/70 dark:bg-purple-950/25 px-3 py-2 text-[11px] space-y-1 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <ShoppingBag className="h-3 w-3 text-purple-600 dark:text-purple-400 shrink-0" />
            <span className="font-extrabold uppercase tracking-wider text-[10px] text-purple-700 dark:text-purple-300 shrink-0">
              Takeaway
            </span>
            {displayPhone ? (
              canViewContact && unmaskedPhone ? (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <a
                    href={`tel:${unmaskedPhone}`}
                    onClick={stop}
                    className="inline-flex items-center gap-1 font-bold text-[#087A50] dark:text-emerald-400 hover:underline tabular-nums truncate"
                  >
                    <Phone className="h-2.5 w-2.5 shrink-0" />
                    <span>{displayPhone}</span>
                  </a>
                  {phoneState.isRevealed && (
                    <button
                      type="button"
                      onClick={handleHide}
                      title="Hide mobile number"
                      className="text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] cursor-pointer"
                    >
                      <EyeOff className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              ) : canViewContact && phoneState.canReveal ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                    <Phone className="h-2.5 w-2.5 shrink-0" />
                    <span>{displayPhone}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleReveal}
                    disabled={phoneState.revealing}
                    title="Show full customer mobile number (audited)"
                    className="inline-flex items-center gap-0.5 rounded-md border border-purple-500/35 bg-white dark:bg-[#161B22] px-1.5 py-0.5 text-[9.5px] font-bold text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 disabled:opacity-50 cursor-pointer"
                  >
                    {phoneState.revealing ? (
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      <Eye className="h-2.5 w-2.5" />
                    )}
                    <span>Show</span>
                  </button>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  <Phone className="h-2.5 w-2.5 shrink-0" />
                  <span>{displayPhone}</span>
                </span>
              )
            ) : (
              <span className="italic text-[#64748B] dark:text-[#94A3B8]">No phone</span>
            )}
          </div>

          {canViewContact && (unmaskedPhone || phoneState.canReveal) && (
            <div className="flex items-center gap-1 shrink-0">
              {unmaskedPhone && (
                <a
                  href={`tel:${unmaskedPhone}`}
                  onClick={stop}
                  title="Call Customer"
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-white dark:bg-[#161B22] px-1.5 py-0.5 text-[10px] font-bold text-[#087A50] dark:text-emerald-400 hover:bg-emerald-500/10"
                >
                  <Phone className="h-2.5 w-2.5" />
                  <span>Call</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleWhatsApp}
                title="Message Customer on WhatsApp"
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-1.5 py-0.5 text-[10px] font-bold cursor-pointer"
              >
                <MessageCircle className="h-2.5 w-2.5" />
                <span>WhatsApp</span>
              </button>
              {unmaskedPhone && (
                <button
                  type="button"
                  onClick={handleCopy}
                  title="Copy customer mobile number"
                  className="inline-flex items-center justify-center rounded-md border border-purple-500/30 bg-white dark:bg-[#161B22] p-1 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-2.5 w-2.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-2.5 w-2.5" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
        {phoneState.error && (
          <p className="text-[10px] font-semibold text-red-600 dark:text-red-400">
            {phoneState.error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-purple-500/30 bg-purple-50/70 dark:bg-purple-950/25 p-3.5 text-xs space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-purple-500/15 text-purple-700 dark:text-purple-300">
            <ShoppingBag className="h-3.5 w-3.5" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-200">
            Takeaway Customer Contact
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[#172033] dark:text-[#F8FAFC]">
        <div className="flex items-center gap-1.5 min-w-0">
          <User className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
          <span className="font-bold truncate">{order.customerName || 'Customer'}</span>
        </div>

        {displayPhone ? (
          canViewContact && unmaskedPhone ? (
            <div className="inline-flex items-center gap-1 shrink-0">
              <a
                href={`tel:${unmaskedPhone}`}
                onClick={stop}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-white dark:bg-[#161B22] px-2.5 py-1 text-[11px] font-bold text-[#087A50] dark:text-emerald-400 hover:bg-emerald-500/10 tabular-nums"
              >
                <Phone className="h-3 w-3" />
                <span>{displayPhone}</span>
              </a>
              <button
                type="button"
                onClick={handleCopy}
                title="Copy customer mobile number"
                className="inline-flex items-center justify-center rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-1.5 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
              {phoneState.isRevealed && (
                <button
                  type="button"
                  onClick={handleHide}
                  title="Hide mobile number"
                  className="inline-flex items-center justify-center rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-1.5 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] cursor-pointer"
                >
                  <EyeOff className="h-3 w-3" />
                </button>
              )}
            </div>
          ) : canViewContact && phoneState.canReveal ? (
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white/80 dark:bg-[#161B22] px-2.5 py-1 text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                <Phone className="h-3 w-3" />
                <span>{displayPhone}</span>
              </span>
              <button
                type="button"
                onClick={handleReveal}
                disabled={phoneState.revealing}
                title="Show full customer mobile number (audited)"
                className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-white dark:bg-[#161B22] px-2.5 py-1 text-[11px] font-bold text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 disabled:opacity-50 cursor-pointer"
              >
                {phoneState.revealing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Eye className="h-3 w-3" />
                )}
                <span>Show Mobile</span>
              </button>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white/70 dark:bg-[#161B22] px-2.5 py-1 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
              <Phone className="h-3 w-3" />
              <span>{displayPhone}</span>
            </span>
          )
        ) : (
          <span className="text-[11px] italic text-[#64748B] dark:text-[#94A3B8]">
            No mobile number provided
          </span>
        )}
      </div>

      {phoneState.error && (
        <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
          {phoneState.error}
        </p>
      )}

      {canViewContact && (hasValidUnmasked || phoneState.canReveal) && (
        <div className="flex items-center gap-2 pt-0.5">
          {hasValidUnmasked && (
            <a
              href={`tel:${unmaskedPhone}`}
              onClick={stop}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-white dark:bg-[#161B22] hover:bg-emerald-500/10 text-[#087A50] dark:text-emerald-400 px-3 py-2 text-[11px] font-bold transition-colors"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>Call Customer</span>
            </a>
          )}
          <button
            type="button"
            onClick={handleWhatsApp}
            title="Send status update to customer on WhatsApp"
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span>WhatsApp Customer</span>
          </button>
        </div>
      )}
    </div>
  );
};
