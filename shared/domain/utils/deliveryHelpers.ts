import { OrderMaster } from '../models/Order';
import { isValidCoordinates } from './locationUtils';

export function isDeliveryOrder(order?: Partial<OrderMaster> | null): boolean {
  if (!order) return false;
  if (order.isDeliveryOrder || order.orderTypeId === 3) return true;
  const rawType = (order.orderTypeName || '').toLowerCase();
  return rawType.includes('delivery');
}

export function formatDeliveryAddress(order?: Partial<OrderMaster> | null): string {
  if (!order) return '';
  const parts: string[] = [];
  const house = order.deliveryHouseFlatFloor?.trim();
  const base = (order.deliveryAddress || (isDeliveryOrder(order) ? order.address : '') || '').trim();
  const landmark = order.deliveryLandmark?.trim();

  if (house) parts.push(house);
  if (base && (!house || !base.toLowerCase().includes(house.toLowerCase()))) parts.push(base);
  if (landmark && !base.toLowerCase().includes(landmark.toLowerCase())) {
    parts.push(`Near ${landmark}`);
  }
  return parts.join(', ');
}

export function buildMapsDirectionsUrl(order?: Partial<OrderMaster> | null): string | null {
  if (!order) return null;
  if (isValidCoordinates(order.customerLatitude, order.customerLongitude)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${order.customerLatitude},${order.customerLongitude}`;
  }
  const formatted = formatDeliveryAddress(order);
  if (formatted) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formatted)}`;
  }
  return null;
}

export function isCashOnDeliveryOrder(order?: Partial<OrderMaster> | null): boolean {
  if (!isDeliveryOrder(order)) return false;
  const mode = (order?.paymentMode || '').toUpperCase();
  const status = (order?.paymentStatus || '').toUpperCase();
  return mode === 'COD' || (mode === 'CASH' && status !== 'PAID' && status !== 'SUCCESS');
}

export function getDeliveryPaymentBadge(order?: Partial<OrderMaster> | null): {
  label: string;
  isCod: boolean;
} {
  const isCod = isCashOnDeliveryOrder(order);
  if (isCod) {
    const amount = Number(order?.totalAmount ?? 0);
    return {
      isCod: true,
      label: amount > 0 ? `COD • Collect Rs ${amount.toFixed(0)}` : 'Cash on Delivery (COD)',
    };
  }
  return {
    isCod: false,
    label: (order?.paymentStatus || '').toUpperCase() === 'PAID' ? 'Prepaid Online' : (order?.paymentMode || 'Cash').toUpperCase(),
  };
}

export function buildDeliveryReceiptExtras(order?: Partial<OrderMaster> | null) {
  if (!isDeliveryOrder(order)) return {};
  const deliveryAddr = formatDeliveryAddress(order);
  return {
    deliveryAddress: deliveryAddr || undefined,
    deliveryInstructions: order?.deliveryInstructions?.trim() || undefined,
    deliveryFee: Number(order?.deliveryFee ?? 0) || undefined,
    deliveryGstAmount: Number(order?.deliveryGstAmount ?? 0) || undefined,
    platformFee: Number(order?.platformFee ?? 0) || undefined,
    isCod: isCashOnDeliveryOrder(order),
  };
}
