import { OrderMaster } from '@/types/order';
import { isOrderSettled as isCanonicalOrderSettled } from '@/lib/utils/orderStatusEngine';

/**
 * Delegates to the canonical orderStatusEngine settlement check so Delivery/Pickup
 * orders remain active until handover/terminal completion even when prepaid.
 */
export function isOrderSettled(order?: OrderMaster | null): boolean {
  return isCanonicalOrderSettled(order);
}

/**
 * Checks if an order was cancelled.
 */
export function isOrderCancelled(order?: OrderMaster | null): boolean {
  if (!order) return false;
  const status = String(order.status || '').toUpperCase().trim();
  return status === 'CANCELLED' || status === 'CANCELED';
}

/**
 * Checks if an order is currently active and eligible for bill settlement.
 */
export function isOrderAwaitingSettlement(order?: OrderMaster | null): boolean {
  if (!order) return false;
  return !isOrderSettled(order) && !isOrderCancelled(order);
}
