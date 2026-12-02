import { create } from 'zustand';
import {
  SubscriptionPlan,
  UserSubscriptionStatus,
  SubscriptionLifecycleState,
  RestaurantSubscriptionHistory,
} from '@/types/subscription';
import { SubscriptionService } from '@/services/subscriptionService';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { WalletEvents } from '@shared/core/utils/walletEvents';
import { SubscriptionEvents } from '@shared/core/utils/subscriptionEvents';
import { AuthEvents } from '@shared/core/utils/authEvents';

interface SubscriptionStoreState {
  subscription: UserSubscriptionStatus | null;
  plans: SubscriptionPlan[];
  history: RestaurantSubscriptionHistory[];
  isLoading: boolean;
  isPlansLoading: boolean;
  isHistoryLoading: boolean;
  error: string | null;
  hasLoaded: boolean;

  // Computed Convenience Flags
  lifecycleState: SubscriptionLifecycleState;
  daysRemaining: number;
  isInGracePeriod: boolean;
  graceDaysRemaining: number;
  isExpired: boolean;
  isNoSubscription: boolean;

  // UI Flow State
  isRenewalModalOpen: boolean;
  selectedPlan: SubscriptionPlan | null;
  activeModalTab: 'renew' | 'explore' | 'history';

  // Actions
  fetchSubscriptionStatus: (restaurantId?: number) => Promise<UserSubscriptionStatus | null>;
  fetchPlans: () => Promise<SubscriptionPlan[]>;
  fetchSubscriptionHistory: (restaurantId?: number) => Promise<RestaurantSubscriptionHistory[]>;
  openRenewalModal: (plan?: SubscriptionPlan, initialTab?: 'renew' | 'explore' | 'history') => void;
  closeRenewalModal: () => void;
  setExpired: (expired: boolean) => void;
  assignPlan: (
    restaurantId: number,
    planId: number,
    durationDays?: number,
    price?: number
  ) => Promise<{ success: boolean; message?: string }>;
  initiateCashFreePayment: (
    restaurantId: number,
    planId: number,
    amount: number,
    mobileNumber?: string
  ) => Promise<{
    success: boolean;
    orderId?: string;
    paymentSessionId?: string;
    paymentLink?: string;
    gateway?: string;
    keyId?: string;
    amount?: number;
    currency?: string;
    message?: string;
  }>;
  verifyPayment: (
    orderId: string,
    restaurantId?: number,
    subscriptionConfigurationId?: number,
    amountPaid?: number,
    razorpayPaymentId?: string,
    razorpaySignature?: string
  ) => Promise<{ success: boolean; isPaid: boolean; message?: string }>;
  canTakeOrders: () => boolean;
  isZeroCommission: () => boolean;
  hasEntitlement: (configKey: string) => boolean;
  isAppAllowed: (appKey: string) => boolean;
  isFeatureAllowed: (featureKey: string) => boolean;
  reset: () => void;
}

export const useSubscriptionStore = create<SubscriptionStoreState>((set, get) => ({
  subscription: null,
  plans: [],
  history: [],
  isLoading: false,
  isPlansLoading: false,
  isHistoryLoading: false,
  error: null,
  hasLoaded: false,

  lifecycleState: 'NONE',
  daysRemaining: 0,
  isInGracePeriod: false,
  graceDaysRemaining: 0,
  isExpired: false,
  isNoSubscription: true,

  isRenewalModalOpen: false,
  selectedPlan: null,
  activeModalTab: 'renew',

  fetchSubscriptionStatus: async (restaurantId?: number) => {
    const authRestId = useAuthStore.getState().activeRestaurant?.restaurantId;
    const fallbackRestId = useAuthStore.getState().restaurants?.[0]?.restaurantId;
    const targetRestId = restaurantId || authRestId || fallbackRestId || 0;

    if (!targetRestId || targetRestId <= 0) {
      set({
        subscription: null,
        lifecycleState: 'NONE',
        daysRemaining: 0,
        isInGracePeriod: false,
        graceDaysRemaining: 0,
        isExpired: false,
        isNoSubscription: true,
        hasLoaded: false,
      });
      return null;
    }

    try {
      set({ isLoading: true, error: null });
      const sub = await SubscriptionService.getRestaurantSubscription(targetRestId);

      // If restaurant has no subscription record at all
      if (!sub) {
        set({
          subscription: null,
          lifecycleState: 'NONE',
          daysRemaining: 0,
          isInGracePeriod: false,
          graceDaysRemaining: 0,
          isExpired: false,
          isNoSubscription: true,
          hasLoaded: true,
          isLoading: false,
        });
        return null;
      }

      const now = new Date();
      const endDate = new Date(sub.endDate || sub.expiryDate || Date.now());
      const rawDaysRem = Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const daysRem = sub.daysRemaining !== undefined ? sub.daysRemaining : rawDaysRem;

      const inGrace = Boolean(
        sub.isInGracePeriod || sub.lifecycleState === 'GRACE_PERIOD' || sub.status === 'Grace Period'
      );
      const graceRem =
        sub.graceDaysRemaining !== undefined ? sub.graceDaysRemaining : inGrace ? Math.max(0, 3 + daysRem) : 0;
      const expired = Boolean(
        sub.isExpired || sub.lifecycleState === 'EXPIRED' || sub.status === 'Expired' || (!inGrace && daysRem <= 0)
      );

      let lifecycle: SubscriptionLifecycleState = sub.lifecycleState || 'ACTIVE';
      if (expired) lifecycle = 'EXPIRED';
      else if (inGrace) lifecycle = 'GRACE_PERIOD';
      else if (sub.status?.toUpperCase() === 'PENDING') lifecycle = 'PENDING';
      else lifecycle = 'ACTIVE';

      const updatedSub: UserSubscriptionStatus = {
        ...sub,
        daysRemaining: daysRem,
        isInGracePeriod: inGrace,
        graceDaysRemaining: graceRem,
        isExpired: expired,
        lifecycleState: lifecycle,
      };

      set({
        subscription: updatedSub,
        lifecycleState: lifecycle,
        daysRemaining: daysRem,
        isInGracePeriod: inGrace,
        graceDaysRemaining: graceRem,
        isExpired: expired,
        isNoSubscription: false,
        hasLoaded: true,
        isLoading: false,
      });

      return updatedSub;
    } catch (err: any) {
      const isTransient = err?.response?.status === 429 || err?.status === 429 || !err?.response;
      set((state) => ({
        error: err?.message || 'Failed to fetch subscription status',
        isLoading: false,
        hasLoaded: state.subscription ? true : !isTransient,
        isNoSubscription: state.subscription ? false : !isTransient,
      }));
      return null;
    }
  },

  fetchPlans: async () => {
    try {
      set({ isPlansLoading: true });
      const authRestId = useAuthStore.getState().activeRestaurant?.restaurantId;
      const fallbackRestId = useAuthStore.getState().restaurants?.[0]?.restaurantId;
      const targetRestId = authRestId || fallbackRestId || 0;
      const rawPlans = await SubscriptionService.getPlans(targetRestId > 0 ? targetRestId : undefined);
      const activePlans = Array.isArray(rawPlans) ? rawPlans.filter((p) => p.isActive) : [];
      set({ plans: activePlans, isPlansLoading: false });
      return activePlans;
    } catch {
      set({ isPlansLoading: false });
      return [];
    }
  },

  fetchSubscriptionHistory: async (restaurantId?: number) => {
    const authRestId = useAuthStore.getState().activeRestaurant?.restaurantId;
    const fallbackRestId = useAuthStore.getState().restaurants?.[0]?.restaurantId;
    const targetRestId = restaurantId || authRestId || fallbackRestId || 0;
    if (!targetRestId || targetRestId <= 0) {
      set({ history: [], isHistoryLoading: false });
      return [];
    }

    try {
      set({ isHistoryLoading: true });
      const historyData = await SubscriptionService.getSubscriptionHistory(targetRestId);
      const validHistory = Array.isArray(historyData) ? historyData : [];
      set({ history: validHistory, isHistoryLoading: false });
      return validHistory;
    } catch {
      set({ isHistoryLoading: false });
      return [];
    }
  },

  openRenewalModal: (plan?: SubscriptionPlan, initialTab?: 'renew' | 'explore' | 'history') => {
    const hasSub = Boolean(get().subscription);
    set({
      isRenewalModalOpen: true,
      selectedPlan: plan || null,
      activeModalTab: initialTab || (hasSub ? 'renew' : 'explore'),
    });
  },

  closeRenewalModal: () => {
    set({
      isRenewalModalOpen: false,
      selectedPlan: null,
    });
  },

  setExpired: (expired: boolean) => {
    set((state) => ({
      isExpired: expired,
      lifecycleState: expired ? 'EXPIRED' : state.lifecycleState === 'EXPIRED' ? 'ACTIVE' : state.lifecycleState,
      isRenewalModalOpen: expired ? true : state.isRenewalModalOpen,
    }));
  },

  assignPlan: async (restaurantId: number, planId: number, durationDays = 30, price = 0) => {
    try {
      set({ isLoading: true, error: null });
      const res = await SubscriptionService.assignSubscription(restaurantId, planId, durationDays, price);

      if (res.success) {
        try {
          WalletEvents.emit();
        } catch (e) {
          console.warn('Error emitting WalletEvents on assignPlan:', e);
        }
        await get().fetchSubscriptionStatus(restaurantId);
        await get().fetchSubscriptionHistory(restaurantId);
        set({ isRenewalModalOpen: false });
      } else {
        set({ error: res.message || 'Failed to activate plan' });
      }

      set({ isLoading: false });
      return res;
    } catch (err: any) {
      const msg = err?.message || 'Failed to activate subscription plan';
      set({ error: msg, isLoading: false });
      return { success: false, message: msg };
    }
  },

  initiateCashFreePayment: async (restaurantId: number, planId: number, amount: number, mobileNumber?: string) => {
    return await SubscriptionService.initiateCashFreePayment(restaurantId, planId, amount, mobileNumber);
  },

  verifyPayment: async (
    orderId: string,
    restaurantId?: number,
    subscriptionConfigurationId?: number,
    amountPaid?: number,
    razorpayPaymentId?: string,
    razorpaySignature?: string
  ) => {
    const res = await SubscriptionService.verifyCashFreePayment(
      orderId,
      restaurantId,
      subscriptionConfigurationId,
      amountPaid,
      razorpayPaymentId,
      razorpaySignature
    );
    if (res?.success || res?.isPaid) {
      try {
        WalletEvents.emit();
      } catch (e) {
        console.warn('Error emitting WalletEvents on verifyPayment:', e);
      }
    }
    return res;
  },

  canTakeOrders: () => {
    const { subscription, lifecycleState, isExpired, isNoSubscription, hasLoaded } = get();
    // If not loaded yet, allow flow to proceed rather than prematurely blocking
    if (!hasLoaded) {
      return true;
    }
    // Block if verified no active subscription or expired beyond grace period
    if (isNoSubscription || !subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || isExpired) {
      return false;
    }
    return true;
  },

  isZeroCommission: (): boolean => {
    const { subscription } = get();
    if (!subscription) return false;
    const pct = subscription.effectiveCommissionPercentage ?? 0;
    const flat = subscription.effectiveFlatCommissionPerOrder ?? 0;
    return pct <= 0 && flat <= 0;
  },

  hasEntitlement: (configKey: string): boolean => {
    const { subscription, lifecycleState, isExpired, isNoSubscription, hasLoaded } = get();
    const k = configKey.toLowerCase();
    if (!hasLoaded) {
      if (k === 'isinventory' || k === 'isinventoryenabled' || k === 'inventory' || k === 'aiinventory' || k === 'stockmanagement') {
        return false;
      }
      return true;
    }
    if (isNoSubscription || !subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || isExpired) {
      return false;
    }
    const entitlements = subscription.entitlements || [];
    if (k === 'isinventory' || k === 'isinventoryenabled' || k === 'inventory' || k === 'aiinventory' || k === 'stockmanagement') {
      const match = entitlements.find((e: any) => {
        const ek = (e.configKey || e.ConfigKey || '').toLowerCase();
        return ek === 'isinventoryenabled' || ek === 'isinventory';
      });
      if (match) return Boolean(match.isAllowed ?? (match as any).IsAllowed);
      return Boolean(subscription.isInventory || subscription.isInventoryEnabled);
    }
    if (k === 'iskdsenabled' || k === 'iskdsappenabled' || k === 'iscaptainmenzaappenabled') {
      const match = entitlements.find((e: any) => {
        const ek = (e.configKey || e.ConfigKey || '').toLowerCase();
        return ek === 'iskdsenabled' || ek === 'iskdsappenabled' || ek === 'iscaptainmenzaappenabled';
      });
      if (match) return Boolean(match.isAllowed ?? (match as any).IsAllowed);
      return Boolean(subscription.isKdsEnabled ?? subscription.allowKds ?? subscription.isKdsAppEnabled);
    }
    const item = entitlements.find(
      (e: any) => (e.configKey || e.ConfigKey || '').toLowerCase() === k
    );
    return item ? Boolean(item.isAllowed ?? (item as any).IsAllowed) : true;
  },

  isAppAllowed: (appKey: string): boolean => {
    const { subscription, lifecycleState, isExpired, isNoSubscription, hasLoaded } = get();
    if (!hasLoaded) return true;
    if (isNoSubscription || !subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || isExpired) {
      return false;
    }
    const apps = subscription.applications;
    const k = appKey.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (apps && typeof apps === 'object') {
      for (const [key, val] of Object.entries(apps)) {
        if (key.toLowerCase().replace(/[^a-z0-9]/g, '') === k) {
          return Boolean(val);
        }
      }
    }
    if (k === 'webpos' || k === 'posweb') {
      return subscription.isPosWebEnabled ?? true;
    }
    return true;
  },

  isFeatureAllowed: (featureKey: string): boolean => {
    const { subscription, lifecycleState, isExpired, isNoSubscription, hasLoaded } = get();
    const k = featureKey.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!hasLoaded) {
      if (
        k === 'inventory' ||
        k === 'aiinventory' ||
        k === 'stockmanagement' ||
        k === 'isinventory' ||
        k === 'isinventoryenabled' ||
        k === 'advancereservation' ||
        k === 'advancebooking' ||
        k === 'reservation' ||
        k === 'isreservationenabled' ||
        k === 'isadvancebookingenabled' ||
        k === 'istablebookingenabled'
      ) {
        return false;
      }
      return true;
    }
    if (isNoSubscription || !subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || isExpired) {
      return false;
    }
    const feats = subscription.features;
    if (feats && typeof feats === 'object') {
      for (const [key, val] of Object.entries(feats)) {
        if (key.toLowerCase().replace(/[^a-z0-9]/g, '') === k) {
          return Boolean(val);
        }
      }
    }
    if (k === 'posbilling' || k === 'posterminal') {
      return subscription.isPosTerminalEnabled ?? subscription.allowCounterOrdering ?? true;
    }
    if (k === 'tableconfiguration') {
      return subscription.isTableConfigurationEnabled ?? true;
    }
    if (
      k === 'advancereservation' ||
      k === 'advancebooking' ||
      k === 'reservation' ||
      k === 'isreservationenabled' ||
      k === 'isadvancebookingenabled' ||
      k === 'istablebookingenabled'
    ) {
      if (subscription.isReservationEnabled === true) return true;
      if (subscription.isReservationEnabled === false) {
        const ent = subscription.entitlements?.find((e: any) => {
          const ek = (e.configKey || e.ConfigKey || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          return ek.includes('reservation') || ek.includes('advancebooking') || ek.includes('tablebooking');
        });
        return ent ? Boolean(ent.isAllowed ?? (ent as any).IsAllowed) : false;
      }
      const ent = subscription.entitlements?.find((e: any) => {
        const ek = (e.configKey || e.ConfigKey || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return ek.includes('reservation') || ek.includes('advancebooking') || ek.includes('tablebooking');
      });
      return ent ? Boolean(ent.isAllowed ?? (ent as any).IsAllowed) : false;
    }
    if (k === 'kitchenrouting' || k === 'kds' || k === 'iskdsenabled' || k === 'iskdsappenabled') {
      return Boolean(
        subscription.isKdsEnabled ||
        subscription.allowKds ||
        subscription.isKdsAppEnabled ||
        get().hasEntitlement('IsKdsEnabled')
      );
    }
    if (k === 'reports') {
      return subscription.isReportsEnabled ?? true;
    }
    if (k === 'inventory' || k === 'aiinventory' || k === 'stockmanagement' || k === 'isinventory' || k === 'isinventoryenabled') {
      if (subscription.isInventory !== undefined && subscription.isInventory) return true;
      if (subscription.isInventoryEnabled !== undefined && subscription.isInventoryEnabled) return true;
      const ent = subscription.entitlements?.find((e: any) => {
        const ek = (e.configKey || e.ConfigKey || '').toLowerCase();
        return ek === 'isinventoryenabled' || ek === 'isinventory';
      });
      return ent ? Boolean(ent.isAllowed ?? (ent as any).IsAllowed) : false;
    }
    return get().hasEntitlement(featureKey);
  },

  reset: () => {
    set({
      subscription: null,
      plans: [],
      history: [],
      isLoading: false,
      isPlansLoading: false,
      isHistoryLoading: false,
      error: null,
      hasLoaded: false,
      lifecycleState: 'NONE',
      daysRemaining: 0,
      isInGracePeriod: false,
      graceDaysRemaining: 0,
      isExpired: false,
      isNoSubscription: true,
      isRenewalModalOpen: false,
      selectedPlan: null,
    });
  },
}));

if (typeof window !== 'undefined') {
  SubscriptionEvents.subscribeExpired(() => {
    useSubscriptionStore.getState().setExpired(true);
  });
  AuthEvents.subscribeLogout(() => {
    useSubscriptionStore.getState().reset();
  });
}
