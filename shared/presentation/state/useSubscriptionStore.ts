import { create } from 'zustand';
import {
  RestaurantSubscriptionHistory,
  SubscriptionPlan,
  UserSubscriptionStatus,
  SubscriptionLifecycleState,
  PlanChangeType,
  extractTableOrderFlag,
  extractAdvanceBookingFlag,
  isTruthyFlag,
  extractFeatureFlag,
  extractApplicationFlag,
  MenzaApplicationKey,
  MenzaFeatureKey,
} from '../../domain/models/Subscription';
import { SubscriptionRemoteDataSource } from '../../data/datasources/SubscriptionRemoteDataSource';
import { SubscriptionRepositoryImpl } from '../../data/repositories/SubscriptionRepositoryImpl';
import { SubscriptionEvents } from '../../core/utils/subscriptionEvents';
import { isOneTimeTrialPlan } from '../../core/utils/trialEligibility';
import { apiCacheManager } from '../../core/network/apiClient';
import { useAuthStore } from './useAuthStore';

const subscriptionRepo = new SubscriptionRepositoryImpl(new SubscriptionRemoteDataSource());

export interface PlanChangeCalculation {
  changeType: PlanChangeType;
  proratedRefund: number;
  newExpiryDate: string;
  durationDays: number;
  isSamePlan: boolean;
}

interface SubscriptionStoreState {
  subscription: UserSubscriptionStatus | null;
  plans: SubscriptionPlan[];
  history: RestaurantSubscriptionHistory[];
  isLoading: boolean;
  isHistoryLoading: boolean;
  error: string | null;

  // Computed Convenience Flags
  hasLoaded: boolean;
  lifecycleState: SubscriptionLifecycleState;
  daysRemaining: number;
  isInGracePeriod: boolean;
  graceDaysRemaining: number;
  isExpired: boolean;

  // Flow State
  pendingOrderId: string | null;
  isRenewalModalOpen: boolean;
  expiredPromptVisible: boolean;
  expiredPromptMessage: string | null;
  selectedPlanForAction: {
    plan: SubscriptionPlan;
    calculation: PlanChangeCalculation;
  } | null;

  // Actions
  fetchSubscriptionStatus: (restaurantId?: number, forceRefresh?: boolean) => Promise<UserSubscriptionStatus | null>;
  fetchPlans: () => Promise<SubscriptionPlan[]>;
  fetchSubscriptionHistory: (restaurantId?: number) => Promise<RestaurantSubscriptionHistory[]>;
  openRenewalModal: (targetPlan?: SubscriptionPlan) => void;
  closeRenewalModal: () => void;
  showExpiredPrompt: (message?: string) => void;
  dismissExpiredPrompt: () => void;
  setPendingOrderId: (orderId: string | null) => void;
  calculatePlanChange: (targetPlan: SubscriptionPlan) => PlanChangeCalculation;
  hasEntitlement: (configKey: string) => boolean;
  canTakeOrders: () => boolean;
  isZeroCommission: () => boolean;
  isAdvanceBookingAllowed: () => boolean;
  isAppAllowed: (appKey: MenzaApplicationKey | string) => boolean;
  isFeatureAllowed: (featureKey: MenzaFeatureKey | string) => boolean;
  reset: () => void;
}

export const useSubscriptionStore = create<SubscriptionStoreState>((set, get) => {
  // Listen for global HTTP 402 or SUBSCRIPTION_EXPIRED events emitted by apiClient
  SubscriptionEvents.subscribeExpired((message) => {
    get().showExpiredPrompt(message);
    const curr = get().subscription;
    if (curr) {
      set({
        lifecycleState: 'EXPIRED',
        isExpired: true,
        isInGracePeriod: false,
        subscription: {
          ...curr,
          isExpired: true,
          status: 'Expired',
          lifecycleState: 'EXPIRED',
        },
      });
    }
  });

  // Listen for global subscription update / plan change events
  SubscriptionEvents.subscribeUpdated(() => {
    const activeRestId =
      useAuthStore.getState().activeRestaurant?.restaurantId ||
      (globalThis as any).__MENZA_ACTIVE_REST_ID__ ||
      0;
    if (activeRestId > 0) {
      get().fetchSubscriptionStatus(activeRestId, true).catch(() => {});
    }
  });

  return {
    subscription: null,
    plans: [],
    history: [],
    isLoading: false,
    isHistoryLoading: false,
    error: null,

    hasLoaded: false,
    lifecycleState: 'NONE',
    daysRemaining: 0,
    isInGracePeriod: false,
    graceDaysRemaining: 0,
    isExpired: false,

    pendingOrderId: null,
    isRenewalModalOpen: false,
    expiredPromptVisible: false,
    expiredPromptMessage: null,
    selectedPlanForAction: null,

    fetchSubscriptionStatus: async (restaurantId?: number, forceRefresh: boolean = true) => {
      const activeRestId =
        restaurantId ||
        useAuthStore.getState().activeRestaurant?.restaurantId ||
        (globalThis as any).__MENZA_ACTIVE_REST_ID__ ||
        0;

      if (!activeRestId || activeRestId <= 0) {
        set({
          subscription: null,
          hasLoaded: false,
          lifecycleState: 'NONE',
          daysRemaining: 0,
          isInGracePeriod: false,
          graceDaysRemaining: 0,
          isExpired: false,
        });
        return null;
      }

      try {
        set({ isLoading: true, error: null });
        if (forceRefresh) {
          apiCacheManager.invalidate('/Subscription');
        }
        if (get().plans.length === 0 || forceRefresh) {
          await get().fetchPlans().catch(() => {});
        }
        const sub = await subscriptionRepo.getRestaurantSubscription(activeRestId, forceRefresh);

        if (!sub) {
          set({
            subscription: null,
            hasLoaded: true,
            lifecycleState: 'NONE',
            daysRemaining: 0,
            isInGracePeriod: false,
            graceDaysRemaining: 0,
            isExpired: false,
            isLoading: false,
          });
          return null;
        }

        const now = new Date();
        const endDate = new Date(sub.endDate);
        const effectiveEndDate = sub.hasQueuedRenewal && sub.effectiveCoverageEndDate
          ? new Date(sub.effectiveCoverageEndDate)
          : endDate;

        const rawDaysRem = Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        const totalDaysRem = sub.hasQueuedRenewal && sub.totalDaysRemaining !== undefined
          ? sub.totalDaysRemaining
          : Math.ceil((effectiveEndDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

        const daysRem = sub.hasQueuedRenewal ? totalDaysRem : rawDaysRem;
        const graceEnd = new Date(effectiveEndDate.getTime() + 3 * 24 * 60 * 60 * 1000);
        const isExplicitlyInactive =
          sub.isActive === false ||
          sub.status?.toUpperCase() === 'INACTIVE' ||
          sub.lifecycleState === 'INACTIVE' ||
          sub.lifecycleState === 'SUSPENDED';

        const inGrace = !isExplicitlyInactive && !sub.hasQueuedRenewal &&
          (sub.isInGracePeriod ??
          (sub.lifecycleState === 'GRACE_PERIOD' ||
            sub.status?.toUpperCase() === 'GRACE_PERIOD' ||
            (now > endDate && now <= graceEnd)));

        const graceRem =
          sub.graceDaysRemaining ??
          (inGrace ? Math.max(0, Math.ceil((graceEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))) : 0);

        const expired = isExplicitlyInactive || (!sub.hasQueuedRenewal &&
          (sub.isExpired ||
          sub.lifecycleState === 'EXPIRED' ||
          sub.status?.toUpperCase() === 'EXPIRED' ||
          (!inGrace && now > graceEnd && daysRem <= 0)));

        let lifecycle: SubscriptionLifecycleState = sub.lifecycleState || 'ACTIVE';
        if (isExplicitlyInactive) lifecycle = 'INACTIVE';
        else if (sub.status?.toUpperCase() === 'PENDING') lifecycle = 'PENDING';
        else if (expired) lifecycle = 'EXPIRED';
        else if (inGrace) lifecycle = 'GRACE_PERIOD';
        else lifecycle = 'ACTIVE';

        const updatedSub: UserSubscriptionStatus = {
          ...sub,
          isActive: !isExplicitlyInactive && !expired,
          daysRemaining: isExplicitlyInactive ? 0 : daysRem,
          totalDaysRemaining: isExplicitlyInactive ? 0 : totalDaysRem,
          currentCycleDaysRemaining: isExplicitlyInactive ? 0 : rawDaysRem,
          isInGracePeriod: inGrace,
          graceDaysRemaining: graceRem,
          isExpired: expired,
          lifecycleState: lifecycle,
        };

        set({
          hasLoaded: true,
          subscription: updatedSub,
          lifecycleState: lifecycle,
          daysRemaining: isExplicitlyInactive ? 0 : daysRem,
          isInGracePeriod: inGrace,
          graceDaysRemaining: graceRem,
          isExpired: expired,
          isLoading: false,
        });

        return updatedSub;
      } catch (err: any) {
        set({ error: err?.message || 'Failed to fetch subscription status', isLoading: false, hasLoaded: true });
        return null;
      }
    },

    fetchPlans: async () => {
      try {
        set({ isLoading: true });
        const activeRestId =
          useAuthStore.getState().activeRestaurant?.restaurantId ||
          (globalThis as any).__MENZA_ACTIVE_REST_ID__ ||
          0;
        const plans = await subscriptionRepo.getPlans(activeRestId > 0 ? activeRestId : undefined);
        set({ plans: plans || [], isLoading: false });
        return plans || [];
      } catch (err: any) {
        set({ plans: [], error: err?.message || 'Failed to fetch plans', isLoading: false });
        return [];
      }
    },

    fetchSubscriptionHistory: async (restaurantId?: number) => {
      const activeRestId =
        restaurantId ||
        useAuthStore.getState().activeRestaurant?.restaurantId ||
        (globalThis as any).__MENZA_ACTIVE_REST_ID__ ||
        0;

      if (!activeRestId || activeRestId <= 0) {
        set({ history: [] });
        return [];
      }

      try {
        set({ isHistoryLoading: true });
        const list = await subscriptionRepo.getSubscriptionHistory(activeRestId);
        set({ history: list || [], isHistoryLoading: false });
        return list || [];
      } catch (err: any) {
        set({ history: [], isHistoryLoading: false });
        return [];
      }
    },

    calculatePlanChange: (targetPlan: SubscriptionPlan): PlanChangeCalculation => {
      const { subscription } = get();
      const durationDays = targetPlan.durationDays || targetPlan.durationInDays || 30;

      // Scenario 1: No previous active subscription or expired beyond grace period
      if (!subscription || subscription.isExpired || subscription.daysRemaining <= 0) {
        const newExpiry = new Date();
        newExpiry.setDate(newExpiry.getDate() + durationDays);
        return {
          changeType: 'FRESH',
          proratedRefund: 0,
          newExpiryDate: newExpiry.toISOString(),
          durationDays,
          isSamePlan: false,
        };
      }

      const isSamePlan = subscription.subscriptionConfigurationId === targetPlan.id;

      // Scenario 2: Renewing same plan - extension from current end date (disallowed for one-time/trial plans)
      if (isSamePlan && !isOneTimeTrialPlan(targetPlan)) {
        const currentEnd = new Date(subscription.endDate);
        const newEnd = new Date(currentEnd.getTime() + durationDays * 24 * 60 * 60 * 1000);
        return {
          changeType: 'RENEW',
          proratedRefund: 0,
          newExpiryDate: newEnd.toISOString(),
          durationDays,
          isSamePlan: true,
        };
      }

      // Scenario 3: Switching / Upgrading mid-cycle to a different plan
      // Prorated refund for remaining unused days of current plan credited to wallet
      const originalAmount = subscription.amountPaid && subscription.amountPaid > 0 ? subscription.amountPaid : 1499;
      const dailyRate = originalAmount / 30;
      const unusedDays = Math.max(0, subscription.daysRemaining);
      const proratedRefund = Math.round(dailyRate * unusedDays * 100) / 100;

      const newExpiry = new Date();
      newExpiry.setDate(newExpiry.getDate() + durationDays);

      return {
        changeType: 'UPGRADE',
        proratedRefund,
        newExpiryDate: newExpiry.toISOString(),
        durationDays,
        isSamePlan: false,
      };
    },

    openRenewalModal: (targetPlan?: SubscriptionPlan) => {
      if (targetPlan) {
        const calculation = get().calculatePlanChange(targetPlan);
        set({
          isRenewalModalOpen: true,
          selectedPlanForAction: { plan: targetPlan, calculation },
        });
      } else {
        set({ isRenewalModalOpen: true, selectedPlanForAction: null });
      }
    },

    closeRenewalModal: () => {
      set({ isRenewalModalOpen: false, selectedPlanForAction: null });
    },

    showExpiredPrompt: (message?: string) => {
      set({
        expiredPromptVisible: true,
        expiredPromptMessage:
          message || 'Your subscription has expired beyond the grace period. Please renew to continue taking orders.',
      });
    },

    dismissExpiredPrompt: () => {
      set({ expiredPromptVisible: false, expiredPromptMessage: null });
    },

    setPendingOrderId: (orderId: string | null) => {
      set({ pendingOrderId: orderId });
    },

    hasEntitlement: (configKey: string): boolean => {
      const { subscription, lifecycleState, isExpired, isInGracePeriod, hasLoaded } = get();
      if (!hasLoaded) return true;
      if (!subscription || lifecycleState === 'EXPIRED' || lifecycleState === 'INACTIVE' || (isExpired && !isInGracePeriod)) return false;

      const entitlements = subscription.entitlements || [];
      const k = configKey.toLowerCase();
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
        return Boolean((subscription as any).isKdsEnabled ?? (subscription as any).allowKds ?? subscription.isKdsAppEnabled);
      }
      const item = entitlements.find(
        (e: any) => (e.configKey || e.ConfigKey || '').toLowerCase() === k
      );
      return item ? Boolean(item.isAllowed ?? (item as any).IsAllowed) : true;
    },

    isZeroCommission: (): boolean => {
      const { subscription } = get();
      if (!subscription) return false;
      const pct = subscription.effectiveCommissionPercentage ?? 0;
      const flat = subscription.effectiveFlatCommissionPerOrder ?? 0;
      return pct <= 0 && flat <= 0;
    },

    canTakeOrders: (): boolean => {
      const { subscription, lifecycleState, isExpired, isInGracePeriod, hasLoaded } = get();
      if (!hasLoaded) return true;
      if (!subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || lifecycleState === 'INACTIVE') return false;
      if (isExpired && !isInGracePeriod) return false;
      return true;
    },

    isTableOrderAllowed: (): boolean => {
      const { subscription, plans } = get();
      return isTableOrderSubscriptionAllowed(subscription, plans);
    },

    isAdvanceBookingAllowed: (): boolean => {
      const { subscription, plans, hasLoaded } = get();
      if (!hasLoaded) return false;
      return isAdvanceBookingSubscriptionAllowed(subscription, plans);
    },

    isAppAllowed: (appKey: MenzaApplicationKey | string): boolean => {
      const { subscription, lifecycleState, isExpired, isInGracePeriod, hasLoaded } = get();
      if (!hasLoaded) return true;
      if (!subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || lifecycleState === 'INACTIVE' || (isExpired && !isInGracePeriod)) {
        return false;
      }
      return extractApplicationFlag(subscription, appKey);
    },

    isFeatureAllowed: (featureKey: MenzaFeatureKey | string): boolean => {
      const { subscription, plans, lifecycleState, isExpired, isInGracePeriod, hasLoaded } = get();
      if (!hasLoaded) return true;
      if (!subscription || lifecycleState === 'NONE' || lifecycleState === 'EXPIRED' || lifecycleState === 'INACTIVE' || (isExpired && !isInGracePeriod)) {
        return false;
      }
      const k = String(featureKey).toLowerCase().replace(/[^a-z0-9]/g, '');
      if (
        k === 'advancereservation' ||
        k === 'advancebooking' ||
        k === 'reservation' ||
        k === 'isreservationenabled' ||
        k === 'istablebookingenabled' ||
        k === 'isadvancebookingenabled'
      ) {
        return isAdvanceBookingSubscriptionAllowed(subscription, plans);
      }
      if (k === 'inventory' || k === 'isinventory' || k === 'isinventoryenabled' || k === 'aiinventory') {
        if (
          subscription.isInventory === true ||
          subscription.isInventoryEnabled === true ||
          (subscription as any).IsInventory === true ||
          (subscription as any).IsInventoryEnabled === true
        ) {
          return true;
        }
      }
      return extractFeatureFlag(subscription, featureKey);
    },

    reset: () => {
      set({
        hasLoaded: false,
        subscription: null,
        plans: [],
        history: [],
        isLoading: false,
        isHistoryLoading: false,
        error: null,
        lifecycleState: 'NONE',
        daysRemaining: 0,
        isInGracePeriod: false,
        graceDaysRemaining: 0,
        isExpired: false,
        pendingOrderId: null,
        isRenewalModalOpen: false,
        expiredPromptVisible: false,
        expiredPromptMessage: null,
        selectedPlanForAction: null,
      });
    },
  };
});

/**
 * Validates whether the active subscription has table ordering enabled (isTableOrder / istableorder).
 * Returns true when the subscription explicitly includes table ordering entitlement/flag (handling
 * boolean true, bit 1, 'true', '1', nested configuration/plan, or active status), and is not expired beyond grace period.
 */
export const isTableOrderSubscriptionAllowed = (
  subscription: UserSubscriptionStatus | null | undefined,
  plans?: SubscriptionPlan[]
): boolean => {
  if (!subscription) return false;

  // If subscription is explicitly inactive or expired beyond grace period, all paid features blocked
  if (
    subscription.isActive === false ||
    subscription.status?.toUpperCase() === 'INACTIVE' ||
    subscription.lifecycleState === 'INACTIVE' ||
    (subscription.isExpired && !subscription.isInGracePeriod)
  ) {
    return false;
  }

  const raw: any = subscription;

  // 1. Direct table order flags on subscription (handles boolean, 1, 'true', '1', entitlements, nested)
  const directFlag = extractTableOrderFlag(raw);
  if (directFlag !== undefined) {
    return directFlag;
  }

  // 2. Matched plan from available subscription plans
  if (Array.isArray(plans) && plans.length > 0) {
    const plan: any =
      plans.find((p) => p.id === raw.subscriptionConfigurationId) ||
      plans.find(
        (p) =>
          (p.subscriptionCode && p.subscriptionCode.toLowerCase() === (raw.subscriptionCode || '').toLowerCase()) ||
          (p.subscriptionName && p.subscriptionName.toLowerCase() === (raw.planName || '').toLowerCase()) ||
          (p.planName && p.planName.toLowerCase() === (raw.planName || '').toLowerCase())
      );
    if (plan) {
      const planFlag = extractTableOrderFlag(plan);
      if (planFlag !== undefined) {
        return planFlag;
      }
    }
  }

  // 3. Fallback: Check if plan name or code implies pro / dine-in / table service plan
  const planName = String(raw.planName || raw.subscriptionName || '').toLowerCase();
  if (
    planName.includes('dine') ||
    planName.includes('table') ||
    planName.includes('hybrid') ||
    planName.includes('pro') ||
    planName.includes('premium') ||
    planName.includes('enterprise')
  ) {
    return true;
  }

  return false;
};

/**
 * Validates whether the active subscription explicitly enables Advance Table Bookings / Reservations.
 * Defaults to false if no explicit entitlement/flag enables advance bookings.
 */
export const isAdvanceBookingSubscriptionAllowed = (
  subscription: UserSubscriptionStatus | null | undefined,
  plans?: SubscriptionPlan[]
): boolean => {
  if (!subscription) return false;

  if (
    subscription.isActive === false ||
    subscription.status?.toUpperCase() === 'INACTIVE' ||
    subscription.lifecycleState === 'INACTIVE' ||
    (subscription.isExpired && !subscription.isInGracePeriod)
  ) {
    return false;
  }

  const directFlag = extractAdvanceBookingFlag(subscription);
  if (directFlag !== undefined) {
    return directFlag;
  }

  if (Array.isArray(plans) && plans.length > 0) {
    const raw: any = subscription;
    const plan: any =
      plans.find((p) => p.id === raw.subscriptionConfigurationId) ||
      plans.find(
        (p) =>
          (p.subscriptionCode && p.subscriptionCode.toLowerCase() === (raw.subscriptionCode || '').toLowerCase()) ||
          (p.subscriptionName && p.subscriptionName.toLowerCase() === (raw.planName || '').toLowerCase()) ||
          (p.planName && p.planName.toLowerCase() === (raw.planName || '').toLowerCase())
      );
    if (plan) {
      const planFlag = extractAdvanceBookingFlag(plan);
      if (planFlag !== undefined) {
        return planFlag;
      }
    }
  }

  return false;
};

export { extractTableOrderFlag, extractAdvanceBookingFlag, isTruthyFlag };

