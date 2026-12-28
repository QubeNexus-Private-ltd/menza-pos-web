'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  LayoutDashboard,
  ShoppingBag,
  UtensilsCrossed,
  Table,
  BarChart3,
  Users,
  Settings,
  Building2,
  Store,
  Crown,
  Bell,
  Sun,
  Moon,
  LogOut,
  ChevronDown,
  Menu,
  X,
  Wallet,
  QrCode,
  Clock,
  Radio,
  Sparkles,
  Check,
  AlertCircle,
  ChefHat,
  CalendarDays,
  ReceiptIndianRupee as Receipt,
  Printer,
  TrendingUp,
  Maximize2,
  Minimize2,
  Wifi,
  WifiOff,
  BellRing,
  Lock,
  ShieldAlert,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
  ChevronRight,
  RefreshCw,
  Bluetooth,
  RotateCcw,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { WebPrinterService, type PrintNoticeEvent } from '@/services/webPrinterService';

const StoreShiftModal = dynamic(
  () => import('../common/StoreShiftModal').then((mod) => mod.StoreShiftModal),
  { ssr: false }
);
const StoreOperatingStatusModal = dynamic(
  () => import('../pos/StoreOperatingStatusModal').then((mod) => mod.StoreOperatingStatusModal),
  { ssr: false }
);
import { WalletBalanceWidget } from '../common/WalletBalanceWidget';
import { MenzaLogo } from '../common/MenzaLogo';
const WalletRechargeModal = dynamic(
  () => import('../common/WalletRechargeModal').then((mod) => mod.WalletRechargeModal),
  { ssr: false }
);
import { SubscriptionGraceBanner } from '../subscription/SubscriptionGraceBanner';
const SubscriptionBlockerModal = dynamic(
  () => import('../subscription/SubscriptionBlockerModal').then((mod) => mod.SubscriptionBlockerModal),
  { ssr: false }
);
import { useSubscriptionStore } from '@/stores/useSubscriptionStore';
import { usePosCatalogStore } from '@/stores/usePosCatalogStore';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { useNotificationStore } from '@shared/presentation/state/useNotificationStore';
import { useWebTheme } from '../theme/ThemeProvider';
import {
  startPosSignalRConnection,
  onPosOrderCreated,
  onPosOrderStatusChanged,
  onPosOrderSettled,
  onStoreOperatingStatusChanged,
  onServiceRequestCreated,
  onServiceRequestResolved,
  onWalletBalanceChanged,
  onPaymentVerified,
  onSignalRReconnected,
} from '@/lib/signalr/signalrService';
import { RestaurantDetail } from '@shared/domain/models/Restaurant';
import { extractUserRoles } from '@shared/core/auth/rolePermissions';
import { resolveOrderTypeLabel, resolveKotTableName } from '@shared/domain/utils/deliveryHelpers';
import { playOrderNotificationSound } from '@shared/core/utils/notificationSound';
import { RestaurantConfigRemoteDataSource } from '@shared/data/datasources/RestaurantConfigRemoteDataSource';
import { StoreOperatingStatus } from '@shared/domain/models/RestaurantConfig';
import { OrderRemoteDataSource } from '@shared/data/datasources/OrderRemoteDataSource';
import { WalletRemoteDataSource } from '@shared/data/datasources/WalletRemoteDataSource';
import { WalletEvents } from '@shared/core/utils/walletEvents';
import { isSalesPersonUser } from '@/lib/auth/permissions';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { user, activeRestaurant, restaurants, setActiveRestaurant, logout, lockToPinScreen, activeStaffName } = useAuthStore();
  const { theme, toggleTheme, isDark } = useWebTheme();
  const {
    subscription,
    isExpired,
    lifecycleState,
    daysRemaining,
    isInGracePeriod,
    openRenewalModal,
    isFeatureAllowed,
  } = useSubscriptionStore();
  const {
    unreadCount,
    notifications,
    latestIncomingOrder,
    dismissBanner,
    markAsRead,
    markAllAsRead,
    handleOrderStatusChanged,
    processIncomingOrders,
  } = useNotificationStore();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarOutletOpen, setSidebarOutletOpen] = useState(false);
  const [outletMenuOpen, setOutletMenuOpen] = useState(false);
  const [outletSearch, setOutletSearch] = useState('');
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [operatingModalOpen, setOperatingModalOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [operatingStatus, setOperatingStatus] = useState<StoreOperatingStatus | null>(null);
  const [todaySales, setTodaySales] = useState<{ revenue: number; orderCount: number }>({ revenue: 0, orderCount: 0 });
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liveSyncMenuOpen, setLiveSyncMenuOpen] = useState(false);
  const [printerMenuOpen, setPrinterMenuOpen] = useState(false);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState(false);
  const [printerMeta, setPrinterMeta] = useState({
    channel: 'auto',
    bleConnected: false,
    hasSavedBle: false,
    serialConnected: false,
    deviceName: null as string | null,
    reconnecting: false,
  });
  const [printNotice, setPrintNotice] = useState<PrintNoticeEvent | null>(null);

  const getBreadcrumbLabel = () => {
    if (pathname === '/dashboard') return isSuperAdmin ? 'Platform Overview' : 'Overview';
    if (pathname === '/pos') return 'POS Terminal';
    if (pathname === '/orders') return 'Orders & History';
    if (pathname === '/kitchen') return 'Kitchen & KDS';
    if (pathname === '/reservations') return 'Reservations';
    if (pathname === '/tables') return 'Floor Tables';
    if (pathname === '/menu') return 'Menu Catalog';
    if (pathname === '/inventory') return 'AI Inventory';
    if (pathname === '/wallet') return 'Prepaid Wallet';
    if (pathname === '/reports') return 'Analytics';
    if (pathname === '/staff') return 'Staff & Roles';
    if (pathname?.startsWith('/settings')) return 'Settings';
    if (pathname === '/sales/earnings') return 'My Earnings';
    if (pathname === '/sales/restaurants') return 'My Stores';
    if (pathname === '/superadmin/directory') return 'Outlets';
    if (pathname === '/superadmin/onboard' || pathname === '/sales/onboard') return 'Onboard Store';
    if (pathname === '/superadmin/sales') return 'Sales Partners';
    if (pathname === '/superadmin/plans') return 'Plans & Pricing';
    if (pathname === '/superadmin/blocked-devices') return 'Anti-Fraud';
    return 'Dashboard';
  };

  const getPageSubtitle = () => {
    if (pathname === '/menu') return isSuperAdmin ? 'Platform Menu Catalog Management' : isSalesPerson ? 'Partner Store Menu Management' : 'Menu Catalog • Live Items';
    if (isSuperAdmin) return 'SuperAdmin Platform Governance';
    if (isSalesPerson) return 'Sales Partner Portal';
    if (pathname === '/pos') return 'POS Terminal • Quick Billing';
    if (pathname === '/dashboard') return 'Dashboard • Executive Overview';
    if (pathname === '/sales/earnings') return 'Earnings & Commission Ledger';
    if (pathname === '/sales/restaurants') return 'Acquired Stores Directory';
    if (pathname === '/sales/onboard' || pathname === '/superadmin/onboard') return isSalesPerson ? 'Onboard Store • Partner Attribution' : 'Onboard Store • Platform Directory';
    if (pathname === '/superadmin/sales') return 'Sales Partner & Commission Governance';
    if (pathname === '/superadmin/blocked-devices') return 'Anti-Fraud & Device Governance';
    if (pathname === '/orders') return 'Orders Hub • Live Stream';
    if (pathname === '/kitchen') return 'Kitchen Display • Live KDS';
    if (pathname === '/tables') return 'Floor Tables • Dining Grid';
    if (pathname === '/menu') return 'Menu Catalog • Live Items';
    if (pathname === '/reservations') return 'Table Reservations';
    if (pathname === '/wallet') return 'Prepaid Wallet • Credits';
    if (pathname === '/reports') return 'Reports & Analytics';
    if (pathname === '/staff') return 'Staff & Permissions';
    if (pathname?.startsWith('/settings')) return 'Store Settings & Hardware';
    return `${activeRestaurant?.city || activeRestaurant?.address || 'Outlet'} • Quick Billing`;
  };

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const outletMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const notifMenuRef = useRef<HTMLDivElement>(null);
  const liveSyncMenuRef = useRef<HTMLDivElement>(null);
  const printerMenuRef = useRef<HTMLDivElement>(null);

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

  const roleName = isSuperAdmin
    ? 'SuperAdmin'
    : isSalesPerson
    ? 'Sales Partner'
    : typeof user?.roles?.[0] === 'string'
    ? user.roles[0]
    : extractedRoles[0] || 'Owner';

  const filteredRestaurants = useMemo(() => {
    if (!outletSearch.trim()) return restaurants;
    const terms = outletSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return restaurants.filter((r) => {
      const name = (r.restaurantName || '').toLowerCase();
      const city = (r.city || '').toLowerCase();
      const address = (r.address || '').toLowerCase();
      const idStr = String(r.restaurantId);
      return terms.every(
        (term) => name.includes(term) || city.includes(term) || address.includes(term) || idStr.includes(term.replace('#', ''))
      );
    });
  }, [restaurants, outletSearch]);

  const currentRestId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);

  // Close popups on click outside
  const syncAppPrinterStatus = () => {
    setPrinterMeta((prev) => ({
      ...prev,
      channel: WebPrinterService.getPrintChannel(),
      bleConnected: WebPrinterService.isBluetoothConnected(),
      hasSavedBle: WebPrinterService.hasSavedBluetoothDevice(),
      serialConnected: WebPrinterService.isSerialConnected(),
      deviceName: WebPrinterService.getConnectedBluetoothDeviceName(),
    }));
  };

  useEffect(() => {
    syncAppPrinterStatus();
    const unsubBle = WebPrinterService.onBluetoothStatusChange(() => syncAppPrinterStatus());
    let printNoticeTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubPrintNotice = WebPrinterService.onPrintNotice((notice) => {
      setPrintNotice(notice);
      if (printNoticeTimer) clearTimeout(printNoticeTimer);
      const durationMs =
        notice.type === 'printing'
          ? 8000
          : notice.type === 'success'
          ? 3500
          : notice.type === 'duplicate_skipped'
          ? 2500
          : 6000;
      printNoticeTimer = setTimeout(() => setPrintNotice(null), durationMs);
    });
    const handleClickOutside = (e: MouseEvent) => {
      if (outletMenuRef.current && !outletMenuRef.current.contains(e.target as Node)) {
        setOutletMenuOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(e.target as Node)) {
        setNotifDrawerOpen(false);
      }
      if (liveSyncMenuRef.current && !liveSyncMenuRef.current.contains(e.target as Node)) {
        setLiveSyncMenuOpen(false);
      }
      if (printerMenuRef.current && !printerMenuRef.current.contains(e.target as Node)) {
        setPrinterMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    const updateKeyboardVisibility = () => {
      if (typeof window === 'undefined') return;
      if (window.innerWidth >= 1024) {
        setIsMobileKeyboardOpen(false);
        return;
      }
      const vv = window.visualViewport;
      const activeEl = document.activeElement?.tagName;
      const isInputFocused = activeEl === 'INPUT' || activeEl === 'TEXTAREA' || activeEl === 'SELECT';
      const viewportShrunk = vv ? vv.height < window.innerHeight * 0.78 : false;
      setIsMobileKeyboardOpen(Boolean(isInputFocused && viewportShrunk));
    };

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    vv?.addEventListener('resize', updateKeyboardVisibility);
    window.addEventListener('resize', updateKeyboardVisibility);
    document.addEventListener('focusin', updateKeyboardVisibility);
    document.addEventListener('focusout', updateKeyboardVisibility);

    return () => {
      unsubBle();
      unsubPrintNotice();
      if (printNoticeTimer) clearTimeout(printNoticeTimer);
      document.removeEventListener('mousedown', handleClickOutside);
      vv?.removeEventListener('resize', updateKeyboardVisibility);
      window.removeEventListener('resize', updateKeyboardVisibility);
      document.removeEventListener('focusin', updateKeyboardVisibility);
      document.removeEventListener('focusout', updateKeyboardVisibility);
    };
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  // Auto-dismiss floating toast alert after 8 seconds
  useEffect(() => {
    if (!latestIncomingOrder) return;
    const timer = setTimeout(() => {
      dismissBanner();
    }, 8000);
    return () => clearTimeout(timer);
  }, [latestIncomingOrder, dismissBanner]);

  // Reset header telemetry immediately upon restaurant switch
  useEffect(() => {
    setTodaySales({ revenue: 0, orderCount: 0 });
    setOperatingStatus(null);
    setWalletBalance(null);
  }, [currentRestId]);

  // Fetch telemetry & initialize SignalR connection
  useEffect(() => {
    if (!currentRestId || isSuperAdmin || isSalesPerson) return;

    const orderDs = new OrderRemoteDataSource();
    const configDs = new RestaurantConfigRemoteDataSource();
    const walletDs = new WalletRemoteDataSource();

    // Seed known orders & statuses on initial startup so status transitions on existing orders are not misclassified as new orders
    if (!useNotificationStore.getState().hasInitialized) {
      orderDs
        .getTodayOrders(currentRestId, 'ALL', 1, 30)
        .then((res) => {
          if (res?.items && res.items.length > 0) {
            useNotificationStore.getState().processIncomingOrders(res.items);
          }
        })
        .catch(() => {});
    }

    const loadData = async () => {
      try {
        const [rev, op, wal, cfg] = await Promise.allSettled([
          orderDs.getTodayRevenue(currentRestId),
          configDs.getOperatingStatus(currentRestId),
          walletDs.getWallet(currentRestId),
          configDs.getConfig(currentRestId),
        ]);

        if (rev.status === 'fulfilled' && rev.value) {
          setTodaySales({
            revenue: Number(rev.value.todayRevenue || 0),
            orderCount: Number(rev.value.todayOrdersCount || 0),
          });
        }
        if (op.status === 'fulfilled' && op.value) {
          setOperatingStatus(op.value);
        }
        if (wal.status === 'fulfilled' && wal.value) {
          setWalletBalance(Number(wal.value.balance || 0));
        }
        if (cfg.status === 'fulfilled' && cfg.value) {
          const opVal = op.status === 'fulfilled' ? op.value : null;
          const resolvedLogo = (
            cfg.value.logoUrl ||
            opVal?.logoUrl ||
            opVal?.storeImageUrl ||
            cfg.value.imageUrl ||
            opVal?.imageUrl ||
            ''
          ).trim();
          const enrichedCfg = {
            ...cfg.value,
            logoUrl: resolvedLogo || cfg.value.logoUrl,
          };
          usePosCatalogStore.getState().updateRestaurantConfig(enrichedCfg);

          const authState = useAuthStore.getState();
          if (
            authState.activeRestaurant &&
            authState.activeRestaurant.restaurantId === currentRestId &&
            resolvedLogo &&
            authState.activeRestaurant.logoUrl !== resolvedLogo
          ) {
            authState.setActiveRestaurant({
              ...authState.activeRestaurant,
              logoUrl: resolvedLogo,
            });
          }
        }

        // Check active restaurant subscription lifecycle state
        useSubscriptionStore.getState().fetchSubscriptionStatus(currentRestId);
      } catch (err) {
        console.warn('Failed to load restaurant telemetry', err);
      }
    };

    let isMounted = true;
    let refreshTimer: NodeJS.Timeout | null = null;

    // Fast debounced refresh for frequent live order and payment events
    const refreshSalesAndWallet = async () => {
      if (!isMounted) return;
      try {
        const [rev, wal] = await Promise.allSettled([
          orderDs.getTodayRevenue(currentRestId),
          walletDs.getWallet(currentRestId),
        ]);
        if (!isMounted) return;
        if (rev.status === 'fulfilled' && rev.value) {
          setTodaySales({
            revenue: Number(rev.value.todayRevenue || 0),
            orderCount: Number(rev.value.todayOrdersCount || 0),
          });
        }
        if (wal.status === 'fulfilled' && wal.value) {
          setWalletBalance(Number(wal.value.balance || 0));
        }
      } catch (err) {
        console.warn('Failed to refresh sales/wallet', err);
      }
    };

    const debouncedRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshSalesAndWallet();
      }, 2500);
    };

    loadData();

    // Start SignalR
    startPosSignalRConnection(currentRestId)
      .then(() => {
        if (isMounted) setIsLiveConnected(true);
      })
      .catch(() => {
        if (isMounted) setIsLiveConnected(false);
      });

    const unsubCreated = onPosOrderCreated((order) => {
      handleOrderStatusChanged({ ...order, _signalType: 'CREATED' });
      debouncedRefresh();
    });

    const unsubStatus = onPosOrderStatusChanged((event) => {
      handleOrderStatusChanged({ ...event, _signalType: 'STATUS_CHANGED' });
      debouncedRefresh();
    });

    const unsubSettled = onPosOrderSettled((order) => {
      handleOrderStatusChanged({ ...order, _signalType: 'SETTLED' });
      debouncedRefresh();
    });

    const unsubOp = onStoreOperatingStatusChanged((status) => {
      setOperatingStatus(status);
    });

    const unsubServiceCreated = onServiceRequestCreated((req) => {
      useNotificationStore.getState().handleServiceRequest(req);
    });

    const unsubServiceResolved = onServiceRequestResolved((res) => {
      useNotificationStore.getState().handleServiceRequestResolved(res);
    });

    const unsubWallet = onWalletBalanceChanged((_data) => {
      debouncedRefresh();
    });

    const unsubPayment = onPaymentVerified((_data) => {
      debouncedRefresh();
    });

    const unsubWalletEvents = WalletEvents.subscribe(() => {
      debouncedRefresh();
    });

    const unsubReconnected = onSignalRReconnected(() => {
      refreshSalesAndWallet();
    });

    return () => {
      isMounted = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubCreated();
      unsubStatus();
      unsubSettled();
      unsubOp();
      unsubServiceCreated();
      unsubServiceResolved();
      unsubWallet();
      unsubPayment();
      unsubWalletEvents();
      unsubReconnected();
    };
  }, [currentRestId, isSuperAdmin, handleOrderStatusChanged, processIncomingOrders]);

  const isInventoryAllowed = isFeatureAllowed('inventory');
  const isAdvanceBookingAllowed = isSuperAdmin || isFeatureAllowed('advanceReservation');
  // Reservations section is currently disabled; keep hidden from the sidebar menu for now.
  const isReservationsMenuVisible: boolean = false;

  const navItems = isSuperAdmin
    ? [
        { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
        { href: '/superadmin/directory', label: 'Outlets', icon: Building2 },
        { href: '/menu', label: 'Menu Catalog', icon: UtensilsCrossed },
        { href: '/superadmin/sales', label: 'Sales Partners', icon: Users },
        { href: '/superadmin/onboard', label: 'Onboard Store', icon: Store },
        { href: '/superadmin/plans', label: 'Plans & Pricing', icon: Crown },
        { href: '/superadmin/blocked-devices', label: 'Anti-Fraud', icon: ShieldAlert },
        { href: '/settings', label: 'Settings', icon: Settings },
      ]
    : isSalesPerson
    ? [
        { href: '/sales/earnings', label: 'My Earnings', icon: Wallet },
        { href: '/sales/restaurants', label: 'My Stores', icon: Store },
        { href: '/menu', label: 'Menu Catalog', icon: UtensilsCrossed },
        { href: '/superadmin/onboard', label: 'Onboard Store', icon: Building2 },
      ]
    : [
        { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
        { href: '/pos', label: 'POS Terminal', icon: ShoppingBag, highlight: true },
        { href: '/orders', label: 'Orders & History', icon: Receipt },
        { href: '/refunds', label: 'Refund Statement', icon: RotateCcw },
        { href: '/reviews', label: 'Reviews & Feedback', icon: Star },
        { href: '/kitchen', label: 'Kitchen & KDS', icon: ChefHat },
        ...(isReservationsMenuVisible && isAdvanceBookingAllowed ? [{ href: '/reservations', label: 'Reservations', icon: CalendarDays }] : []),
        { href: '/tables', label: 'Floor Tables', icon: Table },
        { href: '/menu', label: 'Menu Catalog', icon: UtensilsCrossed },
        { href: '/inventory', label: 'AI Inventory', icon: Sparkles },
        { href: '/wallet', label: 'Prepaid Wallet', icon: Wallet },
        { href: '/reports', label: 'Analytics', icon: BarChart3 },
        { href: '/staff', label: 'Staff & Roles', icon: Users },
        { href: '/settings', label: 'Settings', icon: Settings },
      ];

  const mobileNavItems = isSuperAdmin
    ? navItems
    : isSalesPerson
    ? navItems
    : [
        { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
        { href: '/pos', label: 'POS', icon: ShoppingBag },
        { href: '/orders', label: 'Orders', icon: Receipt },
        { href: '/tables', label: 'Tables', icon: Table },
        { href: '/settings', label: 'Settings', icon: Settings },
      ];

  const handleSelectRestaurant = (rest: RestaurantDetail) => {
    usePosCatalogStore.getState().invalidateCatalog();
    setActiveRestaurant(rest);
    setOutletMenuOpen(false);
  };

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#F8F7F4] dark:bg-[#0E1217] text-[#172033] dark:text-[#F8FAFC]">
      {/* 1. Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 2. Desktop & Tablet Sidebar (Premium Dark Forest Green #063D30) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#042D23] bg-[#063D30] text-white transition-all duration-200 ease-in-out lg:relative lg:translate-x-0 overflow-hidden ${
          sidebarCollapsed ? 'w-64 lg:w-[76px]' : 'w-64'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Subtle bottom emerald & warm-amber silk wave accent (matches design) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56 opacity-70"
          style={{
            background:
              'radial-gradient(120% 80% at 85% 95%, rgba(232,121,22,0.22) 0%, rgba(8,122,80,0.28) 45%, transparent 75%), radial-gradient(90% 60% at 10% 85%, rgba(16,185,129,0.20) 0%, transparent 70%)',
          }}
        />

        {/* Brand Header */}
        <div
          className={`relative z-10 flex h-16 items-center shrink-0 ${
            sidebarCollapsed ? 'justify-between px-4 lg:justify-center lg:px-2' : 'justify-between px-4'
          }`}
        >
          <div className={`flex items-center gap-3 min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
            <MenzaLogo variant="badge" className="h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-lg tracking-tight text-white block leading-none">
                Menza
              </span>
              <span className="block text-[10px] font-bold tracking-[0.12em] text-[#F59E0B] uppercase mt-1">
                Restaurant Suite
              </span>
            </div>
          </div>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              title="Expand sidebar"
              className="hidden lg:flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF8C1A] to-[#E86D00] text-white transition-transform hover:scale-105"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="Collapse sidebar"
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-white/50 hover:bg-white/10 hover:text-white transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Active Outlet Selector & Live Sync Summary Card */}
        {!isSuperAdmin && !isSalesPerson && activeRestaurant && !sidebarCollapsed && (
          <div className="relative z-10 px-3.5 pt-2 pb-3 shrink-0 space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-medium text-white/65">
                Active Outlet
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isLiveConnected ? 'bg-[#22C55E]' : 'bg-[#F59E0B] animate-pulse'
                  }`}
                />
                {isLiveConnected ? 'Live Sync' : 'Syncing'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => restaurants.length > 1 && setSidebarOutletOpen((prev) => !prev)}
              className={`w-full text-left rounded-xl border border-white/12 bg-black/20 px-3 py-2.5 flex items-center gap-2.5 transition-colors ${
                restaurants.length > 1 ? 'hover:bg-black/30 cursor-pointer' : 'cursor-default'
              }`}
            >
              <Store className="h-4 w-4 text-white/75 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">
                  {activeRestaurant.restaurantName}
                </p>
                <p className="text-[11px] text-white/60 truncate mt-0.5">
                  {activeRestaurant.address || activeRestaurant.city || 'Central Terminal'}
                </p>
              </div>
              {restaurants.length > 1 && (
                <ChevronDown
                  className={`h-4 w-4 text-white/60 shrink-0 transition-transform ${
                    sidebarOutletOpen ? 'rotate-180' : ''
                  }`}
                />
              )}
            </button>

            {sidebarOutletOpen && restaurants.length > 1 && (
              <div className="mt-1 max-h-44 overflow-y-auto rounded-xl border border-white/15 bg-[#042D23] p-1 space-y-0.5">
                {restaurants.map((r: RestaurantDetail) => {
                  const isSelected = r.restaurantId === activeRestaurant.restaurantId;
                  return (
                    <button
                      key={r.restaurantId}
                      type="button"
                      onClick={() => {
                        handleSelectRestaurant(r);
                        setSidebarOutletOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-[#E87916] text-white font-semibold'
                          : 'text-white/80 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{r.restaurantName}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Navigation Links (Exact menu order, labels & routes preserved) */}
        <nav className="relative z-10 flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {navItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`group flex w-full items-center rounded-xl text-[13.5px] transition-all ${
                  sidebarCollapsed ? 'lg:justify-center lg:px-0 lg:py-2.5 gap-3 px-3.5 py-2.5' : 'gap-3 px-3.5 py-2.5'
                } ${
                  isActive
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white font-semibold shadow-md shadow-black/25'
                    : item.highlight
                    ? 'text-white/90 hover:bg-white/[0.08] font-medium'
                    : 'text-white/80 hover:bg-white/[0.08] hover:text-white font-medium'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                    isActive ? 'text-white' : 'text-white/80 group-hover:text-white'
                  }`}
                />
                <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                {item.href === '/inventory' && !isInventoryAllowed && !sidebarCollapsed && (
                  <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-[#F59E0B]">
                    <Lock className="w-2.5 h-2.5" />
                    PRO
                  </span>
                )}
                {item.highlight && !sidebarCollapsed && (
                  <span
                    className={`ml-auto rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide shadow-2xs ${
                      isActive
                        ? 'bg-white text-[#E87916]'
                        : 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white'
                    }`}
                  >
                    Sale
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer User Card & Qubenexus Company Attribution */}
        <div className="relative z-10 border-t border-white/10 px-3.5 py-3 space-y-2 shrink-0">
          <div
            className={`flex items-center ${
              sidebarCollapsed ? 'lg:justify-center' : 'justify-between gap-2.5'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#C65D18] border border-white/15 text-xs font-bold text-white shadow-xs">
                {(activeStaffName || user?.name) ? (activeStaffName || user?.name || '').slice(0, 2).toUpperCase() : 'QU'}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {activeStaffName || user?.name || user?.mobile || 'Qubenexus'}
                  </p>
                  <p className="text-[10px] text-white/65 uppercase tracking-wider truncate">
                    {roleName}
                  </p>
                </div>
              )}
            </div>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={handleLogout}
                title="Sign Out"
                className="rounded-lg p-1.5 text-white/65 hover:bg-red-500/20 hover:text-red-300 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>

          {!sidebarCollapsed && (
            <div className="flex items-center justify-between px-0.5 text-[10px] text-white/50">
              <span className="font-medium text-white/60">Qubenexus</span>
              <div className="flex items-center gap-1.5">
                <a href="/terms" target="_blank" rel="noopener noreferrer" className="hover:text-[#F59E0B] transition-colors">
                  Terms
                </a>
                <span>•</span>
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="hover:text-[#F59E0B] transition-colors">
                  Privacy
                </a>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* 3. Main Workspace Area */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* Top Clean Sticky Enterprise Header */}
        <header className="sticky top-0 z-30 flex h-14 sm:h-16 w-full items-center justify-between border-b border-[#E8E5DF] dark:border-[#26323E] bg-white/95 dark:bg-[#161B22]/95 glass-topbar px-2.5 sm:px-6 transition-colors shrink-0 gap-1.5 sm:gap-3">
          {/* LEFT: Mobile Toggle + Outlet Logo + Outlet Name & Dropdown + Status Pill & Subtitle */}
          <div className="flex flex-1 items-center gap-1.5 sm:gap-3 min-w-0">
            {/* Mobile Sidebar Hamburger Trigger */}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl p-1.5 text-[#667085] hover:bg-black/5 dark:hover:bg-white/5 transition-colors lg:hidden shrink-0"
              aria-label="Toggle navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Outlet Logo & Title Block */}
            {isSuperAdmin ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#DE8626] to-[#B7791F] text-white shadow-xs shrink-0">
                  <Crown className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6] truncate">
                      Menza Master
                    </h2>
                    <span className="hidden sm:inline-block rounded-full bg-[#DE8626] px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                      SuperAdmin
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-[#667085] dark:text-[#94A3B8] truncate">
                    Platform Root Governance • Multi-Tenant
                  </p>
                </div>
              </div>
            ) : isSalesPerson ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-xs shrink-0">
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6] truncate">
                      Sales Partner
                    </h2>
                    <span className="hidden sm:inline-block rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                      Partner
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-[#667085] dark:text-[#94A3B8] truncate">
                    Store Acquisition & Commission Growth
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 items-center gap-2 sm:gap-2.5 min-w-0">
                {/* Store Logo Thumbnail */}
                <div
                  onClick={() => restaurants.length > 1 && setOutletMenuOpen(!outletMenuOpen)}
                  className={`h-8 w-8 sm:h-9 sm:w-9 relative rounded-xl overflow-hidden border border-[#E7E1DA] dark:border-[#2B3540] bg-amber-500/5 shrink-0 shadow-2xs flex items-center justify-center ${
                    restaurants.length > 1 ? 'cursor-pointer hover:border-[#DE8626] transition-colors' : ''
                  }`}
                  title={restaurants.length > 1 ? 'Switch Outlet' : (activeRestaurant?.restaurantName || 'Outlet Logo')}
                >
                  {activeRestaurant?.logoUrl?.trim() ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeRestaurant.logoUrl.trim()}
                      alt={activeRestaurant.restaurantName || 'Menza Outlet'}
                      className="h-full w-full object-contain p-0.5"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#DE8626] to-[#B7791F] text-white">
                      <span className="font-extrabold text-sm sm:text-base tracking-wider">
                        {activeRestaurant?.restaurantName ? activeRestaurant.restaurantName.charAt(0).toUpperCase() : 'M'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Outlet Name & Subtitle Row with Operating Status */}
                <div className="min-w-0 flex-1">
                  <div className="relative" ref={outletMenuRef}>
                    <button
                      type="button"
                      onClick={() => restaurants.length > 1 && setOutletMenuOpen(!outletMenuOpen)}
                      className={`flex items-center gap-1 sm:gap-1.5 text-left max-w-full min-w-0 ${
                        restaurants.length > 1 ? 'cursor-pointer group' : 'cursor-default'
                      }`}
                    >
                      <h2 className="min-w-0 text-xs sm:text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6] truncate sm:max-w-[200px] md:max-w-[280px] group-hover:text-[#DE8626] transition-colors">
                        {activeRestaurant?.restaurantName || 'Select Outlet'}
                      </h2>
                      {restaurants.length > 1 && (
                        <ChevronDown className="h-3 w-3 text-[#667085] group-hover:text-[#DE8626] transition-colors shrink-0" />
                      )}
                    </button>

                    {/* Outlet Switcher Popover */}
                    {outletMenuOpen && (
                      <div className="absolute left-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FFFFFF] dark:bg-[#1B2127] p-2 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                        <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#E7E1DA]/60 dark:border-[#2B3540]/60 mb-1">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#667085]">
                            Switch Outlet ({restaurants.length})
                          </span>
                          <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Live
                          </span>
                        </div>

                        {/* Search Input for Outlets */}
                        {restaurants.length > 3 && (
                          <div className="relative my-1 px-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#667085] pointer-events-none" />
                            <input
                              type="text"
                              value={outletSearch}
                              onChange={(e) => setOutletSearch(e.target.value)}
                              placeholder="Type to search outlet..."
                              className="w-full h-8 rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] pl-8 pr-7 text-xs font-medium text-[#1E2930] dark:text-[#F3F4F6] outline-none focus:border-[#DE8626]"
                            />
                            {outletSearch && (
                              <button
                                type="button"
                                onClick={() => setOutletSearch('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#1E2930] p-0.5"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}

                        <div className="max-h-60 overflow-y-auto space-y-1">
                          {filteredRestaurants.length === 0 ? (
                            <div className="py-4 text-center text-xs text-[#667085]">
                              No outlets matching &quot;{outletSearch}&quot;
                            </div>
                          ) : (
                            filteredRestaurants.map((r: any) => {
                            const isSelected = r.restaurantId === activeRestaurant?.restaurantId;
                            return (
                              <button
                                key={r.restaurantId}
                                onClick={() => handleSelectRestaurant(r)}
                                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors text-left ${
                                  isSelected
                                    ? 'bg-amber-500/10 font-bold text-[#DE8626]'
                                    : 'text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <div className="truncate min-w-0 pr-2">
                                  <p className="truncate font-bold">{r.restaurantName}</p>
                                  <p className="text-[10px] text-[#667085] truncate">{r.address || r.city || 'Outlet'}</p>
                                </div>
                                {isSelected && <Check className="h-4 w-4 shrink-0 text-[#DE8626]" />}
                              </button>
                            );
                          }))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Subtitle Row: Operating Status Pill + Contextual Page Info */}
                  <div className="flex items-center gap-1.5 text-xs">
                    {/* Operating Status Pill (Clickable) */}
                    <button
                      type="button"
                      onClick={() => setOperatingModalOpen(true)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold tracking-wide transition-all cursor-pointer shrink-0 shadow-2xs ${
                        operatingStatus?.status === 'OPEN' || (!operatingStatus?.status && operatingStatus?.isOpen) || (!operatingStatus && activeRestaurant?.isActive !== false)
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                          : operatingStatus?.status === 'PAUSED'
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/20'
                          : 'bg-red-500/10 text-red-700 dark:text-red-400 border border-red-500/30 hover:bg-red-500/20'
                      }`}
                      title="Manage Store Operating Status (Open / Pause / Close)"
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          operatingStatus?.status === 'OPEN' || (!operatingStatus?.status && operatingStatus?.isOpen) || (!operatingStatus && activeRestaurant?.isActive !== false)
                            ? 'bg-emerald-500 animate-pulse'
                            : operatingStatus?.status === 'PAUSED'
                            ? 'bg-amber-500 animate-pulse'
                            : 'bg-red-500'
                        }`}
                      />
                      <span>
                        {operatingStatus?.status === 'OPEN' || (!operatingStatus?.status && operatingStatus?.isOpen)
                          ? 'OPEN'
                          : operatingStatus?.status === 'PAUSED'
                          ? 'PAUSED'
                          : 'CLOSED'}
                      </span>
                    </button>

                    <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate max-w-[200px] md:max-w-[260px]">
                      <span>•</span>
                      <span>{getPageSubtitle()}</span>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Clean SaaS Telemetry & Header Utilities */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Live Sync Status Indicator Button */}
            <div className="hidden md:block relative" ref={liveSyncMenuRef}>
              <button
                type="button"
                onClick={() => setLiveSyncMenuOpen((o) => !o)}
                className={`hidden md:flex h-9 items-center gap-1.5 px-3 rounded-xl border text-xs font-semibold transition-all ${
                  isLiveConnected
                    ? 'bg-[#EBF9EE] border-[#CBEAD4] text-[#087A50] hover:bg-[#DCF4E3] dark:bg-emerald-500/10 dark:border-emerald-500/25 dark:text-emerald-400'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309] hover:bg-[#FEF3C7] dark:bg-amber-500/10 dark:border-amber-500/25 dark:text-amber-300'
                }`}
                title={isLiveConnected ? 'Connected to Menza Live Real-Time Gateway' : 'Click to inspect / reconnect Live Gateway'}
              >
                {isLiveConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                <span className="hidden 2xl:inline">{isLiveConnected ? 'Live Sync' : 'Connecting'}</span>
              </button>

              {liveSyncMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-3.5 shadow-2xl z-50 space-y-2.5 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">Real-Time Gateway</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isLiveConnected
                          ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4]'
                          : 'bg-[#FFEBD6] text-[#B45309] border border-[#E87916]/30'
                      }`}
                    >
                      {isLiveConnected ? 'Connected' : 'Standby'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {isLiveConnected
                      ? `SignalR live order & KDS updates active for Outlet #${currentRestId}.`
                      : 'Gateway sync is reconnecting. Tap below to trigger immediate reconnection.'}
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      setLiveSyncMenuOpen(false);
                      if (currentRestId > 0) {
                        try {
                          await startPosSignalRConnection(currentRestId);
                          setIsLiveConnected(true);
                        } catch {
                          setIsLiveConnected(false);
                        }
                      }
                      router.refresh();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] py-2 text-xs font-bold text-white shadow-xs hover:opacity-95"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reconnect & Refresh Sync</span>
                  </button>
                </div>
              )}
            </div>

            {/* Today's Sales Telemetry Pill (Navigates to Today's Orders) */}
            {!isSuperAdmin && !isSalesPerson && (
              <button
                type="button"
                onClick={() => router.push('/orders')}
                title={`Today's Sales: ₹${todaySales.revenue.toLocaleString('en-IN')} across ${todaySales.orderCount} orders • View Today's Orders`}
                className="hidden xl:inline-flex h-9 items-center gap-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F5F7F6] dark:bg-[#11151B] hover:border-[#087A50]/40 px-3 text-xs transition-colors cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5 text-[#087A50] dark:text-emerald-400 shrink-0" />
                <span className="text-[#64748B] dark:text-[#94A3B8] font-medium">Today:</span>
                <strong className="font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  ₹{todaySales.revenue.toLocaleString('en-IN')}
                </strong>
              </button>
            )}

            {/* Prepaid Platform Fee Wallet Pill (Unified h-9 styling) */}
            {!isSuperAdmin && !isSalesPerson && currentRestId > 0 && (
              <WalletBalanceWidget
                restaurantId={currentRestId}
                variant="pill"
                onPress={() => setWalletModalOpen(true)}
              />
            )}

            {/* Real-time Order Alerts Notification Bell Button */}
            <div className="relative" ref={notifMenuRef}>
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(!notifDrawerOpen)}
                className={`relative flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-xl transition-colors ${
                  unreadCount > 0
                    ? 'text-[#E87916] bg-[#FFF5EB] dark:bg-orange-500/10'
                    : 'text-[#172033] dark:text-[#CBD5E1] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                title={`Order Notifications, ${unreadCount} unread`}
              >
                {unreadCount > 0 ? (
                  <BellRing className="h-[18px] w-[18px] text-[#E87916]" />
                ) : (
                  <Bell className="h-[18px] w-[18px]" />
                )}
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#DC2626] ring-2 ring-white dark:ring-[#161B22]" />
                )}
              </button>

              {/* Notification Drawer Popover */}
              {notifDrawerOpen && (
                <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 w-auto sm:w-96 rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FFFFFF] dark:bg-[#1B2127] shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between border-b border-[#E7E1DA] dark:border-[#2B3540] px-4 py-3.5 bg-[#FAF7F2] dark:bg-[#151A20]">
                    <div className="flex items-center gap-2">
                      <Bell className="h-4 w-4 text-[#DE8626]" />
                      <span className="text-xs font-bold uppercase tracking-wider">Live Order Alerts</span>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllAsRead}
                        className="text-[11px] font-semibold text-[#DE8626] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E7E1DA]/60 dark:divide-[#2B3540]/60">
                    {notifications.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#667085] dark:text-[#94A3B8]">
                        No active order alerts
                      </div>
                    ) : (
                      notifications.slice(0, 15).map((n) => {
                        const statusUpper = String(n.orderStatus || '').toUpperCase();
                        const isBill = n.eventType === 'REQUEST_BILL' || statusUpper === 'BILL_REQUESTED';
                        const isWater = n.eventType === 'REQUEST_WATER' || statusUpper === 'WATER_REQUESTED';
                        const isWaiter = n.eventType === 'CALL_WAITER' || statusUpper === 'WAITER_CALLED' || statusUpper === 'ATTEND_COUNTER';
                        const isCancelled = n.eventType === 'CANCELLED' || statusUpper === 'CANCELLED';
                        const isSettled = n.eventType === 'SETTLED' || statusUpper === 'SETTLED' || statusUpper === 'COMPLETED' || statusUpper === 'PAID';
                        const isReady = statusUpper === 'READY';
                        const isPreparing = statusUpper === 'PREPARING' || statusUpper === 'COOKING';
                        const isOutForDelivery = statusUpper === 'OUTFORDELIVERY' || statusUpper === 'OUT_FOR_DELIVERY' || statusUpper === 'DISPATCHED';
                        const isDeliveryFailed = statusUpper === 'DELIVERYFAILED' || statusUpper === 'DELIVERY_FAILED';
                        const isDelivered = statusUpper === 'DELIVERED';
                        const isServed = statusUpper === 'SERVED' || isDelivered;
                        const isAddOn = Boolean(n.isAddOn);
                        const isNewOrder = n.eventType === 'NEW_ORDER' && !isAddOn;
                        const notifOrderMeta = {
                          tableId: n.tableId,
                          tableName: n.tableName,
                          orderTypeId: n.orderTypeId,
                          orderTypeName: n.orderTypeName || n.deliveryType,
                          isDeliveryOrder: n.isDeliveryOrder,
                          isHomeDelivery: n.isHomeDelivery,
                        };
                        const displayLocation =
                          isBill || isWater || isWaiter
                            ? n.tableName
                            : resolveKotTableName(notifOrderMeta) || resolveOrderTypeLabel(notifOrderMeta);

                        const badgeLabel = isBill
                          ? 'Pre-Bill'
                          : isWater
                          ? 'Water'
                          : isWaiter
                          ? 'Waiter Call'
                          : isCancelled || isDeliveryFailed
                          ? isDeliveryFailed ? 'Delivery Failed' : 'Cancelled'
                          : isSettled
                          ? 'Settled'
                          : isOutForDelivery
                          ? 'Out for Delivery'
                          : isDelivered
                          ? 'Delivered'
                          : isReady
                          ? 'Ready'
                          : isPreparing
                          ? 'Preparing'
                          : isServed
                          ? 'Served'
                          : isAddOn
                          ? `Add-On${n.roundNumber ? ` #${n.roundNumber}` : ''}`
                          : isNewOrder
                          ? 'New Order'
                          : n.orderStatus;

                        return (
                          <div
                            key={n.id}
                            onClick={() => {
                              markAsRead(n.id);
                              setNotifDrawerOpen(false);
                              if (isBill || isWaiter || isWater) {
                                router.push('/tables');
                              } else if (isPreparing || isReady) {
                                router.push('/kitchen');
                              } else {
                                router.push('/orders');
                              }
                            }}
                            className={`p-3 text-xs transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 ${
                              !n.isRead
                                ? isBill || isCancelled
                                  ? 'bg-rose-500/5'
                                  : isWater || isPreparing
                                  ? 'bg-sky-500/5'
                                  : isSettled || isReady || isServed
                                  ? 'bg-emerald-500/5'
                                  : 'bg-amber-500/5'
                                : ''
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-bold text-[#1E2930] dark:text-[#F3F4F6]">
                                {n.orderId > 0 ? `#${n.orderId} • ` : ''}{displayLocation}
                              </span>
                              <span
                                className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                  isBill || isCancelled
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                                    : isWater || isPreparing
                                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/20'
                                    : isSettled || isReady || isServed
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                    : isWaiter
                                    ? 'bg-amber-500/15 text-[#DE8626] border border-amber-500/20'
                                    : 'bg-amber-500/10 text-[#DE8626]'
                                }`}
                              >
                                {badgeLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] line-clamp-1">{n.itemsSummary}</p>
                            <div className="mt-1 flex items-center justify-between text-[10px] text-[#667085]">
                              <span>{n.totalAmount > 0 ? `₹${n.totalAmount.toLocaleString('en-IN')} • ` : ''}{n.customerName}</span>
                              <span>{new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Quick Bluetooth / Thermal Printer Status Action (Topbar on >= sm, inside Profile menu on mobile) */}
            {!isSuperAdmin && !isSalesPerson && (
              <div className="hidden sm:block relative" ref={printerMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    syncAppPrinterStatus();
                    setPrinterMenuOpen((o) => !o);
                  }}
                  className="relative flex items-center justify-center h-9 w-9 rounded-xl text-[#172033] dark:text-[#CBD5E1] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  title="Thermal Printer Status & Quick Controls"
                >
                  <Printer className="h-[18px] w-[18px]" />
                  <span
                    className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-[#161B22] ${
                      printerMeta.bleConnected || printerMeta.serialConnected
                        ? 'bg-[#16A34A]'
                        : printerMeta.hasSavedBle
                        ? 'bg-[#F59E0B]'
                        : 'bg-[#CBD5E1] dark:bg-[#475569]'
                    }`}
                  />
                </button>

                {printerMenuOpen && (
                  <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 w-auto sm:w-72 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-3.5 shadow-2xl z-50 space-y-2.5 animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-1.5">
                        <Printer className="h-3.5 w-3.5 text-[#E87916]" />
                        <span>Thermal Printer</span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          printerMeta.bleConnected || printerMeta.serialConnected
                            ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4]'
                            : printerMeta.hasSavedBle
                            ? 'bg-[#FFEBD6] text-[#B45309] border border-[#E87916]/30'
                            : 'bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] border border-[#E8E5DF] dark:border-[#26323E]'
                        }`}
                      >
                        {printerMeta.bleConnected || printerMeta.serialConnected
                          ? 'Connected'
                          : printerMeta.hasSavedBle
                          ? 'Saved (Offline)'
                          : 'Standby'}
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] p-2.5 text-[11px] space-y-1">
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">Channel:</span>
                        <span className="font-bold text-[#172033] dark:text-[#F8FAFC] capitalize">
                          {printerMeta.channel.replace('_', ' ')}
                        </span>
                      </div>
                      {printerMeta.deviceName && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#64748B]">Device:</span>
                          <span className="font-bold text-[#172033] dark:text-[#F8FAFC] truncate">
                            {printerMeta.deviceName}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {printerMeta.hasSavedBle && !printerMeta.bleConnected && (
                        <button
                          type="button"
                          disabled={printerMeta.reconnecting}
                          onClick={async () => {
                            setPrinterMeta((p) => ({ ...p, reconnecting: true }));
                            await WebPrinterService.reconnectBluetooth().catch(() => {});
                            syncAppPrinterStatus();
                            setPrinterMeta((p) => ({ ...p, reconnecting: false }));
                          }}
                          className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] py-2 text-xs font-bold text-white shadow-xs disabled:opacity-60"
                        >
                          <Bluetooth className="h-3.5 w-3.5" />
                          <span>{printerMeta.reconnecting ? 'Reconnecting...' : 'Reconnect Bluetooth'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setPrinterMenuOpen(false);
                          router.push('/settings/printer');
                        }}
                        className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        <span>Open Printer Setup</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Day / Night Theme Toggle Button (Topbar on >= sm, inside Profile menu on mobile) */}
            <button
              type="button"
              onClick={toggleTheme}
              className="hidden sm:flex items-center justify-center h-9 w-9 rounded-xl text-[#172033] dark:text-[#CBD5E1] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              title={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
            >
              {isDark ? <Sun className="h-[18px] w-[18px] text-[#F59E0B]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            {/* Fullscreen Kiosk Mode Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Kiosk Fullscreen Mode'}
              className="hidden sm:flex items-center justify-center h-9 w-9 rounded-xl text-[#172033] dark:text-[#CBD5E1] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              {isFullscreen ? <Minimize2 className="h-[18px] w-[18px]" /> : <Maximize2 className="h-[18px] w-[18px]" />}
            </button>

            {/* Quick Staff Lock Terminal Button */}
            {!isSuperAdmin && !isSalesPerson && (
              <button
                type="button"
                onClick={lockToPinScreen}
                title="Lock Terminal • Fast Multi-Staff PIN Switch"
                className="hidden sm:flex items-center justify-center h-9 w-9 rounded-xl text-[#64748B] hover:text-[#DC2626] hover:bg-red-500/5 transition-colors"
              >
                <Lock className="h-4 w-4" />
              </button>
            )}

            {/* User Profile Avatar / Dropdown */}
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className="flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-0.5 sm:pr-1 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                title="User Profile & Quick Actions"
              >
                <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#F97316] to-[#C65D18] text-[11px] sm:text-xs font-bold text-white shadow-2xs">
                  {(activeStaffName || user?.name) ? (activeStaffName || user?.name || '').slice(0, 2).toUpperCase() : 'QU'}
                </span>
                <ChevronDown className="hidden xs:block h-3.5 w-3.5 text-[#64748B]" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FFFFFF] dark:bg-[#1B2127] p-2 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-2 border-b border-[#E7E1DA]/60 dark:border-[#2B3540]/60 mb-1">
                    <p className="text-xs font-bold text-[#1E2930] dark:text-[#F3F4F6] truncate">
                      {user?.name || user?.mobile || 'Admin'}
                    </p>
                    <p className="text-[10px] text-[#DE8626] font-semibold uppercase tracking-wider">
                      {roleName}
                    </p>
                  </div>
                  {/* Mobile-only header utilities moved from crowded topbar (< 640px) */}
                  <div className="sm:hidden border-b border-[#E7E1DA]/60 dark:border-[#2B3540]/60 pb-1 mb-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        toggleTheme();
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        {isDark ? <Sun className="h-3.5 w-3.5 text-[#F59E0B]" /> : <Moon className="h-3.5 w-3.5 text-[#64748B]" />}
                        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
                      </span>
                    </button>
                    {!isSuperAdmin && !isSalesPerson && (
                      <Link
                        href="/settings/printer"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          <Printer className="h-3.5 w-3.5 text-[#E87916]" />
                          <span>Thermal Printer</span>
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                            printerMeta.bleConnected || printerMeta.serialConnected
                              ? 'bg-[#EDF9F0] text-[#087A50]'
                              : printerMeta.hasSavedBle
                              ? 'bg-[#FFEBD6] text-[#B45309]'
                              : 'bg-black/5 dark:bg-white/10 text-[#64748B]'
                          }`}
                        >
                          {printerMeta.bleConnected || printerMeta.serialConnected
                            ? 'Live'
                            : printerMeta.hasSavedBle
                            ? 'Saved'
                            : 'Setup'}
                        </span>
                      </Link>
                    )}
                  </div>
                  {!isSuperAdmin && !isSalesPerson && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        lockToPinScreen();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] hover:bg-amber-500/10 hover:text-[#DE8626] transition-colors"
                    >
                      <Lock className="h-3.5 w-3.5 text-[#DE8626]" />
                      <span>Lock Terminal (PIN)</span>
                    </button>
                  )}
                  {!isSuperAdmin && !isSalesPerson && currentRestId > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        openRenewalModal(undefined, 'renew');
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Crown className="h-3.5 w-3.5 text-[#DE8626]" />
                        <span>Subscription Details</span>
                      </span>
                      {daysRemaining > 0 && (
                        <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-[#DE8626]">
                          {daysRemaining}d
                        </span>
                      )}
                    </button>
                  )}
                  <Link
                    href="/settings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <Settings className="h-3.5 w-3.5 text-[#667085]" />
                    <span>Store Settings</span>
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-red-600 hover:bg-red-500/10 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Global Floating Toast Alert for Real-Time Orders, Status Updates & Service Requests */}
        {latestIncomingOrder && (() => {
          const statusUpper = String(latestIncomingOrder.orderStatus || '').toUpperCase();
          const isBillRequest = latestIncomingOrder.eventType === 'REQUEST_BILL' || statusUpper === 'BILL_REQUESTED';
          const isWaiterCall =
            latestIncomingOrder.eventType === 'CALL_WAITER' ||
            statusUpper === 'WAITER_CALLED' ||
            statusUpper === 'ATTEND_COUNTER';
          const isWaterRequest = latestIncomingOrder.eventType === 'REQUEST_WATER' || statusUpper === 'WATER_REQUESTED';
          const isServiceCall = isBillRequest || isWaiterCall || isWaterRequest;
          const isCancelled = latestIncomingOrder.eventType === 'CANCELLED' || statusUpper === 'CANCELLED';
          const isSettled =
            latestIncomingOrder.eventType === 'SETTLED' ||
            statusUpper === 'SETTLED' ||
            statusUpper === 'COMPLETED';
          const isReady = statusUpper === 'READY';
          const isPreparing = statusUpper === 'PREPARING' || statusUpper === 'COOKING';
          const isOutForDelivery = statusUpper === 'OUTFORDELIVERY' || statusUpper === 'OUT_FOR_DELIVERY' || statusUpper === 'DISPATCHED';
          const isDeliveryFailed = statusUpper === 'DELIVERYFAILED' || statusUpper === 'DELIVERY_FAILED';
          const isDelivered = statusUpper === 'DELIVERED';
          const isServed = statusUpper === 'SERVED' || isDelivered;
          const isAddOn = Boolean(latestIncomingOrder.isAddOn);
          const isStatusChanged = latestIncomingOrder.eventType === 'STATUS_CHANGED' && !isAddOn;
          const toastOrderMeta = {
            tableId: latestIncomingOrder.tableId,
            tableName: latestIncomingOrder.tableName,
            orderTypeId: latestIncomingOrder.orderTypeId,
            orderTypeName: latestIncomingOrder.orderTypeName || latestIncomingOrder.deliveryType,
            isDeliveryOrder: latestIncomingOrder.isDeliveryOrder,
            isHomeDelivery: latestIncomingOrder.isHomeDelivery,
          };
          const toastLocation = isServiceCall
            ? (latestIncomingOrder.tableName || 'Table')
            : resolveKotTableName(toastOrderMeta) || resolveOrderTypeLabel(toastOrderMeta);

          const toastTitle = isBillRequest
            ? 'Pre-Bill Requested!'
            : isWaterRequest
            ? 'Water Refill Requested!'
            : isWaiterCall
            ? 'Guest Calling Waiter!'
            : isCancelled
            ? 'Order Cancelled!'
            : isDeliveryFailed
            ? 'Delivery Failed!'
            : isSettled
            ? 'Order Settled & Paid!'
            : isOutForDelivery
            ? 'Order Out for Delivery!'
            : isDelivered
            ? 'Order Delivered!'
            : isReady
            ? 'Order Ready to Serve!'
            : isPreparing
            ? 'Kitchen Preparing Order'
            : isServed
            ? 'Order Served'
            : isAddOn
            ? `New Add-On KOT${latestIncomingOrder.roundNumber ? ` (Round #${latestIncomingOrder.roundNumber})` : ''}!`
            : isStatusChanged
            ? `Order Status • ${latestIncomingOrder.orderStatus}`
            : 'New Incoming Order!';

          const borderTheme = isBillRequest || isCancelled
            ? 'border-rose-500/50 bg-[#FFFFFF] dark:bg-[#1C1417] shadow-rose-500/20'
            : isWaterRequest || isPreparing || isStatusChanged
            ? 'border-sky-500/50 bg-[#FFFFFF] dark:bg-[#111922] shadow-sky-500/20'
            : isSettled || isReady || isServed
            ? 'border-emerald-500/50 bg-[#FFFFFF] dark:bg-[#111F19] shadow-emerald-500/20'
            : 'border-amber-500/50 bg-[#FFFFFF] dark:bg-[#1F1812] shadow-amber-500/20';

          const iconTheme = isBillRequest || isCancelled
            ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
            : isWaterRequest || isPreparing || isStatusChanged
            ? 'bg-sky-500/20 text-sky-600 dark:text-sky-400'
            : isSettled || isReady || isServed
            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
            : 'bg-amber-500/20 text-[#DE8626]';

          const titleTextColor = isBillRequest || isCancelled
            ? 'text-rose-600 dark:text-rose-400'
            : isWaterRequest || isPreparing || isStatusChanged
            ? 'text-sky-600 dark:text-sky-400'
            : isSettled || isReady || isServed
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-[#DE8626]';

          return (
            <div
              className={`fixed top-20 inset-x-3 sm:inset-x-auto sm:right-4 z-50 flex w-auto sm:w-96 items-start gap-3 rounded-2xl border p-4 shadow-2xl transition-all ${borderTheme}`}
            >
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconTheme}`}>
                {isBillRequest ? (
                  <Receipt className="h-5 w-5 animate-pulse" />
                ) : isCancelled ? (
                  <AlertCircle className="h-5 w-5" />
                ) : isSettled || isServed ? (
                  <Check className="h-5 w-5" />
                ) : isReady || isPreparing || isAddOn ? (
                  <ChefHat className="h-5 w-5" />
                ) : isWaterRequest ? (
                  <Sparkles className="h-5 w-5 text-sky-500" />
                ) : isWaiterCall ? (
                  <Bell className="h-5 w-5 animate-bounce" />
                ) : (
                  <BellRing className="h-5 w-5 animate-bounce" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <p className={`text-xs font-bold uppercase tracking-wider ${titleTextColor}`}>
                    {toastTitle}
                  </p>
                  <button
                    onClick={dismissBanner}
                    className="rounded-lg p-1 text-[#667085] hover:bg-black/5"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-sm font-bold text-[#1E2930] dark:text-[#F3F4F6]">
                  {toastLocation} {latestIncomingOrder.orderId > 0 ? `• Order #${latestIncomingOrder.orderId}` : ''}
                </p>
                <p className="text-xs text-[#667085] dark:text-[#94A3B8] line-clamp-1">
                  {latestIncomingOrder.itemsSummary}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  {isBillRequest ? (
                    <>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push('/tables');
                        }}
                        className="rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1 text-xs font-bold text-white shadow-sm"
                      >
                        Settle Bill
                      </button>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push('/pos');
                        }}
                        className="rounded-lg border border-[#E7E1DA] dark:border-[#2B3540] px-3 py-1 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5"
                      >
                        Open POS
                      </button>
                    </>
                  ) : isServiceCall ? (
                    <>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push('/tables');
                        }}
                        className="rounded-lg bg-[#DE8626] hover:bg-[#C4721C] px-3 py-1 text-xs font-bold text-white shadow-sm"
                      >
                        View Table
                      </button>
                      <button
                        onClick={dismissBanner}
                        className="rounded-lg border border-[#E7E1DA] dark:border-[#2B3540] px-3 py-1 text-xs font-semibold text-[#667085] hover:bg-black/5"
                      >
                        Acknowledge
                      </button>
                    </>
                  ) : isPreparing || isReady ? (
                    <>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push('/kitchen');
                        }}
                        className="rounded-lg bg-sky-600 hover:bg-sky-700 px-3 py-1 text-xs font-bold text-white shadow-sm"
                      >
                        Open KDS
                      </button>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push('/orders');
                        }}
                        className="rounded-lg border border-[#E7E1DA] dark:border-[#2B3540] px-3 py-1 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5"
                      >
                        View Orders
                      </button>
                    </>
                  ) : isSettled || isCancelled || isServed ? (
                    <>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push('/orders');
                        }}
                        className="rounded-lg border border-[#E7E1DA] dark:border-[#2B3540] px-3 py-1 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] hover:bg-black/5"
                      >
                        View Orders
                      </button>
                      {latestIncomingOrder.totalAmount > 0 && (
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          ₹{latestIncomingOrder.totalAmount.toLocaleString('en-IN')}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          dismissBanner();
                          router.push(pathname === '/pos' ? '/orders' : '/pos');
                        }}
                        className="rounded-lg bg-[#DE8626] px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-[#C4721C]"
                      >
                        {pathname === '/pos' ? 'View Orders' : 'Open in POS'}
                      </button>
                      {latestIncomingOrder.totalAmount > 0 && (
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          ₹{latestIncomingOrder.totalAmount.toLocaleString('en-IN')}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Sticky Subscription Grace Period / Expiration Notice */}
        <SubscriptionGraceBanner />

        {/* Viewport Content */}
        <main
          className={`flex-1 min-h-0 min-w-0 ${
            pathname === '/pos' ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'
          } ${isMobileKeyboardOpen ? 'pb-0' : 'pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0'}`}
        >
          {children}
        </main>

        {/* 4. Mobile Bottom Navigation Bar (< 1024px) */}
        {!isMobileKeyboardOpen && (
          <nav className="fixed bottom-0 inset-x-0 z-40 flex min-h-16 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] items-center justify-around border-t border-[#E8E2D9] dark:border-[#26323E] bg-[#FFFFFF]/95 dark:bg-[#161B22]/95 backdrop-blur-md px-2 lg:hidden shadow-lg">
            {mobileNavItems.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              return (
                <button
                  key={item.href}
                  onClick={() => router.push(item.href)}
                  className={`relative flex flex-col items-center justify-center gap-1 flex-1 py-1 transition-colors ${
                    isActive ? 'text-[#DE8626] font-bold' : 'text-[#667085] dark:text-[#94A3B8] hover:text-[#1E2930]'
                  }`}
                >
                  {isActive && (
                    <span className="absolute -top-1.5 h-1 w-8 rounded-full bg-[#DE8626]" />
                  )}
                  <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.5]' : ''}`} />
                  <span className="text-[10px] tracking-tight">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Live Printing Status Toaster */}
        {printNotice && (() => {
          const isPrinting = printNotice.type === 'printing';
          const isSuccess = printNotice.type === 'success';
          const isError = printNotice.type === 'error';
          const isSkipped = printNotice.type === 'skipped_no_direct_printer';
          const borderClass = isSuccess
            ? 'border-emerald-300 dark:border-emerald-800'
            : isError
            ? 'border-rose-300 dark:border-rose-800'
            : isPrinting
            ? 'border-blue-300 dark:border-blue-800'
            : 'border-amber-300 dark:border-amber-800';
          const iconBgClass = isSuccess
            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            : isError
            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
            : isPrinting
            ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
            : 'bg-amber-500/10 text-[#DE8626]';
          return (
            <div
              role="status"
              aria-live="polite"
              className={`fixed bottom-20 lg:bottom-5 right-4 z-[60] max-w-sm rounded-2xl border ${borderClass} bg-white dark:bg-[#1B2127] shadow-xl px-4 py-3 flex items-start gap-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200`}
            >
              <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${iconBgClass}`}>
                {isPrinting ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : isSuccess ? (
                  <Check className="h-3.5 w-3.5" />
                ) : isError ? (
                  <AlertCircle className="h-3.5 w-3.5" />
                ) : (
                  <Printer className="h-3.5 w-3.5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#667085] dark:text-[#94A3B8]">
                  {isPrinting
                    ? 'Printing...'
                    : isSuccess
                    ? printNotice.channel
                      ? `Printed • ${printNotice.channel}`
                      : 'Printed'
                    : isError
                    ? 'Print Failed'
                    : isSkipped
                    ? 'Auto-Print Skipped'
                    : 'Print Notice'}
                </p>
                <p className="text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] leading-snug mt-0.5">
                  {printNotice.message}
                </p>
                {(isSkipped || isError) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrintNotice(null);
                      router.push('/settings/printer');
                    }}
                    className="mt-1 text-[11px] font-bold text-[#DE8626] hover:underline"
                  >
                    Open Printer Settings →
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPrintNotice(null)}
                className="rounded-lg p-0.5 text-[#667085] hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Dismiss print notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })()}

        {/* Store Shift / Operating Timings Modal */}
        {shiftModalOpen && (
          <StoreShiftModal
            isOpen={shiftModalOpen}
            onClose={() => setShiftModalOpen(false)}
            restaurantId={currentRestId}
            restaurantName={activeRestaurant?.restaurantName || 'Restaurant'}
            currentStatus={operatingStatus}
            onStatusUpdated={(newStatus) => setOperatingStatus(newStatus)}
          />
        )}

        {/* Store Operating Status Modal (Open / Pause 30m / Pause 60m / Close) */}
        {!isSuperAdmin && currentRestId > 0 && (
          <StoreOperatingStatusModal
            isOpen={operatingModalOpen}
            onClose={() => setOperatingModalOpen(false)}
            restaurantId={currentRestId}
            restaurantName={activeRestaurant?.restaurantName || 'Menza Outlet'}
            status={operatingStatus}
            onStatusUpdated={(newStatus) => setOperatingStatus(newStatus)}
          />
        )}

        {/* Subscription Expiration / Renewal Paywall Blocker */}
        <SubscriptionBlockerModal />

        {/* Prepaid Platform Fee Wallet Recharge Modal */}
        {walletModalOpen && (
          <WalletRechargeModal
            isOpen={walletModalOpen}
            onClose={() => setWalletModalOpen(false)}
            restaurantId={currentRestId}
          />
        )}
      </div>
    </div>
  );
};
