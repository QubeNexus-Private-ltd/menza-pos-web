'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  ReceiptIndianRupee as Receipt,
  Search,
  Filter,
  RefreshCw,
  ShoppingBag,
  Clock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  CreditCard,
  IndianRupee,
  Printer,
  MessageCircle,
  ChefHat,
  Table as TableIcon,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  X,
  Sparkles,
  ArrowRight,
  Check,
  History as HistoryIcon,
  Ban,
  FileText,
  Building2,
  MapPin,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import dynamic from 'next/dynamic';

const OrderSettleModal = dynamic(
  () => import('@/components/orders/OrderSettleModal').then((mod) => mod.OrderSettleModal),
  { ssr: false }
);
import { HandoverOtpModal } from '@/components/orders/HandoverOtpModal';
import { OrderRefundModal } from '@/components/orders/OrderRefundModal';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { usePrinterStore } from '@shared/presentation/state/usePrinterStore';
import { OrderRemoteDataSource } from '@shared/data/datasources/OrderRemoteDataSource';
import { OrdersTableSkeleton } from '@/components/common/Skeleton';
import { TableRemoteDataSource } from '@shared/data/datasources/TableRemoteDataSource';
import { RestaurantConfigRemoteDataSource } from '@shared/data/datasources/RestaurantConfigRemoteDataSource';
import { RestaurantConfig } from '@shared/domain/models/RestaurantConfig';
import { usePosCatalogStore } from '@/stores/usePosCatalogStore';
import { OrderMaster, OrderItem } from '@shared/domain/models/Order';
import { WebPrinterService } from '@/services/webPrinterService';
import { WebWhatsAppService } from '@/services/whatsAppService';
import { WhatsAppShareModal } from '@/components/orders/WhatsAppShareModal';
import { DeliveryDetailsCard } from '@/components/orders/DeliveryDetailsCard';
import { CustomerContactBar } from '@/components/orders/CustomerContactBar';
import {
  canViewCustomerContact,
  isMaskedPhone,
  maskPhoneNumber,
  revealCustomerContact,
} from '@/lib/utils/customerContact';
import { WebOrderHistoryService } from '@/services/orderHistoryService';
import { ReceiptData } from '@shared/core/printer/EscPosBuilder';
import {
  isDeliveryOrder,
  isSelfPickupOrder,
  resolveOrderTypeLabel,
  resolveKotTableName,
  formatDeliveryAddress,
  buildMapsDirectionsUrl,
  buildDeliveryReceiptExtras,
} from '@shared/domain/utils/deliveryHelpers';
import { buildOrderReceiptData } from '@/lib/utils/receiptMapper';
import { PLATFORM_BILLING_INFO, isPlatformBilledOrderType } from '@shared/core/constants/appConstants';
import {
  startPosSignalRConnection,
  onPosOrderCreated,
  onPosOrderStatusChanged,
  onPosOrderSettled,
  onKitchenStatusChanged,
} from '@/lib/signalr/signalrService';
import {
  normalizeOrderStatus,
  OrderStatuses,
  getOrderStatusBadge,
  getNextRecommendedStatus,
  isOrderSettled as isOrderCanonicalSettled,
  shouldPromptHandoverOtp,
} from '@/lib/utils/orderStatusEngine';

const orderDataSource = new OrderRemoteDataSource();
const tableDataSource = new TableRemoteDataSource();
const configDataSource = new RestaurantConfigRemoteDataSource();

type ActiveTab = 'LIVE' | 'HISTORY';

export default function OrdersPage() {
  const router = useRouter();
  const { user, activeRestaurant, restaurants } = useAuthStore();
  const { paperWidth, customFooter, autoPrintKot, allowBrowserPopupOnAutoPrint } = usePrinterStore();

  const currentRestId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);
  const canViewContact = canViewCustomerContact(user, activeRestaurant);


  // Restaurant Config for taxes & UPI QR printing
  const [restaurantConfig, setRestaurantConfig] = useState<RestaurantConfig | null>(() =>
    usePosCatalogStore.getState().restaurantConfig
  );

  useEffect(() => {
    if (!currentRestId) return;
    configDataSource.getConfig(currentRestId).then((cfg) => {
      if (cfg) {
        setRestaurantConfig(cfg);
        usePosCatalogStore.getState().updateRestaurantConfig(cfg);
      }
    }).catch(() => {});
  }, [currentRestId]);

  // Active Tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('LIVE');
  const [loading, setLoading] = useState(true);

  // Live Orders State
  const [liveOrders, setLiveOrders] = useState<OrderMaster[]>([]);
  const [liveStatusFilter, setLiveStatusFilter] = useState<string>('ALL');
  const [liveSearchQuery, setLiveSearchQuery] = useState('');

  // History State
  const [historyOrders, setHistoryOrders] = useState<OrderMaster[]>([]);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('ALL');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [historyDatePreset, setHistoryDatePreset] = useState<'TODAY' | 'YESTERDAY' | '7_DAYS' | '30_DAYS' | 'CUSTOM'>('TODAY');
  const [historyFromDate, setHistoryFromDate] = useState<string>('');
  const [historyToDate, setHistoryToDate] = useState<string>('');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyTotalCount, setHistoryTotalCount] = useState(0);

  // Settlement & Modals
  const [settlingOrder, setSettlingOrder] = useState<OrderMaster | null>(null);
  const [viewingOrder, setViewingOrder] = useState<OrderMaster | null>(null);
  const [receiptModalOrder, setReceiptModalOrder] = useState<OrderMaster | null>(null);
  const [whatsAppModalOrder, setWhatsAppModalOrder] = useState<OrderMaster | null>(null);
  const [refundModalOrder, setRefundModalOrder] = useState<OrderMaster | null>(null);
  const [orderTimeline, setOrderTimeline] = useState<Array<{ id?: number; action: string; description: string; createdDateUtc?: string }> | null>(null);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [printingOrderId, setPrintingOrderId] = useState<number | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<number | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);
  const [revealedPhones, setRevealedPhones] = useState<Record<number, string>>({});
  const [revealingPhoneId, setRevealingPhoneId] = useState<number | null>(null);
  const [otpPrompt, setOtpPrompt] = useState<{
    order: OrderMaster;
    targetStatus: string;
    errorMessage?: string | null;
    isSubmitting?: boolean;
  } | null>(null);

  // Clean slate and show skeleton immediately upon restaurant switch
  useEffect(() => {
    setLiveOrders([]);
    setHistoryOrders([]);
    setViewingOrder(null);
    setSettlingOrder(null);
    setRevealedPhones({});
    setRevealingPhoneId(null);
    setLoading(true);
  }, [currentRestId]);

  const handleRevealPhone = useCallback(async (orderId: number) => {
    if (!canViewContact || !orderId || revealingPhoneId === orderId) return;
    setRevealingPhoneId(orderId);
    try {
      const contact = await revealCustomerContact(orderId);
      if (contact.mobileNumber) {
        setRevealedPhones((prev) => ({ ...prev, [orderId]: contact.mobileNumber }));
      } else {
        alert('No mobile number available for this order.');
      }
    } catch (err: any) {
      alert(err?.message || 'Could not reveal mobile number.');
    } finally {
      setRevealingPhoneId((curr) => (curr === orderId ? null : curr));
    }
  }, [canViewContact, revealingPhoneId]);

  const handleHidePhone = useCallback((orderId: number) => {
    setRevealedPhones((prev) => {
      if (!(orderId in prev)) return prev;
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  }, []);


  // Helper to reliably check if order is settled
  const isOrderSettled = useCallback((o: OrderMaster): boolean => {
    return isOrderCanonicalSettled(o);
  }, []);

  // Helper to get preset date bounds (YYYY-MM-DD)
  const getPresetDates = useCallback((preset: 'TODAY' | 'YESTERDAY' | '7_DAYS' | '30_DAYS') => {
    const now = new Date();
    const format = (d: Date) => d.toISOString().split('T')[0];
    if (preset === 'TODAY') {
      const t = format(now);
      return { from: t, to: t };
    }
    if (preset === 'YESTERDAY') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yStr = format(y);
      return { from: yStr, to: yStr };
    }
    if (preset === '7_DAYS') {
      const past = new Date(now);
      past.setDate(past.getDate() - 6);
      return { from: format(past), to: format(now) };
    }
    if (preset === '30_DAYS') {
      const past = new Date(now);
      past.setDate(past.getDate() - 29);
      return { from: format(past), to: format(now) };
    }
    return { from: format(now), to: format(now) };
  }, []);

  // Fetch Historical Orders by Date Range & Status
  const fetchHistoricalOrders = useCallback(async () => {
    if (!currentRestId) return;
    try {
      setHistoryLoading(true);
      let fromDate: string | undefined = undefined;
      let toDate: string | undefined = undefined;

      if (historyDatePreset !== 'TODAY') {
        if (historyDatePreset === 'CUSTOM') {
          fromDate = historyFromDate || undefined;
          toDate = historyToDate || undefined;
        } else {
          const p = getPresetDates(historyDatePreset);
          fromDate = p.from;
          toDate = p.to;
        }
      }

      const statusParam = historyStatusFilter !== 'ALL' ? historyStatusFilter : undefined;
      const res = await orderDataSource.getTodayOrders(
        currentRestId,
        statusParam,
        historyPage,
        50,
        historySearchQuery || undefined,
        fromDate,
        toDate
      );

      const items = res?.items || [];
      setHistoryOrders(items);
      setHistoryTotalCount(res?.totalCount || items.length);
      setHistoryTotalPages(res?.totalPages || Math.ceil((res?.totalCount || items.length) / 50) || 1);
    } catch (err) {
      console.warn('Failed to load historical orders:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [currentRestId, historyDatePreset, historyFromDate, historyToDate, historyStatusFilter, historyPage, historySearchQuery, getPresetDates]);

  // Load Data
  const loadOrders = useCallback(async () => {
    if (!currentRestId) return;
    try {
      setLoading(true);

      // Fetch live & recent orders today (with backend carryover unsettled rule)
      const todayRes = await orderDataSource.getTodayOrders(currentRestId, 'ALL', 1, 100);
      const allToday = todayRes?.items || [];

      // Partition into live (unsettled, non-cancelled) and settled
      const active = allToday.filter(
        (o) => !isOrderSettled(o) && o.status?.toUpperCase() !== 'CANCELLED'
      );
      const settled = allToday.filter(
        (o) => isOrderSettled(o) || o.status?.toUpperCase() === 'CANCELLED'
      );

      setLiveOrders(active);
      if (historyDatePreset === 'TODAY') {
        setHistoryOrders(settled);
        setHistoryTotalCount(settled.length);
        setHistoryTotalPages(Math.ceil(settled.length / 20) || 1);
      }
    } catch (err) {
      console.warn('Failed to load orders:', err);
    } finally {
      setLoading(false);
    }
  }, [currentRestId, isOrderSettled, historyDatePreset]);

  // Trigger historical fetch when preset/date/status changes
  useEffect(() => {
    if (activeTab === 'HISTORY' && historyDatePreset !== 'TODAY') {
      fetchHistoricalOrders();
    }
  }, [activeTab, historyDatePreset, historyStatusFilter, historyPage, fetchHistoricalOrders]);

  useEffect(() => {
    loadOrders();

    if (currentRestId) {
      // Start Real-Time SignalR Connection
      startPosSignalRConnection(currentRestId).catch(() => {});
      const unsub1 = onPosOrderCreated(() => loadOrders());
      const unsub2 = onPosOrderStatusChanged(() => loadOrders());
      const unsub3 = onPosOrderSettled(() => loadOrders());
      const unsub4 = onKitchenStatusChanged(() => loadOrders());

      // Auto-refresh fallback every 30 seconds
      const interval = setInterval(loadOrders, 30000);

      return () => {
        clearInterval(interval);
        unsub1();
        unsub2();
        unsub3();
        unsub4();
      };
    }
  }, [currentRestId, loadOrders]);

  // Load Timeline for selected order
  const handleViewTimeline = async (order: OrderMaster) => {
    try {
      setViewingOrder(order);
      setLoadingTimeline(true);
      const history = await WebOrderHistoryService.getOrderHistory(order.id);
      setOrderTimeline(history);
    } catch (err) {
      console.warn('Failed to load timeline:', err);
      setOrderTimeline([]);
    } finally {
      setLoadingTimeline(false);
    }
  };

  // Quick Print Bill / Receipt (supports full customer details, GSTIN, & item-wise GST breakup)
  const handlePrintReceipt = async (order: OrderMaster, isDuplicate = false, isBill = false) => {
    try {
      setPrintingOrderId(order.id);
      const receiptData = buildOrderReceiptData(order, {
        restaurantConfig,
        activeRestaurant,
        customFooter,
        isDuplicate,
        isProforma: isBill,
      });

      await WebPrinterService.printReceipt(receiptData, paperWidth);
    } catch (err: any) {
      alert(`Printing failed: ${err?.message || 'Check printer connection'}`);
    } finally {
      setPrintingOrderId(null);
    }
  };

  // Quick Print KOT (Kitchen Order Ticket)
  const handlePrintKot = async (
    order: OrderMaster,
    options?: { isAuto?: boolean; allowBrowserFallback?: boolean }
  ) => {
    try {
      setPrintingOrderId(order.id);
      const resolvedOrderType = resolveOrderTypeLabel(order);
      const deliveryExtras = buildDeliveryReceiptExtras(order);
      const kotData: ReceiptData = {
        restaurantName: activeRestaurant?.restaurantName || order.restaurantName || 'Menza Restaurant',
        orderId: order.id,
        orderNumber: order.orderNumber,
        pickupToken: order.pickupToken || (order.tokenNumber ? String(order.tokenNumber) : (order.orderNumber || String(order.id))),
        tableName: resolveKotTableName(order),
        orderType: resolvedOrderType,
        source: order.source,
        date: order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
        customerName: order.customerName,
        customerPhone: order.mobileNumber,
        ...deliveryExtras,
        items: Array.isArray(order.items)
          ? order.items.map((i) => ({
              itemName: i.itemName,
              quantity: i.quantity,
              unitPrice: Number(i.unitPrice || 0),
              totalPrice: Number(i.totalPrice || (i.quantity * (i.unitPrice || 0))),
              cookingInstruction: i.cookingInstruction,
              stationName: i.stationName,
              stationCode: i.stationCode,
            }))
          : [],
        grandTotal: Number(order.totalAmount || 0),
        isKot: true,
      };

      await WebPrinterService.printKot(kotData, paperWidth, options);
    } catch (err: any) {
      alert(`KOT Printing failed: ${err?.message || 'Check printer connection'}`);
    } finally {
      setPrintingOrderId(null);
    }
  };

  // Void / Cancel Order with mandatory reason & auto-free associated table
  const handleCancelOrder = async (order: OrderMaster) => {
    const reason = window.prompt(
      `Void / Cancel Order #${order.id}?\n\nPlease enter reason for voiding this order (e.g., Customer cancelled, Guest left):`,
      'Customer cancelled'
    );
    if (reason === null) return;
    const trimmedReason = reason.trim() || 'Voided by Staff';

    try {
      setCancellingOrderId(order.id);
      await orderDataSource.cancelOrder(order.id, trimmedReason);

      if (order.tableId) {
        await tableDataSource.freeTable(order.tableId, {
          restaurantId: currentRestId,
          settleActiveOrder: false,
          remarks: `Order #${order.id} voided: ${trimmedReason}`,
        }).catch((err) => console.warn('Free table after order cancel warning:', err));
      }

      await loadOrders();
      if (viewingOrder?.id === order.id) {
        setViewingOrder(null);
      }
      const paySt = String(order.paymentStatus || '').toUpperCase();
      if (paySt === 'PAID' || paySt === 'SUCCESS' || paySt === 'PARTIALLY_REFUNDED') {
        setRefundModalOrder(order);
      } else {
        alert(`Order #${order.id} has been voided successfully.`);
      }
    } catch (err: any) {
      alert(`Failed to cancel order: ${err?.message || 'Check network connection'}`);
    } finally {
      setCancellingOrderId(null);
    }
  };

  // Update order status (Confirmed, Preparing, Ready, OutForDelivery, Served, Delivered, PickedUp, Cancelled)
  const executeStatusTransition = async (order: OrderMaster, nextStatus: string, handoverOtp?: string) => {
    const res = await orderDataSource.updateOrderStatusDetailed(order.id, nextStatus, handoverOtp);
    if (!res.success) {
      if (res.errorCode === 'HANDOVER_OTP_REQUIRED' && !handoverOtp) {
        setOtpPrompt({ order, targetStatus: nextStatus });
        return;
      }
      throw new Error(res.message || `Could not update Order #${order.id} to ${nextStatus}.`);
    }
    await loadOrders();
    if (viewingOrder?.id === order.id) {
      setViewingOrder((prev) =>
        prev
          ? {
              ...prev,
              status: nextStatus as any,
              isHandoverOtpVerified: handoverOtp ? true : prev.isHandoverOtpVerified,
            }
          : null
      );
    }
  };

  const handleUpdateOrderStatus = async (order: OrderMaster, nextStatus: string) => {
    if (!order?.id || !nextStatus || updatingStatusId === order.id) return;
    if (shouldPromptHandoverOtp(order, nextStatus)) {
      setOtpPrompt({ order, targetStatus: nextStatus });
      return;
    }
    try {
      setUpdatingStatusId(order.id);
      await executeStatusTransition(order, nextStatus);
    } catch (err: any) {
      alert(`Failed to update order status: ${err?.message || 'Server error'}`);
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleConfirmHandoverOtp = async (otp: string) => {
    if (!otpPrompt) return;
    setOtpPrompt((prev) => (prev ? { ...prev, isSubmitting: true, errorMessage: null } : null));
    try {
      await executeStatusTransition(otpPrompt.order, otpPrompt.targetStatus, otp);
      setOtpPrompt(null);
    } catch (err: any) {
      setOtpPrompt((prev) =>
        prev ? { ...prev, isSubmitting: false, errorMessage: err?.message || 'Invalid handover OTP.' } : null
      );
    }
  };

  // Confirm incoming Placed order & optionally print KOT
  const handleConfirmOrder = async (order: OrderMaster) => {
    if (updatingStatusId === order.id) return;
    try {
      setUpdatingStatusId(order.id);
      const success = await orderDataSource.updateOrderStatus(order.id, OrderStatuses.Confirmed);
      if (success) {
        if (autoPrintKot) {
          try {
            await handlePrintKot(order, {
              isAuto: true,
              allowBrowserFallback: allowBrowserPopupOnAutoPrint,
            });
          } catch (kotErr) {
            console.warn('Auto KOT print after confirm warning:', kotErr);
          }
        }
        await loadOrders();
        if (viewingOrder?.id === order.id) {
          setViewingOrder((prev) => (prev ? { ...prev, status: OrderStatuses.Confirmed as any } : null));
        }
      } else {
        alert(`Could not confirm Order #${order.id}.`);
      }
    } catch (err: any) {
      alert(`Failed to confirm order: ${err?.message || 'Server error'}`);
    } finally {
      setUpdatingStatusId(null);
    }
  };

  // WhatsApp share
  const handleShareWhatsApp = (order: OrderMaster) => {
    setWhatsAppModalOrder(order);
  };

  // Filtered Live Orders
  const filteredLiveOrders = useMemo(() => {
    return liveOrders.filter((order) => {
      const norm = normalizeOrderStatus(order.status);

      // Status filter
      if (liveStatusFilter !== 'ALL') {
        if (liveStatusFilter === 'SERVED' && norm !== OrderStatuses.Served) return false;
        if (
          liveStatusFilter === 'OUTFORDELIVERY' &&
          norm !== OrderStatuses.OutForDelivery &&
          norm !== OrderStatuses.DeliveryFailed
        ) {
          return false;
        }
        if (liveStatusFilter === 'DELIVERED' && norm !== OrderStatuses.Delivered) return false;
        if (
          liveStatusFilter === 'READY' &&
          norm !== OrderStatuses.Ready &&
          !(isDeliveryOrder(order) && norm === OrderStatuses.Served)
        ) {
          return false;
        }
        if (liveStatusFilter === 'PREPARING' && norm !== OrderStatuses.Preparing) return false;
        if (liveStatusFilter === 'COOKING' && norm !== OrderStatuses.Preparing) return false;
        if (
          liveStatusFilter === 'PLACED' &&
          norm !== OrderStatuses.Placed &&
          norm !== OrderStatuses.Confirmed &&
          norm !== OrderStatuses.PendingPayment
        ) {
          return false;
        }
      }

      // Search query
      if (liveSearchQuery.trim()) {
        const q = liveSearchQuery.toLowerCase();
        const matchId = String(order.id).includes(q);
        const matchToken = String(order.pickupToken || order.tokenNumber || '').toLowerCase().includes(q);
        const matchTable = (order.tableName || '').toLowerCase().includes(q);
        const matchCustomer = (order.customerName || '').toLowerCase().includes(q);
        const matchPhone = (order.mobileNumber || '').includes(q);
        const matchAddress = formatDeliveryAddress(order).toLowerCase().includes(q);
        const matchItems = Array.isArray(order.items) && order.items.some((i) => i.itemName.toLowerCase().includes(q));
        if (!matchId && !matchToken && !matchTable && !matchCustomer && !matchPhone && !matchAddress && !matchItems) return false;
      }

      return true;
    });
  }, [liveOrders, liveStatusFilter, liveSearchQuery]);

  // Filtered History Orders
  const filteredHistoryOrders = useMemo(() => {
    return historyOrders.filter((order) => {
      // Payment filter
      if (historyPaymentFilter !== 'ALL') {
        if ((order.paymentMode || 'CASH').toUpperCase() !== historyPaymentFilter.toUpperCase()) return false;
      }

      // Status filter
      if (historyStatusFilter !== 'ALL') {
        const norm = normalizeOrderStatus(order.status);
        if (historyStatusFilter === 'SETTLED' && !isOrderSettled(order)) return false;
        if (historyStatusFilter === 'CANCELLED' && norm !== OrderStatuses.Cancelled) return false;
        if (historyStatusFilter === 'DUE' && order.paymentMode?.toUpperCase() !== 'DUE') return false;
      }

      // Search query
      if (historySearchQuery.trim()) {
        const q = historySearchQuery.toLowerCase();
        const matchId = String(order.id).includes(q);
        const matchTable = (order.tableName || '').toLowerCase().includes(q);
        const matchCustomer = (order.customerName || '').toLowerCase().includes(q);
        const matchPhone = (order.mobileNumber || '').includes(q);
        const matchAddress = formatDeliveryAddress(order).toLowerCase().includes(q);
        if (!matchId && !matchTable && !matchCustomer && !matchPhone && !matchAddress) return false;
      }

      return true;
    });
  }, [historyOrders, historyPaymentFilter, historyStatusFilter, historySearchQuery, isOrderSettled]);

  // Metrics
  const packedDeliveryCount = useMemo(
    () =>
      liveOrders.filter((o) => {
        if (!isDeliveryOrder(o)) return false;
        const norm = normalizeOrderStatus(o.status);
        return norm === OrderStatuses.Ready || norm === OrderStatuses.Served;
      }).length,
    [liveOrders]
  );
  const servedAwaitingCount = useMemo(
    () => liveOrders.filter((o) => !isDeliveryOrder(o) && o.status?.toUpperCase() === 'SERVED').length,
    [liveOrders]
  );
  const servedAwaitingAmount = useMemo(
    () =>
      liveOrders
        .filter((o) => !isDeliveryOrder(o) && o.status?.toUpperCase() === 'SERVED')
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
    [liveOrders]
  );
  const totalSettledTodayAmount = useMemo(
    () =>
      historyOrders
        .filter((o) => isOrderSettled(o))
        .reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
    [historyOrders, isOrderSettled]
  );

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-3 sm:p-6 space-y-5 max-w-[1760px] mx-auto">
          {/* Header & KPI Summary */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                  Orders &amp; Settlement Hub
                </h1>
                <span className="rounded-full bg-[#FFEBD6] dark:bg-amber-500/15 px-3 py-0.5 text-[11px] font-bold text-[#D97706] dark:text-amber-300 uppercase tracking-wide">
                  {liveOrders.length} Active
                </span>
              </div>
              <p className="mt-0.5 text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8]">
                Real-time ticket stream, Menza Serve order bill settlement, and transaction history
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={loadOrders}
                disabled={loading}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-4 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                onClick={() => router.push('/pos')}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D46200] px-4 text-xs font-bold text-white shadow-xs transition-all"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Open POS Terminal</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* KPI 1: Served & Ready for Bill */}
            <div className="rounded-2xl border border-[#FAD7B4] dark:border-amber-500/30 bg-[#FFFDF9] dark:from-amber-950/20 dark:to-[#161B22] p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#E87916] uppercase tracking-wider">
                  Served • Ready to Settle
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF3E6] text-[#E87916]">
                  <Receipt className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-xl sm:text-2xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  {servedAwaitingCount} Orders
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-[#E87916] tabular-nums">
                  (₹{servedAwaitingAmount.toLocaleString('en-IN')})
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                Dishes served awaiting cashier payment
              </p>
            </div>

            {/* KPI 2: Live In-Progress Queue */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                  Total Active Queue
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF3E6] text-[#E87916]">
                  <Clock className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-xl sm:text-2xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  {liveOrders.length}
                </span>
                <span className="text-xs text-[#64748B]">tickets running</span>
              </div>
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                Kitchen, takeaway &amp; dine-in orders open
              </p>
            </div>

            {/* KPI 3: Settled Today */}
            <div className="rounded-2xl border border-[#CBEAD4] dark:border-emerald-500/30 bg-[#EDF9F0] dark:bg-emerald-950/20 p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#087A50] dark:text-emerald-400 uppercase tracking-wider">
                  Settled Today
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#16A34A]/15 text-[#16A34A]">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-xl sm:text-2xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  ₹{totalSettledTodayAmount.toLocaleString('en-IN')}
                </span>
                <span className="text-xs text-[#087A50] dark:text-emerald-400 font-bold tabular-nums">
                  ({historyOrders.filter((o) => isOrderSettled(o)).length} bills)
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#087A50]/80 dark:text-emerald-300/80 truncate">
                Completed payments collected today
              </p>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="flex border-b border-[#E8E5DF] dark:border-[#26323E] gap-5 overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveTab('LIVE')}
              className={`shrink-0 flex items-center gap-2 border-b-2 py-3 px-1 text-sm font-bold transition-colors ${
                activeTab === 'LIVE'
                  ? 'border-[#E87916] text-[#E87916]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>Live &amp; Served Orders</span>
              <span className="rounded-full bg-[#FFEBD6] px-2 py-0.5 text-xs text-[#E87916] font-bold tabular-nums">
                {liveOrders.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('HISTORY')}
              className={`shrink-0 flex items-center gap-2 border-b-2 py-3 px-1 text-sm font-bold transition-colors ${
                activeTab === 'HISTORY'
                  ? 'border-[#E87916] text-[#E87916]'
                  : 'border-transparent text-[#64748B] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              <HistoryIcon className="h-4 w-4" />
              <span>Order History &amp; Settled Bills</span>
              <span className="rounded-full bg-[#EBF9EE] px-2 py-0.5 text-xs text-[#087A50] font-bold tabular-nums">
                {historyOrders.length}
              </span>
            </button>
          </div>

          {/* TAB 1: LIVE & SERVED ORDERS */}
          {activeTab === 'LIVE' && (
            <div className="space-y-4">
              {/* Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {/* Search */}
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#E87916]" />
                  <input
                    type="text"
                    value={liveSearchQuery}
                    onChange={(e) => setLiveSearchQuery(e.target.value)}
                    placeholder="Search Order ID, Table #, Phone, Dish..."
                    className="h-10 w-full rounded-full border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] pl-10 pr-4 text-xs text-[#172033] dark:text-[#F8FAFC] placeholder-[#64748B] focus:border-[#E87916] focus:outline-none shadow-2xs"
                  />
                  {liveSearchQuery && (
                    <button
                      onClick={() => setLiveSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#64748B]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Status Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
                  {[
                    { id: 'ALL', label: 'All Active' },
                    { id: 'SERVED', label: 'Served (Needs Bill)', highlight: true },
                    { id: 'OUTFORDELIVERY', label: 'Out for Delivery' },
                    { id: 'DELIVERED', label: 'Delivered' },
                    { id: 'READY', label: 'Ready on Pass' },
                    { id: 'PREPARING', label: 'Cooking (Kitchen)' },
                    { id: 'PLACED', label: 'Placed (New)' },
                  ].map((filter) => (
                    <button
                      key={filter.id}
                      onClick={() => setLiveStatusFilter(filter.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors shrink-0 ${
                        liveStatusFilter === filter.id
                          ? filter.highlight
                            ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                            : 'bg-gradient-to-r from-[#087A50] to-[#063D30] text-white'
                          : 'border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] hover:border-[#E87916] hover:text-[#172033]'
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notice when Home Delivery orders are packed on KDS & awaiting dispatch */}
              {packedDeliveryCount > 0 && liveStatusFilter !== 'READY' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-sky-500/30 bg-sky-500/10 dark:bg-sky-950/30 px-4 py-3 text-xs text-sky-900 dark:text-sky-200">
                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
                    <span>
                      <strong>{packedDeliveryCount} Home Delivery order{packedDeliveryCount === 1 ? '' : 's'}</strong> {packedDeliveryCount === 1 ? 'is' : 'are'} packed &amp; awaiting <strong>Out for Delivery</strong> dispatch!
                    </span>
                  </div>
                  <button
                    onClick={() => setLiveStatusFilter('READY')}
                    className="self-start sm:self-auto font-bold underline text-sky-700 dark:text-sky-300 hover:opacity-80 shrink-0"
                  >
                    View Ready Orders
                  </button>
                </div>
              )}

              {/* Notice when Served orders exist */}
              {servedAwaitingCount > 0 && liveStatusFilter !== 'SERVED' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#F5B77E] bg-[#FFF9F2] dark:bg-amber-950/20 px-4 py-3 text-xs text-[#92400E] dark:text-amber-200">
                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <Sparkles className="h-4 w-4 text-[#E87916] shrink-0 mt-0.5 sm:mt-0" />
                    <span>
                      <strong>{servedAwaitingCount} order{servedAwaitingCount === 1 ? '' : 's'}</strong> are marked <strong>SERVED</strong> and awaiting dispatch or bill settlement!
                    </span>
                  </div>
                  <button
                    onClick={() => setLiveStatusFilter('SERVED')}
                    className="self-start sm:self-auto font-bold underline text-[#E87916] hover:text-[#C4721C] shrink-0"
                  >
                    View Served Orders
                  </button>
                </div>
              )}

              {/* Live Orders List */}
              {loading && liveOrders.length === 0 ? (
                <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] overflow-hidden shadow-card">
                  <OrdersTableSkeleton rows={6} />
                </div>
              ) : filteredLiveOrders.length === 0 ? (
                <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-16 text-center text-xs text-[#64748B] shadow-card">
                  No active orders match your search or filter criteria.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4 gap-4">
                  {filteredLiveOrders.map((order) => {
                    const isServed = order.status?.toUpperCase() === 'SERVED';
                    const items = Array.isArray(order.items) ? order.items : [];

                    return (
                      <div
                        key={order.id}
                        className={`flex flex-col justify-between rounded-2xl border p-5 shadow-card transition-all ${
                          isServed
                            ? 'border-[#CBEAD4] dark:border-emerald-500/35 bg-[#EDF9F0] dark:bg-emerald-950/20'
                            : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22]'
                        }`}
                      >
                        {/* Top: Order ID, Table, Status */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-base text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                                #{order.id}
                              </span>
                              {order.orderNumber && order.orderNumber !== String(order.id) && (
                                <span className="text-[10px] text-[#64748B] bg-[#F8F7F4] dark:bg-white/5 border border-[#E8E5DF] dark:border-white/10 px-2 py-0.5 rounded-md">
                                  {order.orderNumber}
                                </span>
                              )}
                            </div>
                            {(() => {
                              const norm = normalizeOrderStatus(order.status);
                              const isPlaced = norm === OrderStatuses.Placed || norm === OrderStatuses.PendingPayment;
                              const badge = getOrderStatusBadge(order.status);
                              return (
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                                    isServed
                                      ? 'bg-[#16A34A] text-white'
                                      : isPlaced
                                      ? 'bg-[#FFEBD6] text-[#E87916] border border-[#FAD7B4]'
                                      : order.status === 'READY'
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-[#FFF5EB] text-[#E87916] border border-[#FAD7B4]'
                                  }`}
                                >
                                  <span className={`inline-block h-1.5 w-1.5 rounded-full ${isPlaced ? 'bg-[#E87916] animate-ping' : badge.dotClass}`} />
                                  {isServed ? 'Served • Ready for Bill' : isPlaced ? 'Placed • Pending Confirm' : badge.label}
                                </span>
                              );
                            })()}
                          </div>

                          {/* Table / Customer Details */}
                          <div className="flex items-center gap-2.5 text-xs text-[#64748B] dark:text-[#94A3B8] mb-3 flex-wrap">
                            <span className="flex items-center gap-1 font-semibold text-[#172033] dark:text-[#F8FAFC]">
                              <TableIcon className="h-3.5 w-3.5 text-[#E87916]" />
                              <span>{resolveKotTableName(order) || resolveOrderTypeLabel(order)}</span>
                            </span>
                            <span>•</span>
                            <span>{order.customerName || 'Walk-in Guest'}</span>
                            {order.mobileNumber && !isDeliveryOrder(order) && !isSelfPickupOrder(order) && (
                              <>
                                <span>•</span>
                                {canViewContact ? (
                                  (() => {
                                    const revealed = revealedPhones[order.id];
                                    const display = revealed || order.mobileNumber;
                                    const masked = !revealed && isMaskedPhone(order.mobileNumber);
                                    return (
                                      <span className="inline-flex items-center gap-1.5">
                                        {masked ? (
                                          <span className="tabular-nums font-semibold text-[#172033] dark:text-[#F8FAFC]">
                                            {display}
                                          </span>
                                        ) : (
                                          <a
                                            href={`tel:${display}`}
                                            className="tabular-nums hover:underline text-[#087A50] dark:text-emerald-400 font-semibold"
                                          >
                                            {display}
                                          </a>
                                        )}
                                        {masked && (
                                          <button
                                            type="button"
                                            onClick={() => handleRevealPhone(order.id)}
                                            disabled={revealingPhoneId === order.id}
                                            className="inline-flex items-center gap-1 rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-1.5 py-0.5 text-[10px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] transition-colors disabled:opacity-50"
                                          >
                                            {revealingPhoneId === order.id ? (
                                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                            ) : (
                                              <Eye className="h-2.5 w-2.5" />
                                            )}
                                            <span>Show</span>
                                          </button>
                                        )}
                                        {revealed && (
                                          <button
                                            type="button"
                                            onClick={() => handleHidePhone(order.id)}
                                            title="Hide mobile number"
                                            className="inline-flex items-center gap-0.5 rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-white transition-colors"
                                          >
                                            <EyeOff className="h-2.5 w-2.5" />
                                            <span>Hide</span>
                                          </button>
                                        )}
                                      </span>
                                    );
                                  })()
                                ) : (
                                  <span className="tabular-nums">{maskPhoneNumber(order.mobileNumber)}</span>
                                )}
                              </>
                            )}
                          </div>

                          {/* Delivery Address, Mobile, Instructions, Maps & Rider Share */}
                          {isDeliveryOrder(order) && (
                            <DeliveryDetailsCard order={order} variant="compact" className="mb-3" />
                          )}

                          {/* Takeaway Customer Mobile, Call, WhatsApp & Copy */}
                          {isSelfPickupOrder(order) && (
                            <CustomerContactBar order={order} variant="compact" className="mb-3" />
                          )}

                          {/* Items Summary Preview */}
                          <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF]/70 dark:border-[#26323E] p-3 space-y-1.5 mb-4">
                            <div className="flex items-center justify-between text-[11px] font-bold text-[#64748B] pb-1 border-b border-[#E8E5DF] dark:border-[#26323E]">
                              <span>Items ({items.length})</span>
                              <span>Qty</span>
                            </div>
                            {items.slice(0, 3).map((item, idx) => (
                              <div key={idx} className="flex items-start justify-between gap-2 text-xs">
                                <span className="text-[#172033] dark:text-[#F8FAFC] break-words flex-1 min-w-0">
                                  {item.itemName}
                                </span>
                                <span className="font-bold text-[#64748B] shrink-0 tabular-nums">
                                  {item.quantity}x
                                </span>
                              </div>
                            ))}
                            {items.length > 3 && (
                              <div className="text-[10px] text-[#64748B] italic pt-0.5">
                                + {items.length - 3} more items...
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Bottom: Total & Action Buttons */}
                        <div className="pt-3 border-t border-[#E8E5DF] dark:border-[#26323E]">
                          <div className="flex items-baseline justify-between mb-2.5">
                            <span className="text-xs text-[#64748B]">Total Bill:</span>
                            <span className="text-xl font-extrabold text-[#E87916] tabular-nums">
                              ₹{order.totalAmount}
                            </span>
                          </div>

                          {/* Quick Operations Strip: KOT, Bill, Void */}
                          <div className="flex items-center justify-between gap-1.5 mb-2.5 pb-2 border-b border-[#E8E5DF] dark:border-[#26323E]">
                            <button
                              onClick={() => handlePrintKot(order)}
                              disabled={printingOrderId === order.id}
                              title="Reprint Kitchen KOT"
                              className="flex items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-2.5 py-1 text-[11px] font-semibold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] transition-colors disabled:opacity-50"
                            >
                              <ChefHat className="h-3 w-3 text-[#E87916]" />
                              <span>KOT</span>
                            </button>

                            <button
                              onClick={() => handlePrintReceipt(order, false, true)}
                              disabled={printingOrderId === order.id}
                              title="Print Customer Bill with GST & Address"
                              className="flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-500/20 transition-colors disabled:opacity-50"
                            >
                              <FileText className="h-3 w-3 text-blue-600" />
                              <span>Bill</span>
                            </button>

                            <button
                              onClick={() => handleCancelOrder(order)}
                              disabled={cancellingOrderId === order.id}
                              title="Void / Cancel Order & Free Table"
                              className="flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2] transition-colors disabled:opacity-50"
                            >
                              <Ban className="h-3 w-3" />
                              <span>Void</span>
                            </button>
                          </div>

{(() => {
                            const norm = normalizeOrderStatus(order.status);
                            const isPlaced = norm === OrderStatuses.Placed || norm === OrderStatuses.PendingPayment;

                            if (isPlaced) {
                              return (
                                <div className="space-y-2">
                                  <button
                                    onClick={() => handleConfirmOrder(order)}
                                    disabled={updatingStatusId === order.id}
                                    className="flex w-full h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] hover:brightness-110 text-xs font-bold text-white shadow-xs transition-all disabled:opacity-50"
                                  >
                                    <Check className="h-4 w-4" />
                                    <span>{updatingStatusId === order.id ? 'Confirming...' : 'Confirm Order & Fire KOT'}</span>
                                  </button>

                                  <div className="grid grid-cols-2 gap-2">
                                    <button
                                      onClick={() => handleViewTimeline(order)}
                                      className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#1B2127] text-xs font-semibold text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                      <span>Details</span>
                                    </button>

                                    <button
                                      onClick={() => setSettlingOrder(order)}
                                      className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#CBEAD4] bg-[#EBF9EE] hover:bg-[#DCF4E3] text-xs font-bold text-[#087A50] transition-colors"
                                    >
                                      <Receipt className="h-3.5 w-3.5" />
                                      <span>
                                        {String(order.paymentStatus || '').toUpperCase() === 'PAID'
                                          ? 'Close / Settle'
                                          : 'Settle Bill'}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            const nextProg = getNextRecommendedStatus(
                              order.status,
                              order.orderTypeName,
                              order.tableId,
                              order.orderTypeId,
                              order.isDeliveryOrder,
                              order.paymentStatus
                            );

                            return (
                              <div className="space-y-2">
                                {nextProg && nextProg.nextStatus !== OrderStatuses.Settled && (
                                  <button
                                    onClick={() => handleUpdateOrderStatus(order, nextProg.nextStatus)}
                                    disabled={updatingStatusId === order.id}
                                    className={`flex w-full h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-bold shadow-2xs transition-all disabled:opacity-50 ${nextProg.buttonColor}`}
                                  >
                                    <Sparkles className="h-3.5 w-3.5" />
                                    <span>
                                      {updatingStatusId === order.id ? 'Updating...' : nextProg.actionLabel}
                                    </span>
                                  </button>
                                )}

                                {norm === OrderStatuses.OutForDelivery && (
                                  <button
                                    onClick={() => handleUpdateOrderStatus(order, OrderStatuses.DeliveryFailed)}
                                    disabled={updatingStatusId === order.id}
                                    className="flex w-full h-8 items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[11px] font-bold text-[#DC2626] transition-colors disabled:opacity-50"
                                  >
                                    <span>Mark Delivery Failed</span>
                                  </button>
                                )}

                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    onClick={() => handleViewTimeline(order)}
                                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#1B2127] text-xs font-semibold text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>Details</span>
                                  </button>

                                  <button
                                    onClick={() => setSettlingOrder(order)}
                                    className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] hover:brightness-110 text-xs font-bold text-white shadow-xs transition-all"
                                  >
                                    <Receipt className="h-3.5 w-3.5" />
                                    <span>
                                      {String(order.paymentStatus || '').toUpperCase() === 'PAID'
                                        ? 'Close / Settle'
                                        : 'Settle Bill'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ORDER HISTORY & SETTLED BILLS */}
          {activeTab === 'HISTORY' && (
            <div className="space-y-4">
              {/* Date Presets, Status & Payment Filters Bar */}
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 shadow-card space-y-3">
                {/* Row 1: Date Range Presets & Status Selector */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-[#64748B] dark:text-[#94A3B8] mr-1 flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#E87916]" />
                      <span>Date Range:</span>
                    </span>
                    {(
                      [
                        { id: 'TODAY', label: 'Today' },
                        { id: 'YESTERDAY', label: 'Yesterday' },
                        { id: '7_DAYS', label: 'Last 7 Days' },
                        { id: '30_DAYS', label: 'Last 30 Days' },
                        { id: 'CUSTOM', label: 'Custom Range' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => {
                          setHistoryDatePreset(preset.id);
                          setHistoryPage(1);
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-all ${
                          historyDatePreset === preset.id
                            ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                            : 'bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] text-[#64748B] hover:border-[#E87916] hover:text-[#172033]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Status Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-[#64748B] dark:text-[#94A3B8] mr-1">
                      Status:
                    </span>
                    {(['ALL', 'SETTLED', 'DUE', 'CANCELLED'] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => {
                          setHistoryStatusFilter(st);
                          setHistoryPage(1);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-bold transition-all ${
                          historyStatusFilter === st
                            ? 'bg-gradient-to-r from-[#087A50] to-[#063D30] text-white'
                            : 'text-[#64748B] hover:text-[#172033] border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 2: Custom Date Inputs (when CUSTOM is active) */}
                {historyDatePreset === 'CUSTOM' && (
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#64748B] font-semibold">From Date:</span>
                      <input
                        type="date"
                        value={historyFromDate}
                        onChange={(e) => setHistoryFromDate(e.target.value)}
                        className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-1.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:border-[#E87916] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-[#64748B] font-semibold">To Date:</span>
                      <input
                        type="date"
                        value={historyToDate}
                        onChange={(e) => setHistoryToDate(e.target.value)}
                        className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-1.5 text-xs text-[#172033] dark:text-[#F8FAFC] focus:border-[#E87916] focus:outline-none"
                      />
                    </div>
                    <button
                      onClick={() => fetchHistoricalOrders()}
                      className="rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-3.5 py-1.5 text-xs font-bold text-white shadow-2xs"
                    >
                      Search Range
                    </button>
                  </div>
                )}

                {/* Row 3: Text Search & Payment Method Filter */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                  <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#E87916]" />
                    <input
                      type="text"
                      value={historySearchQuery}
                      onChange={(e) => setHistorySearchQuery(e.target.value)}
                      placeholder="Search settled bills by Order ID, Mobile, Table, Name..."
                      className="h-9 w-full rounded-full border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-10 pr-4 text-xs text-[#172033] dark:text-[#F8FAFC] placeholder-[#64748B] focus:border-[#E87916] focus:outline-none"
                    />
                    {historySearchQuery && (
                      <button
                        onClick={() => setHistorySearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#64748B]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 rounded-full border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-1 text-xs">
                    {['ALL', 'CASH', 'UPI', 'CARD', 'DUE'].map((mode) => (
                      <button
                        key={mode}
                        onClick={() => setHistoryPaymentFilter(mode)}
                        className={`rounded-full px-3 py-1 font-bold transition-colors ${
                          historyPaymentFilter === mode
                            ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                            : 'text-[#64748B] hover:text-[#172033]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* History Table */}
              {historyLoading ? (
                <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] overflow-hidden shadow-card">
                  <OrdersTableSkeleton rows={6} />
                </div>
              ) : filteredHistoryOrders.length === 0 ? (
                <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-16 text-center text-xs text-[#64748B] shadow-card">
                  No settled orders recorded yet today. When orders are settled at the counter or floor, they appear here.
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-card">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] dark:text-[#94A3B8]">
                        <tr>
                          <th className="py-3.5 px-4 font-bold">Order ID</th>
                          <th className="py-3.5 px-4 font-bold">Time</th>
                          <th className="py-3.5 px-4 font-bold">Table / Type</th>
                          <th className="py-3.5 px-4 font-bold">Customer</th>
                          <th className="py-3.5 px-4 font-bold">Items Count</th>
                          <th className="py-3.5 px-4 font-bold">Payment Mode</th>
                          <th className="py-3.5 px-4 font-bold">Total Bill</th>
                          <th className="py-3.5 px-4 font-bold">Status</th>
                          <th className="py-3.5 px-4 font-bold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8E5DF]/70 dark:divide-[#26323E]">
                        {filteredHistoryOrders.map((order) => (
                          <tr
                            key={order.id}
                            className="hover:bg-[#F8F7F4] dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <td className="py-3 px-4 font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                              #{order.id}
                            </td>
                            <td className="py-3 px-4 text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap tabular-nums">
                              {order.createdAt
                                ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                : '-'}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[#172033] dark:text-[#F8FAFC]">
                              {resolveKotTableName(order) || resolveOrderTypeLabel(order)}
                            </td>
                            <td className="py-3 px-4 text-[#64748B] dark:text-[#94A3B8] max-w-[220px]">
                              <div className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{order.customerName || 'Guest'}</div>
                              {order.mobileNumber &&
                                (canViewContact ? (
                                  (() => {
                                    const revealed = revealedPhones[order.id];
                                    const display = revealed || order.mobileNumber;
                                    const masked = !revealed && isMaskedPhone(order.mobileNumber);
                                    return (
                                      <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                                        {masked ? (
                                          <span className="text-[10.5px] font-semibold text-[#475569] dark:text-[#94A3B8] tabular-nums">
                                            {display}
                                          </span>
                                        ) : (
                                          <a
                                            href={`tel:${display}`}
                                            className="text-[10.5px] font-semibold text-[#087A50] dark:text-emerald-400 hover:underline tabular-nums"
                                          >
                                            {display}
                                          </a>
                                        )}
                                        {masked && (
                                          <button
                                            type="button"
                                            onClick={() => handleRevealPhone(order.id)}
                                            disabled={revealingPhoneId === order.id}
                                            className="inline-flex items-center gap-0.5 rounded border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-1.5 py-0.5 text-[10px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] transition-colors disabled:opacity-50"
                                          >
                                            {revealingPhoneId === order.id ? (
                                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                            ) : (
                                              <Eye className="h-2.5 w-2.5" />
                                            )}
                                            <span>Show</span>
                                          </button>
                                        )}
                                        {revealed && (
                                          <button
                                            type="button"
                                            onClick={() => handleHidePhone(order.id)}
                                            title="Hide mobile number"
                                            className="inline-flex items-center gap-0.5 rounded border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#11151B] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-white transition-colors"
                                          >
                                            <EyeOff className="h-2.5 w-2.5" />
                                            <span>Hide</span>
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <div className="text-[10.5px] tabular-nums">
                                    {maskPhoneNumber(order.mobileNumber)}
                                  </div>
                                ))}
                              {isDeliveryOrder(order) && (() => {
                                const delAddr = formatDeliveryAddress(order);
                                const mapUrl = buildMapsDirectionsUrl(order);
                                if (!delAddr && !mapUrl) return null;
                                return (
                                  <div className="mt-0.5 flex items-start gap-1 text-[10px] text-[#475569] dark:text-[#94A3B8]">
                                    <MapPin className="h-3 w-3 shrink-0 mt-0.5 text-[#E87916]" />
                                    <span className="line-clamp-2 break-words flex-1 min-w-0">
                                      {delAddr || 'Pinned location'}
                                    </span>
                                    {mapUrl && (
                                      <a
                                        href={mapUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-blue-600 dark:text-blue-400 font-bold hover:underline shrink-0"
                                        title="Open in Google Maps"
                                      >
                                        Map
                                      </a>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-4 text-[#64748B] dark:text-[#94A3B8]">
                              {Array.isArray(order.items) ? `${order.items.length} items` : '1 item'}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                  order.paymentMode === 'DUE'
                                    ? 'bg-[#FFEBD6] text-[#D97706] border border-[#FAD7B4]'
                                    : 'bg-[#F8F7F4] dark:bg-white/5 border border-[#E8E5DF] dark:border-white/10 text-[#172033] dark:text-[#F8FAFC]'
                                }`}
                              >
                                {order.paymentMode || 'CASH'}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-extrabold text-sm text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                              ₹{order.totalAmount}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                  isOrderSettled(order)
                                    ? 'bg-[#EBF9EE] text-[#087A50]'
                                    : order.status === 'CANCELLED'
                                    ? 'bg-[#FEF2F2] text-[#DC2626]'
                                    : 'bg-[#FFEBD6] text-[#E87916]'
                                }`}
                              >
                                {isOrderSettled(order)
                                  ? isDeliveryOrder(order)
                                    ? 'DELIVERED • SETTLED'
                                    : 'SETTLED'
                                  : order.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {/* Quick Delivery Dispatch / Complete Actions for unfulfilled Home Delivery orders */}
                                {(() => {
                                  if (!isDeliveryOrder(order) || order.status === 'CANCELLED' || isOrderSettled(order)) {
                                    return null;
                                  }
                                  const histNorm = normalizeOrderStatus(order.status);
                                  if (histNorm === OrderStatuses.Ready || histNorm === OrderStatuses.Served || histNorm === OrderStatuses.DeliveryFailed) {
                                    return (
                                      <button
                                        onClick={() => handleUpdateOrderStatus(order, OrderStatuses.OutForDelivery)}
                                        disabled={updatingStatusId === order.id}
                                        title="Dispatch order for delivery"
                                        className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors disabled:opacity-50"
                                      >
                                        Out for Delivery
                                      </button>
                                    );
                                  }
                                  if (histNorm === OrderStatuses.OutForDelivery) {
                                    return (
                                      <button
                                        onClick={() => handleUpdateOrderStatus(order, OrderStatuses.Delivered)}
                                        disabled={updatingStatusId === order.id}
                                        title="Mark Home Delivery as Delivered"
                                        className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                                      >
                                        Mark Delivered
                                      </button>
                                    );
                                  }
                                  return null;
                                })()}

                                {/* Settle Due Bill Button */}
                                {(order.paymentMode === 'DUE' ||
                                  String(order.paymentStatus || '').toUpperCase() === 'PENDING') &&
                                  order.status !== 'CANCELLED' && (
                                  <button
                                    onClick={() => setSettlingOrder(order)}
                                    title="Settle Outstanding DUE Bill"
                                    className="rounded-lg border border-[#FAD7B4] bg-[#FFF5EB] px-2 py-1 text-[10px] font-bold text-[#E87916] hover:bg-[#FFEBD6] transition-colors inline-flex items-center gap-1"
                                  >
                                    <CreditCard className="h-3 w-3" />
                                    <span>Settle Due</span>
                                  </button>
                                )}

                                {/* View Receipt */}
                                <button
                                  onClick={() => setReceiptModalOrder(order)}
                                  title="View Digital Receipt"
                                  className="rounded-lg border border-[#E8E5DF] dark:border-[#26323E] p-1.5 text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                                >
                                  <Receipt className="h-3.5 w-3.5" />
                                </button>

                                {/* Print Thermal Receipt (with Duplicate watermark) */}
                                <button
                                  onClick={() => handlePrintReceipt(order, true, false)}
                                  disabled={printingOrderId === order.id}
                                  title="Reprint Receipt (Duplicate Copy)"
                                  className="rounded-lg border border-[#E8E5DF] dark:border-[#26323E] p-1.5 text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] transition-colors disabled:opacity-50"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                </button>

                                {/* Thermal KOT Reprint */}
                                <button
                                  onClick={() => handlePrintKot(order)}
                                  disabled={printingOrderId === order.id}
                                  title="Reprint Kitchen KOT"
                                  className="rounded-lg border border-[#E8E5DF] dark:border-[#26323E] p-1.5 text-[#64748B] hover:border-[#E87916] transition-colors disabled:opacity-50"
                                >
                                  <ChefHat className="h-3.5 w-3.5 text-[#E87916]" />
                                </button>

                                {/* WhatsApp Share */}
                                {canViewContact && order.mobileNumber && (
                                  <button
                                    onClick={() => handleShareWhatsApp(order)}
                                    title="Send WhatsApp Bill"
                                    className="rounded-lg bg-[#EBF9EE] p-1.5 text-[#087A50] hover:bg-[#DCF4E3] transition-colors"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {/* Audit Timeline */}
                                <button
                                  onClick={() => handleViewTimeline(order)}
                                  title="Audit Timeline"
                                  className="rounded-lg border border-[#E8E5DF] dark:border-[#26323E] p-1.5 text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Pagination Controls */}
              {historyTotalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <p className="text-xs text-[#64748B]">
                    Showing Page <span className="font-bold text-[#172033] dark:text-[#F8FAFC]">{historyPage}</span> of{' '}
                    <span className="font-bold text-[#172033] dark:text-[#F8FAFC]">{historyTotalPages}</span> ({historyTotalCount} total orders)
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                      disabled={historyPage <= 1 || historyLoading}
                      className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-1.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] transition-colors disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                      disabled={historyPage >= historyTotalPages || historyLoading}
                      className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-1.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] transition-colors disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 1. ORDER DETAILS & TIMELINE MODAL */}
        {viewingOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-lg rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/20 text-[#E87916]">
                    <Receipt className="h-4 w-4" />
                  </div>
                  <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">
                    Order #{viewingOrder.id} Details
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setViewingOrder(null);
                    setOrderTimeline(null);
                  }}
                  className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Order Meta Info */}
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-4 text-xs space-y-2 mb-4">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Table / Order Type:</span>
                  <span className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                    {resolveKotTableName(viewingOrder) || resolveOrderTypeLabel(viewingOrder)}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-[#64748B]">Customer:</span>
                  <span className="font-bold text-[#172033] dark:text-[#F8FAFC] inline-flex items-center gap-1.5 flex-wrap justify-end">
                    <span>{viewingOrder.customerName || 'Walk-in'}</span>
                    {viewingOrder.mobileNumber ? (
                      canViewContact ? (
                        (() => {
                          const revealed = revealedPhones[viewingOrder.id];
                          const display = revealed || viewingOrder.mobileNumber;
                          const masked = !revealed && isMaskedPhone(viewingOrder.mobileNumber);
                          return (
                            <>
                              <span className="text-[#64748B] font-normal">•</span>
                              {masked ? (
                                <span className="tabular-nums">{display}</span>
                              ) : (
                                <a
                                  href={`tel:${display}`}
                                  className="tabular-nums text-[#087A50] dark:text-emerald-400 hover:underline"
                                >
                                  {display}
                                </a>
                              )}
                              {masked && (
                                <button
                                  type="button"
                                  onClick={() => handleRevealPhone(viewingOrder.id)}
                                  disabled={revealingPhoneId === viewingOrder.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-1.5 py-0.5 text-[10px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] transition-colors disabled:opacity-50"
                                >
                                  {revealingPhoneId === viewingOrder.id ? (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  ) : (
                                    <Eye className="h-2.5 w-2.5" />
                                  )}
                                  <span>Show</span>
                                </button>
                              )}
                              {revealed && (
                                <button
                                  type="button"
                                  onClick={() => handleHidePhone(viewingOrder.id)}
                                  title="Hide mobile number"
                                  className="inline-flex items-center gap-0.5 rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-white transition-colors"
                                >
                                  <EyeOff className="h-2.5 w-2.5" />
                                  <span>Hide</span>
                                </button>
                              )}
                            </>
                          );
                        })()
                      ) : (
                        <span className="tabular-nums text-[#64748B] font-normal">
                          ({maskPhoneNumber(viewingOrder.mobileNumber)})
                        </span>
                      )
                    ) : (
                      <span className="text-[#64748B] font-normal">(No phone)</span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Status:</span>
                  <span className="font-bold text-[#E87916] uppercase">
                    {viewingOrder.status}
                  </span>
                </div>
                {viewingOrder.paymentMode && (
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Payment Mode:</span>
                    <span className="font-bold text-[#087A50] dark:text-emerald-400 uppercase">
                      {viewingOrder.paymentMode}
                    </span>
                  </div>
                )}
              </div>

              {/* Delivery Details (Address, Mobile, Instructions, Distance, Maps Link, COD Badge, Rider Share) */}
              {isDeliveryOrder(viewingOrder) && (
                <DeliveryDetailsCard order={viewingOrder} variant="full" className="mb-4" />
              )}

              {/* Takeaway Customer Contact (Mobile, Call, WhatsApp, Copy) */}
              {isSelfPickupOrder(viewingOrder) && (
                <CustomerContactBar order={viewingOrder} variant="full" className="mb-4" />
              )}

              {/* Order Items Table */}
              <div className="mb-4">
                <h4 className="text-[11px] font-bold uppercase text-[#64748B] mb-2 tracking-wider">
                  Ordered Items
                </h4>
                <div className="divide-y divide-[#E8E5DF] dark:divide-[#26323E] rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] overflow-hidden bg-white dark:bg-[#161B22]">
                  {(Array.isArray(viewingOrder.items) ? viewingOrder.items : []).map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 text-xs">
                      <div>
                        <span className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                          {it.itemName}
                        </span>
                        <div className="text-[10px] text-[#64748B] tabular-nums">
                          ₹{it.unitPrice} × {it.quantity}
                        </div>
                      </div>
                      <span className="font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                        ₹{it.totalPrice || (it.quantity * it.unitPrice)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 space-y-1 text-xs tabular-nums">
                  {Number(viewingOrder.deliveryFee || 0) > 0 && (
                    <div className="flex justify-between text-[#64748B]">
                      <span>Delivery Fee:</span>
                      <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">
                        ₹{Number(viewingOrder.deliveryFee).toFixed(2)}
                      </span>
                    </div>
                  )}
                  {Number(viewingOrder.deliveryGstAmount || 0) > 0 && (
                    <div className="flex justify-between text-[#64748B]">
                      <span>Delivery GST:</span>
                      <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">
                        ₹{Number(viewingOrder.deliveryGstAmount).toFixed(2)}
                      </span>
                    </div>
                  )}
                  {Number(viewingOrder.platformFee || 0) > 0 && (
                    <div className="flex justify-between text-[#64748B]">
                      <span>Platform Fee:</span>
                      <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">
                        ₹{Number(viewingOrder.platformFee).toFixed(2)}
                      </span>
                    </div>
                  )}
                  <div className="text-right text-sm font-black text-[#E87916] pt-1">
                    Total: ₹{viewingOrder.totalAmount}
                  </div>
                </div>
              </div>

              {/* Event Timeline */}
              <div className="mb-5">
                <h4 className="text-[11px] font-bold uppercase text-[#64748B] mb-2 tracking-wider">
                  Audit Lifecycle Timeline
                </h4>
                {loadingTimeline ? (
                  <div className="py-4 text-center text-xs text-[#64748B] animate-pulse">
                    Loading lifecycle history...
                  </div>
                ) : orderTimeline && orderTimeline.length > 0 ? (
                  <div className="space-y-2 border-l-2 border-[#E87916]/40 pl-3 ml-2">
                    {orderTimeline.map((item, idx) => (
                      <div key={idx} className="relative text-xs">
                        <div className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                          {item.action}
                        </div>
                        {item.description && (
                          <div className="text-[#64748B] text-[11px]">{item.description}</div>
                        )}
                        {item.createdDateUtc && (
                          <div className="text-[10px] text-[#94A3B8] tabular-nums">
                            {new Date(item.createdDateUtc).toLocaleString('en-IN')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-[#64748B] italic">
                    Order created at {viewingOrder.createdAt ? new Date(viewingOrder.createdAt).toLocaleTimeString() : 'today'}.
                  </div>
                )}
              </div>

              {/* Quick Status Workflow Changer (matching F:\Menza) */}
              {!['SETTLED', 'COMPLETED', 'CANCELLED'].includes((viewingOrder.status || '').toUpperCase()) && (
                <div className="mb-4 rounded-2xl bg-[#F8F7F4] dark:bg-[#11151B] p-3.5 border border-[#E8E5DF] dark:border-[#26323E]">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                      Change Order / Kitchen Status:
                    </span>
                    {updatingStatusId === viewingOrder.id && (
                      <span className="text-[10px] text-[#E87916] font-bold animate-pulse">
                        Updating status...
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(() => {
                      const isDel = isDeliveryOrder(viewingOrder);
                      const typeUpper = String(viewingOrder.orderTypeName || '').toUpperCase();
                      const isPickup =
                        !isDel &&
                        (Number(viewingOrder.orderTypeId) === 2 ||
                          typeUpper.includes('PICKUP') ||
                          typeUpper.includes('TAKEAWAY'));
                      const steps = isDel
                        ? ['Confirmed', 'Preparing', 'Ready', 'OutForDelivery', 'DeliveryFailed', 'Delivered', 'Cancelled']
                        : isPickup
                        ? ['Confirmed', 'Preparing', 'Ready', 'PickedUp', 'Cancelled']
                        : ['Confirmed', 'Preparing', 'Ready', 'Served', 'Cancelled'];
                      return steps.map((st) => {
                        const isCurrent = (viewingOrder.status || '').toLowerCase() === st.toLowerCase();
                        const label =
                          st === 'OutForDelivery'
                            ? 'Out for Delivery'
                            : st === 'DeliveryFailed'
                            ? 'Delivery Failed'
                            : st === 'PickedUp'
                            ? 'Picked Up'
                            : st;
                        return (
                          <button
                            key={`workflow-btn-${st}`}
                            disabled={isCurrent || updatingStatusId === viewingOrder.id}
                            onClick={() => handleUpdateOrderStatus(viewingOrder, st)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                              isCurrent
                                ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                                : 'bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]'
                            } disabled:opacity-50`}
                          >
                            {isCurrent ? `✓ ${label}` : label}
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="space-y-2">
                {/* Prominent Confirm Button if Placed */}
                {(normalizeOrderStatus(viewingOrder.status) === OrderStatuses.Placed ||
                  normalizeOrderStatus(viewingOrder.status) === OrderStatuses.PendingPayment) && (
                  <button
                    onClick={() => handleConfirmOrder(viewingOrder)}
                    disabled={updatingStatusId === viewingOrder.id}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#087A50] to-[#063D30] hover:opacity-95 py-3 text-xs font-bold text-white shadow-md transition-opacity disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>
                      {updatingStatusId === viewingOrder.id ? 'Confirming...' : 'Confirm Order & Fire KOT'}
                    </span>
                  </button>
                )}

                {/* Print Operations Strip */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handlePrintKot(viewingOrder)}
                    disabled={printingOrderId === viewingOrder.id}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] py-2.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/40 transition-colors disabled:opacity-50"
                  >
                    <ChefHat className="h-3.5 w-3.5 text-[#E87916]" />
                    <span>Print Kitchen KOT</span>
                  </button>

                  <button
                    onClick={() =>
                      handlePrintReceipt(
                        viewingOrder,
                        isOrderSettled(viewingOrder),
                        !isOrderSettled(viewingOrder)
                      )
                    }
                    disabled={printingOrderId === viewingOrder.id}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] py-2.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/40 transition-colors disabled:opacity-50"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#087A50]" />
                    <span>
                      {isOrderSettled(viewingOrder) ? 'Reprint Bill' : 'Bill'}
                    </span>
                  </button>
                </div>

                {/* Settle Bill Button (if unsettled or DUE) */}
                {viewingOrder.status !== 'CANCELLED' &&
                  (!isOrderSettled(viewingOrder) || viewingOrder.paymentMode === 'DUE') && (
                    <button
                      onClick={() => {
                        const o = viewingOrder;
                        setViewingOrder(null);
                        setSettlingOrder(o);
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#087A50] to-[#063D30] hover:opacity-95 py-3 text-xs font-bold text-white shadow-md transition-opacity"
                    >
                      <Receipt className="h-4 w-4" />
                      <span>
                        {viewingOrder.paymentMode === 'DUE'
                          ? `Settle Due Payment (₹${viewingOrder.totalAmount})`
                          : `Settle Bill (₹${viewingOrder.totalAmount})`}
                      </span>
                    </button>
                  )}

                {/* Void / Cancel Button (if active) */}
                {!isOrderSettled(viewingOrder) && viewingOrder.status !== 'CANCELLED' && (
                  <button
                    onClick={() => handleCancelOrder(viewingOrder)}
                    disabled={cancellingOrderId === viewingOrder.id}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#FECACA] dark:border-red-900/40 bg-[#FEF2F2] dark:bg-red-950/30 py-2.5 text-xs font-bold text-[#DC2626] hover:bg-red-100 dark:hover:bg-red-950/50 transition-colors disabled:opacity-50"
                  >
                    <Ban className="h-4 w-4" />
                    <span>Void / Cancel Order & Release Table</span>
                  </button>
                )}

                {/* Issue Refund / Refund History Button (Paid, Partially Refunded, or Refunded orders) */}
                {['PAID', 'SUCCESS', 'PARTIALLY_REFUNDED', 'PARTIALLYREFUNDED', 'REFUNDED'].includes(
                  String(viewingOrder.paymentStatus || '').toUpperCase()
                ) && (
                  <button
                    onClick={() => {
                      const o = viewingOrder;
                      setViewingOrder(null);
                      setRefundModalOrder(o);
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-300 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 py-2.5 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>
                      {String(viewingOrder.paymentStatus || '').toUpperCase() === 'REFUNDED'
                        ? 'View Refund History'
                        : 'Issue Refund / History'}
                    </span>
                  </button>
                )}

                <button
                  onClick={() => setViewingOrder(null)}
                  className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] py-2.5 text-xs font-semibold text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2. DIGITAL RECEIPT PREVIEW MODAL */}
        {receiptModalOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 sm:p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-xl bg-[#E87916]/10 flex items-center justify-center text-[#E87916]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC] leading-tight">
                      Tax Invoice / Bill Preview
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Order #{receiptModalOrder.id}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setReceiptModalOrder(null)}
                  className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Printable Premium Tax Invoice Card */}
              {(() => {
                const previewReceipt = buildOrderReceiptData(receiptModalOrder, {
                  restaurantConfig,
                  activeRestaurant,
                  customFooter,
                });
                const previewCgst = Number(previewReceipt.cgstAmount || 0);
                const previewSgst = Number(previewReceipt.sgstAmount || 0);
                const previewTotalGst = previewCgst + previewSgst;
                const isPlatformBilled = isPlatformBilledOrderType({
                  orderType: previewReceipt.orderType,
                  orderTypeId: previewReceipt.orderTypeId,
                  isEcoSection95: previewReceipt.isEcoSection95,
                  billedByPlatform: previewReceipt.billedByPlatform,
                });
                const hasGstSummary = Boolean(
                  (previewReceipt.gstNumber && previewReceipt.gstNumber.trim().length > 0) ||
                    isPlatformBilled ||
                    previewTotalGst > 0
                );
                return (
              <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#26323E] bg-[#FAFAFA] dark:bg-[#11151B] p-4 text-xs mb-4 space-y-3 max-h-[62vh] overflow-y-auto tabular-nums">
                {/* Store Header */}
                <div className="text-center pb-3 border-b border-[#E2E8F0] dark:border-[#26323E]">
                  {previewReceipt.logoUrl && (
                    <div className="flex justify-center pb-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewReceipt.logoUrl}
                        alt="Store Logo"
                        className="max-h-16 max-w-[120px] object-contain mx-auto rounded-lg"
                      />
                    </div>
                  )}
                  <div className="inline-flex items-center gap-1 rounded-full border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#161B22] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1E293B] dark:text-[#E2E8F0] mb-1.5">
                    <ShieldCheck className="h-3 w-3 text-[#E87916]" />
                    {isPlatformBilled ? 'Tax Invoice • ECO Sec 9(5)' : hasGstSummary ? 'GST Tax Invoice' : 'Retail Bill / Cash Receipt'}
                  </div>
                  <h4 className="font-extrabold text-sm uppercase tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                    {previewReceipt.restaurantName}
                  </h4>
                  {(previewReceipt.address || previewReceipt.city || previewReceipt.state) && (
                    <p className="text-[10.5px] text-[#64748B] mt-0.5">
                      {[previewReceipt.address, previewReceipt.city, previewReceipt.state].filter(Boolean).join(', ')}
                    </p>
                  )}
                  <p className="text-[10.5px] text-[#64748B]">Phone: {previewReceipt.contactPhone || '-'}</p>
                  <p className="text-[10.5px] font-semibold text-[#1E293B] dark:text-[#E2E8F0] mt-0.5">
                    {previewReceipt.gstNumber
                      ? `Restaurant GSTIN: ${previewReceipt.gstNumber}`
                      : isPlatformBilled
                      ? 'Restaurant GSTIN: Unregistered (Sec 9(5) Supply)'
                      : ''}
                  </p>
                  {previewReceipt.fssaiNumber && (
                    <p className="text-[10.5px] font-semibold text-[#1E293B] dark:text-[#E2E8F0]">
                      FSSAI Lic No.: {previewReceipt.fssaiNumber}
                    </p>
                  )}
                </div>

                {/* Billed By Card */}
                <div className="rounded-xl border border-[#E2E8F0] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    <Building2 className="h-3 w-3 text-[#E87916]" />
                    <span>{isPlatformBilled ? 'Billed & Collected By (ECO u/s 9(5))' : 'Billed By'}</span>
                  </div>
                  {isPlatformBilled ? (
                    <>
                      <div className="text-[11px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {previewReceipt.platformLegalName || PLATFORM_BILLING_INFO.legalName}{' '}
                        <span className="font-normal text-[#64748B]">({PLATFORM_BILLING_INFO.tradeName})</span>
                      </div>
                      <div className="text-[10.5px] text-[#334155] dark:text-[#CBD5E1]">
                        Platform GSTIN:{' '}
                        <strong className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          {previewReceipt.platformGstin || PLATFORM_BILLING_INFO.gstin}
                        </strong>
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        Place of Supply: {previewReceipt.platformStateName || PLATFORM_BILLING_INFO.stateName} ({previewReceipt.platformStateCode || PLATFORM_BILLING_INFO.stateCode})
                      </div>
                      {(previewReceipt.foodInvoiceNumber || previewReceipt.platformInvoiceNumber) && (
                        <div className="pt-1 mt-1 border-t border-dashed border-[#E2E8F0] dark:border-[#26323E] flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[#475569] dark:text-[#94A3B8]">
                          {previewReceipt.foodInvoiceNumber && (
                            <span>Food Inv: <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{previewReceipt.foodInvoiceNumber}</strong></span>
                          )}
                          {previewReceipt.platformInvoiceNumber && (
                            <span>Platform Inv: <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{previewReceipt.platformInvoiceNumber}</strong></span>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="text-[11px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {previewReceipt.restaurantName}
                      </div>
                      {previewReceipt.gstNumber && (
                        <div className="text-[10.5px] text-[#334155] dark:text-[#CBD5E1]">
                          GSTIN: <strong>{previewReceipt.gstNumber}</strong>
                        </div>
                      )}
                      {previewReceipt.foodInvoiceNumber && (
                        <div className="text-[10px] text-[#64748B]">
                          Invoice No: <strong>{previewReceipt.foodInvoiceNumber}</strong>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Order & Customer Details Card */}
                <div className="rounded-xl border border-[#E2E8F0] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[11px] text-[#0F172A] dark:text-[#F8FAFC]">
                      Bill #{previewReceipt.pickupToken || previewReceipt.orderNumber || receiptModalOrder.id}
                    </span>
                    <span className="rounded-md bg-[#0F172A] dark:bg-[#E87916] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                      {previewReceipt.tableName || previewReceipt.orderType}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px] text-[#64748B]">
                    <span>Date: {receiptModalOrder.createdAt ? new Date(receiptModalOrder.createdAt).toLocaleDateString('en-IN') : '-'}</span>
                    <span>Time: {receiptModalOrder.createdAt ? new Date(receiptModalOrder.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '-'}</span>
                  </div>
                  <div className="pt-1.5 border-t border-dashed border-[#E2E8F0] dark:border-[#26323E] space-y-0.5 text-[10.5px]">
                    <div className="text-[#0F172A] dark:text-[#F8FAFC]">
                      Customer: <strong>{previewReceipt.customerName}</strong>
                      {previewReceipt.customerPhone ? ` · ${previewReceipt.customerPhone}` : ''}
                    </div>
                    {previewReceipt.deliveryAddress && (
                      <div className="flex items-start gap-1 text-[#475569] dark:text-[#94A3B8] break-words">
                        <MapPin className="h-3 w-3 shrink-0 mt-0.5 text-[#E87916]" />
                        <span>{previewReceipt.deliveryAddress}</span>
                      </div>
                    )}
                    {previewReceipt.deliveryInstructions && (
                      <div className="text-[10px] italic text-[#64748B]">
                        Note: {previewReceipt.deliveryInstructions}
                      </div>
                    )}
                  </div>
                </div>

                {/* Items List */}
                <div className="rounded-xl border border-[#E2E8F0] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-2.5 space-y-2 text-[#0F172A] dark:text-[#F8FAFC]">
                  <div className="flex justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] pb-1 border-b border-[#E2E8F0] dark:border-[#26323E]">
                    <span>Item Details</span>
                    <span>Amount</span>
                  </div>
                  {previewReceipt.items.map((it, idx) => (
                    <div key={idx} className="space-y-0.5 pb-1.5 border-b last:border-b-0 last:pb-0 border-dashed border-[#E2E8F0] dark:border-[#26323E]">
                      <div className="flex justify-between items-start gap-2 text-[11px]">
                        <span className="break-words flex-1 min-w-0 font-semibold">
                          {it.quantity} × {it.itemName}
                        </span>
                        <span className="shrink-0 font-bold">
                          ₹{Number(it.totalPrice ?? (it.quantity * it.unitPrice)).toFixed(2)}
                        </span>
                      </div>
                      {(Number(it.gstAmount || 0) > 0 || Number(it.gstRate || 0) > 0) && (
                        <div className="text-[9.5px] text-[#64748B]">
                          ₹{Number(it.unitPrice || 0).toFixed(2)} ea
                          {it.hsnCode ? ` · SAC ${it.hsnCode}` : ''}
                          {' · '}GST {Number(it.gstRate || 0).toFixed(1)}% (C {Number(it.cgstRate || 0)}% ₹{Number(it.cgstAmount || 0).toFixed(2)} + S {Number(it.sgstRate || 0)}% ₹{Number(it.sgstAmount || 0).toFixed(2)})
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Tax & Totals Breakdown */}
                <div className="rounded-xl border border-[#E2E8F0] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-2.5 space-y-1 text-[11px] text-[#0F172A] dark:text-[#F8FAFC]">
                  <div className="flex justify-between text-[#475569] dark:text-[#94A3B8]">
                    <span>Items Subtotal</span>
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">₹{Number(previewReceipt.subtotal || 0).toFixed(2)}</span>
                  </div>
                  {Number(previewReceipt.discountAmount || 0) > 0 && (
                    <div className="flex justify-between text-[#087A50] dark:text-emerald-400">
                      <span>Discount</span>
                      <span className="font-semibold">-₹{Number(previewReceipt.discountAmount || 0).toFixed(2)}</span>
                    </div>
                  )}
                  {hasGstSummary && (
                    <>
                      <div className="flex justify-between text-[10.5px] text-[#64748B]">
                        <span>Food CGST ({previewReceipt.cgstPercentage ?? 0}%)</span>
                        <span>₹{previewCgst.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-[10.5px] text-[#64748B]">
                        <span>Food SGST ({previewReceipt.sgstPercentage ?? 0}%)</span>
                        <span>₹{previewSgst.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-[10.5px] font-bold">
                        <span>Total Food GST</span>
                        <span>₹{previewTotalGst.toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  {Number(previewReceipt.deliveryFee || 0) > 0 && (
                    <div className="flex justify-between text-[10.5px] text-[#64748B]">
                      <span>Delivery Charge</span>
                      <span>₹{Number(previewReceipt.deliveryFee).toFixed(2)}</span>
                    </div>
                  )}
                  {hasGstSummary && Number(previewReceipt.deliveryGstAmount || 0) > 0 && (
                    <>
                      <div className="flex justify-between text-[10.5px] text-[#64748B]">
                        <span>Delivery CGST (9%)</span>
                        <span>₹{(Number(previewReceipt.deliveryGstAmount) / 2).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-[10.5px] text-[#64748B]">
                        <span>Delivery SGST (9%)</span>
                        <span>₹{(Number(previewReceipt.deliveryGstAmount) - Number(previewReceipt.deliveryGstAmount) / 2).toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  {Number(previewReceipt.platformFee || 0) > 0 && (
                    <div className="flex justify-between text-[10.5px] text-[#64748B]">
                      <span>Platform Fee</span>
                      <span>₹{Number(previewReceipt.platformFee).toFixed(2)}</span>
                    </div>
                  )}
                  {Number(previewReceipt.platformFeeGstAmount || 0) > 0 && (
                    <div className="flex justify-between text-[10.5px] text-[#64748B]">
                      <span>Platform Fee GST (18%)</span>
                      <span>₹{Number(previewReceipt.platformFeeGstAmount).toFixed(2)}</span>
                    </div>
                  )}
                  {(() => {
                    const rawPreview = Number(
                      Math.max(
                        0,
                        Number(previewReceipt.subtotal || 0) -
                          Number(previewReceipt.discountAmount || 0) +
                          (hasGstSummary ? previewTotalGst : 0) +
                          Number(previewReceipt.deliveryFee || 0) +
                          (hasGstSummary ? Number(previewReceipt.deliveryGstAmount || 0) : 0) +
                          Number(previewReceipt.platformFee || 0) +
                          Number(previewReceipt.platformFeeGstAmount || 0)
                      ).toFixed(2)
                    );
                    const finalPreview = Number(previewReceipt.grandTotal || Math.floor(rawPreview + 0.5 + 1e-9));
                    const previewRoundOff = Number((finalPreview - rawPreview).toFixed(2));
                    if (previewRoundOff === 0) return null;
                    return (
                      <div className="flex justify-between text-[10.5px] text-[#64748B]">
                        <span>Round Off (+/-)</span>
                        <span>{previewRoundOff > 0 ? `+₹${previewRoundOff.toFixed(2)}` : `-₹${Math.abs(previewRoundOff).toFixed(2)}`}</span>
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between rounded-xl bg-[#0F172A] dark:bg-black/60 px-3 py-2 text-white font-extrabold text-sm mt-2">
                    <span>GRAND TOTAL</span>
                    <span>₹{Number(previewReceipt.grandTotal || 0).toFixed(2)}</span>
                  </div>

                  <div className="flex justify-between items-center text-[10px] text-[#64748B] pt-1">
                    <span>Payment Mode</span>
                    <span className="uppercase font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {receiptModalOrder.paymentMode || 'CASH'}
                      {receiptModalOrder.paymentStatus ? ` (${receiptModalOrder.paymentStatus})` : ''}
                    </span>
                  </div>
                </div>

                <div className="text-center pt-1 text-[10px] text-[#64748B] space-y-0.5">
                  <div className="italic">{customFooter || 'Thank you for your visit!'}</div>
                  {isPlatformBilled && (
                    <div className="text-[9px]">
                      Tax payable on restaurant service by E-Commerce Operator u/s 9(5) of CGST Act.
                    </div>
                  )}
                </div>
              </div>
                );
              })()}

              {/* Actions */}
              <div className="space-y-2">
                <button
                  onClick={() => handlePrintReceipt(receiptModalOrder)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] py-3 text-xs font-bold text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 transition-opacity"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print Receipt</span>
                </button>
                {receiptModalOrder.mobileNumber && (
                  <button
                    onClick={() => handleShareWhatsApp(receiptModalOrder)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#CBEAD4] dark:border-emerald-800/40 bg-[#EDF9F0] dark:bg-emerald-950/30 py-2.5 text-xs font-bold text-[#087A50] dark:text-emerald-400 hover:opacity-90 transition-opacity"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Share on WhatsApp</span>
                  </button>
                )}
                <button
                  onClick={() => setReceiptModalOrder(null)}
                  className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] py-2.5 text-xs font-semibold text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. ORDER SETTLE MODAL */}
        {settlingOrder && (
          <OrderSettleModal
            isOpen={Boolean(settlingOrder)}
            onClose={() => setSettlingOrder(null)}
            order={settlingOrder}
            onSettled={async () => {
              await loadOrders();
              setSettlingOrder(null);
            }}
          />
        )}

        {/* 4. WHATSAPP SHARE MODAL */}
        {whatsAppModalOrder && (
          <WhatsAppShareModal
            isOpen={Boolean(whatsAppModalOrder)}
            onClose={() => setWhatsAppModalOrder(null)}
            order={whatsAppModalOrder}
          />
        )}

        {/* 5. HANDOVER OTP VERIFICATION MODAL */}
        <HandoverOtpModal
          isOpen={Boolean(otpPrompt)}
          order={otpPrompt?.order ?? null}
          targetStatus={otpPrompt?.targetStatus ?? ''}
          isSubmitting={Boolean(otpPrompt?.isSubmitting)}
          errorMessage={otpPrompt?.errorMessage}
          onClose={() => setOtpPrompt(null)}
          onConfirm={handleConfirmHandoverOtp}
        />

        {/* 6. ORDER REFUND MODAL (Full / Partial + History) */}
        <OrderRefundModal
          isOpen={Boolean(refundModalOrder)}
          order={refundModalOrder}
          onClose={() => setRefundModalOrder(null)}
          onRefundSuccess={() => {
            void loadOrders();
          }}
        />
      </AppShell>
    </AuthGuard>
  );
}
