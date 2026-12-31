import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '@shared/core/network/apiClient';
import { User } from '@shared/domain/models/User';
import { RestaurantDetail } from '@shared/domain/models/Restaurant';
import { OrderMaster } from '@shared/domain/models/Order';
import { extractUserRoles } from '@shared/core/auth/rolePermissions';
import { normalizeOrderStatus, OrderStatuses } from './orderStatusEngine';

export interface RevealedCustomerContact {
  orderId: number;
  customerName?: string | null;
  mobileNumber: string;
  maskedMobileNumber?: string | null;
}

/**
 * Only Owner, Cashier, Manager, Admin, and SuperAdmin may view/reveal full customer
 * mobile numbers, call/WhatsApp customers, or share contacts with riders.
 * Chef / Kitchen / Waiter roles see a masked number (e.g. ••••••1234).
 */
export function canViewCustomerContact(
  user: User | null,
  activeRestaurant: RestaurantDetail | null
): boolean {
  if (!user && !activeRestaurant) return false;
  const roles = extractUserRoles(user, activeRestaurant);
  if (roles.length === 0) return false;

  return roles.some(
    (r) =>
      r.includes('superadmin') ||
      r.includes('super_admin') ||
      r === 'owner' ||
      r.includes('owner') ||
      r.includes('tenant_admin') ||
      r === 'admin' ||
      r.includes('admin') ||
      r.includes('manager') ||
      r.includes('cashier') ||
      r.includes('billing') ||
      r.includes('pos')
  );
}

/**
 * Returns true when a phone string is masked (e.g. "******3210" or "••••••3210").
 */
export function isMaskedPhone(phone?: string | null): boolean {
  const raw = (phone || '').trim();
  if (!raw) return false;
  return raw.includes('*') || raw.includes('•');
}

/**
 * Masks a phone number for privacy, preserving only the last 4 digits.
 */
export function maskPhoneNumber(phone?: string | null): string {
  const raw = (phone || '').trim();
  if (!raw) return '';
  if (raw.includes('*') || raw.includes('•')) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

/**
 * Extracts a clean 10-digit Indian mobile number when unmasked.
 */
export function extractUnmaskedMobile10(phone?: string | null): string {
  const raw = (phone || '').trim();
  if (!raw || isMaskedPhone(raw)) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

/**
 * Calls POST /api/Order/{orderId}/RevealCustomerContact to fetch the unmasked
 * customer mobile number. Enforced server-side for Owner/Admin/Cashier/SuperAdmin
 * and audited in OrderHistory without storing the raw phone number.
 */
export async function revealCustomerContact(orderId: number): Promise<RevealedCustomerContact> {
  if (!orderId || orderId <= 0) {
    throw new Error('Valid Order ID is required.');
  }
  const response = await apiClient.post(`/Order/${orderId}/RevealCustomerContact`);
  const data = response.data?.data ?? response.data;
  const mobile = String(data?.mobileNumber ?? data?.MobileNumber ?? '').trim();
  return {
    orderId: Number(data?.orderId ?? data?.OrderId ?? orderId),
    customerName: data?.customerName ?? data?.CustomerName ?? null,
    mobileNumber: mobile,
    maskedMobileNumber: data?.maskedMobileNumber ?? data?.MaskedMobileNumber ?? null,
  };
}

/**
 * In-memory hook for revealing/hiding a masked customer mobile number on demand.
 * Never persists unmasked phone numbers to localStorage or sessionStorage.
 */
export function useRevealCustomerPhone(
  orderId: number | undefined | null,
  initialPhone: string | undefined | null,
  canViewContact: boolean
) {
  const [revealedPhone, setRevealedPhone] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRevealedPhone(null);
    setRevealing(false);
    setError(null);
  }, [orderId]);

  const rawInitial = (initialPhone || '').trim();
  const effectivePhone = revealedPhone ?? rawInitial;
  const masked = Boolean(effectivePhone) && isMaskedPhone(effectivePhone);
  const isRevealed = Boolean(revealedPhone) && !isMaskedPhone(revealedPhone);
  const canReveal = Boolean(canViewContact && orderId && orderId > 0 && masked);

  const reveal = useCallback(async (): Promise<string | null> => {
    if (!canViewContact || !orderId || orderId <= 0) return null;
    try {
      setRevealing(true);
      setError(null);
      const res = await revealCustomerContact(orderId);
      if (res.mobileNumber) {
        setRevealedPhone(res.mobileNumber);
        return res.mobileNumber;
      }
      setError('No mobile number on file for this order.');
      return null;
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (err?.response?.status === 403
          ? 'Only Owner or Cashier can view full mobile numbers.'
          : err?.response?.status === 429
          ? 'Too many requests. Please wait a moment.'
          : 'Could not reveal mobile number.');
      setError(msg);
      return null;
    } finally {
      setRevealing(false);
    }
  }, [canViewContact, orderId]);

  const hide = useCallback(() => {
    setRevealedPhone(null);
    setError(null);
  }, []);

  return {
    phone: effectivePhone,
    displayPhone: canViewContact ? effectivePhone : maskPhoneNumber(rawInitial),
    isMasked: masked,
    isRevealed,
    canReveal,
    revealing,
    error,
    reveal,
    hide,
  };
}

/**
 * Builds a status-aware WhatsApp message for communicating with a Takeaway / Self-Pickup customer.
 */
export function buildTakeawayCustomerMessage(order: Partial<OrderMaster>): string {
  const orderId = order.id ?? order.orderNumber ?? '';
  const tokenRaw = order.pickupToken || order.tokenNumber;
  const token = tokenRaw ? String(tokenRaw).trim() : '';
  const customerName = (order.customerName || 'Customer').trim();
  const restaurant = (order.restaurantName || 'our restaurant').trim();
  const norm = normalizeOrderStatus(order.status);

  const lines: string[] = [];
  if (order.restaurantName) {
    lines.push(`*${order.restaurantName}*`);
  }
  lines.push(`Hello ${customerName},`);

  if (norm === OrderStatuses.Ready) {
    lines.push(
      `Your takeaway order *#${orderId}*${token ? ` (Token: ${token})` : ''} is *READY for pickup* at ${restaurant}!`
    );
  } else if (norm === OrderStatuses.Preparing) {
    lines.push(
      `Your takeaway order *#${orderId}*${token ? ` (Token: ${token})` : ''} is being freshly prepared at ${restaurant}. We'll notify you as soon as it's ready!`
    );
  } else {
    lines.push(
      `This is an update regarding your takeaway order *#${orderId}*${token ? ` (Token: ${token})` : ''} at ${restaurant}.`
    );
  }

  const isTerminal = [
    OrderStatuses.PickedUp,
    OrderStatuses.Completed,
    OrderStatuses.Settled,
    OrderStatuses.Cancelled,
  ].includes(norm as any);
  if (!isTerminal && (order.requiresHandoverOtp || !order.isHandoverOtpVerified)) {
    lines.push('Please keep your 4-digit pickup PIN handy when collecting your order.');
  }

  return lines.join('\n');
}

/**
 * Opens WhatsApp Web / App directly to the customer's chat with a prefilled message.
 */
export function openCustomerWhatsAppChat(phone: string, message: string): void {
  if (typeof window === 'undefined') return;
  const clean10 = extractUnmaskedMobile10(phone);
  if (!clean10) return;
  const fullPhone = `91${clean10}`;
  const encoded = encodeURIComponent(message);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const url = isMobile
    ? `https://wa.me/${fullPhone}?text=${encoded}`
    : `https://api.whatsapp.com/send?phone=${fullPhone}&text=${encoded}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
