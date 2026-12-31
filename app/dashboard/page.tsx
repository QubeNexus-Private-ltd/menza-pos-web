'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ShoppingBag,
  Monitor,
  ConciergeBell,
  Store,
  Sparkles,
  ArrowRight,
  RefreshCw,
  ReceiptIndianRupee as Receipt,
  Search,
  Eye,
  X,
  QrCode,
  Crown,
  Building2,
  Globe,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { TermsConsentCard } from '@/components/common/TermsConsentCard';
import { StorefrontQrModal } from '@/components/tables/StorefrontQrModal';
import dynamic from 'next/dynamic';

const OrderSettleModal = dynamic(
  () => import('@/components/orders/OrderSettleModal').then((mod) => mod.OrderSettleModal),
  { ssr: false }
);
import { OrderStatusPipeline } from '@/components/dashboard/OrderStatusPipeline';
import { DashboardOrderDetailDrawer } from '@/components/dashboard/DashboardOrderDetailDrawer';
import { DashboardMetricsSkeleton, OrdersTableSkeleton } from '@/components/common/Skeleton';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { useNotificationStore } from '@shared/presentation/state/useNotificationStore';
import { OrderRemoteDataSource } from '@shared/data/datasources/OrderRemoteDataSource';
import { SuperAdminRemoteDataSource } from '@shared/data/datasources/SuperAdminRemoteDataSource';
import { SuperAdminRepositoryImpl } from '@shared/data/repositories/SuperAdminRepositoryImpl';
import { RestaurantConfigRemoteDataSource } from '@shared/data/datasources/RestaurantConfigRemoteDataSource';
import { TableRemoteDataSource } from '@shared/data/datasources/TableRemoteDataSource';
import { ReportRemoteDataSource } from '@shared/data/datasources/ReportRemoteDataSource';
import { RestaurantTodayRevenue, OrderMaster } from '@shared/domain/models/Order';
import { StoreOperatingStatus } from '@shared/domain/models/RestaurantConfig';
import { ExecutiveDashboard, DatewiseSalesSummary } from '@shared/domain/models/Report';
import { WebInventoryService } from '@/services/inventoryService';
import { walletRepository } from '@/services/walletService';
import { WalletEvents } from '@shared/core/utils/walletEvents';
import { useSubscriptionStore } from '@/stores/useSubscriptionStore';
import { isCashierOnly } from '@shared/core/auth/rolePermissions';
import {
  SalesTrendAreaChartWeb,
  SalesTrendPeriod,
} from '@/components/analytics/SalesTrendAreaChartWeb';
import {
  TopStatusAndPulseStrip,
  ExecutiveRevenueHeroCard,
  KpiFiveCardRow,
} from '@/components/dashboard/ExecutiveDashboardWidgets';

const WalletRechargeModal = dynamic(
  () => import('@/components/common/WalletRechargeModal').then((mod) => mod.WalletRechargeModal),
  { ssr: false }
);
import { HandoverOtpModal } from '@/components/orders/HandoverOtpModal';
import {
  PipelineStageKey,
  DashboardPipelineStages,
  normalizeOrderStatus,
  OrderStatuses,
  getOrderStatusBadge,
  getNextRecommendedStatus,
  isOrderSettled,
  shouldPromptHandoverOtp,
} from '@/lib/utils/orderStatusEngine';
import { extractUserRoles } from '@shared/core/auth/rolePermissions';
import {
  isDeliveryOrder,
  isSelfPickupOrder,
  formatDeliveryAddress,
  buildMapsDirectionsUrl,
  resolveOrderTypeLabel,
  resolveKotTableName,
} from '@shared/domain/utils/deliveryHelpers';
import { DeliveryDetailsCard } from '@/components/orders/DeliveryDetailsCard';
import { CustomerContactBar } from '@/components/orders/CustomerContactBar';
import { canViewCustomerContact, maskPhoneNumber } from '@/lib/utils/customerContact';
import { isSalesPersonUser } from '@/lib/auth/permissions';
import { SubscriptionRemoteDataSource } from '@shared/data/datasources/SubscriptionRemoteDataSource';
import { RestaurantDetail } from '@shared/domain/models/Restaurant';
import {
  startPosSignalRConnection,
  onPosOrderCreated,
  onPosOrderStatusChanged,
  onPosOrderSettled,
  onKitchenStatusChanged,
  onSignalRReconnected,
} from '@/lib/signalr/signalrService';

export default function DashboardPage() {
  const router = useRouter();
  const { user, activeRestaurant, restaurants } = useAuthStore();
  const { unreadCount } = useNotificationStore();

  const extractedRoles = extractUserRoles(user, activeRestaurant);
  const isSuperAdmin =
    extractedRoles.some((r) => r.includes('superadmin') || r.includes('super_admin')) ||
    user?.roles?.some((r) =>
      typeof r === 'string' &&
      ['SUPERADMIN', 'SUPER_ADMIN', 'SUPERADMINONLY'].includes(r.toUpperCase().replace(/[^A-Z]/g, ''))
    ) ||
    (typeof user?.roles?.[0] === 'string' && user.roles[0].toLowerCase().includes('superadmin'));

  const isSalesPerson =
    isSalesPersonUser(user?.roles) ||
    extractedRoles.some((r) => r.includes('sales') || r.includes('partner'));

  useEffect(() => {
    if (isSalesPerson) {
      router.replace('/sales/earnings');
    }
  }, [isSalesPerson, router]);

  if (isSalesPerson) {
    return null;
  }
  const roleName = isSuperAdmin ? 'SuperAdmin' : (typeof user?.roles?.[0] === 'string' ? user.roles[0] : extractedRoles[0] || 'Owner');

  const orderRemoteDataSource = useMemo(() => new OrderRemoteDataSource(), []);
  const configRemoteDataSource = useMemo(() => new RestaurantConfigRemoteDataSource(), []);
  const tableRemoteDataSource = useMemo(() => new TableRemoteDataSource(), []);
  const reportRemoteDataSource = useMemo(() => new ReportRemoteDataSource(), []);
  const superAdminRepo = useMemo(() => new SuperAdminRepositoryImpl(new SuperAdminRemoteDataSource()), []);
  const subscriptionDs = useMemo(() => new SubscriptionRemoteDataSource(), []);

  const {
    subscription,
    hasLoaded: subHasLoaded,
    isExpired: isSubExpired,
    isNoSubscription,
    isZeroCommission,
    isFeatureAllowed,
    openRenewalModal,
  } = useSubscriptionStore();

  const isCashier = isCashierOnly(user, activeRestaurant);
  const canViewContact = canViewCustomerContact(user, activeRestaurant);
  const isInventoryAllowed = isSuperAdmin || isFeatureAllowed('inventory');

  const hasActiveSub =
    isSuperAdmin ||
    !subHasLoaded ||
    (!isNoSubscription &&
      Boolean(subscription) &&
      !isSubExpired &&
      subscription?.lifecycleState !== 'NONE' &&
      (subscription?.daysRemaining ?? 0) > 0);

  const [loading, setLoading] = useState(true);
  const [revenueData, setRevenueData] = useState<RestaurantTodayRevenue | null>(null);
  const [executiveData, setExecutiveData] = useState<ExecutiveDashboard | null>(null);
  const [salesTrendPeriod, setSalesTrendPeriod] = useState<SalesTrendPeriod>('7days');
  const [salesTrendSummary, setSalesTrendSummary] = useState<DatewiseSalesSummary | null>(null);
  const [loadingSalesTrend, setLoadingSalesTrend] = useState(false);
  const [lowStockItems, setLowStockItems] = useState<string[]>([]);
  const [wasteTodayAmount, setWasteTodayAmount] = useState<number>(0);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [recentOrders, setRecentOrders] = useState<OrderMaster[]>([]);
  const [operatingStatus, setOperatingStatus] = useState<StoreOperatingStatus | null>(null);
  const [tableCount, setTableCount] = useState({ total: 0, occupied: 0 });
  const [superAdminMetrics, setSuperAdminMetrics] = useState({ totalStores: 0, mrrAmount: 0 });
  const [recentStores, setRecentStores] = useState<RestaurantDetail[]>([]);

  const isTableOrderingActive =
    isSuperAdmin ||
    (isFeatureAllowed('tableConfiguration') &&
      subscription?.allowTableOrdering !== false &&
      operatingStatus?.businessProfile !== 'QSR_CAFE');

  // Pipeline Filter & Order Selection State
  const [activePipelineStage, setActivePipelineStage] = useState<PipelineStageKey>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<OrderMaster | null>(null);
  const [settlingOrder, setSettlingOrder] = useState<OrderMaster | null>(null);
  const [otpPrompt, setOtpPrompt] = useState<{
    order: OrderMaster;
    targetStatus: string;
    errorMessage?: string | null;
    isSubmitting?: boolean;
  } | null>(null);
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [storeQrOpen, setStoreQrOpen] = useState(false);

  const currentRestId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);

  // Clean slate and show skeleton immediately upon restaurant switch
  useEffect(() => {
    setRevenueData(null);
    setExecutiveData(null);
    setSalesTrendSummary(null);
    setLowStockItems([]);
    setWasteTodayAmount(0);
    setWalletBalance(null);
    setRecentOrders([]);
    setOperatingStatus(null);
    setTableCount({ total: 0, occupied: 0 });
    setSelectedOrder(null);
    setSettlingOrder(null);
    setLoading(true);
  }, [currentRestId]);

  const loadSalesTrend = useCallback(
    async (restId: number, period: SalesTrendPeriod, silent = false) => {
      if (!restId || isSuperAdmin) return;
      try {
        if (!silent) setLoadingSalesTrend(true);
        const now = new Date();
        const toDate = now.toISOString().split('T')[0];
        let fromDate = toDate;
        if (period === '7days') {
          fromDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        } else if (period === '30days') {
          fromDate = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        } else {
          fromDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
        }
        const summary = await reportRemoteDataSource.getDatewiseSalesSummary(restId, fromDate, toDate);
        if (summary) {
          setSalesTrendSummary(summary);
        }
      } catch {
        // non-blocking
      } finally {
        if (!silent) setLoadingSalesTrend(false);
      }
    },
    [isSuperAdmin, reportRemoteDataSource]
  );

  const loadInventoryPulse = useCallback(
    async (restId: number, allowed: boolean) => {
      if (!restId || isSuperAdmin || !allowed) {
        setLowStockItems([]);
        setWasteTodayAmount(0);
        return;
      }
      try {
        const [ingRes, wasteRes] = await Promise.allSettled([
          WebInventoryService.getPagedIngredients(restId, { page: 1, pageSize: 50 }),
          WebInventoryService.getPagedWasteLogs(restId, { page: 1, pageSize: 50 }),
        ]);

        if (ingRes.status === 'fulfilled' && ingRes.value?.items) {
          const lowNames = ingRes.value.items
            .filter((i) => i.isLowStock || Number(i.currentStock) <= Number(i.minimumReorderLevel))
            .map((i) => i.ingredientName)
            .filter(Boolean);
          setLowStockItems(lowNames);
        }

        if (wasteRes.status === 'fulfilled' && wasteRes.value?.items) {
          const todayStr = new Date().toISOString().split('T')[0];
          const todaysWaste = wasteRes.value.items
            .filter((w) => (w.loggedAtUtc || '').startsWith(todayStr))
            .reduce((sum, w) => sum + Number(w.totalEstimatedLoss || 0), 0);
          setWasteTodayAmount(Math.round(todaysWaste));
        }
      } catch {
        // non-blocking
      }
    },
    [isSuperAdmin]
  );

  const loadWallet = useCallback(
    async (restId: number) => {
      if (!restId || isSuperAdmin) return;
      try {
        const wal = await walletRepository.getWallet(restId);
        if (wal) {
          setWalletBalance(Number(wal.balance ?? 0));
        }
      } catch {
        // non-blocking
      }
    },
    [isSuperAdmin]
  );


  const loadDashboardData = useCallback(async () => {
    if (isSuperAdmin) {
      try {
        setLoading(true);
        const [storesRes, subList, planList] = await Promise.allSettled([
          superAdminRepo.getAllRestaurants(undefined, undefined, undefined, undefined, 1, 100),
          subscriptionDs.getAllRestaurantSubscriptions(),
          subscriptionDs.getPlans(),
        ]);

        let totalStores = 0;
        let storeItems: RestaurantDetail[] = [];
        if (storesRes.status === 'fulfilled' && storesRes.value) {
          totalStores = storesRes.value.totalCount || storesRes.value.items?.length || 0;
          storeItems = storesRes.value.items || [];
          setRecentStores(storeItems.slice(0, 5));
        }

        let totalMrr = 0;
        if (subList.status === 'fulfilled' && Array.isArray(subList.value) && subList.value.length > 0) {
          subList.value.forEach((sub: any) => {
            const status = (sub.status || sub.Status || '').toUpperCase();
            if (status === 'ACTIVE' || status === 'SUCCESS' || status === 'PAID') {
              const price = Number(sub.finalPrice ?? sub.FinalPrice ?? sub.price ?? sub.Price ?? 0);
              const duration = Number(sub.durationInDays ?? sub.DurationInDays ?? 30);
              const cycle = (sub.billingCycle || sub.BillingCycle || '').toUpperCase();

              if (cycle === 'ANNUALLY' || duration >= 300) {
                totalMrr += price / 12;
              } else if (cycle === 'HALFYEARLY' || duration >= 150) {
                totalMrr += price / 6;
              } else if (cycle === 'QUARTERLY' || duration >= 75) {
                totalMrr += price / 3;
              } else {
                totalMrr += price;
              }
            }
          });
        }

        if (totalMrr === 0 && totalStores > 0 && planList.status === 'fulfilled' && Array.isArray(planList.value) && planList.value.length > 0) {
          const activePlans = planList.value.filter((p) => p.isActive);
          if (activePlans.length > 0) {
            const avgPlanPrice =
              activePlans.reduce(
                (sum, p) =>
                  sum +
                  (p.finalPrice || p.price || 0) /
                    (p.durationInDays === 365 ? 12 : p.durationInDays === 180 ? 6 : p.durationInDays === 90 ? 3 : 1),
                0
              ) / activePlans.length;
            totalMrr = Math.round(avgPlanPrice * totalStores);
          }
        }

        setSuperAdminMetrics({
          totalStores,
          mrrAmount: Math.round(totalMrr),
        });
      } catch (err) {
        console.warn('SuperAdmin fetch failed', err);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!currentRestId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const [rev, orders, op, tables, exec] = await Promise.allSettled([
        orderRemoteDataSource.getTodayRevenue(currentRestId),
        orderRemoteDataSource.getTodayOrders(currentRestId, 'ALL', 1, 100),
        configRemoteDataSource.getOperatingStatus(currentRestId),
        tableRemoteDataSource.getTables(currentRestId),
        reportRemoteDataSource.getExecutiveDashboard(currentRestId),
      ]);

      if (rev.status === 'fulfilled' && rev.value) {
        setRevenueData(rev.value);
      }
      if (orders.status === 'fulfilled' && orders.value?.items) {
        setRecentOrders(orders.value.items);
      }
      if (op.status === 'fulfilled' && op.value) {
        setOperatingStatus(op.value);
      }
      if (tables.status === 'fulfilled' && Array.isArray(tables.value)) {
        const total = tables.value.length;
        const occupied = tables.value.filter((t) => t.status?.toUpperCase() === 'OCCUPIED' || Boolean(t.activeOrderId)).length;
        setTableCount({ total, occupied });
      }
      if (exec.status === 'fulfilled' && exec.value) {
        setExecutiveData(exec.value);
      }

      loadSalesTrend(currentRestId, salesTrendPeriod, true);
      loadInventoryPulse(currentRestId, isInventoryAllowed);
      loadWallet(currentRestId);
    } catch (err) {
      console.warn('Dashboard telemetry error', err);
    } finally {
      setLoading(false);
    }
  }, [
    currentRestId,
    isSuperAdmin,
    orderRemoteDataSource,
    configRemoteDataSource,
    tableRemoteDataSource,
    reportRemoteDataSource,
    superAdminRepo,
    subscriptionDs,
    salesTrendPeriod,
    isInventoryAllowed,
    loadSalesTrend,
    loadInventoryPulse,
    loadWallet,
  ]);

  useEffect(() => {
    if (currentRestId && !isSuperAdmin) {
      loadSalesTrend(currentRestId, salesTrendPeriod);
    }
  }, [salesTrendPeriod, currentRestId, isSuperAdmin, loadSalesTrend]);

  useEffect(() => {
    if (currentRestId && !isSuperAdmin) {
      loadInventoryPulse(currentRestId, isInventoryAllowed);
    }
  }, [currentRestId, isSuperAdmin, isInventoryAllowed, loadInventoryPulse]);

  useEffect(() => {
    if (!currentRestId || isSuperAdmin) return;
    return WalletEvents.subscribe(() => {
      loadWallet(currentRestId);
    });
  }, [currentRestId, isSuperAdmin, loadWallet]);

  useEffect(() => {
    loadDashboardData();

    if (currentRestId && !isSuperAdmin) {
      // Connect real-time SignalR listeners
      startPosSignalRConnection(currentRestId).catch(() => {});
      const unsub1 = onPosOrderCreated(() => loadDashboardData());
      const unsub2 = onPosOrderStatusChanged(() => loadDashboardData());
      const unsub3 = onPosOrderSettled((settledData: any) => {
        const settledId = Number(settledData?.orderId || settledData?.id || 0);
        if (settledId > 0) {
          setRecentOrders((prev) =>
            prev.map((o) =>
              o.id === settledId
                ? {
                    ...o,
                    status: OrderStatuses.Settled,
                    paymentStatus: 'PAID',
                    settledDateUtc: new Date().toISOString(),
                  }
                : o
            )
          );
        }
        loadDashboardData();
      });
      const unsub4 = onKitchenStatusChanged(() => loadDashboardData());
      const unsub5 = onSignalRReconnected(() => loadDashboardData());

      // Polling fallback
      const interval = setInterval(loadDashboardData, 30000);

      return () => {
        clearInterval(interval);
        unsub1();
        unsub2();
        unsub3();
        unsub4();
        unsub5();
      };
    }
  }, [currentRestId, isSuperAdmin, loadDashboardData]);

  // Status progression action from drawer or row
  const executeStatusUpdate = async (orderId: number, nextStatus: string, handoverOtp?: string) => {
    const res = await orderRemoteDataSource.updateOrderStatusDetailed(orderId, nextStatus, handoverOtp);
    if (!res.success) {
      if (res.errorCode === 'HANDOVER_OTP_REQUIRED' && !handoverOtp) {
        const matchOrder = recentOrders.find((o) => o.id === orderId) || selectedOrder;
        if (matchOrder) {
          setOtpPrompt({ order: matchOrder, targetStatus: nextStatus });
          return;
        }
      }
      throw new Error(res.message || `Could not update Order #${orderId} to ${nextStatus}.`);
    }
    await loadDashboardData();
    if (selectedOrder?.id === orderId) {
      setSelectedOrder((prev) =>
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

  const handleUpdateOrderStatus = async (orderId: number, nextStatus: string) => {
    const matchOrder = recentOrders.find((o) => o.id === orderId) || selectedOrder;
    if (matchOrder && shouldPromptHandoverOtp(matchOrder, nextStatus)) {
      setOtpPrompt({ order: matchOrder, targetStatus: nextStatus });
      return;
    }
    try {
      await executeStatusUpdate(orderId, nextStatus);
    } catch (err: any) {
      alert(`Failed to update status: ${err?.message || 'Server error'}`);
    }
  };

  const handleConfirmHandoverOtp = async (otp: string) => {
    if (!otpPrompt) return;
    setOtpPrompt((prev) => (prev ? { ...prev, isSubmitting: true, errorMessage: null } : null));
    try {
      await executeStatusUpdate(otpPrompt.order.id, otpPrompt.targetStatus, otp);
      setOtpPrompt(null);
    } catch (err: any) {
      setOtpPrompt((prev) =>
        prev ? { ...prev, isSubmitting: false, errorMessage: err?.message || 'Invalid handover OTP.' } : null
      );
    }
  };

  // Void order action
  const handleCancelOrder = async (orderId: number, reason: string, tableId?: number) => {
    try {
      await orderRemoteDataSource.cancelOrder(orderId, reason);
      if (tableId && currentRestId) {
        await tableRemoteDataSource
          .freeTable(tableId, {
            restaurantId: currentRestId,
            settleActiveOrder: false,
            remarks: `Order #${orderId} voided from dashboard: ${reason}`,
          })
          .catch((err) => console.warn('Free table warning:', err));
      }
      await loadDashboardData();
      setSelectedOrder(null);
      alert(`Order #${orderId} voided successfully.`);
    } catch (err: any) {
      alert(`Failed to void order: ${err?.message || 'Server error'}`);
    }
  };

  // Format token
  const formatTokenDisplay = (order: OrderMaster) => {
    const raw = order.pickupToken || order.tokenNumber || String(order.id);
    if (/^TK-/i.test(String(raw))) return String(raw).toUpperCase();
    const num = parseInt(String(raw), 10);
    if (!isNaN(num) && num > 0) return `TK-${String(num).padStart(3, '0')}`;
    return `TK-${String(order.id).slice(-3).padStart(3, '0')}`;
  };

  // Filtered orders based on pipeline stage and search
  const filteredOrders = useMemo(() => {
    return recentOrders.filter((order) => {
      const norm = normalizeOrderStatus(order.status);
      const isSettled = isOrderSettled(order);
      const isCancelled = norm === OrderStatuses.Cancelled;

      // 1. Pipeline stage filtering
      if (activePipelineStage === 'ALL') {
        // 'ALL' shows all active (unsettled & non-cancelled) orders
        if (isSettled || isCancelled) return false;
      } else if (activePipelineStage === 'NEW') {
        if (norm !== OrderStatuses.PendingPayment && norm !== OrderStatuses.Placed && norm !== OrderStatuses.Confirmed) {
          return false;
        }
      } else if (activePipelineStage === 'COOKING') {
        if (norm !== OrderStatuses.Preparing) return false;
      } else if (activePipelineStage === 'READY') {
        if (
          norm !== OrderStatuses.Ready &&
          norm !== OrderStatuses.OutForDelivery &&
          norm !== OrderStatuses.DeliveryFailed
        ) {
          return false;
        }
      } else if (activePipelineStage === 'SERVED') {
        if (
          norm !== OrderStatuses.Served &&
          norm !== OrderStatuses.Delivered &&
          norm !== OrderStatuses.PickedUp
        ) {
          return false;
        }
      } else if (activePipelineStage === 'SETTLED') {
        if (!isSettled) return false;
      } else if (activePipelineStage === 'CANCELLED') {
        if (!isCancelled) return false;
      }

      // 2. Search query filtering
      if (orderSearchQuery.trim()) {
        const q = orderSearchQuery.toLowerCase().trim();
        const matchId = String(order.id).includes(q);
        const matchToken = formatTokenDisplay(order).toLowerCase().includes(q);
        const matchTable = (order.tableName || '').toLowerCase().includes(q);
        const matchCust = (order.customerName || '').toLowerCase().includes(q);
        const matchPhone = (order.mobileNumber || '').includes(q);
        const matchAddr = formatDeliveryAddress(order).toLowerCase().includes(q);
        const matchItems = Array.isArray(order.items) && order.items.some((i) => i.itemName.toLowerCase().includes(q));

        if (!matchId && !matchToken && !matchTable && !matchCust && !matchPhone && !matchAddr && !matchItems) {
          return false;
        }
      }

      return true;
    });
  }, [recentOrders, activePipelineStage, orderSearchQuery]);

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-3 sm:p-6 space-y-4 max-w-[1760px] mx-auto">
          {/* Page Heading */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                  {isSuperAdmin ? 'SuperAdmin Overview' : activeRestaurant?.restaurantName || 'Restaurant Overview'}
                </h1>
                <span className="rounded-full bg-[#FFEBD6] dark:bg-amber-500/15 px-3 py-0.5 text-[11px] font-bold text-[#D97706] dark:text-amber-300 uppercase tracking-wide">
                  {roleName}
                </span>
              </div>
              <p className="mt-0.5 text-xs sm:text-[13px] text-[#64748B] dark:text-[#94A3B8]">
                {isSuperAdmin
                  ? 'Monitor multi-tenant platform health, active stores, and enterprise accounts.'
                  : 'Live restaurant operations, daily revenue telemetry, and order flow.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={loadDashboardData}
                disabled={loading}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-4 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] shadow-2xs hover:bg-[#F8F7F4] dark:hover:bg-[#1C222B] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#172033] dark:text-[#CBD5E1] ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              {!isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setStoreQrOpen(true)}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#F5B77E] dark:border-amber-500/40 bg-[#FFFDF9] dark:bg-amber-500/10 px-4 text-xs font-bold text-[#E87916] hover:bg-[#FFF5EB] transition-colors"
                  title="Generate, download or print Store Profile QR Standee"
                >
                  <QrCode className="h-3.5 w-3.5 text-[#E87916]" />
                  <span>Store QR</span>
                </button>
              )}

              {!isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => router.push('/pos')}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D46200] px-4 text-xs font-bold text-white shadow-sm transition-all"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>Punch Order (POS)</span>
                </button>
              )}
            </div>
          </div>

          {isSuperAdmin ? (
            <div className="space-y-6">
              {/* SuperAdmin Hero Metric Banner (Parity with F:\Menza) */}
              <div className="relative overflow-hidden rounded-3xl border border-amber-900/30 bg-gradient-to-br from-[#2D2319] via-[#3D2F20] to-[#1F1811] p-6 sm:p-8 text-white shadow-xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-amber-400/20 pb-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEA619]/20 text-[#FEA619] ring-1 ring-[#FEA619]/40 shadow-inner">
                      <Crown className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black tracking-widest uppercase text-[#FEA619]">
                          PLATFORM MASTER
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-500/30">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          System Operational
                        </span>
                      </div>
                      <h2 className="text-xl sm:text-2xl font-black text-white mt-1">
                        Multi-Store Restaurant Network
                      </h2>
                    </div>
                  </div>

                  <button
                    onClick={() => router.push('/superadmin/onboard')}
                    className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#DE8626] to-[#CB741B] px-5 py-3 text-xs font-extrabold text-white shadow-lg shadow-[#DE8626]/25 hover:from-[#C4721C] hover:to-[#B66415] transition-all hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <Store className="h-4 w-4" />
                    <span>Onboard Outlet Wizard</span>
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="rounded-2xl bg-black/30 backdrop-blur-md p-5 border border-white/10">
                    <span className="text-[11px] font-bold tracking-wider text-amber-200/70 uppercase">
                      Platform Outlets
                    </span>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-white">
                        {superAdminMetrics.totalStores}
                      </span>
                      <span className="text-xs font-bold text-emerald-400">Active tenants</span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-black/30 backdrop-blur-md p-5 border border-white/10">
                    <span className="text-[11px] font-bold tracking-wider text-amber-200/70 uppercase">
                      SaaS MRR
                    </span>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-white">
                        ₹{superAdminMetrics.mrrAmount.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs font-bold text-amber-300">Monthly recurring</span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-black/30 backdrop-blur-md p-5 border border-white/10">
                    <span className="text-[11px] font-bold tracking-wider text-amber-200/70 uppercase">
                      SuperAdmin Session
                    </span>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-base font-bold text-white truncate">
                        {user?.name || user?.mobile || 'Root Admin'}
                      </span>
                      <span className="text-xs font-bold text-amber-400">Root Master</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* PLATFORM MANAGEMENT Quick Modules (Direct parity with F:\Menza) */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xs font-black tracking-wider text-[#667085] dark:text-[#94A3B8] uppercase">
                    PLATFORM MANAGEMENT
                  </h2>
                  <span className="text-xs font-bold text-[#DE8626]">Master Operations</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Module 1: Onboard Outlet */}
                  <Link
                    href="/superadmin/onboard"
                    className="group cursor-pointer rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] p-6 shadow-xs hover:border-[#DE8626] hover:shadow-xl transition-all block"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-[#DE8626] mb-4 group-hover:scale-105 transition-transform">
                      <Globe className="h-6 w-6" />
                    </div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-extrabold text-[#1E2930] dark:text-[#F3F4F6] group-hover:text-[#DE8626] transition-colors">
                        Onboard Outlet
                      </h3>
                      <ArrowRight className="h-4 w-4 text-[#667085] group-hover:translate-x-1 group-hover:text-[#DE8626] transition-all" />
                    </div>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-1.5">
                      3-Stage wizard & store creation with owner credentials, tax config, and ordering channel activation.
                    </p>
                    <div className="mt-4 pt-3 border-t border-[#E7E1DA]/60 dark:border-[#2B3540]/60 flex items-center justify-between text-[11px] font-bold text-[#DE8626]">
                      <span>Launch Onboarding</span>
                      <span className="rounded-full bg-amber-500/10 px-2 py-0.5">3-Stage Wizard</span>
                    </div>
                  </Link>

                  {/* Module 2: Outlets Directory */}
                  <Link
                    href="/superadmin/directory"
                    className="group cursor-pointer rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] p-6 shadow-xs hover:border-[#DE8626] hover:shadow-xl transition-all block"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-600 mb-4 group-hover:scale-105 transition-transform">
                      <Building2 className="h-6 w-6" />
                    </div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-extrabold text-[#1E2930] dark:text-[#F3F4F6] group-hover:text-[#DE8626] transition-colors">
                        Outlets Directory
                      </h3>
                      <ArrowRight className="h-4 w-4 text-[#667085] group-hover:translate-x-1 group-hover:text-[#DE8626] transition-all" />
                    </div>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-1.5">
                      Manage stores & channel configs, reassign store owners, and toggle tenant active states.
                    </p>
                    <div className="mt-4 pt-3 border-t border-[#E7E1DA]/60 dark:border-[#2B3540]/60 flex items-center justify-between text-[11px] font-bold text-blue-600">
                      <span>View Outlets</span>
                      <span className="rounded-full bg-blue-500/10 px-2 py-0.5">{superAdminMetrics.totalStores} Active Stores</span>
                    </div>
                  </Link>

                  {/* Module 3: Subscription Plans */}
                  <Link
                    href="/superadmin/plans"
                    className="group cursor-pointer rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] p-6 shadow-xs hover:border-[#DE8626] hover:shadow-xl transition-all block"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/10 text-purple-600 mb-4 group-hover:scale-105 transition-transform">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-extrabold text-[#1E2930] dark:text-[#F3F4F6] group-hover:text-[#DE8626] transition-colors">
                        Subscription Plans
                      </h3>
                      <ArrowRight className="h-4 w-4 text-[#667085] group-hover:translate-x-1 group-hover:text-[#DE8626] transition-all" />
                    </div>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8] mt-1.5">
                      Create SaaS tiers & pricing, configure entitlement gates (KDS, SMS, POS), and active plan rules.
                    </p>
                    <div className="mt-4 pt-3 border-t border-[#E7E1DA]/60 dark:border-[#2B3540]/60 flex items-center justify-between text-[11px] font-bold text-purple-600">
                      <span>Manage SaaS Plans</span>
                      <span className="rounded-full bg-purple-500/10 px-2 py-0.5">SaaS Pricing</span>
                    </div>
                  </Link>
                </div>
              </div>

              {/* Recent Stores Table */}
              {recentStores.length > 0 && (
                <div className="rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] p-6 shadow-xs">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                        Registered Outlets Directory
                      </h3>
                      <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                        Quick overview of recent store locations
                      </p>
                    </div>
                    <button
                      onClick={() => router.push('/superadmin/directory')}
                      className="text-xs font-bold text-[#DE8626] hover:underline flex items-center gap-1"
                    >
                      <span>Open Full Directory</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="divide-y divide-[#E7E1DA]/60 dark:divide-[#2B3540]/60">
                    {recentStores.map((store) => (
                      <div key={store.restaurantId} className="py-3 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-[#DE8626] font-bold">
                            <Store className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-[#1E2930] dark:text-[#F3F4F6] truncate">{store.restaurantName}</p>
                            <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] truncate">{store.address || 'Address'}, {store.city || store.state || 'India'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600">
                            ID #{store.restaurantId}
                          </span>
                          <button
                            onClick={() => router.push('/superadmin/directory')}
                            className="rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] px-3 py-1 text-xs font-semibold text-[#667085] hover:text-[#DE8626] hover:border-[#DE8626]"
                          >
                            Manage
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Paired Desktop Status & Inventory Pulse Strip */}
              <TopStatusAndPulseStrip
                hasActiveSub={hasActiveSub}
                subscription={subscription}
                isCashier={isCashier}
                isZeroCommission={isZeroCommission()}
                walletBalance={walletBalance}
                isInventoryAllowed={isInventoryAllowed}
                lowStockItems={lowStockItems}
                wasteTodayAmount={wasteTodayAmount}
                onExplorePlans={() => openRenewalModal(undefined, 'explore')}
                onViewSubscription={() => openRenewalModal(undefined, 'renew')}
                onOpenWalletRecharge={() => setWalletModalOpen(true)}
                onOpenStock={() =>
                  isInventoryAllowed
                    ? router.push('/inventory?tab=ingredients')
                    : openRenewalModal(undefined, 'explore')
                }
                onOpenWaste={() =>
                  isInventoryAllowed
                    ? router.push('/inventory?tab=waste')
                    : openRenewalModal(undefined, 'explore')
                }
              />

              {/* Executive Bento Row: Hero Revenue + 2x2 KPIs (Left 5 Cols) & Sales Trend Area Chart (Right 7 Cols) */}
              {loading && !revenueData ? (
                <DashboardMetricsSkeleton />
              ) : (
                (() => {
                  const todayRev = Number(
                    revenueData?.todayRevenue ?? executiveData?.todayGrossSales ?? 0
                  );
                  const settledCount =
                    revenueData?.completedOrdersCount ??
                    executiveData?.todayCompletedOrders ??
                    recentOrders.filter((o) => isOrderSettled(o)).length;
                  const ordersTodayCount =
                    revenueData?.todayOrdersCount ??
                    executiveData?.todayTotalOrders ??
                    recentOrders.length;
                  const activeCount =
                    revenueData?.activeOrdersCount ??
                    executiveData?.todayActiveOrders ??
                    recentOrders.filter(
                      (o) =>
                        !isOrderSettled(o) &&
                        normalizeOrderStatus(o.status) !== OrderStatuses.Cancelled
                    ).length;
                  const avgBillVal =
                    ordersTodayCount > 0
                      ? Math.round(todayRev / (settledCount || ordersTodayCount))
                      : Math.round(executiveData?.todayAverageOrderValue ?? 0);
                  const growthPct = executiveData?.salesGrowthPercentage;
                  const hasYesterdayData =
                    executiveData !== null &&
                    ((executiveData.yesterdayGrossSales || 0) > 0 ||
                      (growthPct !== undefined && growthPct !== 0));

                  const jumpToOrdersStage = (stage: PipelineStageKey) => {
                    setActivePipelineStage(stage);
                    if (typeof document !== 'undefined') {
                      document
                        .getElementById('live-orders-section')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  };

                  return (
                    <div className="space-y-4">
                      {/* Two-Column Revenue & Sales Trend Analytics (Balanced 6/6 Split Matching Mockup) */}
                      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                        {/* Left 6 Columns: Today's Revenue & Settlement Progress */}
                        <div className="xl:col-span-6">
                          <ExecutiveRevenueHeroCard
                            todayRevenue={todayRev}
                            ordersTodayCount={ordersTodayCount}
                            settledCount={settledCount}
                            growthPct={growthPct}
                            hasYesterdayData={hasYesterdayData}
                            hasActiveSub={hasActiveSub}
                            loading={loading && !revenueData}
                            bannerImageUrl={activeRestaurant?.imageUrl || activeRestaurant?.bannerUrl}
                            onViewDetails={() => router.push('/orders')}
                          />
                        </div>

                        {/* Right 6 Columns: Smooth Sales Trend Area Chart */}
                        <div className="xl:col-span-6">
                          <SalesTrendAreaChartWeb
                            data={salesTrendSummary?.dailyBreakdown || []}
                            period={salesTrendPeriod}
                            onPeriodChange={setSalesTrendPeriod}
                            loading={loadingSalesTrend}
                          />
                        </div>
                      </div>

                      {/* Five Consistent KPI Cards */}
                      <KpiFiveCardRow
                        totalOrders={ordersTodayCount}
                        activeOrders={activeCount}
                        settledOrders={settledCount}
                        avgBillValue={avgBillVal}
                        tableCount={tableCount}
                        isTableOrderingActive={isTableOrderingActive}
                        onSelectActive={() => jumpToOrdersStage('ALL')}
                        onSelectSettled={() => jumpToOrdersStage('SETTLED')}
                        onOpenTables={() => router.push('/tables')}
                      />
                    </div>
                  );
                })()
              )}

              {/* Canonical Order Status Pipeline Widget */}
              {!isSuperAdmin && (
                <OrderStatusPipeline
                  orders={recentOrders}
                  activeStage={activePipelineStage}
                  onSelectStage={(stage) => setActivePipelineStage(stage)}
                />
              )}

          {/* Today's Live Orders Management Table */}
          <div id="live-orders-section" className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-[15px] font-bold text-[#172033] dark:text-[#F8FAFC]">
                    Today&apos;s Live Orders
                  </h3>
                  <span className="rounded-full bg-[#FFEBD6] dark:bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-[#E87916] tabular-nums">
                    {filteredOrders.length}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Showing {activePipelineStage === 'ALL' ? 'all active queue' : `${activePipelineStage} orders`} across counter, dine-in, and online
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Search Box */}
                <div className="relative w-full sm:w-auto sm:min-w-[220px] flex-1 sm:flex-initial">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#64748B]" />
                  <input
                    type="text"
                    value={orderSearchQuery}
                    onChange={(e) => setOrderSearchQuery(e.target.value)}
                    placeholder="Search token, table, guest..."
                    className="h-9 w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-8.5 pr-7 text-xs text-[#172033] dark:text-[#F8FAFC] placeholder-[#64748B] focus:outline-hidden focus:border-[#E87916] transition-colors"
                  />
                  {orderSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setOrderSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#64748B] hover:text-[#172033]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => router.push('/orders')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                >
                  <span>Orders &amp; History</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => router.push('/pos')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D46200] px-3.5 text-xs font-bold text-white shadow-2xs transition-all"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>Open POS</span>
                </button>
              </div>
            </div>

            {loading && recentOrders.length === 0 ? (
              <OrdersTableSkeleton rows={5} />
            ) : (
              <>
                {/* Mobile Stacked Cards (< 768px) */}
                <div className="md:hidden divide-y divide-[#E8E5DF]/70 dark:divide-[#26323E]/70">
                  {filteredOrders.length === 0 ? (
                    <div className="py-10 px-4 text-center">
                      <div className="flex flex-col items-center justify-center">
                        <ConciergeBell className="h-7 w-7 text-[#64748B]/70 mb-2 stroke-[1.75]" />
                        <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                          {orderSearchQuery || activePipelineStage !== 'ALL'
                            ? 'No orders match the current filter.'
                            : 'No orders punched yet today.'}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                          {orderSearchQuery || activePipelineStage !== 'ALL'
                            ? 'Clear search or select "All Active" in the funnel above.'
                            : 'Click "Punch Order (POS)" to create the first sale.'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    filteredOrders.map((order) => {
                      const badge = getOrderStatusBadge(order.status);
                      const norm = normalizeOrderStatus(order.status);
                      const isSettled = isOrderSettled(order);
                      const token = formatTokenDisplay(order);
                      const nextProg = getNextRecommendedStatus(
                        order.status,
                        order.orderTypeName,
                        order.tableId,
                        order.orderTypeId,
                        order.isDeliveryOrder,
                        order.paymentStatus
                      );
                      const orderTypeLabel = resolveOrderTypeLabel(order);
                      const tableDisplay = resolveKotTableName(order);
                      const shortNextLabel = nextProg
                        ? nextProg.nextStatus === OrderStatuses.OutForDelivery
                          ? 'Dispatch'
                          : nextProg.nextStatus === OrderStatuses.Delivered
                          ? 'Mark Delivered'
                          : nextProg.nextStatus === OrderStatuses.PickedUp
                          ? 'Picked Up'
                          : nextProg.nextStatus
                        : '';

                      return (
                        <div
                          key={`mobile-order-${order.id}`}
                          onClick={() => setSelectedOrder(order)}
                          className="p-3.5 space-y-2.5 active:bg-[#F8F7F4] dark:active:bg-white/[0.03] cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-[#E87916] bg-[#E87916]/10 px-2 py-0.5 rounded-lg text-[11px] tabular-nums shrink-0">
                                {token}
                              </span>
                              <span className="text-[#64748B] text-[10px] tabular-nums shrink-0">#{order.id}</span>
                              <span className="text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] truncate">
                                • {tableDisplay || orderTypeLabel}
                              </span>
                            </div>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase border inline-flex items-center gap-1 shrink-0 ${badge.bgClass} ${badge.textClass} ${badge.borderClass}`}
                            >
                              <span className={`inline-block h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
                              {badge.label}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs">
                            <p className="text-[#64748B] dark:text-[#94A3B8] truncate min-w-0 flex-1">
                              {Array.isArray(order.items) && order.items.length > 0
                                ? order.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')
                                : 'Order items'}
                            </p>
                            <span className="font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums shrink-0">
                              ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                            </span>
                          </div>

                          {isDeliveryOrder(order) && (
                            <DeliveryDetailsCard order={order} variant="compact" />
                          )}

                          {isSelfPickupOrder(order) && (
                            <CustomerContactBar order={order} variant="compact" />
                          )}

                          <div className="flex items-center justify-between gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums truncate">
                              {order.createdAt
                                ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                : '—'}
                              {order.customerName ? ` • ${order.customerName}` : ''}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {!isSettled && norm !== OrderStatuses.Cancelled ? (
                                <>
                                  {nextProg && nextProg.nextStatus !== OrderStatuses.Settled && (
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateOrderStatus(order.id, nextProg.nextStatus)}
                                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#1B2127] px-2 text-[11px] font-semibold text-[#172033] dark:text-[#F8FAFC]"
                                    >
                                      <Sparkles className="h-3 w-3 text-[#E87916]" />
                                      <span>{shortNextLabel}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setSettlingOrder(order)}
                                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#087A50] text-white px-2.5 text-[11px] font-semibold"
                                  >
                                    <Receipt className="h-3 w-3" />
                                    <span>Settle</span>
                                  </button>
                                </>
                              ) : (
                                <span
                                  className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                                    isSettled ? 'text-[#16A34A] bg-[#16A34A]/10' : 'text-[#DC2626] bg-[#DC2626]/10'
                                  }`}
                                >
                                  {isSettled ? 'Paid' : 'Void'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Desktop & Tablet Table (>= 768px) */}
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-y border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] text-xs font-bold text-[#172033] dark:text-[#CBD5E1]">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">#</th>
                      <th className="py-2.5 px-3 font-bold">Token</th>
                      <th className="py-2.5 px-3 font-bold">Table</th>
                      <th className="py-2.5 px-3 font-bold">Order Type</th>
                      <th className="py-2.5 px-3 font-bold">Items</th>
                      <th className="py-2.5 px-3 font-bold">Amount</th>
                      <th className="py-2.5 px-3 font-bold">Status</th>
                      <th className="py-2.5 px-3 font-bold">Time</th>
                      <th className="py-2.5 px-3 font-bold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5DF]/70 dark:divide-[#26323E]/70">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 px-4 text-center">
                          <div className="flex flex-col items-center justify-center">
                            <ConciergeBell className="h-7 w-7 text-[#64748B]/70 mb-2 stroke-[1.75]" />
                            <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                              {orderSearchQuery || activePipelineStage !== 'ALL'
                                ? 'No orders match the current filter.'
                                : 'No orders punched yet today.'}
                            </p>
                            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                              {orderSearchQuery || activePipelineStage !== 'ALL'
                                ? 'Clear search or select "All Active" in the funnel above.'
                                : 'Click "Punch Order (POS)" to create the first sale.'}
                            </p>
                            {(orderSearchQuery || activePipelineStage !== 'ALL') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOrderSearchQuery('');
                                  setActivePipelineStage('ALL');
                                }}
                                className="mt-3 inline-flex h-8 items-center rounded-lg border border-[#E8E5DF] dark:border-[#26323E] px-3 text-xs font-semibold text-[#E87916] hover:bg-[#FFF5EB]"
                              >
                                Clear Filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((order, idx) => {
                        const badge = getOrderStatusBadge(order.status);
                        const norm = normalizeOrderStatus(order.status);
                        const isSettled = isOrderSettled(order);
                        const token = formatTokenDisplay(order);
                        const nextProg = getNextRecommendedStatus(
                          order.status,
                          order.orderTypeName,
                          order.tableId,
                          order.orderTypeId,
                          order.isDeliveryOrder,
                          order.paymentStatus
                        );
                        const orderTypeLabel = resolveOrderTypeLabel(order);
                        const tableDisplay = resolveKotTableName(order);
                        const shortNextLabel = nextProg
                          ? nextProg.nextStatus === OrderStatuses.OutForDelivery
                            ? 'Out for Delivery'
                            : nextProg.nextStatus === OrderStatuses.Delivered
                            ? 'Mark Delivered'
                            : nextProg.nextStatus === OrderStatuses.PickedUp
                            ? 'Picked Up'
                            : nextProg.nextStatus
                          : '';

                        return (
                          <tr
                            key={order.id}
                            onClick={() => setSelectedOrder(order)}
                            className="hover:bg-[#F8F7F4] dark:hover:bg-white/[0.03] transition-colors cursor-pointer group"
                          >
                            <td className="py-3 px-3 text-[#64748B] font-semibold tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-[#E87916] bg-[#E87916]/10 px-2 py-0.5 rounded-lg text-[11px] tabular-nums">
                                  {token}
                                </span>
                                <span className="text-[#64748B] text-[10px] tabular-nums">#{order.id}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-[#172033] dark:text-[#F8FAFC] font-medium">
                              {tableDisplay || '—'}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-col max-w-[200px]">
                                <span className="font-medium text-[#172033] dark:text-[#F8FAFC]">
                                  {orderTypeLabel}
                                </span>
                                {(order.customerName || order.mobileNumber) && (
                                  <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                                    {order.customerName || 'Guest'}
                                    {order.mobileNumber && (isDeliveryOrder(order) || isSelfPickupOrder(order))
                                      ? ` • ${canViewContact ? order.mobileNumber : maskPhoneNumber(order.mobileNumber)}`
                                      : ''}
                                  </span>
                                )}
                                {isDeliveryOrder(order) && (() => {
                                  const addr = formatDeliveryAddress(order);
                                  const mapUrl = buildMapsDirectionsUrl(order);
                                  if (!addr && !mapUrl) return null;
                                  return (
                                    <div className="flex items-center gap-1 mt-0.5 text-[10px] text-[#475569] dark:text-[#94A3B8]">
                                      <span className="truncate">{addr || 'Pinned location'}</span>
                                      {mapUrl && (
                                        <a
                                          href={mapUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          className="text-blue-600 dark:text-blue-400 font-bold hover:underline shrink-0"
                                        >
                                          Map
                                        </a>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-[#64748B] dark:text-[#94A3B8] max-w-[200px] truncate">
                              {Array.isArray(order.items) && order.items.length > 0
                                ? order.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')
                                : 'Order items'}
                            </td>
                            <td className="py-3 px-3 font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                              ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase border inline-flex items-center gap-1.5 ${badge.bgClass} ${badge.textClass} ${badge.borderClass}`}
                              >
                                <span className={`inline-block h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
                                {badge.label}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                              {order.createdAt
                                ? new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                : '—'}
                            </td>
                            <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-1.5">
                                {!isSettled && norm !== OrderStatuses.Cancelled ? (
                                  <>
                                    {nextProg && nextProg.nextStatus !== OrderStatuses.Settled && (
                                      <button
                                        type="button"
                                        onClick={() => handleUpdateOrderStatus(order.id, nextProg.nextStatus)}
                                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#1B2127] hover:border-[#E87916] px-2.5 text-[11px] font-semibold text-[#172033] dark:text-[#F8FAFC] transition-colors"
                                        title={nextProg.actionLabel}
                                      >
                                        <Sparkles className="h-3 w-3 text-[#E87916]" />
                                        <span>{shortNextLabel}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => setSettlingOrder(order)}
                                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#087A50] hover:bg-[#063D30] text-white px-2.5 text-[11px] font-semibold transition-colors"
                                      title="Settle Bill & Free Table"
                                    >
                                      <Receipt className="h-3 w-3" />
                                      <span>Settle</span>
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                                      isSettled
                                        ? 'text-[#16A34A] bg-[#16A34A]/10'
                                        : 'text-[#DC2626] bg-[#DC2626]/10'
                                    }`}
                                  >
                                    {isSettled ? 'Paid' : 'Void'}
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setSelectedOrder(order)}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[#64748B] hover:text-[#172033] dark:hover:text-white transition-colors"
                                  title="Inspect Order Details"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
            </div>
          )}
          {/* Store Profile Standee QR Modal */}
          <StorefrontQrModal
            isOpen={storeQrOpen}
            onClose={() => setStoreQrOpen(false)}
            restaurantId={currentRestId}
            restaurantName={activeRestaurant?.restaurantName || 'Menza Restaurant'}
          />

          {/* Prepaid Wallet Recharge Modal */}
          <WalletRechargeModal
            isOpen={walletModalOpen}
            onClose={() => setWalletModalOpen(false)}
            restaurantId={currentRestId}
            onRechargeSuccess={() => loadWallet(currentRestId)}
          />
        </div>
      </AppShell>
      <TermsConsentCard />

      {/* Slide-over Order Details Drawer */}
      <DashboardOrderDetailDrawer
        isOpen={Boolean(selectedOrder)}
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onStatusUpdate={handleUpdateOrderStatus}
        onSettleOrder={(order) => {
          setSelectedOrder(null);
          setSettlingOrder(order);
        }}
        onCancelOrder={handleCancelOrder}
      />

      {/* Cashier Settlement Modal */}
      {settlingOrder && (
        <OrderSettleModal
          isOpen={Boolean(settlingOrder)}
          onClose={() => setSettlingOrder(null)}
          order={settlingOrder}
          onSettled={async (settledId: any) => {
            const idNum = Number(settledId || settlingOrder?.id || 0);
            if (idNum > 0) {
              setRecentOrders((prev) =>
                prev.map((o) =>
                  o.id === idNum
                    ? {
                        ...o,
                        status: OrderStatuses.Settled,
                        paymentStatus: 'PAID',
                        settledDateUtc: new Date().toISOString(),
                      }
                    : o
                )
              );
            }
            await loadDashboardData();
            setSettlingOrder(null);
          }}
        />
      )}
      {/* Handover OTP Verification Modal */}
      <HandoverOtpModal
        isOpen={Boolean(otpPrompt)}
        order={otpPrompt?.order ?? null}
        targetStatus={otpPrompt?.targetStatus ?? ''}
        isSubmitting={Boolean(otpPrompt?.isSubmitting)}
        errorMessage={otpPrompt?.errorMessage}
        onClose={() => setOtpPrompt(null)}
        onConfirm={handleConfirmHandoverOtp}
      />
    </AuthGuard>
  );
}
