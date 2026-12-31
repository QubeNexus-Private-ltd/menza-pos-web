'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ChefHat,
  Plus,
  Flame,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Power,
  Settings2,
  X,
  Trash2,
  UtensilsCrossed,
  Sparkles,
  Printer,
  Zap,
  Keyboard,
  Search,
  Check,
  Bell,
  Tag,
  Maximize2,
  Minimize2,
  LayoutGrid,
  Columns,
  CheckSquare,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { FeatureGate } from '@/components/subscription/FeatureGate';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { usePrinterStore } from '@shared/presentation/state/usePrinterStore';
import { WebKitchenService, KitchenStationDTO, CreateKitchenStationModel } from '@/services/kitchenService';
import { WebPrinterService } from '@/services/webPrinterService';
import { OrderRemoteDataSource } from '@shared/data/datasources/OrderRemoteDataSource';
import { OrderMaster } from '@shared/domain/models/Order';
import {
  isDeliveryOrder,
  isSelfPickupOrder,
  resolveOrderTypeLabel,
  resolveKotTableName,
  buildDeliveryReceiptExtras,
} from '@shared/domain/utils/deliveryHelpers';
import { parseUtcDate, formatToIstTime } from '@shared/core/utils/formatters';
import {
  startPosSignalRConnection,
  onPosOrderCreated,
  onPosOrderStatusChanged,
  onKitchenStatusChanged,
  onPosOrderSettled,
  onSignalRReconnected,
} from '@/lib/signalr/signalrService';
import {
  getNextRecommendedStatus,
  OrderStatuses,
  isOrderSettled as isOrderCanonicalSettled,
  shouldPromptHandoverOtp,
} from '@/lib/utils/orderStatusEngine';
import { HandoverOtpModal } from '@/components/orders/HandoverOtpModal';
import { DeliveryDetailsCard } from '@/components/orders/DeliveryDetailsCard';
import {
  KdsAudioMode,
  KdsVoiceLanguage,
  KdsVoiceSettings,
  KdsOrderAnnouncementPayload,
  DEFAULT_KDS_VOICE_SETTINGS,
  MAX_MANUAL_REPLAYS_PER_STAGE,
  loadKdsVoiceSettings,
  saveKdsVoiceSettings,
  unlockKitchenAudio,
  announceKitchenEvent,
  replayKitchenEvent,
  loadManualReplayCounts,
  saveManualReplayCounts,
  testKitchenVoice,
} from '@/lib/sound/kitchenVoiceAnnouncer';

const orderDataSource = new OrderRemoteDataSource();

type KdsStageFilter = 'ACTIVE_KITCHEN' | 'NEW' | 'PREPARING' | 'READY' | 'SERVED';
type KdsDensity = 'comfortable' | 'compact' | 'focus';

/** Custom PA Voice Announcer Emblem — conveys live voice broadcast / chime / mute clearly at kitchen glance */
const VoiceAnnouncerIcon: React.FC<{
  variant: 'voice' | 'chime' | 'mute' | 'replay' | 'replayDone';
  className?: string;
}> = ({ variant, className = 'h-4 w-4' }) => {
  if (variant === 'mute' || variant === 'replayDone') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M11 5.5L6.8 9H4a1.5 1.5 0 0 0-1.5 1.5v3A1.5 1.5 0 0 0 4 15h2.8l4.2 3.5a.75.75 0 0 0 1.2-.6V6.1a.75.75 0 0 0-1.2-.6Z"
          fill="currentColor"
          fillOpacity="0.22"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M16 9.5l5 5M21 9.5l-5 5"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 'chime') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 14.5c0-3.3-2.4-6-6-6s-6 2.7-6 6c0 1.7-.7 2.8-1.4 3.5-.3.3-.1.9.4.9h14c.5 0 .7-.6.4-.9-.7-.7-1.4-1.8-1.4-3.5Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M10.2 20.5a2 2 0 0 0 3.6 0M12 5V3.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M4.8 7.5A9 9 0 0 1 8 5.2M19.2 7.5A9 9 0 0 0 16 5.2"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // 'voice' or 'replay' — studio PA megaphone + acoustic arcs
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 10.2a1.7 1.7 0 0 0-1.7 1.7v.2a1.7 1.7 0 0 0 1.7 1.7h2l5.8 3.8a.9.9 0 0 0 1.4-.75V7.15a.9.9 0 0 0-1.4-.75l-5.8 3.8h-2Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M7 14l1.1 4.1a1.2 1.2 0 0 0 1.15.9h.85a1 1 0 0 0 .96-1.27L10.3 15"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 9.2a4.2 4.2 0 0 1 0 5.6"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M19.2 6.8a7.4 7.4 0 0 1 0 10.4"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeOpacity="0.72"
      />
    </svg>
  );
};

/** High-Fidelity Kitchen Order Ticket Skeleton for fluid loading transitions */
const KdsTicketSkeleton: React.FC = () => {
  return (
    <div className="rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] overflow-hidden flex flex-col justify-between bg-white dark:bg-[#1B2127] shadow-xs animate-pulse">
      {/* Header Skeleton */}
      <div className="px-4 py-3.5 border-b border-[#E7E1DA]/70 dark:border-[#2B3540]/70 bg-[#FAF7F2] dark:bg-[#151A20]">
        {/* Row 1: Destination Badge & SLA Timer Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="h-6 w-32 rounded-lg bg-black/10 dark:bg-white/10" />
          <div className="flex items-center gap-1.5">
            <div className="h-5 w-14 rounded-full bg-black/10 dark:bg-white/10" />
            <div className="h-5 w-16 rounded-full bg-black/10 dark:bg-white/10" />
          </div>
        </div>

        {/* Row 2: Token Pill & Station Badges */}
        <div className="mt-2.5 pt-2 border-t border-black/5 dark:border-white/5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-6 w-18 rounded-lg bg-[#DE8626]/20" />
            <div className="h-4 w-16 rounded bg-black/10 dark:bg-white/10" />
          </div>
          <div className="flex items-center gap-1">
            <div className="h-4 w-11 rounded-md bg-black/10 dark:bg-white/10" />
            <div className="h-4 w-9 rounded-md bg-black/10 dark:bg-white/10" />
          </div>
        </div>
      </div>

      {/* Items List Skeleton */}
      <div className="p-4 space-y-3.5 flex-1 divide-y divide-[#E7E1DA]/40 dark:divide-[#2B3540]/40">
        {[1, 2, 3].map((i) => (
          <div key={i} className="pt-3 first:pt-0 flex items-start gap-2.5">
            <div className="h-5 w-5 rounded-lg bg-black/10 dark:bg-white/10 shrink-0" />
            <div className="h-5 w-6 rounded bg-[#DE8626]/20 shrink-0" />
            <div className="flex-1 space-y-2">
              <div
                className="h-4 rounded bg-black/10 dark:bg-white/10"
                style={{ width: i === 1 ? '78%' : i === 2 ? '90%' : '65%' }}
              />
              {i === 2 && (
                <div className="h-3.5 w-1/2 rounded-md bg-amber-500/15" />
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Footer Skeleton */}
      <div className="p-3.5 border-t border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2]/80 dark:bg-[#151A20]/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="h-4 w-28 rounded bg-black/10 dark:bg-white/10" />
          <div className="h-6 w-20 rounded-xl bg-black/10 dark:bg-white/10" />
        </div>
        <div className="h-11 w-full rounded-2xl bg-black/10 dark:bg-white/10" />
      </div>
    </div>
  );
};

export default function KitchenKdsPage() {
  const { activeRestaurant, restaurants } = useAuthStore();
  const { paperWidth } = usePrinterStore();
  const currentRestId =
    activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);


  const [stations, setStations] = useState<KitchenStationDTO[]>([]);
  const [allOpenOrders, setAllOpenOrders] = useState<OrderMaster[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStationCode, setSelectedStationCode] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<KdsStageFilter>('ACTIVE_KITCHEN');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const [printingOrderId, setPrintingOrderId] = useState<number | null>(null);
  const [voiceSettings, setVoiceSettings] = useState<KdsVoiceSettings>(DEFAULT_KDS_VOICE_SETTINGS);
  const voiceSettingsRef = useRef<KdsVoiceSettings>(DEFAULT_KDS_VOICE_SETTINGS);
  const [manageStationsOpen, setManageStationsOpen] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [density, setDensity] = useState<KdsDensity>('comfortable');

  // Clean slate and show skeleton immediately upon restaurant switch
  useEffect(() => {
    setStations([]);
    setAllOpenOrders([]);
    setCheckedItems({});
    setSelectedStationCode('ALL');
    setLoading(true);
  }, [currentRestId]);


  // Load saved density preference
  useEffect(() => {
    try {
      const saved = localStorage.getItem('menza_kds_density') as KdsDensity;
      if (saved && ['comfortable', 'compact', 'focus'].includes(saved)) {
        setDensity(saved);
      }
    } catch {}
  }, []);

  const changeDensity = (newDensity: KdsDensity) => {
    setDensity(newDensity);
    try {
      localStorage.setItem('menza_kds_density', newDensity);
    } catch {}
  };

  // Fullscreen listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    } catch {}
  }, []);

  // Update elapsed timer every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Load saved KDS voice & audio preferences and unlock browser audio on first tap
  useEffect(() => {
    const loaded = loadKdsVoiceSettings();
    setVoiceSettings(loaded);
    voiceSettingsRef.current = loaded;

    const handleUnlock = () => unlockKitchenAudio();
    window.addEventListener('pointerdown', handleUnlock, { once: true });
    return () => window.removeEventListener('pointerdown', handleUnlock);
  }, []);

  const updateVoiceSettings = useCallback((patch: Partial<KdsVoiceSettings>) => {
    unlockKitchenAudio();
    setVoiceSettings((prev) => {
      const next = { ...prev, ...patch };
      voiceSettingsRef.current = next;
      saveKdsVoiceSettings(next);
      return next;
    });
  }, []);

  const [manualReplayCounts, setManualReplayCounts] = useState<Record<string, number>>({});
  const manualReplayCountsRef = useRef<Record<string, number>>({});
  const [latestAnnouncedTarget, setLatestAnnouncedTarget] = useState<{
    kind: 'new_order' | 'order_ready';
    payload: KdsOrderAnnouncementPayload;
  } | null>(null);

  useEffect(() => {
    const loaded = loadManualReplayCounts(currentRestId);
    manualReplayCountsRef.current = loaded;
    setManualReplayCounts(loaded);
  }, [currentRestId]);

  const buildOrderAnnouncementPayload = useCallback(
    (sourceOrder: OrderMaster): KdsOrderAnnouncementPayload => {
      const typeLabel = resolveOrderTypeLabel(sourceOrder);
      return {
        orderId: sourceOrder.id,
        pickupToken: sourceOrder.pickupToken,
        tokenNumber: sourceOrder.tokenNumber,
        orderNumber: sourceOrder.orderNumber,
        tableName: resolveKotTableName(sourceOrder) || typeLabel,
        orderTypeName: typeLabel,
        items: Array.isArray(sourceOrder.items)
          ? sourceOrder.items.map((item) => ({
              itemName: item.itemName,
              quantity: item.quantity,
            }))
          : [],
      };
    },
    []
  );

  const handleManualReplay = useCallback(
    (kind: 'new_order' | 'order_ready', payload: KdsOrderAnnouncementPayload) => {
      const replayKey = `${payload.orderId}:${kind}`;
      const currentCount = manualReplayCountsRef.current[replayKey] || 0;
      if (currentCount >= MAX_MANUAL_REPLAYS_PER_STAGE) {
        return;
      }

      const next = {
        ...manualReplayCountsRef.current,
        [replayKey]: currentCount + 1,
      };
      manualReplayCountsRef.current = next;
      setManualReplayCounts(next);
      saveManualReplayCounts(currentRestId, next);
      setLatestAnnouncedTarget({ kind, payload });
      replayKitchenEvent(kind, payload, voiceSettingsRef.current);
    },
    [currentRestId]
  );

  const cycleAudioMode = useCallback(() => {
    const order: KdsAudioMode[] = ['voice', 'chime', 'mute'];
    const nextIdx = (order.indexOf(voiceSettingsRef.current.mode) + 1) % order.length;
    const nextMode = order[nextIdx];
    updateVoiceSettings({ mode: nextMode });
    if (nextMode !== 'mute') {
      void testKitchenVoice({ ...voiceSettingsRef.current, mode: nextMode });
    }
  }, [updateVoiceSettings]);

  const cycleVoiceLanguage = useCallback(() => {
    const langs: KdsVoiceLanguage[] = ['en', 'hi', 'hinglish', 'both'];
    const nextIdx = (langs.indexOf(voiceSettingsRef.current.language) + 1) % langs.length;
    updateVoiceSettings({ language: langs[nextIdx] });
  }, [updateVoiceSettings]);

  // Add Station Modal state
  const [stationModalOpen, setStationModalOpen] = useState(false);
  const [stationCode, setStationCode] = useState('');
  const [stationName, setStationName] = useState('');
  const [description, setDescription] = useState('');
  const [colorHex, setColorHex] = useState('#DE8626');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [otpPrompt, setOtpPrompt] = useState<{
    order: OrderMaster;
    targetStatus: string;
    errorMessage?: string | null;
    isSubmitting?: boolean;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!currentRestId) return;
    try {
      setLoading(true);
      const [stList, ordList] = await Promise.allSettled([
        WebKitchenService.getStations(currentRestId),
        orderDataSource.getTodayOrders(currentRestId, 'ALL', 1, 100),
      ]);

      if (stList.status === 'fulfilled') {
        setStations(stList.value);
      }
      if (ordList.status === 'fulfilled' && ordList.value?.items) {
        const openOrders = ordList.value.items.filter((o) => {
          const st = (o.status || '').toUpperCase().replace(/[^A-Z]/g, '');
          return (
            !isOrderCanonicalSettled(o) &&
            st !== 'CANCELLED' &&
            st !== 'COMPLETED' &&
            st !== 'PLACED' &&
            st !== 'PENDINGPAYMENT'
          );
        });
        setAllOpenOrders(openOrders);
      }
    } catch (err) {
      console.warn('Failed to load kitchen data', err);
    } finally {
      setLoading(false);
    }
  }, [currentRestId]);

  useEffect(() => {
    loadData();

    if (currentRestId) {
      startPosSignalRConnection(currentRestId).catch(() => {});
      const unsub1 = onPosOrderCreated((orderEvent: any) => {
        const eventOrderId = Number(orderEvent?.orderId || orderEvent?.id || 0);
        const createdStatusUpper = String(orderEvent?.orderStatus || orderEvent?.status || '')
          .toUpperCase()
          .replace(/[^A-Z]/g, '');
        const isHeldForConfirmation =
          createdStatusUpper === 'PLACED' || createdStatusUpper === 'PENDINGPAYMENT';
        if (eventOrderId > 0 && !isHeldForConfirmation) {
          const eventMeta = {
            tableId: orderEvent?.tableId,
            tableName: orderEvent?.tableName,
            orderTypeId: orderEvent?.orderTypeId,
            orderTypeName: orderEvent?.orderTypeName || orderEvent?.deliveryType,
            isDeliveryOrder: Boolean(orderEvent?.isDeliveryOrder || orderEvent?.isHomeDelivery),
            isHomeDelivery: Boolean(orderEvent?.isHomeDelivery),
            source: orderEvent?.source,
          };
          const eventTypeLabel = resolveOrderTypeLabel(eventMeta);
          const payload: KdsOrderAnnouncementPayload = {
            orderId: eventOrderId,
            pickupToken: orderEvent?.pickupToken,
            tokenNumber: orderEvent?.tokenNumber,
            orderNumber: orderEvent?.orderNumber,
            tableName: resolveKotTableName(eventMeta) || eventTypeLabel,
            orderTypeName: eventTypeLabel,
            roundNumber: orderEvent?.roundNumber || orderEvent?.ticketVersion,
            isAddOn: Boolean(orderEvent?.isAddOn),
            items: Array.isArray(orderEvent?.items) ? orderEvent.items : [],
          };
          setLatestAnnouncedTarget({ kind: 'new_order', payload });
          announceKitchenEvent('new_order', payload, voiceSettingsRef.current);
        }
        loadData();
      });
      const unsub2 = onPosOrderStatusChanged((statusEvent: any) => {
        const nextSt = String(
          statusEvent?.newStatus || statusEvent?.kitchenStatus || statusEvent?.status || ''
        ).toUpperCase();
        const prevSt = String(statusEvent?.oldStatus || '')
          .toUpperCase()
          .replace(/[^A-Z]/g, '');
        const eventOrderId = Number(statusEvent?.orderId || 0);
        const isNewlyConfirmedFromPlaced =
          nextSt === 'CONFIRMED' && (prevSt === 'PLACED' || prevSt === 'PENDINGPAYMENT');
        if ((nextSt === 'READY' || isNewlyConfirmedFromPlaced) && eventOrderId > 0) {
          const statusMeta = {
            tableId: statusEvent?.tableId || statusEvent?.orderDetails?.tableId,
            tableName: statusEvent?.tableName || statusEvent?.orderDetails?.tableName,
            orderTypeId: statusEvent?.orderTypeId || statusEvent?.orderDetails?.orderTypeId,
            orderTypeName: statusEvent?.orderTypeName || statusEvent?.deliveryType || statusEvent?.orderDetails?.orderTypeName,
            isDeliveryOrder: Boolean(statusEvent?.isDeliveryOrder || statusEvent?.isHomeDelivery || statusEvent?.orderDetails?.isHomeDelivery),
            isHomeDelivery: Boolean(statusEvent?.isHomeDelivery || statusEvent?.orderDetails?.isHomeDelivery),
            source: statusEvent?.source || statusEvent?.orderDetails?.source,
          };
          const statusTypeLabel = resolveOrderTypeLabel(statusMeta);
          const payload: KdsOrderAnnouncementPayload = {
            orderId: eventOrderId,
            pickupToken: statusEvent?.pickupToken || statusEvent?.orderDetails?.pickupToken,
            tokenNumber: statusEvent?.tokenNumber || statusEvent?.orderDetails?.tokenNumber,
            orderNumber: statusEvent?.orderNumber || statusEvent?.orderDetails?.orderNumber,
            tableName: resolveKotTableName(statusMeta) || statusTypeLabel,
            orderTypeName: statusTypeLabel,
            ticketVersion: statusEvent?.ticketVersion || statusEvent?.orderDetails?.ticketVersion,
            items: Array.isArray(statusEvent?.items) ? statusEvent.items : [],
          };
          const announceKind = isNewlyConfirmedFromPlaced ? 'new_order' : 'order_ready';
          setLatestAnnouncedTarget({ kind: announceKind, payload });
          announceKitchenEvent(announceKind, payload, voiceSettingsRef.current);
        }
        loadData();
      });
      const unsub3 = onKitchenStatusChanged((statusEvent: any) => {
        const nextKitchenStatus = String(statusEvent?.kitchenStatus || statusEvent?.status || '').toUpperCase();
        const eventOrderId = Number(statusEvent?.orderId || 0);
        if (nextKitchenStatus === 'READY' && eventOrderId > 0) {
          const kitchenMeta = {
            tableId: statusEvent?.tableId,
            tableName: statusEvent?.tableName,
            orderTypeId: statusEvent?.orderTypeId,
            orderTypeName: statusEvent?.orderTypeName || statusEvent?.deliveryType,
            isDeliveryOrder: Boolean(statusEvent?.isDeliveryOrder || statusEvent?.isHomeDelivery),
            isHomeDelivery: Boolean(statusEvent?.isHomeDelivery),
            source: statusEvent?.source,
          };
          const kitchenTypeLabel = resolveOrderTypeLabel(kitchenMeta);
          const payload: KdsOrderAnnouncementPayload = {
            orderId: eventOrderId,
            pickupToken: statusEvent?.pickupToken,
            tokenNumber: statusEvent?.tokenNumber,
            orderNumber: statusEvent?.orderNumber,
            tableName: resolveKotTableName(kitchenMeta) || kitchenTypeLabel,
            orderTypeName: kitchenTypeLabel,
            ticketVersion: statusEvent?.ticketVersion,
            items: Array.isArray(statusEvent?.items) ? statusEvent.items : [],
          };
          setLatestAnnouncedTarget({ kind: 'order_ready', payload });
          announceKitchenEvent('order_ready', payload, voiceSettingsRef.current);
        }
        loadData();
      });
      const unsub4 = onPosOrderSettled(() => loadData());
      const unsub5 = onSignalRReconnected(() => loadData());

      // 60-second safety heartbeat in case background WebSocket paused on tablet
      const interval = setInterval(loadData, 60000);
      return () => {
        clearInterval(interval);
        unsub1();
        unsub2();
        unsub3();
        unsub4();
        unsub5();
      };
    }
  }, [currentRestId, loadData]);

  const executeKitchenStatusUpdate = async (
    orderId: number,
    nextStatus: string,
    sourceOrder?: OrderMaster,
    handoverOtp?: string
  ) => {
    const res = await orderDataSource.updateOrderStatusDetailed(orderId, nextStatus, handoverOtp);
    if (!res.success) {
      if (res.errorCode === 'HANDOVER_OTP_REQUIRED' && !handoverOtp && sourceOrder) {
        setOtpPrompt({ order: sourceOrder, targetStatus: nextStatus });
        return;
      }
      throw new Error(res.message || 'Failed to update order status');
    }
    if (nextStatus.toUpperCase() === 'READY') {
      const payload: KdsOrderAnnouncementPayload = sourceOrder
        ? buildOrderAnnouncementPayload(sourceOrder)
        : { orderId };
      setLatestAnnouncedTarget({ kind: 'order_ready', payload });
      announceKitchenEvent('order_ready', payload, voiceSettingsRef.current);
    }
    await loadData();
  };

  const handleUpdateStatus = async (orderId: number, nextStatus: string, sourceOrder?: OrderMaster) => {
    if (sourceOrder && shouldPromptHandoverOtp(sourceOrder, nextStatus)) {
      setOtpPrompt({ order: sourceOrder, targetStatus: nextStatus });
      return;
    }
    try {
      setUpdatingOrderId(orderId);
      await executeKitchenStatusUpdate(orderId, nextStatus, sourceOrder);
    } catch (err: any) {
      alert(err?.message || 'Failed to update order status');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmHandoverOtp = async (otp: string) => {
    if (!otpPrompt) return;
    setOtpPrompt((prev) => (prev ? { ...prev, isSubmitting: true, errorMessage: null } : null));
    try {
      await executeKitchenStatusUpdate(otpPrompt.order.id, otpPrompt.targetStatus, otpPrompt.order, otp);
      setOtpPrompt(null);
    } catch (err: any) {
      setOtpPrompt((prev) =>
        prev ? { ...prev, isSubmitting: false, errorMessage: err?.message || 'Invalid handover OTP.' } : null
      );
    }
  };

  const handlePrintKot = async (order: OrderMaster) => {
    try {
      setPrintingOrderId(order.id);
      const items = Array.isArray(order.items) ? order.items : [];
      await WebPrinterService.printStationKots(
        {
          orderId: order.id,
          orderNumber: String(order.orderNumber || order.id),
          pickupToken: String(order.pickupToken || order.tokenNumber || order.id),
          restaurantName: activeRestaurant?.restaurantName || 'Menza Kitchen',
          tableName: resolveKotTableName(order),
          orderType: resolveOrderTypeLabel(order),
          source: order.source,
          ...buildDeliveryReceiptExtras(order),
          customerName: order.customerName,
          items: items.map((i) => ({
            itemName: i.itemName,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            cookingInstruction: i.cookingInstruction,
            stationName: i.stationName,
            stationCode: i.stationCode,
          })),
          grandTotal: order.totalAmount,
          date: order.createdAt || new Date(),
        },
        paperWidth
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to print KOT');
    } finally {
      setPrintingOrderId(null);
    }
  };

  // Helper to normalize station code for an item
  const getItemStationCode = useCallback((it: any): string => {
    return String(it?.stationCode || 'MAIN').trim().toUpperCase();
  }, []);

  // Classify order stage
  const getOrderStage = useCallback((status?: string): 'NEW' | 'PREPARING' | 'READY' | 'SERVED' => {
    const st = (status || '').toUpperCase();
    if (
      st === 'SERVED' ||
      st === 'DELIVERED' ||
      st === 'PICKEDUP' ||
      st === 'PICKED_UP' ||
      st === 'OUTFORDELIVERY' ||
      st === 'OUT_FOR_DELIVERY'
    ) {
      return 'SERVED';
    }
    if (st === 'READY') return 'READY';
    if (st === 'PREPARING' || st === 'COOKING') return 'PREPARING';
    return 'NEW';
  }, []);

  // Format token cleanly (e.g. TK-01, TK-12, or #14)
  const formatTokenNumber = useCallback((order: OrderMaster): string => {
    const raw = order.pickupToken || order.tokenNumber || String(order.id);
    const rawStr = String(raw).trim();
    if (/^TK-/i.test(rawStr)) return rawStr.toUpperCase();
    const num = parseInt(rawStr, 10);
    if (!isNaN(num) && num > 0) return `TK-${String(num).padStart(2, '0')}`;
    return rawStr.toUpperCase();
  }, []);

  // Orders currently in kitchen preparation (excluding already served/delivered unless SERVED filter is selected)
  const kitchenQueueOrders = useMemo(
    () => allOpenOrders.filter((o) => getOrderStage(o.status) !== 'SERVED'),
    [allOpenOrders, getOrderStage]
  );

  // Stage counts
  const stageCounts = useMemo(() => {
    let newCount = 0;
    let preparingCount = 0;
    let readyCount = 0;
    let servedCount = 0;
    allOpenOrders.forEach((o) => {
      const stage = getOrderStage(o.status);
      if (stage === 'NEW') newCount++;
      else if (stage === 'PREPARING') preparingCount++;
      else if (stage === 'READY') readyCount++;
      else if (stage === 'SERVED') servedCount++;
    });
    return {
      activeKitchen: newCount + preparingCount + readyCount,
      newCount,
      preparingCount,
      readyCount,
      servedCount,
    };
  }, [allOpenOrders, getOrderStage]);

  // Dynamically group stations from active orders & configured master
  const availableStations = useMemo(() => {
    const baseOrders = stageFilter === 'SERVED' ? allOpenOrders : kitchenQueueOrders;
    const list: Array<{ code: string; name: string; color: string; count: number }> = [
      { code: 'ALL', name: 'All Stations', color: '#DE8626', count: baseOrders.length },
    ];
    const stationMap = new Map<string, { code: string; name: string; color: string }>();

    stations.forEach((st) => {
      if (st.isActive === false) return;
      const c = st.stationCode.trim().toUpperCase();
      stationMap.set(c, {
        code: c,
        name: st.stationName,
        color: st.colorHex || '#DE8626',
      });
    });

    baseOrders.forEach((o) => {
      (o.items || []).forEach((it) => {
        const c = getItemStationCode(it);
        if (!stationMap.has(c)) {
          stationMap.set(c, {
            code: c,
            name: it.stationName || (c === 'MAIN' ? 'Main Kitchen' : c),
            color: it.stationBadgeColor || '#DE8626',
          });
        }
      });
    });

    stationMap.forEach((meta) => {
      const count = baseOrders.filter((o) =>
        (o.items || []).some(
          (it) =>
            getItemStationCode(it) === meta.code ||
            (it.stationName || '').trim().toUpperCase() === meta.name.trim().toUpperCase()
        )
      ).length;
      list.push({ ...meta, count });
    });

    return list;
  }, [allOpenOrders, kitchenQueueOrders, stageFilter, stations, getItemStationCode]);

  // Filter orders by stage, chosen kitchen station, and search query
  const filteredOrders = useMemo(() => {
    return allOpenOrders.filter((order) => {
      const stage = getOrderStage(order.status);
      if (stageFilter === 'ACTIVE_KITCHEN' && stage === 'SERVED') return false;
      if (stageFilter !== 'ACTIVE_KITCHEN' && stage !== stageFilter) return false;

      const items = Array.isArray(order.items) ? order.items : [];
      if (selectedStationCode !== 'ALL') {
        const matchesStation = items.some(
          (it) =>
            getItemStationCode(it) === selectedStationCode.toUpperCase() ||
            (it.stationName || '').trim().toUpperCase() === selectedStationCode.toUpperCase()
        );
        if (!matchesStation) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchOrder =
          String(order.id).includes(q) ||
          (order.orderNumber || '').toLowerCase().includes(q) ||
          (order.tableName || '').toLowerCase().includes(q) ||
          (order.customerName || '').toLowerCase().includes(q) ||
          formatTokenNumber(order).toLowerCase().includes(q) ||
          items.some((it) => (it.itemName || '').toLowerCase().includes(q));
        if (!matchOrder) return false;
      }

      return true;
    });
  }, [allOpenOrders, stageFilter, selectedStationCode, searchQuery, getOrderStage, getItemStationCode, formatTokenNumber]);

  const getNextStatus = (order: OrderMaster): string | null => {
    const isDelivery = isDeliveryOrder(order);
    const isPickup = isSelfPickupOrder(order);
    const currentStage = getOrderStage(order.status);

    // KDS owns cooking only (Confirmed -> Preparing -> Ready).
    // Once a Home Delivery or Self-Pickup order is Ready (packed), handover/dispatch
    // is handled exclusively from Overview and Orders -> Live.
    if (currentStage === 'READY' && (isDelivery || isPickup)) {
      return null;
    }

    const recommended = getNextRecommendedStatus(
      order.status,
      order.orderTypeName,
      order.tableId,
      order.orderTypeId,
      order.isDeliveryOrder,
      order.paymentStatus
    );
    if (recommended) {
      if (recommended.nextStatus === OrderStatuses.Settled) {
        if (isDelivery || isPickup) return null;
        return OrderStatuses.Served;
      }
      if (
        (isDelivery || isPickup) &&
        (recommended.nextStatus === OrderStatuses.OutForDelivery ||
          recommended.nextStatus === OrderStatuses.PickedUp)
      ) {
        return null;
      }
      return recommended.nextStatus;
    }
    return OrderStatuses.Preparing;
  };

  const handleBumpOrder = useCallback(
    async (order: OrderMaster) => {
      const nextStatus = getNextStatus(order);
      if (!nextStatus) return;
      await handleUpdateStatus(order.id, nextStatus, order);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // KDS Bump Bar Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') return;

      if (e.key >= '1' && e.key <= '9') {
        const index = parseInt(e.key, 10) - 1;
        if (filteredOrders[index]) {
          e.preventDefault();
          handleBumpOrder(filteredOrders[index]);
        }
        return;
      }

      if (e.code === 'Space' || e.key === 'Enter') {
        if (filteredOrders[0]) {
          e.preventDefault();
          handleBumpOrder(filteredOrders[0]);
        }
        return;
      }

      if (e.key.toLowerCase() === 'p') {
        if (filteredOrders[0]) {
          e.preventDefault();
          handlePrintKot(filteredOrders[0]);
        }
        return;
      }

      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        loadData();
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filteredOrders, handleBumpOrder, loadData, toggleFullscreen]);

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stationName.trim() || !stationCode.trim()) {
      alert('Please fill in Station Name and Code.');
      return;
    }

    try {
      setIsSubmitting(true);
      const model: CreateKitchenStationModel = {
        restaurantId: currentRestId,
        stationCode: stationCode.trim().toUpperCase(),
        stationName: stationName.trim(),
        description: description.trim() || undefined,
        colorHex,
        isKdsEnabled: true,
      };

      await WebKitchenService.createStation(model);
      await loadData();
      setStationCode('');
      setStationName('');
      setDescription('');
      setStationModalOpen(false);
    } catch (err: any) {
      alert(err?.message || 'Failed to create kitchen station');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInitDefaults = async () => {
    if (
      confirm(
        'Initialize standard kitchen stations (Main Kitchen, Tandoor & Grill, Bakery, Bar, Pantry)?'
      )
    ) {
      try {
        setLoading(true);
        await WebKitchenService.initializeDefaults(currentRestId);
        await loadData();
      } catch (err: any) {
        alert(err?.message || 'Failed to initialize default stations');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleToggleStatus = async (station: KitchenStationDTO) => {
    try {
      const newActive = !station.isActive;
      await WebKitchenService.toggleStationStatus(station.id, newActive);
      setStations((prev) =>
        prev.map((s) => (s.id === station.id ? { ...s, isActive: newActive } : s))
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to toggle station');
    }
  };

  const handleDeleteStation = async (id: number) => {
    if (confirm('Are you sure you want to delete this kitchen station?')) {
      try {
        await WebKitchenService.deleteStation(id);
        setStations((prev) => prev.filter((s) => s.id !== id));
      } catch (err: any) {
        alert(err?.message || 'Failed to delete station');
      }
    }
  };

  const toggleItemChecked = (orderId: number, itemIdx: number) => {
    const key = `${orderId}_${itemIdx}`;
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Responsive Grid Class based on density preference
  const gridLayoutClass = useMemo(() => {
    switch (density) {
      case 'focus':
        return 'grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5';
      case 'compact':
        return 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 3xl:grid-cols-5 gap-3.5';
      case 'comfortable':
      default:
        return 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-4 gap-4';
    }
  }, [density]);

  return (
    <AuthGuard>
      <AppShell>
        <FeatureGate feature="kitchenRouting" title="Kitchen Display System (KDS)" planSuggestion="Enterprise or KDS Add-On">
          <div className="p-3 sm:p-6 space-y-4 max-w-[1760px] mx-auto min-h-full">
            {/* 1. Studio Header Card (Clean Two-Tier Layout) */}
            <div className="bg-white dark:bg-[#161B22] rounded-3xl p-4 sm:p-5 border border-[#E8E5DF] dark:border-[#26323E] shadow-card space-y-3.5">
              {/* Tier 1: KDS Title + Status Pills + Workspace Actions */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FFF3E6] to-[#FFE1C2] dark:from-[#E87916]/20 dark:to-[#E87916]/10 text-[#E87916] border border-[#FAD7B4] dark:border-[#E87916]/30 shadow-2xs">
                    <ChefHat className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                        Kitchen Display System
                      </h1>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFEBD6] dark:bg-[#E87916]/20 px-2.5 py-0.5 text-xs font-extrabold text-[#E87916] whitespace-nowrap">
                        <span className="h-2 w-2 rounded-full bg-[#E87916] animate-pulse" />
                        {stageCounts.activeKitchen} Active
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#F8F7F4] dark:bg-white/5 border border-[#E8E5DF] dark:border-white/10 px-2.5 py-0.5 text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
                        {stations.length || availableStations.length - 1} Stations
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8]">
                      Real-time KOT preparation queue, station routing & bump-bar control
                    </p>
                  </div>
                </div>

                {/* Primary Kitchen Workspace Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    title={isFullscreen ? 'Exit Fullscreen (Press F)' : 'Enter Fullscreen (Press F)'}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF9F6] dark:bg-[#11151B] px-3 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] transition-colors whitespace-nowrap"
                  >
                    {isFullscreen ? <Minimize2 className="h-3.5 w-3.5 text-[#E87916]" /> : <Maximize2 className="h-3.5 w-3.5 text-[#E87916]" />}
                    <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setManageStationsOpen((prev) => !prev)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all whitespace-nowrap ${
                      manageStationsOpen
                        ? 'border-[#E87916] bg-[#FFF5EB] text-[#E87916]'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF9F6] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]'
                    }`}
                  >
                    <Settings2 className="h-3.5 w-3.5 text-[#E87916]" />
                    <span>Stations ({stations.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={loadData}
                    disabled={loading}
                    title="Refresh Queue (Press R)"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF9F6] dark:bg-[#11151B] px-3 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStationModalOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D46200] px-3.5 text-xs font-extrabold text-white shadow-xs transition-all whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    <span>New Station</span>
                  </button>
                </div>
              </div>

              {/* Tier 2: Dedicated Voice Broadcast Dock & Layout Density Switcher */}
              <div className="pt-3 border-t border-[#EFECE6] dark:border-[#26323E] flex flex-wrap items-center justify-between gap-2.5">
                {/* KDS Voice Announcer Studio Capsule */}
                <div
                  className={`flex flex-wrap items-center rounded-xl border bg-[#FAF9F6] dark:bg-[#11151B] shadow-2xs overflow-hidden transition-colors ${
                    voiceSettings.mode === 'voice'
                      ? 'border-[#087A50]/35 ring-1 ring-[#087A50]/10 dark:border-emerald-500/35'
                      : voiceSettings.mode === 'chime'
                      ? 'border-[#E87916]/35 ring-1 ring-[#E87916]/10'
                      : 'border-[#E8E5DF] dark:border-[#26323E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={cycleAudioMode}
                    className={`flex h-9 items-center gap-2 px-3 text-xs font-extrabold transition-all whitespace-nowrap ${
                      voiceSettings.mode === 'voice'
                        ? 'bg-gradient-to-r from-[#EBF9F0] to-[#F3FBF6] text-[#087A50] dark:from-emerald-500/20 dark:to-emerald-500/10 dark:text-emerald-400'
                        : voiceSettings.mode === 'chime'
                        ? 'bg-[#FFF5EC] text-[#C85A00] dark:bg-amber-500/15 dark:text-amber-300'
                        : 'text-[#64748B] hover:bg-black/5'
                    }`}
                    title="Cycle KDS audio mode: Voice Announcer -> Chime Only -> Muted"
                  >
                    <span className="relative flex items-center justify-center">
                      <VoiceAnnouncerIcon
                        variant={voiceSettings.mode === 'mute' ? 'mute' : voiceSettings.mode === 'chime' ? 'chime' : 'voice'}
                        className="h-4 w-4"
                      />
                      {voiceSettings.mode === 'voice' && (
                        <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-[#16A34A] ring-2 ring-white dark:ring-[#161B22] animate-pulse" />
                      )}
                    </span>
                    <span>
                      {voiceSettings.mode === 'voice'
                        ? 'Voice Announcer'
                        : voiceSettings.mode === 'chime'
                        ? 'Chime Only'
                        : 'Audio Muted'}
                    </span>
                  </button>

                  {voiceSettings.mode === 'voice' && (
                    <>
                      <button
                        type="button"
                        onClick={cycleVoiceLanguage}
                        title="Switch KDS Voice Language: English (EN) / Hindi (HI) / Hinglish / Both (EN+HI)"
                        className="h-9 px-3 border-l border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[11px] font-extrabold text-[#172033] dark:text-[#F8FAFC] hover:text-[#E87916] hover:bg-black/[0.03] transition-colors whitespace-nowrap"
                      >
                        {voiceSettings.language === 'en'
                          ? 'English'
                          : voiceSettings.language === 'hi'
                          ? 'Hindi'
                          : voiceSettings.language === 'hinglish'
                          ? 'Hinglish'
                          : 'EN + HI'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateVoiceSettings({ includeItems: !voiceSettings.includeItems })}
                        title="Toggle reading dish item names aloud (OFF = fastest Token + Table announcement)"
                        className={`h-9 px-3 border-l border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[11px] font-bold transition-colors whitespace-nowrap ${
                          voiceSettings.includeItems
                            ? 'text-[#087A50] dark:text-emerald-400 hover:bg-black/[0.03]'
                            : 'text-[#64748B] hover:text-[#172033] hover:bg-black/[0.03]'
                        }`}
                      >
                        {voiceSettings.includeItems ? 'Dishes ON' : 'Dishes OFF'}
                      </button>
                    </>
                  )}

                  {voiceSettings.mode !== 'mute' && (
                    <button
                      type="button"
                      onClick={() => void testKitchenVoice(voiceSettings)}
                      title="Play sample voice announcement"
                      className="flex h-9 items-center gap-1 px-3 border-l border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[11px] font-bold text-[#64748B] hover:text-[#E87916] hover:bg-black/[0.03] transition-colors whitespace-nowrap"
                    >
                      <Zap className="h-3.5 w-3.5 text-[#E87916]" />
                      <span>Test</span>
                    </button>
                  )}

                  {(() => {
                    const fallbackOrder = kitchenQueueOrders[0];
                    const quickTarget =
                      latestAnnouncedTarget ||
                      (fallbackOrder
                        ? {
                            kind: (getOrderStage(fallbackOrder.status) === 'READY' ? 'order_ready' : 'new_order') as
                              | 'new_order'
                              | 'order_ready',
                            payload: buildOrderAnnouncementPayload(fallbackOrder),
                          }
                        : null);
                    if (!quickTarget) return null;
                    const quickUsed = manualReplayCounts[`${quickTarget.payload.orderId}:${quickTarget.kind}`] || 0;
                    const quickRemaining = Math.max(0, MAX_MANUAL_REPLAYS_PER_STAGE - quickUsed);
                    const quickExhausted = quickRemaining === 0;
                    return (
                      <button
                        type="button"
                        disabled={quickExhausted}
                        onClick={() => handleManualReplay(quickTarget.kind, quickTarget.payload)}
                        title={
                          quickExhausted
                            ? `Max ${MAX_MANUAL_REPLAYS_PER_STAGE} manual announcements played for Order #${quickTarget.payload.orderId}`
                            : `Replay ${quickTarget.kind === 'order_ready' ? 'Order Ready' : 'New Order'} announcement for Order #${quickTarget.payload.orderId} (${quickRemaining} left)`
                        }
                        className={`flex h-9 items-center gap-1.5 px-3 border-l border-[#E8E5DF] dark:border-[#26323E] text-[11px] font-extrabold transition-all whitespace-nowrap ${
                          quickExhausted
                            ? 'text-[#94A3B8] opacity-55 cursor-not-allowed bg-[#F8F7F4] dark:bg-white/[0.02]'
                            : 'text-[#C95E00] dark:text-amber-300 bg-[#FFF8F1] hover:bg-[#FFEBD6] dark:bg-[#E87916]/10 dark:hover:bg-[#E87916]/20'
                        }`}
                      >
                        <VoiceAnnouncerIcon
                          variant={quickExhausted ? 'replayDone' : 'replay'}
                          className="h-3.5 w-3.5 shrink-0"
                        />
                        <span>Repeat #{quickTarget.payload.orderId}</span>
                        <span className="inline-flex items-center gap-0.5 ml-0.5" aria-hidden="true">
                          {[0, 1].map((pipIdx) => (
                            <span
                              key={pipIdx}
                              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                                pipIdx < quickRemaining
                                  ? 'bg-[#E87916]'
                                  : 'bg-[#CBD5E1] dark:bg-[#334155]'
                              }`}
                            />
                          ))}
                        </span>
                      </button>
                    );
                  })()}
                </div>

                {/* Density Switcher */}
                <div className="hidden sm:flex items-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-1 ml-auto">
                  <button
                    type="button"
                    onClick={() => changeDensity('focus')}
                    title="Focus View (2 Columns - Large display / Tablet)"
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      density === 'focus'
                        ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                        : 'text-[#64748B] hover:text-[#172033] dark:hover:text-white'
                    }`}
                  >
                    Large
                  </button>
                  <button
                    type="button"
                    onClick={() => changeDensity('comfortable')}
                    title="Comfortable View (3 Columns - Recommended)"
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      density === 'comfortable'
                        ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                        : 'text-[#64748B] hover:text-[#172033] dark:hover:text-white'
                    }`}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => changeDensity('compact')}
                    title="Compact View (4 Columns - Dense high volume)"
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      density === 'compact'
                        ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                        : 'text-[#64748B] hover:text-[#172033] dark:hover:text-white'
                    }`}
                  >
                    Compact
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Live Kitchen Stage Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {loading && allOpenOrders.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 animate-pulse space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-3 w-28 rounded bg-black/10 dark:bg-white/10" />
                      <div className="h-8 w-8 rounded-xl bg-black/10 dark:bg-white/10" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <div className="h-8 w-14 rounded-lg bg-black/10 dark:bg-white/10" />
                      <div className="h-3 w-16 rounded bg-black/10 dark:bg-white/10" />
                    </div>
                  </div>
                ))
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setStageFilter('ACTIVE_KITCHEN')}
                    className={`text-left rounded-2xl border p-4 shadow-card transition-all ${
                      stageFilter === 'ACTIVE_KITCHEN'
                        ? 'border-[#E87916] bg-[#FFFBF7] dark:bg-orange-950/20'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] hover:border-[#E87916]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                        Active Kitchen Queue
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF3E6] text-[#E87916]">
                        <ChefHat className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                        {stageCounts.activeKitchen}
                      </span>
                      <span className="text-xs font-semibold text-[#64748B]">tickets in prep</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStageFilter('NEW')}
                    className={`text-left rounded-2xl border p-4 shadow-card transition-all ${
                      stageFilter === 'NEW'
                        ? 'border-[#DC2626] bg-[#FEF2F2] dark:bg-red-950/25'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] hover:border-[#DC2626]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                        New / Placed
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                        <Bell className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                        {stageCounts.newCount}
                      </span>
                      <span className="text-xs text-[#DC2626] font-bold">
                        awaiting fire
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStageFilter('PREPARING')}
                    className={`text-left rounded-2xl border p-4 shadow-card transition-all ${
                      stageFilter === 'PREPARING'
                        ? 'border-[#F59E0B] bg-[#FFFBEB] dark:bg-amber-950/25'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] hover:border-[#F59E0B]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                        Cooking Now
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF3E6] text-[#E87916]">
                        <Flame className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                        {stageCounts.preparingCount}
                      </span>
                      <span className="text-xs text-[#D97706] font-bold">on ranges/grills</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStageFilter('READY')}
                    className={`text-left rounded-2xl border p-4 shadow-card transition-all ${
                      stageFilter === 'READY'
                        ? 'border-[#16A34A] bg-[#EDF9F0] dark:bg-emerald-950/30'
                        : 'border-[#CBEAD4] dark:border-emerald-500/30 bg-[#EDF9F0]/60 dark:bg-[#161B22] hover:border-[#16A34A]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#087A50] dark:text-emerald-400">
                        Ready on Pass
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#16A34A]/15 text-[#16A34A]">
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                        {stageCounts.readyCount}
                      </span>
                      <span className="text-xs text-[#087A50] dark:text-emerald-400 font-bold">ready for pickup</span>
                    </div>
                  </button>
                </>
              )}
            </div>

            {/* 3. Collapsible Station Management Drawer */}
            {manageStationsOpen && (
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#172033] dark:text-[#F8FAFC]">
                      Configured Kitchen Stations ({stations.length})
                    </h3>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      Configure station codes, color routing accents, and manage active line stations
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {stations.length === 0 && (
                      <button
                        type="button"
                        onClick={handleInitDefaults}
                        className="flex items-center gap-1.5 rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-3 py-1.5 text-xs font-bold text-[#E87916] hover:opacity-90 transition-opacity"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Initialize Default Stations</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStationModalOpen(true)}
                      className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:opacity-95 transition-opacity"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Station</span>
                    </button>
                  </div>
                </div>

                {stations.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-6 text-center text-xs text-[#64748B]">
                    No custom stations configured yet. Click <strong>Initialize Default Stations</strong> to create Main Kitchen, Tandoor &amp; Grill, Bakery, Bar, and Pantry.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    {stations.map((st) => (
                      <div
                        key={st.id}
                        className={`rounded-2xl border p-3 transition-all ${
                          st.isActive
                            ? 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B]'
                            : 'border-[#E8E5DF]/60 dark:border-[#26323E]/60 bg-[#F8F7F4]/50 dark:bg-[#11151B]/40 opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: st.colorHex || '#E87916' }}
                            />
                            <span className="text-[10px] font-mono font-black uppercase text-[#64748B]">
                              {st.stationCode}
                            </span>
                          </span>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(st)}
                              title={st.isActive ? 'Pause Station' : 'Activate Station'}
                              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5"
                            >
                              <Power
                                className={`h-3 w-3 ${
                                  st.isActive ? 'text-[#087A50]' : 'text-[#94A3B8]'
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStation(st.id)}
                              title="Delete Station"
                              className="p-1 rounded text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <h4 className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] truncate">
                          {st.stationName}
                        </h4>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 4. Unified Station Filter Tabs + Search & Stage Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-[#161B22] rounded-2xl p-3 sm:p-4 border border-[#E8E5DF] dark:border-[#26323E] shadow-card">
              {/* Station Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
                {loading && stations.length === 0 ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-8 w-24 rounded-full bg-black/10 dark:bg-white/10 shrink-0 animate-pulse"
                    />
                  ))
                ) : (
                  availableStations.map((st) => {
                    const isSelected = selectedStationCode.toUpperCase() === st.code.toUpperCase();
                    return (
                      <button
                        key={st.code}
                        type="button"
                        onClick={() => setSelectedStationCode(st.code)}
                        className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition-all shrink-0 ${
                          isSelected
                            ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                            : 'border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] hover:border-[#E87916] hover:text-[#172033]'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: isSelected ? '#FFFFFF' : st.color }}
                        />
                        <span>{st.name}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                            isSelected
                              ? 'bg-white/25 text-white'
                              : 'bg-black/5 dark:bg-white/5 text-[#64748B]'
                          }`}
                        >
                          {st.count}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Search + Served Toggle */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="relative flex-1 sm:w-64">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#E87916]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Token, Order #, Table, Dish..."
                    className="h-9 w-full rounded-full border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-9 pr-7 text-xs text-[#172033] dark:text-[#F8FAFC] placeholder-[#64748B] outline-none focus:border-[#E87916]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172033]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStageFilter((prev) => (prev === 'SERVED' ? 'ACTIVE_KITCHEN' : 'SERVED'))
                  }
                  className={`h-9 rounded-full border px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    stageFilter === 'SERVED'
                      ? 'border-[#087A50] bg-gradient-to-r from-[#087A50] to-[#063D30] text-white'
                      : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] hover:border-[#E87916]'
                  }`}
                >
                  Served History ({stageCounts.servedCount})
                </button>
              </div>
            </div>

            {/* 5. Bump Bar Shortcuts & SLA Legend Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white/90 dark:bg-[#161B22]/90 px-4 py-2.5 text-xs shadow-xs backdrop-blur-sm">
              <div className="flex flex-wrap items-center gap-1.5 text-[#64748B] dark:text-[#94A3B8]">
                <Keyboard className="h-4 w-4 text-[#E87916] mr-0.5" />
                <span className="font-extrabold text-[#172033] dark:text-[#F8FAFC]">Shortcuts:</span>
                <kbd className="rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#172033] dark:text-[#F8FAFC]">
                  Space
                </kbd>
                <span>Bump Next</span>
                <span className="mx-1 opacity-30">•</span>
                <kbd className="rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#172033] dark:text-[#F8FAFC]">
                  P
                </kbd>
                <span>Print KOT</span>
                <span className="mx-1 opacity-30">•</span>
                <kbd className="rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#172033] dark:text-[#F8FAFC]">
                  F
                </kbd>
                <span>Fullscreen</span>
                <span className="mx-1 opacity-30">•</span>
                <kbd className="rounded-md border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#172033] dark:text-[#F8FAFC]">
                  R
                </kbd>
                <span>Refresh</span>
              </div>

              <div className="flex items-center gap-3 text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#16A34A]" /> &lt;10m Fresh
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" /> 10–20m Warning
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#DC2626] animate-pulse" /> &gt;20m Delayed
                </span>
              </div>
            </div>

            {/* 6. Live Kitchen Order Tickets Grid */}
            {loading && allOpenOrders.length === 0 ? (
              <div className={gridLayoutClass}>
                {Array.from({ length: density === 'compact' ? 8 : 6 }).map((_, idx) => (
                  <KdsTicketSkeleton key={idx} />
                ))}
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-12 text-center shadow-card">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] border border-[#E87916]/20">
                  <ChefHat className="h-7 w-7" />
                </div>
                <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                  {selectedStationCode === 'ALL'
                    ? 'Kitchen queue is all clear!'
                    : `No tickets queued for ${selectedStationCode}`}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1.5 max-w-md mx-auto leading-relaxed">
                  {selectedStationCode === 'ALL'
                    ? 'No orders are waiting in this preparation stage. New POS counter or QR dine-in tickets will arrive automatically with an audio chime.'
                    : `No active tickets contain dishes routed to station ${selectedStationCode}. Switch station tabs above or check All Stations.`}
                </p>
              </div>
            ) : (
              <div className={gridLayoutClass}>
                {filteredOrders.map((order, orderIdx) => {
                  const items = Array.isArray(order.items) ? order.items : [];
                  const parsedCreated = order.createdAt ? parseUtcDate(order.createdAt) : new Date();
                  const timeFormatted = order.createdAt ? formatToIstTime(order.createdAt) : '';
                  const elapsedMins = Math.max(
                    0,
                    Math.floor((nowTick - parsedCreated.getTime()) / 60000)
                  );

                  const stage = getOrderStage(order.status);
                  const isPreparing = stage === 'PREPARING';
                  const isReady = stage === 'READY';
                  const isServed = stage === 'SERVED';

                  const isOverdue = !isReady && !isServed && elapsedMins >= 20;
                  const isWarning = !isReady && !isServed && elapsedMins >= 10 && elapsedMins < 20;
                  const nextStatus = getNextStatus(order);
                  const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);

                  // Distinct Token formatting
                  const tokenDisplay = formatTokenNumber(order);

                  // Canonical Fulfillment Mode Detection
                  const orderTypeLabel = resolveOrderTypeLabel(order);
                  const isDelivery = isDeliveryOrder(order);
                  const isTakeaway = isSelfPickupOrder(order);
                  const isDineIn = orderTypeLabel === 'Dine-In';
                  const ticketDestinationLabel = resolveKotTableName(order) || orderTypeLabel;

                  // Station Breakdown for this ticket (Zero overlap with token!)
                  const orderStations = (() => {
                    const map = new Map<string, { code: string; name: string; color: string }>();
                    items.forEach((it) => {
                      const code = getItemStationCode(it);
                      const name = it.stationName || (code === 'MAIN' ? 'Main Kitchen' : code);
                      const color = it.stationBadgeColor || '#DE8626';
                      if (!map.has(code)) {
                        map.set(code, { code, name, color });
                      }
                    });
                    return Array.from(map.values());
                  })();

                  // Items checked tally
                  const checkedCount = items.filter((_, idx) =>
                    Boolean(checkedItems[`${order.id}_${idx}`])
                  ).length;
                  const isAllChecked = items.length > 0 && checkedCount === items.length;

                  return (
                    <div
                      key={order.id}
                      className={`rounded-2xl border border-t-4 overflow-hidden flex flex-col justify-between transition-all shadow-card hover:shadow-card-hover bg-white dark:bg-[#161B22] ${
                        isOverdue
                          ? 'border-[#FECACA] border-t-[#DC2626] ring-1 ring-[#DC2626]/20 dark:border-rose-900/50 dark:border-t-[#DC2626]'
                          : isWarning
                          ? 'border-[#FDE68A] border-t-[#F59E0B] dark:border-amber-800/50 dark:border-t-[#F59E0B]'
                          : isReady
                          ? 'border-[#CBEAD4] border-t-[#087A50] ring-1 ring-[#087A50]/20 dark:border-emerald-800/50 dark:border-t-[#16A34A]'
                          : isPreparing
                          ? 'border-[#FCD9B6] border-t-[#E87916] dark:border-[#E87916]/40 dark:border-t-[#E87916]'
                          : 'border-[#E8E5DF] border-t-[#172033] dark:border-[#26323E] dark:border-t-[#94A3B8]'
                      }`}
                    >
                      {/* TICKET HEADER: Clean Dual Row (No action clutter crowding station badges) */}
                      <div
                        className={`px-4 py-3 border-b transition-colors ${
                          isOverdue
                            ? 'bg-[#FEF2F2]/80 dark:bg-rose-950/25 border-[#FECACA]/70 dark:border-rose-900/40'
                            : isReady
                            ? 'bg-[#EDF9F0]/80 dark:bg-emerald-950/25 border-[#CBEAD4]/80 dark:border-emerald-900/40'
                            : isPreparing
                            ? 'bg-[#FFF5EC]/80 dark:bg-[#E87916]/10 border-[#FCD9B6]/70 dark:border-[#E87916]/20'
                            : 'bg-[#F8F7F4]/90 dark:bg-[#11151B] border-[#E8E5DF] dark:border-[#26323E]'
                        }`}
                      >
                        {/* Row 1: Service Destination Badge and SLA Status Pill */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider ${
                                isDineIn
                                  ? 'bg-[#FFEBD6] text-[#E87916] border border-[#E87916]/30 dark:bg-[#E87916]/20'
                                  : isTakeaway
                                  ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30'
                                  : isDelivery
                                  ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30'
                                  : 'bg-[#F8F7F4] text-[#172033] dark:bg-white/10 dark:text-[#F8FAFC] border border-[#E8E5DF] dark:border-[#26323E]'
                              }`}
                            >
                              <UtensilsCrossed className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[140px]">
                                {ticketDestinationLabel}
                              </span>
                            </span>
                          </div>

                          {/* SLA Elapsed Timer Pill + Order Status */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black tabular-nums ${
                                isOverdue
                                  ? 'bg-[#DC2626] text-white animate-pulse shadow-xs shadow-rose-600/30'
                                  : isWarning
                                  ? 'bg-[#F59E0B] text-white'
                                  : 'bg-[#EDF9F0] text-[#087A50] dark:bg-emerald-950/50 dark:text-emerald-400 border border-[#CBEAD4] dark:border-emerald-800/40'
                              }`}
                            >
                              {isOverdue ? (
                                <AlertTriangle className="h-3 w-3" />
                              ) : (
                                <Clock className="h-3 w-3" />
                              )}
                              <span>{elapsedMins < 1 ? 'Just now' : `${elapsedMins}m`}</span>
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                                isReady
                                  ? 'bg-[#087A50] text-white'
                                  : isPreparing
                                  ? 'bg-[#E87916] text-white'
                                  : isServed
                                  ? 'bg-[#64748B] text-white'
                                  : 'bg-[#172033] dark:bg-[#F8FAFC] text-white dark:text-[#172033]'
                              }`}
                            >
                              {order.status}
                            </span>
                          </div>
                        </div>

                        {/* Row 2: Distinct High-Contrast Token Badge, Order ID, and Dedicated Station Badges */}
                        <div className="mt-2.5 pt-2 border-t border-black/5 dark:border-white/5 flex items-center justify-between gap-2">
                          {/* Token Badge & Order Number */}
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="inline-flex items-center gap-1 rounded-lg bg-[#FFEBD6] dark:bg-[#E87916]/25 border border-[#E87916]/30 px-2 py-0.5 shadow-2xs">
                              <Tag className="h-3 w-3 text-[#E87916]" />
                              <span className="font-mono font-black text-xs text-[#E87916] tracking-tight tabular-nums">
                                {tokenDisplay}
                              </span>
                            </div>
                            <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] truncate tabular-nums">
                              Order #{order.id}
                            </span>
                            <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] hidden sm:inline tabular-nums">
                              • {timeFormatted}
                            </span>
                          </div>

                          {/* Routed Stations ONLY (Clean & spacious alignment) */}
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            {orderStations.map((st) => (
                              <span
                                key={st.code}
                                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide border shadow-2xs"
                                style={{
                                  backgroundColor: `${st.color}15`,
                                  borderColor: `${st.color}35`,
                                  color: st.color,
                                }}
                                title={`Routed to: ${st.name}`}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: st.color }}
                                />
                                {st.code}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* TICKET BODY: Items List with Inline Station Tags */}
                      <div className="p-4 space-y-2.5 flex-1 divide-y divide-[#E8E5DF] dark:divide-[#26323E] max-h-80 overflow-y-auto">
                        {items.length === 0 ? (
                          <div className="py-6 text-center text-xs text-[#64748B] italic">
                            Order #{order.id} • Standard Kitchen Preparation
                          </div>
                        ) : (
                          items.map((it, idx) => {
                            const itemStation = getItemStationCode(it);
                            const matchesCurrentStation =
                              selectedStationCode === 'ALL' ||
                              itemStation === selectedStationCode.toUpperCase() ||
                              (it.stationName || '').trim().toUpperCase() ===
                                selectedStationCode.toUpperCase();
                            const isChecked = Boolean(checkedItems[`${order.id}_${idx}`]);

                            return (
                              <div
                                key={idx}
                                onClick={() => toggleItemChecked(order.id, idx)}
                                className={`pt-2.5 first:pt-0 flex items-start gap-2.5 cursor-pointer select-none transition-opacity ${
                                  !matchesCurrentStation ? 'opacity-35' : ''
                                }`}
                              >
                                {/* Tactile Checkbox */}
                                <span
                                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border text-[10px] font-bold transition-all ${
                                    isChecked
                                      ? 'border-[#087A50] bg-[#087A50] text-white shadow-xs'
                                      : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-transparent hover:border-[#E87916]'
                                  }`}
                                >
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>

                                {/* Big Multiplier */}
                                <span className="font-black text-[#E87916] text-sm min-w-[28px] pt-0.5 tabular-nums">
                                  {it.quantity}×
                                </span>

                                {/* Item Name, Inline Station Badge & Note */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p
                                      className={`text-xs sm:text-sm font-bold leading-snug ${
                                        isChecked
                                          ? 'line-through text-[#94A3B8]'
                                          : 'text-[#172033] dark:text-[#F8FAFC]'
                                      }`}
                                    >
                                      {it.itemName}
                                    </p>
                                    {(it.stationName || itemStation) && (
                                      <span
                                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider"
                                        style={{
                                          backgroundColor: `${it.stationBadgeColor || '#E87916'}18`,
                                          color: it.stationBadgeColor || '#E87916',
                                        }}
                                      >
                                        <span
                                          className="h-1 w-1 rounded-full"
                                          style={{ backgroundColor: it.stationBadgeColor || '#E87916' }}
                                        />
                                        {it.stationName || itemStation}
                                      </span>
                                    )}
                                  </div>

                                  {/* Custom Cooking Instruction / Chef Note */}
                                  {it.cookingInstruction && (
                                    <div className="mt-1 flex items-start gap-1 rounded-lg bg-[#FFEBD6]/60 dark:bg-[#E87916]/15 border border-[#E87916]/25 px-2 py-1 text-[11px] font-bold text-[#9A3412] dark:text-amber-200">
                                      <Sparkles className="h-3 w-3 shrink-0 text-[#E87916] mt-0.5" />
                                      <span>Note: {it.cookingInstruction}</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* TICKET FOOTER: Prep Telemetry + Twin Utility Pills (Voice Replay & Print) + Bump Action */}
                      <div className="p-3.5 border-t border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF9F6] dark:bg-[#11151B] space-y-2.5">
                        {isDelivery && (
                          <DeliveryDetailsCard order={order} variant="compact" />
                        )}

                        {items.length > 0 && checkedCount > 0 && (
                          <div className="h-1 w-full rounded-full bg-[#E8E5DF] dark:bg-[#222B36] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#FF7E0F] to-[#087A50] transition-all duration-300"
                              style={{ width: `${Math.round((checkedCount / items.length) * 100)}%` }}
                            />
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[#64748B] dark:text-[#94A3B8] font-semibold truncate max-w-[100px]">
                              {order.customerName || 'Walk-in'}
                            </span>
                            <span className="text-[#CBD5E1] dark:text-[#334155]">•</span>
                            <span
                              className={`text-[11px] font-bold tabular-nums whitespace-nowrap ${
                                isAllChecked
                                  ? 'text-[#087A50] dark:text-emerald-400'
                                  : 'text-[#64748B] dark:text-[#94A3B8]'
                              }`}
                            >
                              {checkedCount > 0
                                ? `${checkedCount}/${items.length} plated`
                                : `${totalQty} ${totalQty === 1 ? 'item' : 'items'}`}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {!isServed && (() => {
                              const replayKind: 'new_order' | 'order_ready' = isReady ? 'order_ready' : 'new_order';
                              const replayKey = `${order.id}:${replayKind}`;
                              const replayUsed = manualReplayCounts[replayKey] || 0;
                              const replayRemaining = Math.max(0, MAX_MANUAL_REPLAYS_PER_STAGE - replayUsed);
                              const replayExhausted = replayRemaining === 0;
                              return (
                                <button
                                  type="button"
                                  disabled={replayExhausted}
                                  onClick={() => handleManualReplay(replayKind, buildOrderAnnouncementPayload(order))}
                                  title={
                                    replayExhausted
                                      ? `Maximum ${MAX_MANUAL_REPLAYS_PER_STAGE} manual announcements played for this ${isReady ? 'prepared' : 'new'} order`
                                      : `Play ${isReady ? 'Order Ready' : 'New Order'} voice announcement (${replayRemaining} of ${MAX_MANUAL_REPLAYS_PER_STAGE} left)`
                                  }
                                  className={`group/voice inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-bold border shadow-2xs transition-all tabular-nums whitespace-nowrap ${
                                    replayExhausted
                                      ? 'border-[#E8E5DF] dark:border-[#26323E] bg-white/60 dark:bg-white/[0.02] text-[#94A3B8] opacity-55 cursor-not-allowed'
                                      : isReady
                                      ? 'border-[#087A50]/35 bg-white dark:bg-[#161B22] text-[#087A50] dark:text-emerald-400 hover:bg-[#087A50] hover:text-white hover:border-[#087A50]'
                                      : 'border-[#E87916]/35 bg-white dark:bg-[#161B22] text-[#C95E00] dark:text-amber-300 hover:bg-[#E87916] hover:text-white hover:border-[#E87916]'
                                  }`}
                                >
                                  <VoiceAnnouncerIcon
                                    variant={replayExhausted ? 'replayDone' : 'replay'}
                                    className="h-3.5 w-3.5 shrink-0 transition-transform group-hover/voice:scale-110"
                                  />
                                  <span>{replayExhausted ? 'Max' : isReady ? 'Announce' : 'Call'}</span>
                                  <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                                    {[0, 1].map((pipIdx) => (
                                      <span
                                        key={pipIdx}
                                        className={`h-1.5 w-1.5 rounded-full transition-colors ${
                                          replayExhausted
                                            ? 'bg-[#CBD5E1] dark:bg-[#334155]'
                                            : pipIdx < replayRemaining
                                            ? isReady
                                              ? 'bg-[#087A50] group-hover/voice:bg-white'
                                              : 'bg-[#E87916] group-hover/voice:bg-white'
                                            : 'bg-[#CBD5E1] dark:bg-[#475569]'
                                        }`}
                                      />
                                    ))}
                                  </span>
                                </button>
                              );
                            })()}

                            <button
                              type="button"
                              onClick={() => handlePrintKot(order)}
                              disabled={printingOrderId === order.id}
                              title="Print KOT Slip (Press P)"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-2 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916] disabled:opacity-50 transition-colors shadow-2xs whitespace-nowrap"
                            >
                              <Printer className="h-3.5 w-3.5 text-[#E87916]" />
                              <span>{printingOrderId === order.id ? 'Printing...' : 'KOT'}</span>
                            </button>
                          </div>
                        </div>

                        {/* Large Full-Width Bump Button (or Read-Only Handoff Badge once Ready for Delivery/Pickup) */}
                        {!isServed &&
                          (nextStatus === null ? (
                            <div
                              className={`w-full flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-[11px] font-bold border ${
                                isDelivery
                                  ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                                  : 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30'
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {isDelivery
                                  ? 'Packed • Awaiting Dispatch (Orders → Live)'
                                  : 'Packed • Ready for Pickup (Orders → Live)'}
                              </span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleBumpOrder(order)}
                              disabled={updatingOrderId === order.id}
                              className={`w-full flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs font-bold text-white shadow-xs transition-all disabled:opacity-50 active:scale-[0.98] ${
                                isReady
                                  ? 'bg-gradient-to-r from-[#087A50] to-[#063D30] hover:brightness-110'
                                  : 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:brightness-105'
                              }`}
                            >
                              <Zap className="h-3.5 w-3.5 fill-current" />
                              <span>
                                {updatingOrderId === order.id
                                  ? 'Updating...'
                                  : isReady
                                  ? `MARK ${nextStatus.toUpperCase()}`
                                  : isPreparing
                                  ? isDelivery
                                    ? 'MARK READY (PACKED)'
                                    : isTakeaway
                                    ? 'MARK READY FOR PICKUP'
                                    : 'MARK READY ON PASS'
                                  : `START COOKING (${nextStatus.toUpperCase()})`}
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Handover OTP Modal */}
          <HandoverOtpModal
            isOpen={Boolean(otpPrompt)}
            order={otpPrompt?.order ?? null}
            targetStatus={otpPrompt?.targetStatus ?? ''}
            isSubmitting={Boolean(otpPrompt?.isSubmitting)}
            errorMessage={otpPrompt?.errorMessage}
            onClose={() => setOtpPrompt(null)}
            onConfirm={handleConfirmHandoverOtp}
          />

          {/* Add Station Modal */}
          {stationModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-2xl">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFEBD6] dark:bg-[#E87916]/20 text-[#E87916]">
                      <ChefHat className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                        New Kitchen Station
                      </h3>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        Route specific category/dishes to this kitchen prep area
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStationModalOpen(false)}
                    className="rounded-xl p-1.5 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5 transition-colors"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form onSubmit={handleCreateStation} className="space-y-4 text-xs">
                  <div>
                    <label className="block font-bold text-[#172033] dark:text-[#F8FAFC] mb-1">
                      Station Code (e.g. TAN, BAR, CURRY, PAN) *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={stationCode}
                      onChange={(e) => setStationCode(e.target.value.toUpperCase())}
                      placeholder="TAN"
                      className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3 font-mono uppercase font-black text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[#172033] dark:text-[#F8FAFC] mb-1">
                      Station Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={stationName}
                      onChange={(e) => setStationName(e.target.value)}
                      placeholder="e.g. Tandoor & Grill Station"
                      className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3 font-bold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[#172033] dark:text-[#F8FAFC] mb-1">
                      Description (Optional)
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. Handles rotis, kebabs, tandoori starters"
                      className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3 text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[#172033] dark:text-[#F8FAFC] mb-1">
                      Color Theme Accent
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={colorHex}
                        onChange={(e) => setColorHex(e.target.value)}
                        className="h-10 w-16 rounded-xl cursor-pointer border border-[#E8E5DF] dark:border-[#26323E]"
                      />
                      <span className="text-xs font-mono font-bold text-[#172033] dark:text-[#F8FAFC]">{colorHex}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E8E5DF] dark:border-[#26323E]">
                    <button
                      type="button"
                      onClick={() => setStationModalOpen(false)}
                      className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 text-xs font-bold text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-5 py-2 text-xs font-extrabold text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 disabled:opacity-50 transition-opacity"
                    >
                      {isSubmitting ? 'Creating...' : 'Create Station'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </FeatureGate>
      </AppShell>
    </AuthGuard>
  );
}
