'use client';

import React, { useState } from 'react';
import {
  X,
  Clock,
  Printer,
  ReceiptIndianRupee as Receipt,
  UtensilsCrossed,
  Phone,
  User,
  Table as TableIcon,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  MessageCircle,
  Share2,
  Ban,
  ChefHat,
  Sparkles,
  ShoppingBag,
  Check,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import {
  normalizeOrderStatus,
  OrderStatuses,
  getOrderStatusBadge,
  getNextRecommendedStatus,
  canTransitionOrderStatus,
  isOrderSettled,
} from '@/lib/utils/orderStatusEngine';
import { WebPrinterService } from '@/services/webPrinterService';
import { WebWhatsAppService } from '@/services/whatsAppService';
import { WhatsAppShareModal } from '@/components/orders/WhatsAppShareModal';
import { DeliveryDetailsCard } from '@/components/orders/DeliveryDetailsCard';
import { CustomerContactBar } from '@/components/orders/CustomerContactBar';
import {
  canViewCustomerContact,
  isMaskedPhone,
  useRevealCustomerPhone,
} from '@/lib/utils/customerContact';
import { usePrinterStore } from '@shared/presentation/state/usePrinterStore';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { usePosCatalogStore } from '@/stores/usePosCatalogStore';
import { ReceiptData } from '@shared/core/printer/EscPosBuilder';
import {
  isDeliveryOrder,
  isSelfPickupOrder,
  resolveOrderTypeLabel,
  resolveKotTableName,
  buildDeliveryReceiptExtras,
} from '@shared/domain/utils/deliveryHelpers';
import { buildOrderReceiptData } from '@/lib/utils/receiptMapper';

interface DashboardOrderDetailDrawerProps {
  order: OrderMaster | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusUpdate: (orderId: number, nextStatus: string) => Promise<void>;
  onSettleOrder: (order: OrderMaster) => void;
  onCancelOrder: (orderId: number, reason: string, tableId?: number) => Promise<void>;
}

export const DashboardOrderDetailDrawer: React.FC<DashboardOrderDetailDrawerProps> = ({
  order,
  isOpen,
  onClose,
  onStatusUpdate,
  onSettleOrder,
  onCancelOrder,
}) => {
  const { user, activeRestaurant } = useAuthStore();
  const { paperWidth } = usePrinterStore();
  const canViewContact = canViewCustomerContact(user, activeRestaurant);
  const phoneState = useRevealCustomerPhone(order?.id, order?.mobileNumber, canViewContact);

  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);

  if (!isOpen || !order) return null;

  const currentStatusNorm = normalizeOrderStatus(order.status);
  const statusBadge = getOrderStatusBadge(order.status);
  const nextProgression = getNextRecommendedStatus(
    order.status,
    order.orderTypeName,
    order.tableId,
    order.orderTypeId,
    order.isDeliveryOrder,
    order.paymentStatus
  );

  const isDelivery = isDeliveryOrder(order);
  const isSelfPickup = isSelfPickupOrder(order);
  const isDineIn = resolveOrderTypeLabel(order) === 'Dine-In';

  const isSettled = isOrderSettled(order);
  const isCancelled = currentStatusNorm === OrderStatuses.Cancelled;

  // Format Token
  const tokenDisplay = (() => {
    const raw = order.pickupToken || order.tokenNumber || String(order.id);
    if (/^TK-/i.test(String(raw))) return String(raw).toUpperCase();
    const num = parseInt(String(raw), 10);
    if (!isNaN(num) && num > 0) return `TK-${String(num).padStart(3, '0')}`;
    return `TK-${String(order.id).slice(-3).padStart(3, '0')}`;
  })();

  // Order lifecycle stages for timeline
  const lifecycleSteps = isDelivery
    ? [
        { key: OrderStatuses.Confirmed, label: 'Confirmed' },
        { key: OrderStatuses.Preparing, label: 'Kitchen' },
        { key: OrderStatuses.Ready, label: 'Ready' },
        { key: OrderStatuses.OutForDelivery, label: 'Dispatched' },
        { key: OrderStatuses.Delivered, label: 'Delivered' },
      ]
    : isSelfPickup
    ? [
        { key: OrderStatuses.Confirmed, label: 'Confirmed' },
        { key: OrderStatuses.Preparing, label: 'Kitchen' },
        { key: OrderStatuses.Ready, label: 'Ready' },
        { key: OrderStatuses.PickedUp, label: 'Picked Up' },
        { key: OrderStatuses.Settled, label: 'Settled' },
      ]
    : [
        { key: OrderStatuses.Confirmed, label: 'Confirmed' },
        { key: OrderStatuses.Preparing, label: 'Kitchen' },
        { key: OrderStatuses.Ready, label: 'Ready' },
        { key: OrderStatuses.Served, label: 'Served' },
        { key: OrderStatuses.Settled, label: 'Settled' },
      ];

  const getStepState = (stepKey: string) => {
    if (isCancelled) return 'cancelled';
    if (isSettled) return 'completed';

    const orderRank: string[] = [
      OrderStatuses.PendingPayment,
      OrderStatuses.Placed,
      OrderStatuses.Confirmed,
      OrderStatuses.Preparing,
      OrderStatuses.Ready,
      OrderStatuses.OutForDelivery,
      OrderStatuses.DeliveryFailed,
      OrderStatuses.Served,
      OrderStatuses.Delivered,
      OrderStatuses.PickedUp,
      OrderStatuses.Settled,
      OrderStatuses.Completed,
    ];

    const curIndex = orderRank.indexOf(currentStatusNorm);
    const stepIndex = orderRank.indexOf(stepKey);

    if (curIndex === stepIndex) return 'current';
    if (curIndex > stepIndex) return 'completed';
    return 'pending';
  };

  const handleAdvanceStatus = async () => {
    if (!nextProgression) return;
    if (nextProgression.nextStatus === OrderStatuses.Settled) {
      onSettleOrder(order);
      return;
    }

    try {
      setIsUpdatingStatus(true);
      await onStatusUpdate(order.id, nextProgression.nextStatus);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handlePrintCustomerBill = async () => {
    try {
      setIsPrinting(true);
      const restCfg = usePosCatalogStore.getState().restaurantConfig;
      const receiptData = buildOrderReceiptData(order, {
        restaurantConfig: restCfg,
        activeRestaurant,
      });

      await WebPrinterService.printReceipt(receiptData, paperWidth);
    } catch (err: any) {
      alert(`Print bill failed: ${err?.message || 'Check printer setup'}`);
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintKotTicket = async () => {
    try {
      setIsPrinting(true);
      const itemsList = Array.isArray(order.items) ? order.items : [];
      const kotData: ReceiptData = {
        restaurantName: activeRestaurant?.restaurantName || order.restaurantName || 'Menza Kitchen',
        orderId: order.id,
        orderNumber: order.orderNumber,
        pickupToken: tokenDisplay,
        tableName: resolveKotTableName(order),
        orderType: resolveOrderTypeLabel(order),
        source: order.source,
        ...buildDeliveryReceiptExtras(order),
        date: order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
        customerName: order.customerName,
        customerPhone: order.mobileNumber,
        items: itemsList.map((i) => ({
          itemName: i.itemName,
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice || 0),
          totalPrice: Number(i.totalPrice || i.quantity * (i.unitPrice || 0)),
          cookingInstruction: i.cookingInstruction,
        })),
        grandTotal: Number(order.totalAmount || 0),
        isKot: true,
      };

      await WebPrinterService.printKot(kotData, paperWidth);
    } catch (err: any) {
      alert(`KOT Print failed: ${err?.message || 'Check printer setup'}`);
    } finally {
      setIsPrinting(false);
    }
  };

  const handleCancelClick = async () => {
    const reason = window.prompt(
      `Void / Cancel Order #${order.id} (${tokenDisplay})?\n\nPlease enter reason for voiding this order:`,
      'Customer cancelled'
    );
    if (reason === null) return;
    const trimmed = reason.trim() || 'Voided by Staff';
    await onCancelOrder(order.id, trimmed, order.tableId);
    onClose();
  };

  const handleShareWhatsApp = () => {
    setShowWhatsAppModal(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs transition-opacity animate-fade-in">
      {/* Drawer Container */}
      <div className="relative w-full max-w-lg bg-[#FFFFFF] dark:bg-[#161B22] h-full shadow-2xl flex flex-col justify-between border-l border-[#E8E5DF] dark:border-[#26323E] animate-slide-left">
        {/* Header */}
        <div className="p-5 border-b border-[#E8E5DF] dark:border-[#26323E] flex items-center justify-between bg-[#F8F7F4] dark:bg-[#11151B]">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] font-black text-sm tabular-nums">
              {tokenDisplay.replace('TK-', '#')}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                  Order #{order.id}
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border ${statusBadge.bgClass} ${statusBadge.textClass} ${statusBadge.borderClass}`}
                >
                  <span className={`inline-block h-1.5 w-1.5 rounded-full mr-1.5 ${statusBadge.dotClass}`} />
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                {order.tableName ? `Table ${order.tableName}` : order.orderTypeName || 'Counter POS'}
                {' • '}
                {order.createdAt ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Now'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-xl p-2 text-[#64748B] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Visual Order Lifecycle Step Bar */}
          <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-3">
              Order Lifecycle Progress
            </h4>
            <div className="flex items-center justify-between relative">
              {/* Connector Line behind */}
              <div className="absolute left-3 right-3 top-3 h-0.5 bg-[#E8E5DF] dark:bg-[#26323E] -z-0" />

              {lifecycleSteps.map((step) => {
                const state = getStepState(step.key);
                return (
                  <div key={step.key} className="flex flex-col items-center z-10">
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold transition-all ${
                        state === 'completed'
                          ? 'bg-[#16A34A] text-white shadow-xs'
                          : state === 'current'
                          ? 'bg-[#E87916] text-white ring-4 ring-[#E87916]/20'
                          : 'bg-[#FFFFFF] dark:bg-[#26323E] border border-[#E8E5DF] dark:border-[#3E4A56] text-[#64748B]'
                      }`}
                    >
                      {state === 'completed' ? <Check className="h-3 w-3" /> : '•'}
                    </div>
                    <span
                      className={`text-[10px] font-bold mt-1.5 ${
                        state === 'current'
                          ? 'text-[#E87916]'
                          : state === 'completed'
                          ? 'text-[#087A50] dark:text-emerald-400'
                          : 'text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Customer & Dining Details */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-3">
              <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider">
                Guest / Service
              </span>
              <div className="flex items-center gap-1.5 mt-1">
                <User className="h-3.5 w-3.5 text-[#E87916]" />
                <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] truncate">
                  {order.customerName || 'Walk-in Guest'}
                </span>
              </div>
              {order.mobileNumber &&
                (canViewContact && phoneState.phone && !isMaskedPhone(phoneState.phone) ? (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <a
                      href={`tel:${phoneState.phone}`}
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-[#087A50] dark:text-emerald-400 hover:underline tabular-nums"
                    >
                      <Phone className="h-3 w-3" />
                      <span>{phoneState.displayPhone}</span>
                    </a>
                    {phoneState.isRevealed && (
                      <button
                        type="button"
                        onClick={phoneState.hide}
                        title="Hide mobile number"
                        className="text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] cursor-pointer"
                      >
                        <EyeOff className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ) : canViewContact && phoneState.canReveal ? (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="flex items-center gap-1 text-[11px] text-[#64748B] tabular-nums">
                      <Phone className="h-3 w-3" />
                      <span>{phoneState.displayPhone}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void phoneState.reveal()}
                      disabled={phoneState.revealing}
                      className="inline-flex items-center gap-0.5 rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-1.5 py-0.5 text-[10px] font-bold text-[#E87916] hover:border-[#E87916] disabled:opacity-50 cursor-pointer"
                    >
                      {phoneState.revealing ? (
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      ) : (
                        <Eye className="h-2.5 w-2.5" />
                      )}
                      <span>Show</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                    <Phone className="h-3 w-3" />
                    <span>{phoneState.displayPhone}</span>
                  </div>
                ))}
            </div>

            <div className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-3">
              <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider">
                Table & Mode
              </span>
              <div className="flex items-center gap-1.5 mt-1">
                <TableIcon className="h-3.5 w-3.5 text-blue-500" />
                <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {resolveKotTableName(order) || resolveOrderTypeLabel(order)}
                </span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                Token: <strong className="text-[#E87916]">{tokenDisplay}</strong>
              </div>
            </div>
          </div>

          {/* Delivery Details (Address, Mobile, Instructions, Distance, Maps Link, COD Badge, Rider Share) */}
          {isDelivery && <DeliveryDetailsCard order={order} variant="full" />}

          {/* Takeaway Customer Contact (Mobile, Call, WhatsApp, Copy) */}
          {isSelfPickup && <CustomerContactBar order={order} variant="full" />}

          {/* Itemized Order List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                Dishes Punched ({order.items?.length || 0})
              </h4>
            </div>

            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] divide-y divide-[#E8E5DF] dark:divide-[#26323E] overflow-hidden">
              {Array.isArray(order.items) && order.items.length > 0 ? (
                order.items.map((it, idx) => (
                  <div key={idx} className="p-3 flex items-start justify-between gap-3 bg-white dark:bg-[#161B22]">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] font-extrabold text-[11px] shrink-0 tabular-nums">
                        {it.quantity}x
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] break-words">
                            {it.itemName}
                          </span>
                          {it.stationCode && (
                            <span className="rounded-sm bg-[#FFEBD6] px-1.5 py-0.2 text-[9px] font-bold text-[#B45309] uppercase">
                              {it.stationCode}
                            </span>
                          )}
                        </div>
                        {it.cookingInstruction && (
                          <p className="text-[10px] text-[#B45309] dark:text-amber-400 italic mt-0.5">
                            Note: {it.cookingInstruction}
                          </p>
                        )}
                        <span className="text-[10px] text-[#64748B] tabular-nums">
                          @ ₹{Number(it.unitPrice || 0)}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] shrink-0 tabular-nums">
                      ₹{Number(it.totalPrice || it.quantity * (it.unitPrice || 0))}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-4 text-center text-xs text-[#64748B]">
                  No item breakdown available for this ticket.
                </div>
              )}
            </div>
          </div>

          {/* Financial Breakdown */}
          <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-4 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
              <span>Subtotal</span>
              <span>₹{Number(order.subtotal || order.totalAmount || 0)}</span>
            </div>
            {Number(order.discountAmount || 0) > 0 && (
              <div className="flex justify-between text-[#087A50] font-medium">
                <span>Discount</span>
                <span>-₹{Number(order.discountAmount)}</span>
              </div>
            )}
            {(Number(order.cgst || 0) > 0 || Number(order.sgst || 0) > 0) && (
              <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>Taxes (CGST + SGST)</span>
                <span>₹{(Number(order.cgst || 0) + Number(order.sgst || 0)).toFixed(2)}</span>
              </div>
            )}
            {Number(order.deliveryFee || 0) > 0 && (
              <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>Delivery Fee</span>
                <span>₹{Number(order.deliveryFee).toFixed(2)}</span>
              </div>
            )}
            {Number(order.deliveryGstAmount || 0) > 0 && (
              <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>Delivery GST</span>
                <span>₹{Number(order.deliveryGstAmount).toFixed(2)}</span>
              </div>
            )}
            {Number(order.platformFee || 0) > 0 && (
              <div className="flex justify-between text-[#64748B] dark:text-[#94A3B8]">
                <span>Platform Fee</span>
                <span>₹{Number(order.platformFee).toFixed(2)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-[#E8E5DF] dark:border-[#26323E] flex justify-between items-center text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
              <span>Grand Total</span>
              <span className="text-[#E87916]">₹{Number(order.totalAmount || 0)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 text-[11px]">
              <span className="text-[#64748B]">Payment Mode</span>
              <span className="font-bold uppercase text-[#172033] dark:text-[#F8FAFC]">
                {order.paymentMode || 'CASH'} ({order.paymentStatus || (isSettled ? 'PAID' : 'PENDING')})
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls Footer */}
        <div className="p-5 border-t border-[#E8E5DF] dark:border-[#26323E] bg-[#FFFFFF] dark:bg-[#161B22] space-y-3">
          {/* Next Stage Progression Button (if not terminal) */}
          {!isSettled && !isCancelled && nextProgression && (
            <button
              onClick={handleAdvanceStatus}
              disabled={isUpdatingStatus}
              className={`w-full flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold shadow-md transition-all ${nextProgression.buttonColor} disabled:opacity-50`}
            >
              <Sparkles className="h-4 w-4" />
              <span>{isUpdatingStatus ? 'Updating Status...' : nextProgression.actionLabel}</span>
            </button>
          )}
          {!isSettled && !isCancelled && isDelivery && currentStatusNorm === OrderStatuses.OutForDelivery && (
            <button
              onClick={async () => {
                try {
                  setIsUpdatingStatus(true);
                  await onStatusUpdate(order.id, OrderStatuses.DeliveryFailed);
                } finally {
                  setIsUpdatingStatus(false);
                }
              }}
              disabled={isUpdatingStatus}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] py-2 text-xs font-bold text-[#DC2626] transition-colors disabled:opacity-50"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Mark Delivery Failed</span>
            </button>
          )}

          {/* Quick Actions Row */}
          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={handlePrintCustomerBill}
              disabled={isPrinting}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-2.5 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
              title="Print Customer Tax Bill"
            >
              <Printer className="h-4 w-4 text-[#E87916]" />
              <span>Tax Bill</span>
            </button>

            <button
              onClick={handlePrintKotTicket}
              disabled={isPrinting}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-2.5 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
              title="Print KOT to Kitchen"
            >
              <ChefHat className="h-4 w-4 text-[#E87916]" />
              <span>KOT Ticket</span>
            </button>

            <button
              onClick={handleShareWhatsApp}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-2.5 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
              title="Share Bill via WhatsApp"
            >
              <MessageCircle className="h-4 w-4 text-[#16A34A]" />
              <span>WhatsApp</span>
            </button>

            {!isSettled && !isCancelled ? (
              <button
                onClick={handleCancelClick}
                className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#FECACA] dark:border-red-900/40 p-2.5 text-[11px] font-bold text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                title="Void / Cancel Order"
              >
                <Ban className="h-4 w-4" />
                <span>Void</span>
              </button>
            ) : (
              <button
                onClick={() => onSettleOrder(order)}
                className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[#CBEAD4] dark:border-emerald-900/40 p-2.5 text-[11px] font-bold text-[#087A50] hover:bg-[#EDF9F0] transition-colors"
                title="Re-open Settlement Details"
              >
                <Receipt className="h-4 w-4" />
                <span>Receipt</span>
              </button>
            )}
          </div>

          {/* Settle Bill Button (if not already settled) */}
          {!isSettled && !isCancelled && (
            <button
              onClick={() => onSettleOrder(order)}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] hover:opacity-95 py-2.5 text-xs font-bold text-white shadow-xs transition-all"
            >
              <Receipt className="h-4 w-4" />
              <span>Settle Bill & Free Table</span>
            </button>
          )}
        </div>
      </div>

      {showWhatsAppModal && (
        <WhatsAppShareModal
          isOpen={showWhatsAppModal}
          onClose={() => setShowWhatsAppModal(false)}
          order={order}
        />
      )}
    </div>
  );
};
