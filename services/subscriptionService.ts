import { apiClient } from '@/lib/api/client';
import { SubscriptionPlan, UserSubscriptionStatus, RestaurantSubscriptionHistory, SubscriptionPaymentRecord } from '@/types/subscription';
import {
  hasRestaurantClaimedPlan as hasSharedRestaurantClaimedPlan,
  isOneTimeTrialPlan,
} from '@shared/core/utils/trialEligibility';

export class SubscriptionService {
  static async getPlans(restaurantId?: number): Promise<SubscriptionPlan[]> {
    try {
      let response: any;
      if (restaurantId && restaurantId > 0) {
        try {
          response = await apiClient.get(`/Subscription/Configuration/Restaurant/${restaurantId}?includeInactive=true`);
        } catch {
          response = await apiClient.get('/Subscription/Configuration?includeInactive=true');
        }
      } else {
        response = await apiClient.get('/Subscription/Configuration?includeInactive=true');
      }
      const data = response.data;
      const list = Array.isArray(data) ? data : (data?.items || data?.data || []);
      return list.map((item: any) => {
        const entitlements = item.entitlements || item.Entitlements || [];
        const checkEntitlement = (key: string, defaultVal: boolean = true) => {
          const e = entitlements.find(
            (x: any) => (x.configKey || x.ConfigKey || '').toLowerCase() === key.toLowerCase()
          );
          return e ? Boolean(e.isAllowed ?? e.IsAllowed) : defaultVal;
        };
        const price = Number(item.price ?? item.Price ?? 0);
        const discountAmount = Number(item.discountAmount ?? item.DiscountAmount ?? 0);
        const subCode = item.subscriptionCode || item.SubscriptionCode || '';
        const subType = item.subscriptionType || item.SubscriptionType || 'STANDARD';
        const isTrial = Boolean(
          item.isTrial ??
            item.IsTrial ??
            (String(subType).toUpperCase() === 'TRIAL' ||
              String(subType).toUpperCase() === 'FREE_TRIAL' ||
              String(subCode).toUpperCase() === 'FREE_TRIAL')
        );
        const isOneTime = Boolean(item.isOneTimePerRestaurant ?? item.IsOneTimePerRestaurant ?? isTrial);
        const isAlreadyClaimed = Boolean(item.isAlreadyClaimed ?? item.IsAlreadyClaimed ?? false);
        const canSelect = item.canSelect !== undefined ? Boolean(item.canSelect) : item.CanSelect !== undefined ? Boolean(item.CanSelect) : !isAlreadyClaimed;

        return {
          id: item.id || item.Id || 0,
          planId: item.id || item.Id || 0,
          subscriptionCode: subCode,
          subscriptionName: item.subscriptionName || item.SubscriptionName || item.planName || 'Plan',
          planName: item.subscriptionName || item.SubscriptionName || item.planName || 'Plan',
          price,
          discountAmount,
          finalPrice: Number(item.finalPrice ?? item.FinalPrice ?? Math.max(0, price - discountAmount)),
          durationInDays: Number(item.durationInDays ?? item.DurationInDays ?? 30),
          durationDays: Number(item.durationInDays ?? item.DurationInDays ?? 30),
          billingCycle:
            item.billingCycle ||
            item.BillingCycle ||
            (item.durationInDays === 365
              ? 'ANNUALLY'
              : item.durationInDays === 180
              ? 'HALFYEARLY'
              : item.durationInDays === 90
              ? 'QUARTERLY'
              : 'MONTHLY'),
          subscriptionType: subType,
          isTrial,
          isOneTimePerRestaurant: isOneTime,
          isAlreadyClaimed,
          canSelect,
          description: item.description || item.Description || '',
          commissionType: item.commissionType || item.CommissionType || 'PERCENTAGE',
          baseCommissionPercentage: Number(item.baseCommissionPercentage ?? item.BaseCommissionPercentage ?? 0),
          baseFlatCommissionPerOrder: Number(item.baseFlatCommissionPerOrder ?? item.BaseFlatCommissionPerOrder ?? 0),
          maxCommissionCapPerOrder: Number(item.maxCommissionCapPerOrder ?? item.MaxCommissionCapPerOrder ?? 0),
          includedWalletCredit: Number(item.includedWalletCredit ?? item.IncludedWalletCredit ?? 0),
          allowTableOrdering: checkEntitlement('IsTableOrderingEnabled'),
          allowCounterOrdering: checkEntitlement('IsCounterOrderingEnabled'),
          allowSelfPickup: checkEntitlement('IsSelfPickupEnabled'),
          allowDelivery: checkEntitlement('IsDeliveryEnabled'),
          allowKds: checkEntitlement('IsKdsEnabled'),
          allowOnlinePayment: checkEntitlement('AllowOnlinePayment'),
          allowSmsNotifications: checkEntitlement('IsSmsNotificationsEnabled'),
          isInventory: Boolean(item.isInventory ?? item.IsInventory ?? checkEntitlement('IsInventoryEnabled', false)),
          isInventoryEnabled: Boolean(item.isInventoryEnabled ?? item.IsInventoryEnabled ?? item.isInventory ?? item.IsInventory ?? checkEntitlement('IsInventoryEnabled', false)),
          isReservationEnabled: Boolean(
            item.isReservationEnabled ??
              item.IsReservationEnabled ??
              item.isAdvanceBookingEnabled ??
              item.IsAdvanceBookingEnabled ??
              item.isTableBookingEnabled ??
              item.IsTableBookingEnabled ??
              (checkEntitlement('IsReservationEnabled', false) ||
                checkEntitlement('IsAdvanceBookingEnabled', false) ||
                checkEntitlement('IsTableBookingEnabled', false) ||
                checkEntitlement('AdvanceReservation', false))
          ),
          isActive: Boolean(item.isActive ?? item.IsActive ?? true),
          entitlements: entitlements.map((e: any) => ({
            id: e.id || e.Id,
            subscriptionConfigurationId: e.subscriptionConfigurationId || e.SubscriptionConfigurationId,
            orderConfigId: e.orderConfigId || e.OrderConfigId,
            configKey: e.configKey || e.ConfigKey,
            isAllowed: Boolean(e.isAllowed ?? e.IsAllowed ?? true),
            featureCommissionPercentage: Number(e.featureCommissionPercentage ?? e.FeatureCommissionPercentage ?? 0),
            featureFlatFeePerOrder: Number(e.featureFlatFeePerOrder ?? e.FeatureFlatFeePerOrder ?? 0),
          })),
        };
      });
    } catch {
      return [];
    }
  }

  static async getRestaurantSubscription(restaurantId: number): Promise<UserSubscriptionStatus | null> {
    if (!restaurantId || restaurantId <= 0) return null;
    try {
      let activeItem: any = null;

      try {
        const activeRes = await apiClient.get(`/Subscription/ActivePlan/Restaurant/${restaurantId}`);
        if (activeRes.status === 200 && activeRes.data) {
          activeItem = activeRes.data;
        }
      } catch (err: any) {
        if (err.response?.status === 403) return null;
      }

      if (!activeItem) {
        try {
          const response = await apiClient.get(`/Subscription/RestaurantSubscription/Restaurant/${restaurantId}`);
          const data = response.data;
          const list = Array.isArray(data) ? data : (data?.items || data?.data || (data && typeof data === 'object' ? [data] : []));
          if (Array.isArray(list) && list.length > 0) {
            const sortedList = [...list].sort((a: any, b: any) => {
              const startA = new Date(a.startDate || a.StartDate || 0).getTime();
              const startB = new Date(b.startDate || b.StartDate || 0).getTime();
              if (startB !== startA) return startB - startA;
              const idA = Number(a.id || a.Id || 0);
              const idB = Number(b.id || b.Id || 0);
              return idB - idA;
            });
            activeItem = sortedList.find((x: any) => {
              const st = (x.status || x.Status || '').toUpperCase();
              return st === 'ACTIVE' || st === 'GRACE_PERIOD';
            }) || sortedList[0];
          }
        } catch (err: any) {
          if (err.response?.status === 403) return null;
        }
      }

      if (activeItem) {
        const endDateStr = activeItem.endDate || activeItem.EndDate || activeItem.endDateUTC || activeItem.EndDateUTC || '';
        const endDate = endDateStr ? new Date(endDateStr) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        const now = new Date();
        const diffTime = endDate.getTime() - now.getTime();
        const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const rawStatus = (activeItem.status || activeItem.Status || 'Active').toUpperCase();

        const graceEnd = new Date(endDate.getTime() + 3 * 24 * 60 * 60 * 1000);
        const isInGracePeriod =
          activeItem.isInGracePeriod ??
          (rawStatus === 'GRACE_PERIOD' || (now > endDate && now <= graceEnd));

        const graceDaysRemaining =
          activeItem.graceDaysRemaining ??
          (isInGracePeriod ? Math.max(0, Math.ceil((graceEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))) : 0);

        const isExpired =
          activeItem.isSubscriptionExpired ??
          (rawStatus === 'EXPIRED' || (!isInGracePeriod && now > graceEnd && daysRemaining <= 0));

        let lifecycleState: any = activeItem.lifecycleState || activeItem.LifecycleState;
        if (!lifecycleState) {
          if (rawStatus === 'PENDING') lifecycleState = 'PENDING';
          else if (rawStatus === 'UPGRADED') lifecycleState = 'UPGRADED';
          else if (rawStatus === 'CANCELLED') lifecycleState = 'CANCELLED';
          else if (isExpired) lifecycleState = 'EXPIRED';
          else if (isInGracePeriod) lifecycleState = 'GRACE_PERIOD';
          else lifecycleState = 'ACTIVE';
        }

        const hasQueuedRenewal = Boolean(activeItem.hasQueuedRenewal ?? activeItem.HasQueuedRenewal);
        const effectiveCoverageEndDate = activeItem.effectiveCoverageEndDate || activeItem.EffectiveCoverageEndDate || endDateStr;
        const totalDaysRemaining = Number(activeItem.totalDaysRemaining ?? activeItem.TotalDaysRemaining ?? daysRemaining);
        const currentCycleDaysRemaining = Number(activeItem.currentCycleDaysRemaining ?? activeItem.CurrentCycleDaysRemaining ?? daysRemaining);
        const queuedRenewalDays = Number(activeItem.queuedRenewalDays ?? activeItem.QueuedRenewalDays ?? 0);

        const amountPaid = Number(activeItem.amountPaid ?? activeItem.AmountPaid ?? 0);
        let baseAmount = activeItem.baseAmount !== undefined && activeItem.baseAmount !== null
          ? Number(activeItem.baseAmount)
          : activeItem.BaseAmount !== undefined && activeItem.BaseAmount !== null
          ? Number(activeItem.BaseAmount)
          : undefined;
        let taxAmount = activeItem.taxAmount !== undefined && activeItem.taxAmount !== null
          ? Number(activeItem.taxAmount)
          : activeItem.TaxAmount !== undefined && activeItem.TaxAmount !== null
          ? Number(activeItem.TaxAmount)
          : undefined;
        const cgstAmount = activeItem.cgstAmount !== undefined && activeItem.cgstAmount !== null
          ? Number(activeItem.cgstAmount)
          : activeItem.CgstAmount !== undefined && activeItem.CgstAmount !== null
          ? Number(activeItem.CgstAmount)
          : undefined;
        const sgstAmount = activeItem.sgstAmount !== undefined && activeItem.sgstAmount !== null
          ? Number(activeItem.sgstAmount)
          : activeItem.SgstAmount !== undefined && activeItem.SgstAmount !== null
          ? Number(activeItem.SgstAmount)
          : undefined;
        let taxPercentage = activeItem.taxPercentage !== undefined && activeItem.taxPercentage !== null
          ? Number(activeItem.taxPercentage)
          : activeItem.TaxPercentage !== undefined && activeItem.TaxPercentage !== null
          ? Number(activeItem.TaxPercentage)
          : undefined;
        const cgstPercentage = activeItem.cgstPercentage !== undefined && activeItem.cgstPercentage !== null
          ? Number(activeItem.cgstPercentage)
          : activeItem.CgstPercentage !== undefined && activeItem.CgstPercentage !== null
          ? Number(activeItem.CgstPercentage)
          : undefined;
        const sgstPercentage = activeItem.sgstPercentage !== undefined && activeItem.sgstPercentage !== null
          ? Number(activeItem.sgstPercentage)
          : activeItem.SgstPercentage !== undefined && activeItem.SgstPercentage !== null
          ? Number(activeItem.SgstPercentage)
          : undefined;

        if (amountPaid > 0) {
          if (taxPercentage === undefined) {
            taxPercentage = 18;
          }
          if (baseAmount === undefined) {
            baseAmount = Math.round((amountPaid / (1 + taxPercentage / 100)) * 100) / 100;
          }
          if (taxAmount === undefined) {
            taxAmount = Math.round((amountPaid - baseAmount) * 100) / 100;
          }
        }

        const invoiceNumber = activeItem.invoiceNumber || activeItem.InvoiceNumber || undefined;

        return {
          subscriptionId: activeItem.id || activeItem.Id || activeItem.subscriptionConfigurationId || 1,
          subscriptionConfigurationId: activeItem.subscriptionConfigurationId || activeItem.SubscriptionConfigurationId || undefined,
          planName: activeItem.subscriptionName || activeItem.SubscriptionName || activeItem.planName || 'Active Subscription',
          startDate: activeItem.startDate || activeItem.StartDate || new Date().toISOString(),
          endDate: endDateStr || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          isExpired,
          daysRemaining: hasQueuedRenewal ? totalDaysRemaining : daysRemaining,
          isInGracePeriod,
          graceDaysRemaining,
          lifecycleState,
          status: isExpired ? 'Expired' : isInGracePeriod ? 'Grace Period' : rawStatus === 'PENDING' ? 'Pending' : 'Active',
          amountPaid,
          baseAmount,
          taxAmount,
          cgstAmount,
          sgstAmount,
          taxPercentage,
          cgstPercentage,
          sgstPercentage,
          invoiceNumber,
          paymentReferenceNo: activeItem.paymentReferenceNo || activeItem.PaymentReferenceNo,
          effectiveCommissionPercentage:
            activeItem.effectiveCommissionPercentage !== undefined
              ? Number(activeItem.effectiveCommissionPercentage)
              : activeItem.EffectiveCommissionPercentage !== undefined
              ? Number(activeItem.EffectiveCommissionPercentage)
              : undefined,
          effectiveFlatCommissionPerOrder:
            activeItem.effectiveFlatCommissionPerOrder !== undefined
              ? Number(activeItem.effectiveFlatCommissionPerOrder)
              : activeItem.EffectiveFlatCommissionPerOrder !== undefined
              ? Number(activeItem.EffectiveFlatCommissionPerOrder)
              : undefined,
          effectiveMaxCommissionCap:
            activeItem.effectiveMaxCommissionCap !== undefined
              ? Number(activeItem.effectiveMaxCommissionCap)
              : activeItem.EffectiveMaxCommissionCap !== undefined
              ? Number(activeItem.EffectiveMaxCommissionCap)
              : undefined,
          effectiveMinCommissionFloor:
            activeItem.effectiveMinCommissionFloor !== undefined
              ? Number(activeItem.effectiveMinCommissionFloor)
              : activeItem.EffectiveMinCommissionFloor !== undefined
              ? Number(activeItem.EffectiveMinCommissionFloor)
              : undefined,
          entitlements: (Array.isArray(activeItem.entitlements || activeItem.Entitlements)
            ? (activeItem.entitlements || activeItem.Entitlements)
            : []
          ).map((e: any) => ({
            id: e.id ?? e.Id,
            subscriptionConfigurationId: e.subscriptionConfigurationId ?? e.SubscriptionConfigurationId,
            orderConfigId: Number(e.orderConfigId ?? e.OrderConfigId ?? 0),
            configKey: String(e.configKey || e.ConfigKey || ''),
            isAllowed: Boolean(e.isAllowed ?? e.IsAllowed ?? true),
            featureCommissionPercentage: Number(e.featureCommissionPercentage ?? e.FeatureCommissionPercentage ?? 0),
            featureFlatFeePerOrder: Number(e.featureFlatFeePerOrder ?? e.FeatureFlatFeePerOrder ?? 0),
          })),
          hasQueuedRenewal,
          effectiveCoverageEndDate,
          totalDaysRemaining: hasQueuedRenewal ? totalDaysRemaining : daysRemaining,
          currentCycleDaysRemaining: hasQueuedRenewal ? currentCycleDaysRemaining : daysRemaining,
          queuedRenewalDays,
          restaurantName: activeItem.restaurantName || activeItem.RestaurantName || undefined,
          restaurantGstNumber: activeItem.restaurantGstNumber || activeItem.RestaurantGstNumber || undefined,
          platformGst: activeItem.platformGst || activeItem.PlatformGst || undefined,
          isInventory: Boolean(activeItem.isInventory ?? activeItem.IsInventory ?? false),
          isInventoryEnabled: Boolean(activeItem.isInventoryEnabled ?? activeItem.IsInventoryEnabled ?? activeItem.isInventory ?? activeItem.IsInventory ?? false),
          features: activeItem.features || activeItem.Features || {},
          applications: activeItem.applications || activeItem.Applications || {},
          isMobilePosEnabled: Boolean(activeItem.isMobilePosEnabled ?? activeItem.IsMobilePosEnabled ?? true),
          isPosWebEnabled: Boolean(activeItem.isPosWebEnabled ?? activeItem.IsPosWebEnabled ?? true),
          isWaiterAppEnabled: Boolean(activeItem.isWaiterAppEnabled ?? activeItem.IsWaiterAppEnabled ?? false),
          isKdsAppEnabled: Boolean(activeItem.isKdsAppEnabled ?? activeItem.IsKdsAppEnabled ?? false),
          isPosOrderWebEnabled: Boolean(activeItem.isPosOrderWebEnabled ?? activeItem.IsPosOrderWebEnabled ?? false),
          isPosTerminalEnabled: Boolean(activeItem.isPosTerminalEnabled ?? activeItem.IsPosTerminalEnabled ?? true),
          isTableConfigurationEnabled: Boolean(activeItem.isTableConfigurationEnabled ?? activeItem.IsTableConfigurationEnabled ?? true),
          isReservationEnabled: (() => {
            const direct =
              activeItem.isReservationEnabled ??
              activeItem.IsReservationEnabled ??
              activeItem.isAdvanceBookingEnabled ??
              activeItem.IsAdvanceBookingEnabled ??
              activeItem.isTableBookingEnabled ??
              activeItem.IsTableBookingEnabled;
            if (direct !== undefined && direct !== null) return Boolean(direct);
            const ents = activeItem.entitlements || activeItem.Entitlements || [];
            if (Array.isArray(ents)) {
              const match = ents.find((e: any) => {
                const k = String(e.configKey || e.ConfigKey || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                return k.includes('reservation') || k.includes('advancebooking') || k.includes('tablebooking');
              });
              if (match) return Boolean(match.isAllowed ?? match.IsAllowed);
            }
            return false;
          })(),
          isMenuOrderingEnabled: Boolean(activeItem.isMenuOrderingEnabled ?? activeItem.IsMenuOrderingEnabled ?? true),
          isStaffPinLockEnabled: Boolean(activeItem.isStaffPinLockEnabled ?? activeItem.IsStaffPinLockEnabled ?? true),
          isReportsEnabled: Boolean(activeItem.isReportsEnabled ?? activeItem.IsReportsEnabled ?? true),
          allowTableOrdering: Boolean(activeItem.allowTableOrdering ?? activeItem.AllowTableOrdering ?? activeItem.isTableOrderingEnabled ?? activeItem.IsTableOrderingEnabled ?? true),
          allowCounterOrdering: Boolean(activeItem.allowCounterOrdering ?? activeItem.AllowCounterOrdering ?? activeItem.isCounterOrderingEnabled ?? activeItem.IsCounterOrderingEnabled ?? true),
          allowSelfPickup: Boolean(activeItem.allowSelfPickup ?? activeItem.AllowSelfPickup ?? activeItem.isSelfPickupEnabled ?? activeItem.IsSelfPickupEnabled ?? true),
          allowDelivery: Boolean(activeItem.allowDelivery ?? activeItem.AllowDelivery ?? activeItem.isDeliveryEnabled ?? activeItem.IsDeliveryEnabled ?? false),
          allowKds: Boolean(activeItem.allowKds ?? activeItem.AllowKds ?? activeItem.isKdsEnabled ?? activeItem.IsKdsEnabled ?? false),
          isKdsEnabled: Boolean(activeItem.isKdsEnabled ?? activeItem.IsKdsEnabled ?? false),
        };
      }

      return null;
    } catch {
      return null;
    }
  }

  static async getActivePlan(restaurantId: number): Promise<UserSubscriptionStatus | null> {
    return this.getRestaurantSubscription(restaurantId);
  }

  static async createPlan(plan: Partial<SubscriptionPlan>): Promise<{ success: boolean; message?: string }> {
    try {
      const payload = {
        subscriptionCode: plan.subscriptionCode,
        subscriptionName: plan.subscriptionName || plan.planName,
        description: plan.description,
        durationInDays: plan.durationInDays || plan.durationDays || 30,
        billingCycle: plan.billingCycle || 'MONTHLY',
        subscriptionType: plan.subscriptionType || (plan.isTrial ? 'FREE_TRIAL' : 'STANDARD'),
        isTrial: Boolean(plan.isTrial ?? false),
        isOneTimePerRestaurant: Boolean(plan.isOneTimePerRestaurant ?? plan.isTrial ?? false),
        price: plan.price,
        discountAmount: plan.discountAmount || 0,
        finalPrice: plan.finalPrice ?? Math.max(0, (plan.price || 0) - (plan.discountAmount || 0)),
        commissionType: plan.commissionType || 'PERCENTAGE',
        baseCommissionPercentage: plan.baseCommissionPercentage || 0,
        baseFlatCommissionPerOrder: plan.baseFlatCommissionPerOrder || 0,
        maxCommissionCapPerOrder: plan.maxCommissionCapPerOrder || 0,
        includedWalletCredit: plan.includedWalletCredit || 0,
        isActive: plan.isActive ?? true,
        entitlements: (plan.entitlements || []).map((e) => ({
          orderConfigId: e.orderConfigId,
          configKey: e.configKey,
          isAllowed: e.isAllowed,
          featureCommissionPercentage: e.featureCommissionPercentage || 0,
          featureFlatFeePerOrder: e.featureFlatFeePerOrder || 0,
        })),
      };
      const response = await apiClient.post('/Subscription/Configuration', payload);
      if (response.status === 200 || response.status === 201) {
        return {
          success: true,
          message: response.data?.message || 'Subscription configuration created successfully.',
        };
      }
      return {
        success: false,
        message: response.data?.message || 'Failed to create subscription configuration.',
      };
    } catch (error: any) {
      const serverMsg = error.response?.data?.message || error.response?.data;
      const message = typeof serverMsg === 'string' ? serverMsg : (error.message || 'Failed to create subscription configuration.');
      return { success: false, message };
    }
  }

  static async togglePlanStatus(id: number, isActive: boolean): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await apiClient.put(`/Subscription/Configuration/${id}/Status`, isActive, {
        headers: { 'Content-Type': 'application/json' },
      });
      if (response.status === 200) {
        return {
          success: true,
          message: response.data?.message || `Plan ${isActive ? 'activated' : 'deactivated'} successfully.`,
        };
      }
      return { success: false, message: response.data?.message || 'Failed to update plan status.' };
    } catch (error: any) {
      const serverMsg = error.response?.data?.message || error.response?.data;
      const message = typeof serverMsg === 'string' ? serverMsg : (error.message || 'Failed to update plan status.');
      return { success: false, message };
    }
  }

  static async updatePlan(id: number, plan: Partial<SubscriptionPlan>): Promise<boolean> {
    try {
      const payload = {
        subscriptionCode: plan.subscriptionCode,
        subscriptionName: plan.subscriptionName || plan.planName,
        description: plan.description,
        durationInDays: plan.durationInDays || plan.durationDays || 30,
        billingCycle: plan.billingCycle || 'MONTHLY',
        subscriptionType: plan.subscriptionType || (plan.isTrial ? 'FREE_TRIAL' : 'STANDARD'),
        isTrial: Boolean(plan.isTrial ?? false),
        isOneTimePerRestaurant: Boolean(plan.isOneTimePerRestaurant ?? plan.isTrial ?? false),
        price: plan.price,
        discountAmount: plan.discountAmount || 0,
        finalPrice: plan.finalPrice ?? Math.max(0, (plan.price || 0) - (plan.discountAmount || 0)),
        includedWalletCredit: plan.includedWalletCredit || 0,
        allowTableOrdering: plan.allowTableOrdering ?? true,
        allowSelfPickup: plan.allowSelfPickup ?? true,
        allowDelivery: plan.allowDelivery ?? true,
        allowKds: plan.allowKds ?? true,
        allowOnlinePayment: plan.allowOnlinePayment ?? true,
        allowSmsNotifications: plan.allowSmsNotifications ?? true,
        isActive: plan.isActive ?? true,
      };
      const response = await apiClient.put(`/Subscription/Configuration/${id}`, payload);
      return response.status === 200 || response.status === 204;
    } catch {
      return false;
    }
  }

  static async deletePlan(id: number): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await apiClient.delete(`/Subscription/Configuration/${id}`);
      return {
        success: response.status === 200,
        message: response.data?.message || 'Subscription configuration deleted successfully.',
      };
    } catch (error: any) {
      const serverMsg = error.response?.data?.message || error.response?.data;
      return { success: false, message: typeof serverMsg === 'string' ? serverMsg : 'Failed to delete plan.' };
    }
  }

  static async assignSubscription(
    restaurantId: number,
    subscriptionConfigurationId: number,
    durationInDays: number = 30,
    amountPaid: number = 0
  ): Promise<{ success: boolean; message?: string }> {
    try {
      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(startDate.getDate() + (durationInDays || 30));

      const payload = {
        restaurantId,
        subscriptionConfigurationId,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        amountPaid,
        paymentReferenceNo: `SUB_WEB_${Date.now()}`,
        status: 'ACTIVE',
      };

      const response = await apiClient.post('/Subscription/RestaurantSubscription', payload);
      if (response.status === 200 || response.status === 201) {
        return {
          success: true,
          message: response.data?.message || 'Subscription activated successfully.',
        };
      }
      return { success: false, message: response.data?.message || 'Failed to activate subscription.' };
    } catch (error: any) {
      const serverMsg = error.response?.data?.message || error.response?.data;
      const message = typeof serverMsg === 'string' ? serverMsg : (error.message || 'Failed to activate subscription.');
      return { success: false, message };
    }
  }

  static async getSubscriptionHistory(restaurantId: number): Promise<RestaurantSubscriptionHistory[]> {
    try {
      const response = await apiClient.get(`/Subscription/History/Restaurant/${restaurantId}`);
      const data = response.data;
      const list = Array.isArray(data) ? data : (data?.items || data?.data || []);
      return list.map((item: any) => {
        const amountPaid = Number(item.amountPaid ?? item.AmountPaid ?? 0);
        let baseAmount = item.baseAmount !== undefined && item.baseAmount !== null
          ? Number(item.baseAmount)
          : item.BaseAmount !== undefined && item.BaseAmount !== null
          ? Number(item.BaseAmount)
          : undefined;
        let taxAmount = item.taxAmount !== undefined && item.taxAmount !== null
          ? Number(item.taxAmount)
          : item.TaxAmount !== undefined && item.TaxAmount !== null
          ? Number(item.TaxAmount)
          : undefined;
        const cgstAmount = item.cgstAmount !== undefined && item.cgstAmount !== null
          ? Number(item.cgstAmount)
          : item.CgstAmount !== undefined && item.CgstAmount !== null
          ? Number(item.CgstAmount)
          : undefined;
        const sgstAmount = item.sgstAmount !== undefined && item.sgstAmount !== null
          ? Number(item.sgstAmount)
          : item.SgstAmount !== undefined && item.SgstAmount !== null
          ? Number(item.SgstAmount)
          : undefined;
        let taxPercentage = item.taxPercentage !== undefined && item.taxPercentage !== null
          ? Number(item.taxPercentage)
          : item.TaxPercentage !== undefined && item.TaxPercentage !== null
          ? Number(item.TaxPercentage)
          : undefined;
        const cgstPercentage = item.cgstPercentage !== undefined && item.cgstPercentage !== null
          ? Number(item.cgstPercentage)
          : item.CgstPercentage !== undefined && item.CgstPercentage !== null
          ? Number(item.CgstPercentage)
          : undefined;
        const sgstPercentage = item.sgstPercentage !== undefined && item.sgstPercentage !== null
          ? Number(item.sgstPercentage)
          : item.SgstPercentage !== undefined && item.SgstPercentage !== null
          ? Number(item.SgstPercentage)
          : undefined;

        if (amountPaid > 0) {
          if (taxPercentage === undefined) {
            taxPercentage = 18;
          }
          if (baseAmount === undefined) {
            baseAmount = Math.round((amountPaid / (1 + taxPercentage / 100)) * 100) / 100;
          }
          if (taxAmount === undefined) {
            taxAmount = Math.round((amountPaid - baseAmount) * 100) / 100;
          }
        }

        return {
          id: Number(item.id || item.Id || 0),
          restaurantSubscriptionRelationshipId: Number(item.restaurantSubscriptionRelationshipId || item.RestaurantSubscriptionRelationshipId || 0),
          restaurantId: Number(item.restaurantId || item.RestaurantId || restaurantId),
          subscriptionConfigurationId: Number(item.subscriptionConfigurationId || item.SubscriptionConfigurationId || 0),
          subscriptionCode: item.subscriptionCode || item.SubscriptionCode,
          subscriptionName: item.subscriptionName || item.SubscriptionName,
          eventType: item.eventType || item.EventType || 'ACTIVATED',
          previousStatus: item.previousStatus || item.PreviousStatus,
          newStatus: item.newStatus || item.NewStatus || 'ACTIVE',
          startDate: item.startDate || item.StartDate || new Date().toISOString(),
          endDate: item.endDate || item.EndDate || new Date().toISOString(),
          previousEndDate: item.previousEndDate || item.PreviousEndDate,
          amountPaid,
          baseAmount,
          taxAmount,
          cgstAmount,
          sgstAmount,
          taxPercentage,
          cgstPercentage,
          sgstPercentage,
          invoiceNumber: item.invoiceNumber || item.InvoiceNumber || undefined,
          paymentReferenceNo: item.paymentReferenceNo || item.PaymentReferenceNo,
          effectiveCommissionPercentage: Number(item.effectiveCommissionPercentage ?? item.EffectiveCommissionPercentage ?? 0),
          effectiveFlatCommissionPerOrder: Number(item.effectiveFlatCommissionPerOrder ?? item.EffectiveFlatCommissionPerOrder ?? 0),
          effectiveMaxCommissionCap: Number(item.effectiveMaxCommissionCap ?? item.EffectiveMaxCommissionCap ?? 0),
          supersededBySubscriptionId: item.supersededBySubscriptionId || item.SupersededBySubscriptionId,
          proratedRefundAmount: item.proratedRefundAmount !== undefined ? Number(item.proratedRefundAmount) : undefined,
          walletTransactionRef: item.walletTransactionRef || item.WalletTransactionRef,
          actionSource: item.actionSource || item.ActionSource || '',
          actorUserId: item.actorUserId || item.ActorUserId,
          remarks: item.remarks || item.Remarks,
          restaurantName: item.restaurantName || item.RestaurantName || undefined,
          restaurantGstNumber: item.restaurantGstNumber || item.RestaurantGstNumber || undefined,
          platformGst: item.platformGst || item.PlatformGst || undefined,
          createdDateUtc: item.createdDateUtc || item.CreatedDateUtc || new Date().toISOString(),
        };
      });
    } catch {
      return [];
    }
  }

  private static mapPaymentRecord(p: any, fallbackSubscriptionId: number = 0): SubscriptionPaymentRecord {
    const amount = Number(p.amount ?? p.Amount ?? 0);
    const taxPercentage = Number(p.taxPercentage ?? p.TaxPercentage ?? 18);
    const baseAmount =
      p.baseAmount !== undefined && p.baseAmount !== null
        ? Number(p.baseAmount)
        : p.BaseAmount !== undefined && p.BaseAmount !== null
        ? Number(p.BaseAmount)
        : amount > 0
        ? Math.round((amount / (1 + taxPercentage / 100)) * 100) / 100
        : 0;
    const taxAmount =
      p.taxAmount !== undefined && p.taxAmount !== null
        ? Number(p.taxAmount)
        : p.TaxAmount !== undefined && p.TaxAmount !== null
        ? Number(p.TaxAmount)
        : Math.round((amount - baseAmount) * 100) / 100;

    return {
      id: Number(p.id ?? p.Id ?? 0),
      restaurantSubscriptionId: Number(p.restaurantSubscriptionId ?? p.RestaurantSubscriptionId ?? fallbackSubscriptionId),
      transactionId: String(p.transactionId ?? p.TransactionId ?? ''),
      amount,
      baseAmount,
      taxAmount,
      cgstAmount: p.cgstAmount !== undefined && p.cgstAmount !== null ? Number(p.cgstAmount) : p.CgstAmount !== undefined && p.CgstAmount !== null ? Number(p.CgstAmount) : undefined,
      sgstAmount: p.sgstAmount !== undefined && p.sgstAmount !== null ? Number(p.sgstAmount) : p.SgstAmount !== undefined && p.SgstAmount !== null ? Number(p.SgstAmount) : undefined,
      taxPercentage,
      cgstPercentage: p.cgstPercentage !== undefined && p.cgstPercentage !== null ? Number(p.cgstPercentage) : p.CgstPercentage !== undefined && p.CgstPercentage !== null ? Number(p.CgstPercentage) : undefined,
      sgstPercentage: p.sgstPercentage !== undefined && p.sgstPercentage !== null ? Number(p.sgstPercentage) : p.SgstPercentage !== undefined && p.SgstPercentage !== null ? Number(p.SgstPercentage) : undefined,
      invoiceNumber: p.invoiceNumber || p.InvoiceNumber || undefined,
      paymentMode: String(p.paymentMode ?? p.PaymentMode ?? 'Online'),
      paymentStatus: String(p.paymentStatus ?? p.PaymentStatus ?? ''),
      paymentDate: p.paymentDate || p.PaymentDate || new Date().toISOString(),
    };
  }

  static async getSubscriptionPayments(restaurantSubscriptionId: number): Promise<SubscriptionPaymentRecord[]> {
    if (!restaurantSubscriptionId || restaurantSubscriptionId <= 0) return [];
    try {
      const response = await apiClient.get(`/Subscription/Payment/Subscription/${restaurantSubscriptionId}`);
      const data = response.data;
      const list = Array.isArray(data) ? data : (data?.items || data?.data || []);
      return list.map((p: any) => this.mapPaymentRecord(p, restaurantSubscriptionId));
    } catch {
      return [];
    }
  }

  static async getPaymentsByRestaurant(restaurantId: number): Promise<SubscriptionPaymentRecord[]> {
    if (!restaurantId || restaurantId <= 0) return [];
    try {
      const response = await apiClient.get(`/Subscription/Payment/Restaurant/${restaurantId}`, {
        headers: { 'X-Restaurant-Id': restaurantId.toString() },
      });
      const data = response.data;
      const list = Array.isArray(data) ? data : (data?.items || data?.data || []);
      return list.map((p: any) => this.mapPaymentRecord(p));
    } catch {
      return [];
    }
  }

  static async initiateCashFreePayment(
    restaurantId: number,
    subscriptionConfigurationId: number,
    amount: number,
    mobileNumber?: string
  ): Promise<{
    success: boolean;
    orderId?: string;
    paymentSessionId?: string;
    paymentLink?: string;
    gateway?: string;
    keyId?: string;
    amount?: number;
    currency?: string;
    message?: string;
  }> {
    const returnUrl = typeof window !== 'undefined' ? `${window.location.origin}/settings/billing` : 'https://menza-web.vercel.app/settings/billing';
    const paymentPurpose = `Subscription Plan #${subscriptionConfigurationId} for Restaurant #${restaurantId}`;

    // 1. Prefer dedicated Purchase/Initiate endpoint so backend links SubscriptionId and creates SubscriptionPayment row cleanly
    try {
      const initResponse = await apiClient.post(
        `/Subscription/Restaurant/${restaurantId}/Purchase/Initiate`,
        {
          subscriptionConfigurationId,
          customerPhone: mobileNumber || '9999999999',
          paymentPurpose,
          returnUrl,
        },
        {
          headers: { 'X-Restaurant-Id': restaurantId.toString() },
        }
      );

      const d = initResponse.data || {};
      const orderId = d.orderId || d.OrderId || '';
      if (orderId) {
        const keyId = d.keyId || d.KeyId;
        const gateway = d.gateway || d.Gateway || (keyId ? 'Razorpay' : 'Cashfree');
        return {
          success: true,
          orderId,
          paymentSessionId: d.paymentSessionId || d.PaymentSessionId || '',
          paymentLink: d.paymentLink || d.PaymentLink || '',
          gateway,
          keyId,
          amount: Number(d.totalAmount ?? d.TotalAmount ?? amount),
          currency: d.currency || d.Currency || 'INR',
          message: `Payment order created via ${gateway}`,
        };
      }
    } catch (initError: any) {
      const status = initError?.response?.status;
      // Only fall back to legacy create-order if endpoint is missing on an older API deployment
      if (status !== 404 && status !== 405) {
        const serverMsg = initError.response?.data?.message || initError.response?.data;
        const message = typeof serverMsg === 'string' ? serverMsg : (initError.message || 'Failed to initiate payment.');
        return { success: false, message };
      }
    }

    // 2. Fallback for older deployments
    try {
      const payload = {
        type: 1, // PaymentType.Subscription = 1
        Type: 1,
        restaurantId,
        RestaurantId: restaurantId,
        subscriptionConfigurationId,
        SubscriptionConfigurationId: subscriptionConfigurationId,
        amount,
        Amount: amount,
        ownerPhone: mobileNumber || '9999999999',
        OwnerPhone: mobileNumber || '9999999999',
        paymentPurpose,
        orderMeta: {
          returnUrl,
          notifyUrl: 'https://api.menza.com/api/CashFreepayment/webhook/cashfree',
        },
      };

      const response = await apiClient.post('/CashFreepayment/create-order', payload, {
        headers: {
          'X-Restaurant-Id': restaurantId.toString(),
          'X-Payment-Gateway': 'Razorpay',
        },
      });
      const data = response.data || {};
      const orderId = data.orderId || data.OrderId || data.order_id || data.cfOrderId || `ORD_SUB_${Date.now()}`;
      const paymentSessionId = data.paymentSessionId || data.PaymentSessionId || data.payment_session_id || '';
      const paymentLink = data.paymentLink || data.PaymentLink || data.payment_link || data.instrumentResponseUrl || '';
      const gateway = data.gateway || data.Gateway || (data.keyId ? 'Razorpay' : 'Cashfree');
      const keyId = data.keyId || data.KeyId;

      return {
        success: true,
        orderId,
        paymentSessionId,
        paymentLink,
        gateway,
        keyId,
        amount: Number(data.amount ?? data.Amount ?? amount),
        currency: data.currency || 'INR',
        message: data.message || `Payment order created via ${gateway}`,
      };
    } catch (error: any) {
      const serverMsg = error.response?.data?.message || error.response?.data;
      const message = typeof serverMsg === 'string' ? serverMsg : (error.message || 'Failed to initiate payment.');
      return { success: false, message };
    }
  }

  static async verifyCashFreePayment(
    orderId: string,
    restaurantId?: number,
    subscriptionConfigurationId?: number,
    amountPaid?: number,
    razorpayPaymentId?: string,
    razorpaySignature?: string
  ): Promise<{ success: boolean; isPaid: boolean; message?: string }> {
    try {
      const response = await apiClient.post('/CashFreepayment/verify', {
        orderId,
        cfOrderId: orderId,
        restaurantId,
        subscriptionConfigurationId,
        amountPaid,
        razorpayPaymentId,
        razorpaySignature,
      });
      const paymentStatus = (response.data?.paymentStatus || response.data?.status || '').toUpperCase();
      const isPaid = paymentStatus === 'SUCCESS' || response.data?.success === true || response.data?.gatewayOrderStatus === 'PAID';
      return {
        success: isPaid,
        isPaid,
        message: response.data?.message || (isPaid ? 'Payment verified successfully.' : 'Payment pending or incomplete.'),
      };
    } catch (error: any) {
      return { success: false, isPaid: false, message: error.response?.data?.message || error.message || 'Payment verification failed.' };
    }
  }

  static async activateSubscription(
    restaurantId: number,
    subscriptionConfigurationId: number,
    orderId?: string
  ): Promise<{ success: boolean; message?: string }> {
    try {
      const response = await apiClient.post('/Subscription/Activate', {
        restaurantId,
        subscriptionConfigurationId,
        orderId: orderId || `AUTO_${Date.now()}`,
        status: 'ACTIVE',
      });
      return {
        success: response.status === 200 || response.data?.success === true,
        message: response.data?.message || 'Subscription activated successfully.',
      };
    } catch {
      // Fallback to assignSubscription
      return await this.assignSubscription(restaurantId, subscriptionConfigurationId, 30, 0);
    }
  }
}

/**
 * Web-typed adapter bridging `@/types/subscription` and `@shared/core/utils/trialEligibility`.
 */
export function hasRestaurantClaimedPlan(
  plan: SubscriptionPlan,
  currentSub: UserSubscriptionStatus | null | undefined,
  history: RestaurantSubscriptionHistory[] = []
): boolean {
  const normalizedSub = currentSub
    ? {
        ...currentSub,
        subscriptionId: currentSub.subscriptionId ?? 0,
        endDate: currentSub.endDate ?? currentSub.expiryDate ?? '',
      }
    : currentSub;

  return hasSharedRestaurantClaimedPlan(
    plan as Parameters<typeof hasSharedRestaurantClaimedPlan>[0],
    normalizedSub as Parameters<typeof hasSharedRestaurantClaimedPlan>[1],
    history as Parameters<typeof hasSharedRestaurantClaimedPlan>[2]
  );
}

export { isOneTimeTrialPlan };
