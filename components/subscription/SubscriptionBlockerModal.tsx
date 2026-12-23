'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Crown,
  ShieldAlert,
  Check,
  Zap,
  ArrowRight,
  Loader2,
  X,
  Lock,
  Sparkles,
  AlertCircle,
  CreditCard,
  LogOut,
  Clock,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  Layers,
  Calendar,
  Hash,
  History,
  Percent,
  Wallet,
  ExternalLink,
  FileText,
  Download,
} from 'lucide-react';
import { useSubscriptionStore } from '@/stores/useSubscriptionStore';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { SubscriptionPlan } from '@/types/subscription';
import { PaymentGatewayService } from '@/payments/paymentGatewayService.web';
import { WalletEvents } from '@shared/core/utils/walletEvents';
import { SubscriptionEvents } from '@shared/core/utils/subscriptionEvents';
import { hasRestaurantClaimedPlan, isOneTimeTrialPlan } from '@/services/subscriptionService';
import { TaxInvoiceModal, TaxInvoiceItem } from '@/components/invoice/TaxInvoiceModal';
import { PLATFORM_SUPPLIER_DEFAULTS } from '@shared/core/constants/platformSupplier';
import {
  getSubscriptionFeatureList,
  getPlanFeatureList,
  CANONICAL_FEATURES as CANONICAL_CATALOG_FEATURES,
} from '@shared/core/utils/entitlementCatalog';

export const SubscriptionBlockerModal: React.FC = () => {
  const router = useRouter();
  const { user, activeRestaurant, restaurants, setActiveRestaurant, logout } = useAuthStore();
  const {
    subscription,
    isExpired,
    isNoSubscription,
    lifecycleState,
    daysRemaining,
    isInGracePeriod,
    graceDaysRemaining,
    isRenewalModalOpen,
    activeModalTab,
    plans,
    history,
    isPlansLoading,
    isHistoryLoading,
    fetchPlans,
    fetchSubscriptionStatus,
    fetchSubscriptionHistory,
    closeRenewalModal,
    assignPlan,
    initiateCashFreePayment,
    verifyPayment,
    hasLoaded,
  } = useSubscriptionStore();

  const [modalTab, setModalTab] = useState<'renew' | 'explore' | 'history'>(activeModalTab || 'renew');
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<TaxInvoiceItem | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  const recipientGst =
    subscription?.restaurantGstNumber ||
    (activeRestaurant as any)?.gstNumber ||
    (activeRestaurant as any)?.gstin ||
    undefined;

  const platformGstInfo = subscription?.platformGst;
  const gstRate = platformGstInfo?.defaultGstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.defaultGstPercentage;
  const platformGstin = platformGstInfo?.platformGstin || PLATFORM_SUPPLIER_DEFAULTS.platformGstin;
  const platformLegalName = platformGstInfo?.platformLegalName || PLATFORM_SUPPLIER_DEFAULTS.platformLegalName;

  const handleOpenHistoryInvoice = (item: any) => {
    if (!item || !item.invoiceNumber || Number(item.amountPaid || 0) <= 0) return;
    const invNumber = item.invoiceNumber;

    const itemRecipientGst =
      item.restaurantGstNumber ||
      recipientGst ||
      undefined;

    const pGst = item.platformGst || platformGstInfo;

    const invoiceItem: TaxInvoiceItem = {
      type: 'SUBSCRIPTION',
      invoiceNumber: invNumber,
      invoiceDate: item.createdDateUtc || item.startDate,
      paymentReference: item.paymentReferenceNo || item.walletTransactionRef,

      supplierLegalName: pGst?.platformLegalName || PLATFORM_SUPPLIER_DEFAULTS.platformLegalName,
      supplierTradeName: pGst?.platformTradeName || PLATFORM_SUPPLIER_DEFAULTS.platformTradeName,
      supplierGstin: pGst?.platformGstin || PLATFORM_SUPPLIER_DEFAULTS.platformGstin,
      supplierPan: pGst?.platformPan || PLATFORM_SUPPLIER_DEFAULTS.platformPan,
      supplierCin: pGst?.platformCin || PLATFORM_SUPPLIER_DEFAULTS.platformCin,
      supplierStateCode: pGst?.platformStateCode || PLATFORM_SUPPLIER_DEFAULTS.platformStateCode,
      supplierStateName: pGst?.platformStateName || PLATFORM_SUPPLIER_DEFAULTS.platformStateName,
      supplierAddress: pGst?.platformAddress || PLATFORM_SUPPLIER_DEFAULTS.platformAddress,
      supplierEmail: pGst?.supportEmail || PLATFORM_SUPPLIER_DEFAULTS.supportEmail,
      supplierWebsite: pGst?.websiteUrl || PLATFORM_SUPPLIER_DEFAULTS.websiteUrl,

      restaurantName: item.restaurantName || subscription?.restaurantName || activeRestaurant?.restaurantName || 'Restaurant Partner',
      restaurantId: currentRestId,
      outletAddress: (activeRestaurant as any)?.address || (activeRestaurant as any)?.outletAddress || (activeRestaurant as any)?.restaurantAddress,
      recipientState: (activeRestaurant as any)?.state,
      recipientStateCode: (activeRestaurant as any)?.stateCode,
      ownerName: (activeRestaurant as any)?.ownerName,
      contactPhone: (activeRestaurant as any)?.ownerMobile || (activeRestaurant as any)?.phone,
      customerEmail: (user as any)?.email,
      customerGstin: itemRecipientGst,

      itemTitle: `Menza POS Software Subscription - ${item.subscriptionName || item.subscriptionCode || 'Plan'}`,
      itemDescription: 'Software as a Service (SaaS) Cloud POS, QR Table Ordering, KDS & Operating System Licensing',
      sacCode: pGst?.subscriptionSacCode || PLATFORM_SUPPLIER_DEFAULTS.subscriptionSacCode,
      coverageStart: item.startDate,
      coverageEnd: item.endDate,
      totalAmount: item.amountPaid,
      baseAmount: item.baseAmount,
      taxAmount: item.taxAmount,
      cgstAmount: item.cgstAmount,
      sgstAmount: item.sgstAmount,
      taxPercentage: item.taxPercentage || pGst?.defaultGstPercentage || PLATFORM_SUPPLIER_DEFAULTS.defaultGstPercentage,
      cgstPercentage: item.cgstPercentage ?? pGst?.cgstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.cgstPercentage,
      sgstPercentage: item.sgstPercentage ?? pGst?.sgstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.sgstPercentage,
    };
    setSelectedInvoice(invoiceItem);
    setInvoiceModalOpen(true);
  };

  const currentRestId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);
  const isSuperAdmin = Boolean(
    user?.roles?.some((r) =>
      ['SUPERADMIN', 'SUPER_ADMIN', 'SUPERADMINONLY'].includes(r.toUpperCase().replace(/[^A-Z]/g, ''))
    )
  );
  const isOwner =
    user?.roles?.some((r) => ['OWNER', 'ADMIN', 'SUPERADMIN', 'SUPER_ADMIN'].includes(r.toUpperCase().replace(/[^A-Z]/g, ''))) ||
    !user?.roles ||
    user.roles.length === 0;

  // Sync tab from store when opened
  useEffect(() => {
    if (!subscription || isNoSubscription) {
      setModalTab('explore');
    } else if (activeModalTab) {
      setModalTab(activeModalTab);
    } else {
      setModalTab('renew');
    }
  }, [activeModalTab, subscription, isNoSubscription, isRenewalModalOpen]);

  // Ensure subscription status is fetched when restaurant is set
  useEffect(() => {
    if (!hasLoaded && currentRestId > 0) {
      fetchSubscriptionStatus(currentRestId);
    }
  }, [hasLoaded, currentRestId, fetchSubscriptionStatus]);

  // Strictly locked when no active subscription or expired beyond grace period (SuperAdmin exempt)
  const isStrictlyLocked =
    !isSuperAdmin &&
    (isNoSubscription || !subscription || isExpired || lifecycleState === 'EXPIRED' || lifecycleState === 'NONE');
  const isVisible = hasLoaded && (isStrictlyLocked || isRenewalModalOpen);

  // Auto-fetch plans and history when modal opens or locked
  useEffect(() => {
    if (isStrictlyLocked || isRenewalModalOpen) {
      if (plans.length === 0) {
        fetchPlans();
      }
      if (currentRestId > 0) {
        fetchSubscriptionHistory(currentRestId);
      }
    }
  }, [isStrictlyLocked, isRenewalModalOpen, plans.length, currentRestId, fetchPlans, fetchSubscriptionHistory]);

  // Helper to match subscription to plan
  const isMatchingPlan = (p: SubscriptionPlan, sub = subscription) => {
    if (!sub) return false;
    const subConfigId = sub.subscriptionConfigurationId || sub.planId || (sub as any)?.subscriptionPlanId;
    if (subConfigId && (p.id === subConfigId || p.planId === subConfigId)) {
      return true;
    }
    const planLabel = (p.subscriptionName || p.planName || '').trim().toLowerCase();
    const subLabel = (sub.planName || '').trim().toLowerCase();
    return Boolean(planLabel && subLabel && planLabel === subLabel);
  };

  // Set default plan selection
  useEffect(() => {
    if (plans.length > 0 && (selectedPlanId === null || !plans.some((p) => p.id === selectedPlanId))) {
      const currentPlanMatch = plans.find((p) => isMatchingPlan(p));
      const firstEligible = plans.find((p) => !hasRestaurantClaimedPlan(p, subscription, history));
      setSelectedPlanId(currentPlanMatch ? currentPlanMatch.id : (firstEligible?.id ?? plans[0].id));
    }
  }, [plans, selectedPlanId, subscription, history]);

  const handleSelectOutlet = async (restId: number) => {
    const target = restaurants.find((r) => r.restaurantId === restId);
    if (target) {
      setActiveRestaurant(target);
      setStatusMessage(null);
      await Promise.all([
        fetchSubscriptionStatus(target.restaurantId),
        fetchSubscriptionHistory(target.restaurantId),
      ]);
    }
  };

  if (!isVisible) {
    return null;
  }

  // Find the user's active current plan in plans list
  const matchedPlan = plans.find((p) => isMatchingPlan(p)) || null;
  const currentPlan = matchedPlan || (plans.length > 0 ? plans[0] : null);
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || currentPlan || plans[0];

  const formatDate = (dateStr?: string, includeTime = false) => {
    if (!dateStr) return 'N/A';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'N/A';
    if (includeTime) {
      return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const startFormatted = formatDate(subscription?.startDate);
  const expiryFormatted = formatDate(subscription?.endDate || subscription?.expiryDate);
  const effectiveEndFormatted = formatDate(
    subscription?.effectiveCoverageEndDate || subscription?.endDate || subscription?.expiryDate
  );

  const planDurationDays = Number(matchedPlan?.durationInDays || matchedPlan?.durationDays || 30);
  const totalDaysLeft = Number(subscription?.totalDaysRemaining ?? daysRemaining ?? 0);
  const currentCycleDaysLeft = Number(subscription?.currentCycleDaysRemaining ?? daysRemaining ?? 0);
  const queuedRenewalDays = Number(subscription?.queuedRenewalDays ?? 0);
  const hasQueuedRenewal = Boolean(subscription?.hasQueuedRenewal && queuedRenewalDays > 0);
  const progressPercent = Math.min(100, Math.max(0, Math.round((Math.max(0, currentCycleDaysLeft) / Math.max(1, planDurationDays)) * 100)));

  const baseCommissionPct = Number(matchedPlan?.baseCommissionPercentage ?? 0);
  const baseFlatFee = Number(matchedPlan?.baseFlatCommissionPerOrder ?? 0);
  const commissionType = matchedPlan?.commissionType || 'PERCENTAGE';

  const resolveEntitlement = (configKey: string, fallbackPlanProp?: keyof SubscriptionPlan) => {
    const activeEnt = (subscription?.entitlements || []).find(
      (e: any) => String(e.configKey || e.ConfigKey || '').toLowerCase() === configKey.toLowerCase()
    );
    const planEnt = (matchedPlan?.entitlements || []).find(
      (e: any) => String(e.configKey || e.ConfigKey || '').toLowerCase() === configKey.toLowerCase()
    );

    let enabled = true;
    if (activeEnt !== undefined) {
      enabled = Boolean(activeEnt.isAllowed ?? (activeEnt as any).IsAllowed);
    } else if (planEnt !== undefined) {
      enabled = Boolean(planEnt.isAllowed ?? (planEnt as any).IsAllowed);
    } else if (fallbackPlanProp && matchedPlan && matchedPlan[fallbackPlanProp] !== undefined) {
      enabled = Boolean(matchedPlan[fallbackPlanProp]);
    }

    const featureCommissionPct =
      Number(activeEnt?.featureCommissionPercentage ?? (activeEnt as any)?.FeatureCommissionPercentage ?? 0) ||
      Number(planEnt?.featureCommissionPercentage ?? (planEnt as any)?.FeatureCommissionPercentage ?? 0);

    const featureFlatFee =
      Number(activeEnt?.featureFlatFeePerOrder ?? (activeEnt as any)?.FeatureFlatFeePerOrder ?? 0) ||
      Number(planEnt?.featureFlatFeePerOrder ?? (planEnt as any)?.FeatureFlatFeePerOrder ?? 0);

    return { enabled, featureCommissionPct, featureFlatFee };
  };

  interface FeatureConfigItem {
    key: string;
    label: string;
    category: string;
    description: string;
    fallbackPlanProp?: keyof SubscriptionPlan;
  }

  const CANONICAL_FEATURES: FeatureConfigItem[] = [
    {
      key: 'IsTableOrderingEnabled',
      label: 'Table QR & Dine-In Ordering',
      category: 'Ordering Channels',
      description: 'Customer ordering & reordering via digital QR menu table scans',
      fallbackPlanProp: 'allowTableOrdering',
    },
    {
      key: 'IsCounterOrderingEnabled',
      label: 'Express Counter POS & Instant Billing',
      category: 'Ordering Channels',
      description: 'Walk-in cash counter billing, receipt printing, and rapid checkout',
      fallbackPlanProp: 'allowCounterOrdering',
    },
    {
      key: 'IsSelfPickupEnabled',
      label: 'Self-Pickup & Takeaway Orders',
      category: 'Ordering Channels',
      description: 'Customer takeaway, parcel packing, and takeaway pickup management',
      fallbackPlanProp: 'allowSelfPickup',
    },
    {
      key: 'IsDeliveryEnabled',
      label: 'Direct Home Delivery Channel',
      category: 'Ordering Channels',
      description: 'Direct delivery dispatch, rider assignment, and customer delivery tracking',
      fallbackPlanProp: 'allowDelivery',
    },
    {
      key: 'IsKdsEnabled',
      label: 'Kitchen Display System (KDS & KOT)',
      category: 'Operations',
      description: 'Live paperless kitchen tickets, station routing, and kitchen order status',
      fallbackPlanProp: 'allowKds',
    },
    {
      key: 'IsSmsNotificationsEnabled',
      label: 'Customer SMS & WhatsApp Alerts',
      category: 'Notifications',
      description: 'Real-time order confirmation, live tracking link & settled bills via WhatsApp & SMS',
      fallbackPlanProp: 'allowSmsNotifications',
    },
    {
      key: 'AllowOnlinePayment',
      label: 'Online Gateway Payments (UPI/Cards)',
      category: 'Payments',
      description: 'Accept instant UPI, debit/credit cards, and digital wallet settlements',
      fallbackPlanProp: 'allowOnlinePayment',
    },
  ];

  const rawEntitlements = (subscription?.entitlements?.length ? subscription.entitlements : matchedPlan?.entitlements) || [];
  const extraDynamicKeys = rawEntitlements
    .map((e) => e.configKey || (e as any).ConfigKey)
    .filter((k): k is string => Boolean(k) && !CANONICAL_FEATURES.some((c) => c.key.toLowerCase() === String(k).toLowerCase()));

  const uniqueExtraKeys = Array.from(new Set(extraDynamicKeys.map((k) => k.trim())));

  const dynamicFeaturesList: FeatureConfigItem[] = uniqueExtraKeys.map((key) => {
    const formatted = key
      .replace(/^(Is|Allow)/, '')
      .replace(/Enabled$/, '')
      .replace(/([A-Z])/g, ' $1')
      .trim();
    return {
      key,
      label: formatted || key,
      category: key.toLowerCase().includes('payment') ? 'Payments' : 'Operations',
      description: `Feature entitlement for ${formatted || key}`,
    };
  });

  const allFeatureConfigs: FeatureConfigItem[] = [...CANONICAL_FEATURES, ...dynamicFeaturesList];

  const entitlementItems = allFeatureConfigs.map((feature) => {
    const { enabled, featureCommissionPct, featureFlatFee } = resolveEntitlement(
      feature.key,
      feature.fallbackPlanProp
    );

    let commissionBadge = '';
    let isSurcharge = false;

    if (!enabled) {
      commissionBadge = 'Not Entitled';
    } else if (featureCommissionPct > 0 && featureFlatFee > 0) {
      const flatStr = featureFlatFee.toFixed(2).replace(/\.00$/, '');
      commissionBadge = `+${featureCommissionPct}% + ₹${flatStr}/order`;
      isSurcharge = true;
    } else if (featureCommissionPct > 0) {
      commissionBadge = `+${featureCommissionPct}% Take-Rate`;
      isSurcharge = true;
    } else if (featureFlatFee > 0) {
      const flatStr = featureFlatFee.toFixed(2).replace(/\.00$/, '');
      commissionBadge = `+₹${flatStr} / order`;
      isSurcharge = true;
    } else if (commissionType === 'FEATURE_DRIVEN') {
      commissionBadge = '0% Surcharge';
    } else if (baseCommissionPct > 0 && baseFlatFee > 0) {
      const flatStr = baseFlatFee.toFixed(2).replace(/\.00$/, '');
      commissionBadge = `${baseCommissionPct}% + ₹${flatStr} Base`;
    } else if (baseCommissionPct > 0) {
      commissionBadge = `${baseCommissionPct}% Base Rate`;
    } else if (baseFlatFee > 0) {
      const flatStr = baseFlatFee.toFixed(2).replace(/\.00$/, '');
      commissionBadge = `₹${flatStr} Base / order`;
    } else {
      commissionBadge = '0% Commission';
    }

    return {
      key: feature.key,
      label: feature.label,
      category: feature.category,
      description: feature.description,
      enabled,
      featureCommissionPct,
      featureFlatFee,
      commissionBadge,
      isSurcharge,
    };
  });

  const enabledEntitlements = entitlementItems.filter((i) => i.enabled);
  const activeSurcharges = enabledEntitlements.filter((i) => i.isSurcharge);

  const totalFeaturePct = enabledEntitlements.reduce((acc, i) => acc + i.featureCommissionPct, 0);
  const totalFeatureFlat = enabledEntitlements.reduce((acc, i) => acc + i.featureFlatFee, 0);

  const effectiveTotalPct =
    subscription?.effectiveCommissionPercentage !== undefined
      ? subscription.effectiveCommissionPercentage
      : baseCommissionPct + totalFeaturePct;

  const effectiveTotalFlat =
    subscription?.effectiveFlatCommissionPerOrder !== undefined
      ? subscription.effectiveFlatCommissionPerOrder
      : baseFlatFee + totalFeatureFlat;

  const effectiveFeeDisplay =
    effectiveTotalPct > 0 && effectiveTotalFlat > 0
      ? `${effectiveTotalPct.toFixed(2).replace(/\.00$/, '')}% + ₹${effectiveTotalFlat.toFixed(2).replace(/\.00$/, '')} / order`
      : effectiveTotalPct > 0
      ? `${effectiveTotalPct.toFixed(2).replace(/\.00$/, '')}% per order`
      : effectiveTotalFlat > 0
      ? `₹${effectiveTotalFlat.toFixed(2).replace(/\.00$/, '')} flat / order`
      : '0% Platform Fee Plan';

  const handlePayAndActivate = async (plan: SubscriptionPlan, isRenewAction: boolean = false) => {
    if (!currentRestId) {
      setStatusMessage({ type: 'error', text: 'No active restaurant selected.' });
      return;
    }

    if (hasRestaurantClaimedPlan(plan, subscription, history)) {
      setStatusMessage({
        type: 'error',
        text: `Trial plan "${plan.subscriptionName || plan.planName}" has already been accepted by this restaurant and cannot be selected again.`,
      });
      return;
    }

    try {
      setSubmitting(true);
      setStatusMessage(null);

      const price = Number(plan.finalPrice ?? plan.price ?? 0);
      const duration = Number(plan.durationInDays || plan.durationDays || 30);

      // Free / Trial direct assignment
      if (price <= 0) {
        const res = await assignPlan(currentRestId, plan.id, duration, 0);
        if (res.success) {
          try {
            WalletEvents.emit();
          } catch (e) {
            console.warn('Error emitting WalletEvents on free plan activate:', e);
          }
          setStatusMessage({
            type: 'success',
            text: isRenewAction
              ? 'Plan renewed successfully!'
              : 'Free Plan activated successfully! POS unlocked.',
          });
          setTimeout(async () => {
            await fetchSubscriptionStatus(currentRestId);
            await fetchSubscriptionHistory(currentRestId);
            SubscriptionEvents.emitUpdated();
            closeRenewalModal();
            setSubmitting(false);
          }, 1200);
        } else {
          setStatusMessage({
            type: 'error',
            text: res.message || 'This free/trial plan cannot be activated again.',
          });
          await fetchSubscriptionHistory(currentRestId);
          setSubmitting(false);
        }
        return;
      }

      // 1. Initiate Payment Order (checks Razorpay vs Cashfree)
      const initRes = await initiateCashFreePayment(
        currentRestId,
        plan.id,
        price,
        user?.mobile || '9999999999'
      );

      if (!initRes.success || (!initRes.paymentSessionId && !initRes.paymentLink && !initRes.orderId)) {
        setStatusMessage({
          type: 'error',
          text: initRes.message || 'Payment gateway is not configured. Please contact administrator to set up payment credentials.',
        });
        setSubmitting(false);
        return;
      }

      // 2. Open Unified Payment Gateway Checkout (Razorpay if isRazorpay=true, else Cashfree)
      const paymentResult = await PaymentGatewayService.startPayment({
        orderId: initRes.orderId || `SUB_${Date.now()}`,
        amount: initRes.amount || price,
        currency: initRes.currency || 'INR',
        gateway: initRes.gateway,
        keyId: initRes.keyId,
        paymentSessionId: initRes.paymentSessionId,
        paymentLink: initRes.paymentLink,
        customerName: activeRestaurant?.restaurantName || user?.name || 'Restaurant Owner',
        customerPhone: user?.mobile || activeRestaurant?.ownerMobile || '9999999999',
        customerEmail: (user as any)?.email || 'billing@menza.com',
        orderNotes: `${isRenewAction ? 'Renewal' : 'Plan Upgrade'} - ${plan.subscriptionName || plan.planName} (₹${price})`,
      });

      if (!paymentResult.success) {
        setStatusMessage({
          type: 'error',
          text: paymentResult.error || 'Payment checkout was cancelled or failed.',
        });
        setSubmitting(false);
        return;
      }

      // 3. Verify Payment
      const verifyRes = await verifyPayment(
        initRes.orderId || '',
        currentRestId,
        plan.id,
        price,
        paymentResult.razorpayPaymentId,
        paymentResult.razorpaySignature
      );

      if (verifyRes?.success) {
        try {
          WalletEvents.emit();
          SubscriptionEvents.emitUpdated();
        } catch (e) {
          console.warn('Error emitting events on verifyPayment:', e);
        }
        setStatusMessage({
          type: 'success',
          text: isRenewAction
            ? 'Plan renewed successfully! Your coverage has been extended.'
            : 'Subscription activated successfully! POS unlocked.',
        });
        await fetchSubscriptionStatus(currentRestId);
        await fetchSubscriptionHistory(currentRestId);
        setTimeout(() => {
          closeRenewalModal();
          setSubmitting(false);
        }, 1500);
      } else {
        await fetchSubscriptionStatus(currentRestId);
        await fetchSubscriptionHistory(currentRestId);
        const latestSub = useSubscriptionStore.getState().subscription;
        if (latestSub && !useSubscriptionStore.getState().isExpired) {
          try {
            WalletEvents.emit();
            SubscriptionEvents.emitUpdated();
          } catch (e) {
            console.warn('Error emitting events on sub activate:', e);
          }
          setStatusMessage({
            type: 'success',
            text: 'Subscription activated successfully! POS unlocked.',
          });
          setTimeout(() => {
            closeRenewalModal();
            setSubmitting(false);
          }, 1200);
        } else {
          setStatusMessage({
            type: 'error',
            text: verifyRes?.message || 'Payment verification pending. Please contact support if your account was debited.',
          });
          setSubmitting(false);
        }
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to complete subscription payment.',
      });
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-300">
      <div className="relative w-full max-w-4xl max-h-[92vh] overflow-hidden rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] shadow-2xl flex flex-col">
        {/* Modal Header */}
        <div className="border-b border-[#E7E1DA] dark:border-[#2B3540] px-6 py-5 bg-[#FAF7F2] dark:bg-[#151A20]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  isStrictlyLocked ? 'bg-red-500/10 text-red-600' : 'bg-amber-500/10 text-[#DE8626]'
                }`}
              >
                {isStrictlyLocked ? <ShieldAlert className="h-6 w-6" /> : <Crown className="h-6 w-6" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-xl font-black tracking-tight text-[#1E2930] dark:text-[#F3F4F6]">
                    {isNoSubscription || !subscription
                      ? 'Subscription Plan Required'
                      : isStrictlyLocked
                      ? 'Subscription Expired'
                      : 'Subscription Details & Licensing'}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      isStrictlyLocked
                        ? 'bg-red-500/15 text-red-600 border border-red-500/30'
                        : isInGracePeriod
                        ? 'bg-amber-500/15 text-amber-600 border border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-600 border border-emerald-500/30'
                    }`}
                  >
                    {isStrictlyLocked ? <Lock className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                    {isStrictlyLocked
                      ? 'Locked'
                      : isInGracePeriod
                      ? 'Grace Period'
                      : hasQueuedRenewal
                      ? 'Active • Renewed'
                      : subscription
                      ? subscription.status || 'Active'
                      : 'Plan Required'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#667085] dark:text-[#94A3B8]">
                  {isNoSubscription || !subscription
                    ? `No active subscription found for ${activeRestaurant?.restaurantName || 'this store'}. Please purchase a plan below to unlock POS.`
                    : isStrictlyLocked
                    ? `Subscription for ${activeRestaurant?.restaurantName || 'this store'} has expired. Please renew or select a plan to resume operations.`
                    : `${activeRestaurant?.restaurantName || 'Active Store'} • View your current subscription details, validity dates, entitlements, and billing history.`}
                </p>
              </div>
            </div>

            {/* Header Right Actions: Outlet Switcher + Full Billing Page + Logout + Close */}
            <div className="flex items-center gap-2 shrink-0">
              {restaurants.length > 1 && (
                <select
                  value={activeRestaurant?.restaurantId || currentRestId}
                  onChange={(e) => handleSelectOutlet(Number(e.target.value))}
                  className="text-xs font-semibold py-1.5 px-2.5 rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] text-[#1E2930] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#DE8626]"
                  title="Switch Restaurant Outlet"
                >
                  {restaurants.map((r) => (
                    <option key={r.restaurantId} value={r.restaurantId}>
                      {r.restaurantName}
                    </option>
                  ))}
                </select>
              )}

              {!isStrictlyLocked && (
                <button
                  type="button"
                  onClick={() => {
                    closeRenewalModal();
                    router.push('/settings/billing');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] px-3 py-1.5 text-xs font-bold text-[#1E2930] dark:text-[#F3F4F6] hover:border-[#DE8626] hover:text-[#DE8626] transition-colors"
                  title="Open Full Subscription & Billing Page"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Billing Page</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  logout();
                  router.replace('/login');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] px-3 py-1.5 text-xs font-bold text-[#667085] hover:text-red-600 hover:border-red-500/30 transition-colors"
                title="Log Out of Menza POS"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Log Out</span>
              </button>

              {!isStrictlyLocked && (
                <button
                  onClick={closeRenewalModal}
                  className="rounded-full p-2 text-[#667085] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Primary Tabs */}
        <div className="flex overflow-x-auto border-b border-[#E7E1DA] dark:border-[#2B3540] px-6 bg-white dark:bg-[#1B2127]">
          {subscription && !isNoSubscription && (
            <button
              onClick={() => {
                setModalTab('renew');
                setStatusMessage(null);
              }}
              className={`flex items-center gap-2 border-b-2 py-3 px-3 text-xs font-bold whitespace-nowrap transition-all ${
                modalTab === 'renew'
                  ? 'border-[#DE8626] text-[#DE8626]'
                  : 'border-transparent text-[#667085] hover:text-[#1E2930] dark:hover:text-[#F3F4F6]'
              }`}
            >
              <Crown className="h-4 w-4" />
              <span>Current Plan & Details</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  isExpired
                    ? 'bg-red-500/10 text-red-600'
                    : 'bg-amber-500/10 text-[#DE8626]'
                }`}
              >
                {isExpired ? 'Expired' : `${totalDaysLeft}d left`}
              </span>
            </button>
          )}

          <button
            onClick={() => {
              setModalTab('explore');
              setStatusMessage(null);
            }}
            className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-bold whitespace-nowrap transition-all ${
              modalTab === 'explore'
                ? 'border-[#DE8626] text-[#DE8626]'
                : 'border-transparent text-[#667085] hover:text-[#1E2930] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>
              {subscription && !isNoSubscription
                ? `Explore Other Plans (${plans.length})`
                : `Choose Subscription Plan (${plans.length})`}
            </span>
          </button>

          {subscription && !isNoSubscription && (
            <button
              onClick={() => {
                setModalTab('history');
                setStatusMessage(null);
                if (currentRestId > 0 && history.length === 0) {
                  fetchSubscriptionHistory(currentRestId);
                }
              }}
              className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-bold whitespace-nowrap transition-all ${
                modalTab === 'history'
                  ? 'border-[#DE8626] text-[#DE8626]'
                  : 'border-transparent text-[#667085] hover:text-[#1E2930] dark:hover:text-[#F3F4F6]'
              }`}
            >
              <History className="h-4 w-4" />
              <span>Billing History</span>
              {history.length > 0 && (
                <span className="rounded-full bg-stone-500/10 px-2 py-0.5 text-[10px] text-[#667085] dark:text-[#94A3B8]">
                  {history.length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Staff Warning if non-owner */}
          {!isOwner && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2 font-bold mb-1">
                <AlertCircle className="h-4 w-4 text-[#DE8626]" />
                <span>Staff Notice</span>
              </div>
              <p>
                You are logged in as a staff member. An active subscription is required to use Menza POS. Only the <strong>Restaurant Owner</strong> can purchase or renew subscription plans.
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    router.replace('/login');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 text-white font-bold text-xs hover:bg-amber-700 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Log Out & Switch Account</span>
                </button>
              </div>
            </div>
          )}

          {/* Status Message */}
          {statusMessage && (
            <div
              className={`rounded-xl p-3.5 text-xs font-medium flex items-center gap-2.5 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                  : 'bg-red-500/10 text-red-600 border border-red-500/20'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <Check className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* TAB 1: CURRENT PLAN & SUBSCRIPTION DETAILS */}
          {modalTab === 'renew' && subscription && !isNoSubscription && (
            <div className="space-y-5">
              {/* Active Plan Hero Card */}
              <div className="rounded-3xl border-2 border-[#DE8626] bg-amber-500/5 p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-block rounded-md px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white ${
                          isExpired
                            ? 'bg-red-600'
                            : isInGracePeriod
                            ? 'bg-amber-600'
                            : 'bg-[#DE8626]'
                        }`}
                      >
                        {isExpired
                          ? 'Subscription Expired'
                          : isInGracePeriod
                          ? `Grace Period (${graceDaysRemaining}d left)`
                          : hasQueuedRenewal
                          ? 'Active • Queued Renewal'
                          : 'Active Subscription'}
                      </span>
                      {matchedPlan?.subscriptionCode && (
                        <span className="rounded-md border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] px-2 py-0.5 text-[10px] font-bold text-[#667085] dark:text-[#94A3B8]">
                          Code: {matchedPlan.subscriptionCode}
                        </span>
                      )}
                      {matchedPlan?.billingCycle && (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-[#DE8626] uppercase">
                          {matchedPlan.billingCycle}
                        </span>
                      )}
                    </div>

                    <h3 className="text-xl font-black text-[#1E2930] dark:text-[#F3F4F6]">
                      {subscription.planName || matchedPlan?.subscriptionName || matchedPlan?.planName || 'Store Subscription Plan'}
                    </h3>
                    <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                      {matchedPlan?.description || 'Full POS billing, station KOT routing, live floor table status, and analytics.'}
                    </p>
                  </div>

                  {currentPlan && (
                    <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] p-4 text-left sm:text-right shrink-0">
                      <span className="text-[11px] font-semibold text-[#667085]">Renewal Price</span>
                      <p className="text-2xl font-black text-[#DE8626]">
                        ₹{ Number(currentPlan.finalPrice ?? currentPlan.price ?? subscription.amountPaid ?? 0).toLocaleString('en-IN') }
                      </p>
                      <span className="text-[10px] text-[#667085]">
                        for {currentPlan.durationInDays || currentPlan.durationDays || 30} days
                      </span>
                    </div>
                  )}
                </div>

                {/* Cycle Validity Progress Bar */}
                <div className="mt-5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#1E2930] dark:text-[#F3F4F6] flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#DE8626]" />
                      {isExpired
                        ? 'Plan validity has ended'
                        : `${currentCycleDaysLeft} days remaining in current cycle`}
                    </span>
                    <span className="text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      {startFormatted} → {expiryFormatted}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isExpired || currentCycleDaysLeft <= 3
                          ? 'bg-red-500'
                          : currentCycleDaysLeft <= 7
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${isExpired ? 100 : Math.max(6, progressPercent)}%` }}
                    />
                  </div>
                </div>

                {/* Queued Renewal Coverage Banner */}
                {hasQueuedRenewal && (
                  <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                      <div>
                        <strong className="font-extrabold">Queued Renewal Active (+{queuedRenewalDays} Days)</strong>
                        <p className="text-[11px] opacity-90">
                          Current Cycle: {currentCycleDaysLeft}d left • Queued Extension: +{queuedRenewalDays}d
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/80 dark:bg-black/20 px-3 py-1.5 text-right">
                      <span className="block text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300">
                        Effective Coverage Until
                      </span>
                      <strong className="text-xs font-black text-emerald-950 dark:text-white">
                        {effectiveEndFormatted} ({totalDaysLeft}d total)
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Subscription Details Grid (6 Metadata Cards) */}
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#667085] dark:text-[#94A3B8] mb-2.5">
                  Subscription & Billing Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {/* 1. Start Date */}
                  <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-3.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      <Calendar className="h-3.5 w-3.5 text-[#DE8626]" />
                      <span>Start / Activated Date</span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                      {startFormatted}
                    </p>
                    <span className="text-[10px] text-[#667085]">
                      Status: {subscription.status || 'Active'}
                    </span>
                  </div>

                  {/* 2. Expiry Date */}
                  <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-3.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      <Clock className="h-3.5 w-3.5 text-[#DE8626]" />
                      <span>Current Cycle Expiry</span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                      {expiryFormatted}
                    </p>
                    <span className="text-[10px] text-[#667085]">
                      {hasQueuedRenewal
                        ? `Extended to ${effectiveEndFormatted}`
                        : `${Math.max(0, currentCycleDaysLeft)} days remaining`}
                    </span>
                  </div>

                  {/* 3. Amount Paid */}
                  <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-3.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Amount Paid</span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                      ₹{Number(subscription.amountPaid ?? matchedPlan?.finalPrice ?? matchedPlan?.price ?? 0).toLocaleString('en-IN')}
                    </p>
                    <span className="text-[10px] text-[#667085] block">
                      Cycle: {matchedPlan?.billingCycle || `${planDurationDays} Days`} • Incl. {subscription.taxPercentage || gstRate}% GST
                    </span>
                  </div>

                  {/* 4. Payment Reference */}
                  <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-3.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      <Hash className="h-3.5 w-3.5 text-[#DE8626]" />
                      <span>Payment Reference</span>
                    </div>
                    <p className="mt-1 text-xs font-extrabold text-[#1E2930] dark:text-[#F3F4F6] truncate" title={subscription.paymentReferenceNo || 'N/A'}>
                      {subscription.paymentReferenceNo || 'Direct / Admin Assigned'}
                    </p>
                    <span className="text-[10px] text-[#667085]">
                      Sub ID: #{subscription.subscriptionId || subscription.subscriptionConfigurationId || 'Active'}
                    </span>
                  </div>

                  {/* 5. Platform Commission Terms */}
                  <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-3.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      <Percent className="h-3.5 w-3.5 text-[#DE8626]" />
                      <span>Platform Fee Structure</span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                      {effectiveFeeDisplay}
                    </p>
                    <span
                      className="text-[10px] text-[#667085] truncate block"
                      title={
                        matchedPlan?.maxCommissionCapPerOrder
                          ? `Max cap: ₹${matchedPlan.maxCommissionCapPerOrder}/order • ${commissionType}`
                          : activeSurcharges.length > 0
                          ? `Base: ${baseCommissionPct}% + ₹${baseFlatFee}/order • Surcharges: +${totalFeaturePct}% + ₹${totalFeatureFlat}`
                          : matchedPlan?.commissionType || 'Standard SaaS License'
                      }
                    >
                      {matchedPlan?.maxCommissionCapPerOrder
                        ? `Max cap: ₹${matchedPlan.maxCommissionCapPerOrder}/order • ${commissionType}`
                        : activeSurcharges.length > 0
                        ? `Includes ${activeSurcharges.length} active feature surcharge${activeSurcharges.length > 1 ? 's' : ''}`
                        : matchedPlan?.commissionType || 'Standard SaaS License'}
                    </span>
                  </div>

                  {/* 6. Included Wallet Credit & Outlet Info */}
                  <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-3.5">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-[#667085] dark:text-[#94A3B8]">
                      <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Included Wallet Credit</span>
                    </div>
                    <p className="mt-1 text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                      ₹{Number(matchedPlan?.includedWalletCredit || 0).toLocaleString('en-IN')}
                    </p>
                    <span className="text-[10px] text-[#667085]">
                      Outlet: {activeRestaurant?.restaurantName || `Store #${currentRestId}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Active Feature Entitlements Checklist & Commissions */}
              <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#667085] uppercase tracking-wider">
                    Plan Feature Entitlements & Commissions
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-600">
                    {entitlementItems.filter((i) => i.enabled).length} of {entitlementItems.length} Enabled
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                  {entitlementItems.map((item) => (
                    <div
                      key={item.key}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 border transition-colors ${
                        item.enabled
                          ? 'border-emerald-500/20 bg-emerald-500/5 text-[#1E2930] dark:text-[#F3F4F6]'
                          : 'border-[#E7E1DA] dark:border-[#2B3540] bg-black/5 dark:bg-white/5 text-[#667085] line-through opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {item.enabled ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Lock className="h-4 w-4 text-[#667085] shrink-0" />
                        )}
                        <span className="font-semibold truncate">{item.label}</span>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[9px] font-extrabold shrink-0 ${
                          !item.enabled
                            ? 'bg-stone-200 dark:bg-stone-800 text-[#667085]'
                            : item.isSurcharge
                            ? 'bg-amber-500/15 text-[#DE8626] dark:text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {item.commissionBadge}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Continuous Date Extension Explainer & Instant Renew Action */}
              {currentPlan && (
                <div className="space-y-3 pt-1">
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-3">
                    <RotateCcw className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                    <div>
                      <strong className="block font-bold">Continuous Seamless Extension:</strong>
                      <span>
                        Renewing now appends {currentPlan.durationInDays || currentPlan.durationDays || 30} full days directly to your existing coverage date ({hasQueuedRenewal ? effectiveEndFormatted : expiryFormatted}). You lose zero days and experience no disruption.
                      </span>
                    </div>
                  </div>

                  {isOwner && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      {!isOneTimeTrialPlan(currentPlan) ? (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handlePayAndActivate(currentPlan, true)}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#DE8626] to-[#CB741B] py-4 px-5 text-sm font-extrabold text-white shadow-xl shadow-[#DE8626]/25 hover:from-[#C4721C] hover:to-[#B66415] disabled:opacity-50 transition-all hover:scale-[1.01] active:scale-[0.99]"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              <span>Processing Renewal...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-4 w-4" />
                              <span>
                                Renew {subscription.planName || currentPlan.subscriptionName || currentPlan.planName} Now (₹{Number(currentPlan.finalPrice ?? currentPlan.price ?? 0).toLocaleString('en-IN')})
                              </span>
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setModalTab('explore')}
                          className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#DE8626] to-[#CB741B] py-4 px-5 text-sm font-extrabold text-white shadow-xl shadow-[#DE8626]/25 hover:from-[#C4721C] hover:to-[#B66415] transition-all hover:scale-[1.01] active:scale-[0.99]"
                        >
                          <Sparkles className="h-4 w-4" />
                          <span>Upgrade to a Paid Plan (Trial is One-Time Only)</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setModalTab('explore')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#DE8626] bg-amber-500/10 py-4 px-5 text-xs font-extrabold text-[#DE8626] hover:bg-[#DE8626] hover:text-white transition-all"
                      >
                        <Layers className="h-4 w-4" />
                        <span>Compare Plans</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: EXPLORE OTHER PLANS */}
          {modalTab === 'explore' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#1E2930] dark:text-[#F3F4F6] uppercase tracking-wide">
                    Choose a Subscription Tier
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                    Compare features, validity duration, and platform fee structure across available plans
                  </p>
                </div>
                {isPlansLoading && (
                  <span className="flex items-center gap-1.5 text-xs text-[#DE8626]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Loading plans...</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {plans.map((plan) => {
                  const isSelected = selectedPlanId === plan.id;
                  const price = Number(plan.finalPrice ?? plan.price ?? 0);
                  const originalPrice = Number(plan.price ?? price);
                  const duration = plan.durationInDays || plan.durationDays || 30;
                  const isCurrent = isMatchingPlan(plan);
                  const trialAlreadyUsed = hasRestaurantClaimedPlan(plan, subscription, history);

                  return (
                    <div
                      key={plan.id}
                      onClick={() => {
                        if (!trialAlreadyUsed) setSelectedPlanId(plan.id);
                      }}
                      className={`relative flex flex-col justify-between rounded-2xl border p-5 transition-all ${
                        trialAlreadyUsed
                          ? 'border-stone-200 dark:border-stone-800 bg-stone-100/70 dark:bg-stone-900/50 opacity-65 cursor-not-allowed'
                          : isSelected
                          ? 'border-[#DE8626] bg-amber-500/5 shadow-md shadow-amber-500/10 ring-2 ring-[#DE8626] cursor-pointer'
                          : 'border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2]/50 dark:bg-[#151A20] hover:border-[#DE8626]/50 cursor-pointer'
                      }`}
                    >
                      {trialAlreadyUsed ? (
                        <div className="absolute top-3 right-3 rounded-full bg-stone-500/15 border border-stone-500/30 px-2 py-0.5 text-[9px] font-extrabold text-stone-600 dark:text-stone-300 uppercase">
                          Trial Used
                        </div>
                      ) : isCurrent ? (
                        <div className="absolute top-3 right-3 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-extrabold text-emerald-600 uppercase">
                          Current Tier
                        </div>
                      ) : null}

                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <Crown className="h-4 w-4 text-[#DE8626]" />
                          <h4 className="text-sm font-bold text-[#1E2930] dark:text-[#F3F4F6] pr-16">
                            {plan.subscriptionName || plan.planName}
                          </h4>
                        </div>
                        <p className="mt-1 text-[11px] text-[#667085] dark:text-[#94A3B8] line-clamp-2">
                          {plan.description || 'Full POS, KOT printing, and multi-outlet table sync.'}
                        </p>

                        <div className="mt-4 flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-[#1E2930] dark:text-[#F3F4F6]">
                            ₹{price.toLocaleString('en-IN')}
                          </span>
                          {originalPrice > price && (
                            <span className="text-xs text-[#667085] line-through">
                              ₹{originalPrice.toLocaleString('en-IN')}
                            </span>
                          )}
                          <span className="text-[11px] text-[#667085]">/ {duration} days</span>
                        </div>
                        <p className="text-[10px] text-[#667085] dark:text-[#94A3B8] mt-1">
                          Includes {gstRate}% GST • Menza GSTIN: <span className="font-mono font-semibold text-[#DE8626]">{platformGstin}</span>
                        </p>

                        {/* Commercial & Benefit Badges */}
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-extrabold text-[#92400E] dark:text-amber-300">
                            {plan.baseCommissionPercentage !== undefined && plan.baseCommissionPercentage > 0
                              ? `${plan.baseCommissionPercentage}% QR Platform Fee`
                              : '0% Platform Fee'}
                            {plan.minCommissionFloorPerOrder && plan.minCommissionFloorPerOrder > 0
                              ? ` (Min ₹${plan.minCommissionFloorPerOrder})`
                              : ''}
                          </span>
                          <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                            🛡️ Menza Absorbs PG Fee
                          </span>
                          {plan.includedWalletCredit ? (
                            <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600">
                              +₹{plan.includedWalletCredit} Wallet Credit
                            </span>
                          ) : null}
                          {plan.billingCycle && (
                            <span className="rounded-md bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[10px] font-bold text-[#667085] dark:text-[#94A3B8] uppercase">
                              {plan.billingCycle}
                            </span>
                          )}
                        </div>

                        {/* Consolidated Feature Entitlement Highlights Grid (Pills) */}
                        {(() => {
                          const planFeatures = getPlanFeatureList(plan as any);
                          const enabledCount = planFeatures.filter((f) => f.enabled).length;
                          return (
                            <div className="mt-3.5 pt-3 border-t border-[#E7E1DA]/60 dark:border-[#2B3540]/60">
                              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#667085] dark:text-[#94A3B8] mb-2">
                                <span>Plan Entitlements</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                  {enabledCount} / {planFeatures.length} Included
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {planFeatures.map((feat) => (
                                  <div
                                    key={`plan-${plan.id}-feat-${feat.key}`}
                                    className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold border transition-all ${
                                      feat.enabled
                                        ? 'border-emerald-500/20 bg-emerald-500/5 text-[#1E2930] dark:text-[#F3F4F6]'
                                        : 'border-stone-200 dark:border-stone-800 bg-stone-100/40 dark:bg-stone-900/40 text-[#8C7A6B] dark:text-[#64748B] opacity-50'
                                    }`}
                                  >
                                    {feat.enabled ? (
                                      <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    ) : (
                                      <Lock className="h-2.5 w-2.5 text-stone-400 shrink-0" />
                                    )}
                                    <span className="truncate">{feat.shortLabel}</span>
                                    {feat.enabled && feat.commissionBadge ? (
                                      <span className="ml-auto text-[9px] font-extrabold text-[#DE8626] shrink-0">
                                        {feat.commissionBadge}
                                      </span>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="mt-5 pt-3 border-t border-[#E7E1DA]/40 dark:border-[#2B3540]/40">
                        <span
                          className={`block w-full text-center text-xs font-bold py-2 rounded-xl transition-colors ${
                            trialAlreadyUsed
                              ? 'bg-stone-200 dark:bg-stone-800 text-stone-500'
                              : isSelected
                              ? 'bg-[#DE8626] text-white shadow-sm'
                              : 'bg-black/5 dark:bg-white/5 text-[#667085] hover:text-[#1E2930]'
                          }`}
                        >
                          {trialAlreadyUsed ? 'Trial Already Used' : isSelected ? '✓ Selected Tier' : 'Select Plan'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Detailed Consolidated Entitlement Breakdown for Selected Plan */}
              {selectedPlan && (
                <div className="rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E7E1DA]/80 dark:border-[#2B3540]/80 pb-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Crown className="h-4 w-4 text-[#DE8626]" />
                        <h4 className="text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                          Detailed Entitlements for {selectedPlan.subscriptionName || selectedPlan.planName}
                        </h4>
                        <span className="rounded-md bg-stone-100 dark:bg-[#252C34] px-2 py-0.5 text-[10px] font-bold text-[#DE8626]">
                          {selectedPlan.baseCommissionPercentage !== undefined && selectedPlan.baseCommissionPercentage > 0
                            ? `${selectedPlan.baseCommissionPercentage}% QR Platform Fee`
                            : '0% Platform Fee'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] mt-0.5">
                        Consolidated feature entitlement checklist for store owner and cashier clarity
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {getPlanFeatureList(selectedPlan as any).filter((f) => f.enabled).length} / {getPlanFeatureList(selectedPlan as any).length} Included
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* 5-Category Breakdown Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {getPlanFeatureList(selectedPlan as any).map((item) => (
                      <div
                        key={`selected-plan-ent-${item.key}`}
                        className={`flex flex-col justify-between rounded-2xl p-3.5 border transition-all ${
                          item.enabled
                            ? 'border-[#E7E1DA] dark:border-[#2B3540] bg-[#FFFFFF] dark:bg-[#1B2127] shadow-xs'
                            : 'border-[#E7E1DA]/50 dark:border-[#2B3540]/50 bg-black/[0.02] dark:bg-white/[0.02] opacity-60'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5 mb-1.5">
                            <span className="rounded-md bg-stone-100 dark:bg-[#252C34] px-2 py-0.5 text-[9px] font-bold text-[#667085] dark:text-[#94A3B8] uppercase tracking-wider">
                              {item.category}
                            </span>
                            {item.enabled ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Included
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-stone-200/80 dark:bg-stone-800 px-2 py-0.5 text-[10px] font-bold text-[#667085] dark:text-[#94A3B8]">
                                <Lock className="h-2.5 w-2.5" />
                                Locked
                              </span>
                            )}
                          </div>

                          <div className="flex items-start gap-2">
                            <div
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                                item.enabled
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-stone-100 dark:bg-stone-800 text-[#667085]'
                              }`}
                            >
                              {item.enabled ? (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              ) : (
                                <Lock className="h-3 w-3" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <h5
                                className={`text-xs font-bold leading-tight ${
                                  item.enabled
                                    ? 'text-[#1E2930] dark:text-[#F3F4F6]'
                                    : 'text-[#667085] dark:text-[#94A3B8] line-through'
                                }`}
                              >
                                {item.label}
                              </h5>
                              <p className="text-[10px] text-[#667085] dark:text-[#94A3B8] mt-0.5 line-clamp-2 leading-relaxed">
                                {item.description}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 pt-2 border-t border-[#E7E1DA]/70 dark:border-[#2B3540]/70 flex items-center justify-between text-[10px]">
                          <span className="text-[#667085] dark:text-[#94A3B8]">Fee Structure:</span>
                          <span
                            className={`font-extrabold ${
                              !item.enabled
                                ? 'text-[#667085]'
                                : item.commissionBadge
                                ? 'text-[#DE8626]'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {item.enabled ? (item.commissionBadge ? `${item.commissionBadge} Take-Rate` : 'Included in Plan') : 'Requires Upgrade'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Bar for Selected Plan */}
              {selectedPlan && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#E7E1DA] dark:border-[#2B3540] pt-4">
                  <div className="text-xs text-[#667085]">
                    <div>
                      <span>Selected Tier: </span>
                      <strong className="text-sm font-black text-[#1E2930] dark:text-[#F3F4F6]">
                        {selectedPlan.subscriptionName || selectedPlan.planName} (₹{Number(selectedPlan.finalPrice ?? selectedPlan.price ?? 0).toLocaleString('en-IN')})
                      </strong>
                    </div>
                    <div className="text-[11px] text-[#667085] dark:text-[#94A3B8] mt-0.5">
                      <span>Billed to: <strong>{subscription?.restaurantName || activeRestaurant?.restaurantName || 'Active Store'}</strong> </span>
                      {recipientGst ? (
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">• GSTIN: {recipientGst}</span>
                      ) : null}
                      <span> • Supplier GSTIN: <strong className="font-mono text-[#DE8626]">{platformGstin}</strong></span>
                    </div>
                  </div>

                  {isOwner ? (
                    <button
                      type="button"
                      disabled={submitting || hasRestaurantClaimedPlan(selectedPlan, subscription, history)}
                      onClick={() => handlePayAndActivate(selectedPlan, isMatchingPlan(selectedPlan))}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#DE8626] px-6 py-3 text-xs font-extrabold text-white shadow-lg shadow-[#DE8626]/20 hover:bg-[#C4721C] disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Processing...</span>
                        </>
                      ) : hasRestaurantClaimedPlan(selectedPlan, subscription, history) ? (
                        <>
                          <Lock className="h-4 w-4" />
                          <span>Trial Already Used</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="h-4 w-4" />
                          <span>
                            {isMatchingPlan(selectedPlan) ? 'Renew Current Plan' : 'Activate Plan'} ({selectedPlan.subscriptionName || selectedPlan.planName} • ₹{Number(selectedPlan.finalPrice ?? selectedPlan.price ?? 0).toLocaleString('en-IN')})
                          </span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  ) : (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 font-semibold flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-[#DE8626] shrink-0" />
                      <span>Staff View: You are viewing tier entitlements as a staff member. Only the store owner can process payments or switch tiers.</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SUBSCRIPTION & BILLING HISTORY */}
          {modalTab === 'history' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#1E2930] dark:text-[#F3F4F6] uppercase tracking-wide">
                    Subscription & Billing Ledger
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                    Chronological audit trail of plan activations, renewals, upgrades, and payment references
                  </p>
                </div>
                {isHistoryLoading && (
                  <span className="flex items-center gap-1.5 text-xs text-[#DE8626]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Loading history...</span>
                  </span>
                )}
              </div>

              {history.length === 0 && !isHistoryLoading ? (
                <div className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-8 text-center space-y-2">
                  <FileText className="h-8 w-8 text-[#667085] mx-auto opacity-60" />
                  <p className="text-sm font-bold text-[#1E2930] dark:text-[#F3F4F6]">
                    No Subscription History Records Found
                  </p>
                  <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                    Your current active plan is {subscription?.planName || 'Active'} ({startFormatted} – {expiryFormatted}). Future renewals and upgrades will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {history.map((item) => {
                    const evt = (item.eventType || item.newStatus || 'ACTIVATED').toUpperCase();
                    const isUpgradeOrRenew = evt.includes('RENEW') || evt.includes('UPGRADE') || evt.includes('ACTIVATE');
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                isUpgradeOrRenew
                                  ? 'bg-emerald-500/15 text-emerald-600 border border-emerald-500/30'
                                  : 'bg-amber-500/15 text-[#DE8626] border border-amber-500/30'
                              }`}
                            >
                              {evt}
                            </span>
                            <h4 className="text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                              {item.subscriptionName || item.subscriptionCode || subscription?.planName || 'Subscription Plan'}
                            </h4>
                            <span className="text-[11px] text-[#667085]">
                              • {formatDate(item.createdDateUtc, true)}
                            </span>
                          </div>

                          <p className="text-xs text-[#667085] dark:text-[#94A3B8]">
                            Coverage: <strong>{formatDate(item.startDate)}</strong> → <strong>{formatDate(item.endDate)}</strong>
                            {item.paymentReferenceNo ? ` • Ref: ${item.paymentReferenceNo}` : ''}
                          </p>
                          {item.baseAmount && item.taxAmount ? (
                            <p className="text-[10px] text-[#667085] dark:text-[#94A3B8]">
                              Taxable Value: ₹{Number(item.baseAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })} + GST ({item.taxPercentage || 18}%): ₹{Number(item.taxAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </p>
                          ) : null}
                          {item.remarks && (
                            <p className="text-[11px] text-[#667085] italic">{item.remarks}</p>
                          )}
                        </div>

                        <div className="text-left sm:text-right shrink-0 space-y-1">
                          <span className="text-[10px] font-semibold uppercase text-[#667085] block">
                            Amount Paid
                          </span>
                          <span className="text-base font-black text-[#1E2930] dark:text-[#F3F4F6] block">
                            ₹{Number(item.amountPaid || 0).toLocaleString('en-IN')}
                          </span>
                          <div className="flex items-center gap-2 sm:justify-end">
                            <span className="text-[10px] text-emerald-600 font-bold uppercase">
                              {item.newStatus || 'ACTIVE'}
                            </span>
                            {Boolean(item.invoiceNumber) && Number(item.amountPaid || 0) > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenHistoryInvoice(item)}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold transition-all cursor-pointer shadow-xs"
                                title="Download / View GST Tax Invoice"
                              >
                                <FileText className="h-3 w-3 text-emerald-600" />
                                <span>{item.invoiceNumber}</span>
                                <Download className="h-2.5 w-2.5 opacity-80" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* GST Tax Invoice Modal */}
        <TaxInvoiceModal
          isOpen={invoiceModalOpen}
          onClose={() => setInvoiceModalOpen(false)}
          invoice={selectedInvoice}
        />
      </div>
    </div>
  );
};
