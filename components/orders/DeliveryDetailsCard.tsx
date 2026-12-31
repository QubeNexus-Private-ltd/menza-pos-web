'use client';

import React, { useState } from 'react';
import {
  MapPin,
  Phone,
  Navigation,
  ExternalLink,
  Truck,
  FileText,
  User,
  MessageCircle,
  Copy,
  Check,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import {
  isDeliveryOrder,
  formatDeliveryAddress,
  buildMapsDirectionsUrl,
  getDeliveryPaymentBadge,
} from '@shared/domain/utils/deliveryHelpers';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import {
  canViewCustomerContact,
  isMaskedPhone,
  useRevealCustomerPhone,
} from '@/lib/utils/customerContact';

/**
 * Builds a clean, ready-to-send WhatsApp dispatch packet for a delivery rider.
 */
export function buildRiderDispatchMessage(order: Partial<OrderMaster>): string {
  const orderId = order.id ?? order.orderNumber ?? '';
  const tokenRaw = order.pickupToken || order.tokenNumber;
  const token = tokenRaw ? String(tokenRaw).trim() : '';
  const customerName = (order.customerName || 'Customer').trim();
  const phone = (order.mobileNumber || '').trim();
  const isMasked = phone.includes('*');
  const address = formatDeliveryAddress(order);
  const instructions = (order.deliveryInstructions || '').trim();
  const distanceKm = Number(order.deliveryDistanceKm || 0);
  const paymentBadge = getDeliveryPaymentBadge(order);
  const mapsUrl = buildMapsDirectionsUrl(order);
  const totalAmount = Number(order.totalAmount || 0);
  const items = Array.isArray(order.items) ? order.items : [];

  const lines: string[] = [];
  if (order.restaurantName) {
    lines.push(`*${order.restaurantName}*`);
  }
  lines.push(
    `*Delivery Dispatch — Order #${orderId}*${token ? ` (Token: ${token})` : ''}`
  );
  lines.push('--------------------------------');
  lines.push(`👤 Customer: ${customerName}`);
  lines.push(
    `📞 Phone: ${
      phone
        ? isMasked
          ? `${phone} (masked — add full number)`
          : phone
        : 'Not provided'
    }`
  );
  lines.push(`📍 Address: ${address || 'Address not provided'}`);
  if (distanceKm > 0) {
    lines.push(`📏 Distance: ${distanceKm.toFixed(1)} km`);
  }
  if (instructions) {
    lines.push(`📝 Note: ${instructions}`);
  }
  if (items.length > 0) {
    const preview = items
      .slice(0, 6)
      .map((it) => `${it.quantity}x ${it.itemName}`)
      .join(', ');
    const extra = items.length > 6 ? ` +${items.length - 6} more` : '';
    lines.push(`🛍️ Items (${items.length}): ${preview}${extra}`);
  }
  lines.push('--------------------------------');
  lines.push(
    paymentBadge.isCod
      ? `💰 *COLLECT CASH (COD): ₹${totalAmount.toFixed(2)}*`
      : `✅ *PREPAID ONLINE* (Do NOT collect cash)`
  );
  if (mapsUrl) {
    lines.push(`🗺️ Map Directions: ${mapsUrl}`);
  }
  const normStatus = String(order.status || '').toUpperCase().replace(/[^A-Z]/g, '');
  const isTerminalDelivery = ['DELIVERED', 'SETTLED', 'COMPLETED', 'CANCELLED'].includes(normStatus);
  if (!isTerminalDelivery && (order.requiresHandoverOtp || !order.isHandoverOtpVerified)) {
    lines.push('🔐 Ask customer for 4-digit handover PIN on delivery.');
  }

  return lines.join('\n');
}

function openRiderWhatsAppShare(order: Partial<OrderMaster>, overridePhone?: string): void {
  if (typeof window === 'undefined') return;
  const text = buildRiderDispatchMessage(
    overridePhone ? { ...order, mobileNumber: overridePhone } : order
  );
  const encoded = encodeURIComponent(text);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const url = isMobile
    ? `https://wa.me/?text=${encoded}`
    : `https://api.whatsapp.com/send?text=${encoded}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface DeliveryDetailsCardProps {
  order: Partial<OrderMaster> | null | undefined;
  variant?: 'full' | 'compact';
  className?: string;
}

export const DeliveryDetailsCard: React.FC<DeliveryDetailsCardProps> = ({
  order,
  variant = 'full',
  className = '',
}) => {
  const { user, activeRestaurant } = useAuthStore();
  const [copiedType, setCopiedType] = useState<'dispatch' | 'phone' | null>(null);
  const canViewContact = canViewCustomerContact(user, activeRestaurant);
  const phoneState = useRevealCustomerPhone(order?.id, order?.mobileNumber, canViewContact);

  if (!order || !isDeliveryOrder(order)) return null;

  const address = formatDeliveryAddress(order);
  const mapsUrl = buildMapsDirectionsUrl(order);
  const displayPhone = phoneState.displayPhone;
  const unmaskedPhone =
    canViewContact && phoneState.phone && !isMaskedPhone(phoneState.phone)
      ? phoneState.phone
      : '';
  const instructions = (order.deliveryInstructions || '').trim();
  const distanceKm = Number(order.deliveryDistanceKm || 0);
  const paymentBadge = getDeliveryPaymentBadge(order);

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  const handleReveal = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await phoneState.reveal();
  };

  const handleHide = (e: React.MouseEvent) => {
    e.stopPropagation();
    phoneState.hide();
  };

  const handleCopyDispatch = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canViewContact) return;
    let effectivePhone = unmaskedPhone;
    if (!effectivePhone && phoneState.canReveal) {
      effectivePhone = (await phoneState.reveal()) || '';
    }
    const orderForMsg = effectivePhone ? { ...order, mobileNumber: effectivePhone } : order;
    const ok = await copyTextSafe(buildRiderDispatchMessage(orderForMsg));
    if (ok) {
      setCopiedType('dispatch');
      setTimeout(() => setCopiedType((cur) => (cur === 'dispatch' ? null : cur)), 2000);
    }
  };

  const handleCopyPhone = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canViewContact || !unmaskedPhone) return;
    const ok = await copyTextSafe(unmaskedPhone);
    if (ok) {
      setCopiedType('phone');
      setTimeout(() => setCopiedType((cur) => (cur === 'phone' ? null : cur)), 2000);
    }
  };

  const handleSendToRider = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canViewContact) return;
    let effectivePhone = unmaskedPhone;
    if (!effectivePhone && phoneState.canReveal) {
      effectivePhone = (await phoneState.reveal()) || '';
    }
    openRiderWhatsAppShare(order, effectivePhone || undefined);
  };

  if (variant === 'compact') {
    return (
      <div
        className={`rounded-xl border border-blue-500/25 bg-blue-50/70 dark:bg-blue-950/25 px-3 py-2 text-[11px] space-y-1 ${className}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Truck className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="font-extrabold uppercase tracking-wider text-[10px] text-blue-700 dark:text-blue-300 shrink-0">
              Delivery
            </span>
            {distanceKm > 0 && (
              <span className="text-[10px] font-semibold text-blue-700/80 dark:text-blue-300/80 tabular-nums shrink-0">
                • {distanceKm.toFixed(1)} km
              </span>
            )}
          </div>
          <span
            className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase shrink-0 ${
              paymentBadge.isCod
                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {paymentBadge.isCod ? 'COD' : paymentBadge.label}
          </span>
        </div>

        <div className="flex items-start gap-1.5 text-[#172033] dark:text-[#F8FAFC]">
          <MapPin className="h-3 w-3 text-[#E87916] shrink-0 mt-0.5" />
          <span className="leading-snug break-words flex-1 min-w-0">
            {address || (
              <span className="italic text-[#64748B] dark:text-[#94A3B8]">
                Delivery address not provided
              </span>
            )}
          </span>
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={stop}
              title="Open Delivery Location in Google Maps"
              className="inline-flex items-center gap-0.5 rounded-md border border-blue-500/30 bg-white dark:bg-[#161B22] px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 shrink-0"
            >
              <Navigation className="h-2.5 w-2.5" />
              <span>Map</span>
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px]">
          {displayPhone &&
            (canViewContact && unmaskedPhone ? (
              <span className="inline-flex items-center gap-1">
                <a
                  href={`tel:${unmaskedPhone}`}
                  onClick={stop}
                  className="inline-flex items-center gap-1 font-bold text-[#087A50] dark:text-emerald-400 hover:underline tabular-nums"
                >
                  <Phone className="h-2.5 w-2.5" />
                  <span>{displayPhone}</span>
                </a>
                {phoneState.isRevealed && (
                  <button
                    type="button"
                    onClick={handleHide}
                    title="Hide mobile number"
                    className="inline-flex items-center text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] cursor-pointer"
                  >
                    <EyeOff className="h-2.5 w-2.5" />
                  </button>
                )}
              </span>
            ) : canViewContact && phoneState.canReveal ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-semibold text-[#475569] dark:text-[#CBD5E1] tabular-nums">
                  <Phone className="h-2.5 w-2.5" />
                  <span>{displayPhone}</span>
                </span>
                <button
                  type="button"
                  onClick={handleReveal}
                  disabled={phoneState.revealing}
                  title="Show full customer mobile number (audited)"
                  className="inline-flex items-center gap-0.5 rounded-md border border-blue-500/35 bg-white dark:bg-[#161B22] px-1.5 py-0.5 text-[9.5px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 disabled:opacity-50 cursor-pointer"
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
                <Phone className="h-2.5 w-2.5" />
                <span>{displayPhone}</span>
              </span>
            ))}
          {instructions && (
            <span className="inline-flex items-start gap-1 text-[#92400E] dark:text-amber-200 italic min-w-0">
              <FileText className="h-2.5 w-2.5 shrink-0 mt-0.5" />
              <span className="break-words line-clamp-2">{instructions}</span>
            </span>
          )}
        </div>
        {phoneState.error && (
          <p className="text-[10px] font-semibold text-red-600 dark:text-red-400">
            {phoneState.error}
          </p>
        )}

        {canViewContact && (
          <div className="flex items-center gap-1.5 pt-1 border-t border-blue-500/15">
            <button
              type="button"
              onClick={handleSendToRider}
              title="Share full delivery details to rider on WhatsApp"
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[10.5px] font-bold transition-colors cursor-pointer"
            >
              <MessageCircle className="h-3 w-3 shrink-0" />
              <span>Send to Rider</span>
            </button>
            <button
              type="button"
              onClick={handleCopyDispatch}
              title="Copy delivery dispatch details to clipboard"
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-500/30 bg-white dark:bg-[#161B22] hover:bg-blue-500/10 text-[#172033] dark:text-[#F8FAFC] px-2 py-1 text-[10.5px] font-bold transition-colors cursor-pointer shrink-0"
            >
              {copiedType === 'dispatch' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" />
                  <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-[#64748B]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/25 p-3.5 text-xs space-y-2.5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-500/15 text-blue-700 dark:text-blue-300">
            <Truck className="h-3.5 w-3.5" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800 dark:text-blue-200">
            Delivery Details
          </span>
          {distanceKm > 0 && (
            <span className="rounded-full bg-white/80 dark:bg-[#161B22] border border-blue-500/20 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 tabular-nums">
              {distanceKm.toFixed(1)} km
            </span>
          )}
        </div>

        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase border ${
            paymentBadge.isCod
              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35'
              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
          }`}
        >
          {paymentBadge.label}
        </span>
      </div>

      <div className="space-y-1.5 text-[#172033] dark:text-[#F8FAFC]">
        <div className="flex flex-wrap items-center justify-between gap-2">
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
                  onClick={handleCopyPhone}
                  title="Copy customer mobile number"
                  className="inline-flex items-center justify-center rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-1.5 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] hover:border-[#E87916]/40 transition-colors cursor-pointer"
                >
                  {copiedType === 'phone' ? (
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
                    className="inline-flex items-center justify-center rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-1.5 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors cursor-pointer"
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
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-500/35 bg-white dark:bg-[#161B22] px-2.5 py-1 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 disabled:opacity-50 transition-colors cursor-pointer"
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
              No mobile number
            </span>
          )}
        </div>
        {phoneState.error && (
          <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
            {phoneState.error}
          </p>
        )}

        <div className="flex items-start gap-2 rounded-xl bg-white/85 dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] p-2.5">
          <MapPin className="h-3.5 w-3.5 text-[#E87916] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-xs font-semibold leading-relaxed break-words">
              {address || (
                <span className="italic font-normal text-[#64748B] dark:text-[#94A3B8]">
                  Delivery address not provided
                </span>
              )}
            </p>
            {instructions && (
              <p className="flex items-start gap-1 text-[11px] text-[#92400E] dark:text-amber-200 italic pt-1 border-t border-dashed border-[#E8E5DF] dark:border-[#26323E]">
                <FileText className="h-3 w-3 shrink-0 mt-0.5 text-[#E87916]" />
                <span className="break-words">Note: {instructions}</span>
              </p>
            )}
          </div>
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={stop}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1.5 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 shrink-0"
              title="Open Directions in Google Maps"
            >
              <Navigation className="h-3 w-3" />
              <span>Map</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>

        {canViewContact && (
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSendToRider}
              title="Share complete dispatch packet to rider on WhatsApp"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-[11px] font-bold shadow-xs transition-colors cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5 shrink-0" />
              <span>Send to Rider (WhatsApp)</span>
            </button>
            <button
              type="button"
              onClick={handleCopyDispatch}
              title="Copy full delivery dispatch packet"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-500/30 bg-white dark:bg-[#161B22] hover:bg-blue-500/10 text-[#172033] dark:text-[#F8FAFC] px-3 py-2 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
            >
              {copiedType === 'dispatch' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                  <span>Copy Dispatch</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
