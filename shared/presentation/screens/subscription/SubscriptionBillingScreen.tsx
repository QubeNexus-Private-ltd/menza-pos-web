import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StatusBar,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Crown, CheckCircle2, Zap, CreditCard, X, Shield, ArrowRight, Sparkles, Gift, Wallet, History, AlertCircle, Lock } from 'lucide-react-native';
import { getSubscriptionFeatureList, getPlanFeatureList, formatEntitlementTitle } from '../../../core/utils/entitlementCatalog';
import { Colors } from '../../../core/theme/colors';
import { Typography } from '../../../core/theme/typography';
import { Spacing } from '../../../core/theme/spacing';
import { StatusBadge } from '../../components/StatusBadge';
import { SubscriptionPlan, UserSubscriptionStatus } from '../../../domain/models/Subscription';
import { SubscriptionRemoteDataSource } from '../../../data/datasources/SubscriptionRemoteDataSource';
import { SubscriptionRepositoryImpl } from '../../../data/repositories/SubscriptionRepositoryImpl';
import { PaymentGatewayManager } from '../../../data/datasources/PaymentGatewayManager';
import { PaymentProcessingScreen } from './PaymentProcessingScreen';
import { WalletBalanceWidget } from '../../components/WalletBalanceWidget';
import { WalletEvents } from '../../../core/utils/walletEvents';
import { SubscriptionEvents } from '../../../core/utils/subscriptionEvents';
import { hasRestaurantClaimedPlan, isOneTimeTrialPlan } from '../../../core/utils/trialEligibility';
import { apiCacheManager } from '../../../core/network/apiClient';
import { useAuthStore } from '../../state/useAuthStore';
import { useSubscriptionStore, PlanChangeCalculation } from '../../state/useSubscriptionStore';
import { SubscriptionGraceBanner } from '../../components/subscription/SubscriptionGraceBanner';
import { SubscriptionRenewalModal } from '../../components/subscription/SubscriptionRenewalModal';

const subscriptionRepository = new SubscriptionRepositoryImpl(new SubscriptionRemoteDataSource());

interface SubscriptionBillingScreenProps {
  onClose: () => void;
}

export const SubscriptionBillingScreen: React.FC<SubscriptionBillingScreenProps> = ({ onClose }) => {
  const { activeRestaurant, user } = useAuthStore();
  const currentRestId = activeRestaurant?.restaurantId || (globalThis as any).__MENZA_ACTIVE_REST_ID__ || 0;

  const {
    subscription,
    plans,
    history,
    isHistoryLoading,
    isLoading: storeLoading,
    fetchSubscriptionStatus,
    fetchPlans,
    fetchSubscriptionHistory,
    calculatePlanChange,
  } = useSubscriptionStore();

  const [loading, setLoading] = useState(true);
  const [payingPlanId, setPayingPlanId] = useState<number | null>(null);
  const [selectedPlanForRenewal, setSelectedPlanForRenewal] = useState<{
    plan: SubscriptionPlan;
    calculation: PlanChangeCalculation;
  } | null>(null);
  const [processingOrder, setProcessingOrder] = useState<{
    orderId: string;
    planName: string;
    amount: number;
    restaurantId: number;
    subscriptionConfigurationId: number;
    gateway?: string;
    paymentLink?: string;
    keyId?: string;
  } | null>(null);

  useEffect(() => {
    loadSubscriptionData();
  }, []);

  const loadSubscriptionData = async () => {
    try {
      setLoading(true);
      await Promise.all([
        fetchPlans(),
        fetchSubscriptionStatus(currentRestId, true),
        fetchSubscriptionHistory(currentRestId),
      ]);
    } catch (err) {
      console.warn('Error loading subscription data', err);
    } finally {
      setLoading(false);
    }
  };

  const isRenewingRef = React.useRef(false);

  const executeRenew = async (plan: SubscriptionPlan) => {
    if (isRenewingRef.current || payingPlanId !== null) return;
    if (hasRestaurantClaimedPlan(plan, subscription, history)) {
      Alert.alert(
        'Trial Already Used',
        `The trial plan "${plan.subscriptionName || plan.planName}" has already been accepted by this restaurant and cannot be chosen again.`
      );
      return;
    }
    const activeRestId = activeRestaurant?.restaurantId || (globalThis as any).__MENZA_ACTIVE_REST_ID__ || 0;
    if (!activeRestId) {
      Alert.alert('No Restaurant Selected', 'Please select a restaurant location first.');
      return;
    }
    const amount = plan.finalPrice ?? plan.price;

    const isSuperAdmin = Boolean(
      user?.roles?.some((r) =>
        ['SUPERADMIN', 'SUPER_ADMIN', 'SUPERADMINONLY'].includes(r.toUpperCase().replace(/[^A-Z]/g, ''))
      ) || ((user as any)?.roleName && String((user as any).roleName).toLowerCase().includes('superadmin'))
    );

    if (isSuperAdmin || amount <= 0) {
      try {
        setPayingPlanId(plan.id);
        const assignRes = await subscriptionRepository.assignSubscription(
          activeRestId,
          plan.id,
          plan.durationInDays || plan.durationDays || 30,
          0
        );
        if (assignRes.success) {
          apiCacheManager.invalidate('/Subscription');
          SubscriptionEvents.emitUpdated();
          await loadSubscriptionData();
          setSelectedPlanForRenewal(null);
          Alert.alert('Plan Activated 🎉', `Your plan "${plan.planName || plan.subscriptionName}" is now active.`);
        } else {
          Alert.alert('Activation Error', assignRes.message || 'Failed to activate plan.');
        }
      } catch (err: any) {
        Alert.alert('Activation Error', err?.message || 'Failed to activate plan.');
      } finally {
        setPayingPlanId(null);
        isRenewingRef.current = false;
      }
      return;
    }

    isRenewingRef.current = true;
    try {
      setPayingPlanId(plan.id);
      const res = await subscriptionRepository.initiateCashFreePayment(activeRestId, plan.id, amount);

      if (!res.success || !res.orderId) {
        Alert.alert('Payment Initiation Error', res.message || 'Could not initiate payment order.');
        return;
      }

      setProcessingOrder({
        orderId: res.orderId,
        planName: plan.planName || plan.subscriptionName || 'SaaS Subscription Plan',
        amount,
        restaurantId: activeRestId,
        subscriptionConfigurationId: plan.id,
        gateway: res.gateway,
        paymentLink: res.instrumentResponseUrl,
        keyId: res.keyId,
      });

      let paymentResult: any = null;
      try {
        paymentResult = await PaymentGatewayManager.getInstance().startPayment({
          orderId: res.orderId,
          paymentSessionId: res.paymentSessionId || '',
          paymentLink: res.instrumentResponseUrl || '',
          gateway: res.gateway,
          keyId: res.keyId,
          amount,
          currency: res.currency || 'INR',
          customerName: activeRestaurant?.restaurantName || 'Restaurant Owner',
          customerPhone: activeRestaurant?.ownerMobile || '9999999999',
          customerEmail: (activeRestaurant as any)?.email || 'billing@menza.com',
          orderNotes: `Subscription Plan: ${plan.planName || plan.subscriptionName}`,
          environment: 'SANDBOX',
        });
      } catch (sdkErr) {
        console.warn('Payment execution note:', sdkErr);
      }

      // Immediately verify and activate subscription (aligned with Wallet Recharge flow)
      if (paymentResult?.success || paymentResult?.razorpayPaymentId || paymentResult?.razorpaySignature) {
        try {
          const vRes = await subscriptionRepository.verifyCashFreePayment(
            res.orderId,
            activeRestId,
            plan.id,
            amount,
            paymentResult?.razorpayPaymentId,
            paymentResult?.razorpaySignature
          );
          if (vRes.success) {
            setProcessingOrder(null);
            setSelectedPlanForRenewal(null);
            apiCacheManager.invalidate('/Subscription');
            SubscriptionEvents.emitUpdated();
            await loadSubscriptionData();
            Alert.alert('Plan Activated 🎉', `Your plan "${plan.planName || plan.subscriptionName}" is now active.`);
          } else {
            // Check status via polling before giving up, avoid manual duplicate subscription row creation
            const pollRes = await subscriptionRepository.checkCashFreePaymentStatus(res.orderId);
            if (pollRes?.paymentStatus === 'SUCCESS' || pollRes?.gatewayOrderStatus === 'paid') {
              setProcessingOrder(null);
              setSelectedPlanForRenewal(null);
              apiCacheManager.invalidate('/Subscription');
              SubscriptionEvents.emitUpdated();
              await loadSubscriptionData();
              Alert.alert('Plan Activated 🎉', `Your plan "${plan.planName || plan.subscriptionName}" is now active.`);
            } else {
              Alert.alert('Payment Processing', 'Your payment is being verified with the bank. Your subscription will be updated shortly.');
            }
          }
        } catch (vErr) {
          console.warn('Subscription auto-verify note:', vErr);
        }
      } else if (paymentResult && paymentResult.success === false) {
        setProcessingOrder(null);
      }
    } catch (err: any) {
      Alert.alert('Payment Exception', err?.message || 'Payment checkout failed.');
    } finally {
      setPayingPlanId(null);
      isRenewingRef.current = false;
    }
  };

  const handleRenew = (plan: SubscriptionPlan) => {
    if (hasRestaurantClaimedPlan(plan, subscription, history)) {
      Alert.alert(
        'Trial Already Used',
        `The trial plan "${plan.subscriptionName || plan.planName}" has already been accepted by this restaurant and cannot be chosen again.`
      );
      return;
    }
    const activeRestId = activeRestaurant?.restaurantId || (globalThis as any).__MENZA_ACTIVE_REST_ID__ || 0;
    if (!activeRestId) {
      Alert.alert('No Restaurant Selected', 'Please select a restaurant location first.');
      return;
    }
    const calc = calculatePlanChange(plan);
    setSelectedPlanForRenewal({ plan, calculation: calc });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FAF7F2" />
      <View style={styles.container}>
        {/* TOP STREAMLINED UNIFIED HEADER (Identical to HomePage) */}
        <View style={styles.headerRow}>
          <View style={styles.titleContainer}>
            <Image
              source={
                activeRestaurant?.logoUrl && activeRestaurant.logoUrl.trim().length > 0
                  ? { uri: activeRestaurant.logoUrl.trim() }
                  : (activeRestaurant as any)?.logo && (activeRestaurant as any).logo.trim().length > 0
                  ? { uri: (activeRestaurant as any).logo.trim() }
                  : require('../../../../assets/menza-logo.png')
              }
              style={styles.headerLogo}
              resizeMode="contain"
            />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.headerOutletTitle} numberOfLines={1}>
                {activeRestaurant?.restaurantName || 'Menza Bistro'}
              </Text>
              <Text style={styles.headerOutletSubtitle} numberOfLines={1}>
                SaaS Subscription • Plans & Billing
              </Text>
            </View>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeCircle}>
            <X size={16} color="#8C7A6B" />
          </TouchableOpacity>
        </View>

        {/* Global Grace Period / Expiration Alert Banner */}
        <SubscriptionGraceBanner style={{ marginHorizontal: 0, marginBottom: 8 }} />

        {loading ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#DE8626" />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {/* Active Subscription Bento Card */}
            {subscription && (
              <View
                style={[
                  styles.activePlanCard,
                  (subscription.isExpired || subscription.lifecycleState === 'INACTIVE' || subscription.status?.toUpperCase() === 'INACTIVE') && { borderColor: '#EF4444', backgroundColor: '#FEF2F2' },
                  subscription.isInGracePeriod && { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' },
                ]}
              >
                <View style={styles.activePlanHeader}>
                  <View>
                    <Text style={styles.activePlanLabel}>CURRENT STORE PLAN</Text>
                    <Text style={styles.activePlanTitle}>{subscription.planName}</Text>
                  </View>
                  <StatusBadge
                    label={
                      subscription.lifecycleState === 'INACTIVE' || subscription.status?.toUpperCase() === 'INACTIVE'
                        ? 'INACTIVE'
                        : subscription.isExpired
                        ? 'EXPIRED'
                        : subscription.isInGracePeriod
                        ? `GRACE PERIOD (${subscription.graceDaysRemaining}d)`
                        : subscription.hasQueuedRenewal
                        ? 'ACTIVE • RENEWED'
                        : subscription.lifecycleState === 'PENDING'
                        ? 'PENDING'
                        : 'ACTIVE TIER'
                    }
                    variant={
                      subscription.lifecycleState === 'INACTIVE' || subscription.status?.toUpperCase() === 'INACTIVE'
                        ? 'danger'
                        : subscription.isExpired
                        ? 'danger'
                        : subscription.isInGracePeriod
                        ? 'warning'
                        : subscription.lifecycleState === 'PENDING'
                        ? 'info'
                        : 'success'
                    }
                  />
                </View>

                <View style={styles.countdownRow}>
                  <Text
                    style={[
                      styles.countdownDays,
                      (subscription.isExpired || subscription.lifecycleState === 'INACTIVE' || subscription.status?.toUpperCase() === 'INACTIVE') && { color: '#DC2626' },
                      subscription.isInGracePeriod && { color: '#D97706' },
                      subscription.hasQueuedRenewal && { color: '#059669' },
                    ]}
                  >
                    {subscription.isInGracePeriod
                      ? subscription.graceDaysRemaining
                      : (subscription.isExpired || subscription.lifecycleState === 'INACTIVE' || subscription.status?.toUpperCase() === 'INACTIVE')
                      ? 0
                      : subscription.totalDaysRemaining ?? subscription.daysRemaining}
                  </Text>
                  <View style={{ marginLeft: 8, flex: 1 }}>
                    <Text style={styles.countdownText}>
                      {subscription.lifecycleState === 'INACTIVE' || subscription.status?.toUpperCase() === 'INACTIVE'
                        ? 'Subscription is Inactive'
                        : subscription.isInGracePeriod
                        ? 'Grace Period Days Remaining'
                        : subscription.isExpired
                        ? 'Subscription Expired'
                        : subscription.hasQueuedRenewal
                        ? 'Total Days Paid & Covered'
                        : 'Days Remaining in Billing Cycle'}
                    </Text>
                    <Text style={styles.countdownExpiry}>
                      {subscription.isExpired
                        ? `Expired on: ${new Date(subscription.endDate).toLocaleDateString()}`
                        : subscription.hasQueuedRenewal
                        ? `Current cycle: ${subscription.currentCycleDaysRemaining ?? subscription.daysRemaining}d • Covered until: ${new Date(subscription.effectiveCoverageEndDate || subscription.endDate).toLocaleDateString()}`
                        : `Renews / Expire Date: ${new Date(subscription.endDate).toLocaleDateString()}`}
                    </Text>
                  </View>
                </View>

                {subscription.hasQueuedRenewal && (
                  <View style={styles.renewalQueuedCard}>
                    <Sparkles size={14} color="#059669" />
                    <Text style={styles.renewalQueuedText}>
                      Next 30-day renewal cycle is confirmed & queued. Takes effect seamlessly on {new Date(subscription.endDate).toLocaleDateString()} with zero disruption.
                    </Text>
                  </View>
                )}

                {/* Progress Bar */}
                <View style={styles.progressBarBg}>
                  <View
                    style={[
                      styles.progressBarFill,
                      subscription.isExpired && { backgroundColor: '#EF4444', width: '100%' },
                      subscription.isInGracePeriod && {
                        backgroundColor: '#F59E0B',
                        width: `${Math.max(15, ((subscription.graceDaysRemaining ?? 0) / 3) * 100)}%`,
                      },
                      !subscription.isExpired &&
                        !subscription.isInGracePeriod && {
                          backgroundColor: subscription.hasQueuedRenewal ? '#10B981' : '#DE8626',
                          width: subscription.hasQueuedRenewal
                            ? '100%'
                            : `${Math.min(100, Math.max(10, (subscription.daysRemaining / 30) * 100))}%`,
                        },
                    ]}
                  />
                </View>
              </View>
            )}

            {/* Prepaid Platform Fee Wallet Card */}
            <View style={{ marginBottom: Spacing.md }}>
              <WalletBalanceWidget restaurantId={currentRestId} variant="card" />
            </View>

            {/* Included Entitlement Features */}
            <View style={styles.featuresCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.featuresTitle}>Your Store Feature Entitlements</Text>
                  <Text style={styles.featuresSubtitle}>
                    Active operational capabilities for this outlet terminal
                  </Text>
                </View>
                <View style={styles.featuresActiveCountBadge}>
                  <Text style={styles.featuresActiveCountText}>
                    {getSubscriptionFeatureList(subscription).filter((f) => f.enabled).length} Enabled
                  </Text>
                </View>
              </View>
              <View style={styles.featureList}>
                {getSubscriptionFeatureList(subscription).map((feat) => (
                  <View key={`active-feat-${feat.key}`} style={styles.featureItem}>
                    <View style={{ width: 22, alignItems: 'center' }}>
                      {feat.enabled ? (
                        <CheckCircle2 size={16} color="#17845A" />
                      ) : (
                        <Lock size={14} color="#9CA3AF" />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.featureText, !feat.enabled && styles.featureTextDisabled]}>
                        {feat.label}
                      </Text>
                      <Text style={styles.featureSubtext} numberOfLines={1}>
                        {feat.description}
                      </Text>
                    </View>
                    {!feat.enabled && (
                      <View style={styles.upgradeRequiredPill}>
                        <Text style={styles.upgradeRequiredText}>UPGRADE</Text>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            </View>

            {/* Upgrade / Renewal Plans */}
            <Text style={styles.plansTitle}>Available Plans & Renewals</Text>
            {plans
              .filter((p) => p.isActive !== false)
              .map((plan) => {
              const finalPrice = plan.finalPrice ?? Math.max(0, plan.price - (plan.discountAmount || 0));
              const bonusCredit = plan.includedWalletCredit || 0;
              const isSubActive =
                !subscription?.isExpired &&
                subscription?.lifecycleState !== 'INACTIVE' &&
                subscription?.status?.toUpperCase() !== 'INACTIVE';
              const isCurrentPlan = subscription?.subscriptionConfigurationId === plan.id;
              const isTrialPlan = isOneTimeTrialPlan(plan);
              const trialAlreadyUsed = hasRestaurantClaimedPlan(plan, subscription, history);

              return (
                <View
                  key={`sub-plan-${plan.id}`}
                  style={[
                    styles.planCard,
                    isCurrentPlan && isSubActive && { borderColor: '#10B981', borderWidth: 1.5, backgroundColor: '#F0FDF4' },
                    isCurrentPlan && !isSubActive && { borderColor: '#FCA5A5', borderWidth: 1.5, backgroundColor: '#FEF2F2' },
                  ]}
                >
                  <View style={styles.planCardHeader}>
                    <View style={{ flex: 1 }}>
                      {isCurrentPlan && isSubActive && (
                        <View style={styles.currentActiveBadge}>
                          <CheckCircle2 size={12} color="#15803D" />
                          <Text style={styles.currentActiveBadgeText}>CURRENT ACTIVE PLAN</Text>
                        </View>
                      )}
                      {isCurrentPlan && !isSubActive && (
                        <View style={[styles.currentActiveBadge, { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' }]}>
                          <AlertCircle size={12} color="#DC2626" />
                          <Text style={[styles.currentActiveBadgeText, { color: '#B91C1C' }]}>
                            {subscription?.lifecycleState === 'INACTIVE' || subscription?.status?.toUpperCase() === 'INACTIVE'
                              ? 'PREVIOUS PLAN (INACTIVE)'
                              : 'PREVIOUS PLAN (EXPIRED)'}
                          </Text>
                        </View>
                      )}
                      <Text style={styles.planName}>{plan.subscriptionName || plan.planName}</Text>
                      <Text style={styles.planDesc}>{plan.description || 'Full store feature entitlement tier'}</Text>
                      
                      {/* Platform Fee & PG Benefit Badge */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                        <View style={{ backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#FDE68A' }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#92400E' }}>
                            {plan.baseCommissionPercentage !== undefined && plan.baseCommissionPercentage > 0
                              ? `${plan.baseCommissionPercentage}% QR Platform Fee`
                              : '0% Platform Fee'}
                            {plan.minCommissionFloorPerOrder && plan.minCommissionFloorPerOrder > 0
                              ? ` (Min ₹${plan.minCommissionFloorPerOrder})`
                              : ''}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: '#A7F3D0' }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#065F46' }}>
                            🛡️ Menza Absorbs PG Fee
                          </Text>
                        </View>
                      </View>

                      {bonusCredit > 0 && (
                        <View style={styles.bonusWalletBadge}>
                          <Gift size={12} color="#17845A" />
                          <Text style={styles.bonusWalletText}>
                            Includes ₹{bonusCredit.toLocaleString('en-IN')} Free Wallet Credit
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.planPrice}>₹{finalPrice.toLocaleString()}</Text>
                  </View>

                  {/* Consolidate Plan Feature Entitlement Highlights */}
                  <View style={styles.planFeaturesContainer}>
                    <Text style={styles.planFeaturesHeader}>PLAN ENTITLEMENT HIGHLIGHTS</Text>
                    <View style={styles.planFeaturesGrid}>
                      {getPlanFeatureList(plan).map((feat) => (
                        <View
                          key={`plan-${plan.id}-feat-${feat.key}`}
                          style={[
                            styles.planFeaturePill,
                            !feat.enabled && styles.planFeaturePillDisabled,
                          ]}
                        >
                          {feat.enabled ? (
                            <CheckCircle2 size={11} color="#15803D" />
                          ) : (
                            <Lock size={10} color="#9CA3AF" />
                          )}
                          <Text
                            style={[
                              styles.planFeatureText,
                              !feat.enabled && styles.planFeatureTextDisabled,
                            ]}
                          >
                            {feat.shortLabel}
                          </Text>
                          {feat.enabled && feat.commissionBadge ? (
                            <Text style={styles.planFeatureBadgeText}>{feat.commissionBadge}</Text>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.88}
                    style={[styles.renewBtn, trialAlreadyUsed && { opacity: 0.55 }]}
                    onPress={() => handleRenew(plan)}
                    disabled={payingPlanId === plan.id || trialAlreadyUsed}
                  >
                    <LinearGradient
                      colors={
                        trialAlreadyUsed
                          ? ['#9CA3AF', '#6B7280']
                          : isCurrentPlan && isSubActive
                          ? ['#059669', '#10B981']
                          : ['#F59E0B', '#E58B24', '#DE8626', '#CB741B']
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.renewGradient}
                    >
                      {payingPlanId === plan.id ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : trialAlreadyUsed ? (
                        <>
                          <Lock size={15} color="#FFFFFF" />
                          <Text style={styles.renewBtnText}>
                            {isTrialPlan ? 'Trial Already Used (One-Time Only)' : 'Already Claimed'}
                          </Text>
                        </>
                      ) : isCurrentPlan && isSubActive ? (
                        <>
                          <CheckCircle2 size={16} color="#FFFFFF" />
                          <Text style={styles.renewBtnText}>
                            {subscription?.hasQueuedRenewal
                              ? `Plan Extended (${subscription.totalDaysRemaining}d) • Stack +30d (₹${finalPrice.toLocaleString()})`
                              : `Renew Current Plan (₹${finalPrice.toLocaleString()})`}
                          </Text>
                        </>
                      ) : isCurrentPlan && !isSubActive ? (
                        <>
                          <Sparkles size={16} color="#FFFFFF" />
                          <Text style={styles.renewBtnText}>
                            Reactivate {plan.subscriptionName || plan.planName} (₹{finalPrice.toLocaleString()})
                          </Text>
                        </>
                      ) : (
                        <>
                          <Sparkles size={16} color="#FFFFFF" />
                          <Text style={styles.renewBtnText}>
                            {isSubActive ? `Upgrade to ${plan.subscriptionName || plan.planName}` : `Activate ${plan.subscriptionName || plan.planName}`} (₹{finalPrice.toLocaleString()})
                          </Text>
                        </>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              );
            })}

            {/* Subscription & Lifecycle History */}
            <View style={styles.historyCard}>
              <View style={styles.historyHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <History size={18} color="#DE8626" />
                  <Text style={styles.historyTitle}>Subscription & Billing History</Text>
                </View>
                {history.length > 0 && (
                  <View style={styles.historyCountBadge}>
                    <Text style={styles.historyCountText}>{history.length} {history.length === 1 ? 'event' : 'events'}</Text>
                  </View>
                )}
              </View>

              {isHistoryLoading ? (
                <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color="#F59E0B" />
                  <Text style={{ fontSize: 12, color: '#8C7E72', marginTop: 6 }}>Loading history...</Text>
                </View>
              ) : history.length === 0 ? (
                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, color: '#8C7E72' }}>No subscription history recorded yet.</Text>
                </View>
              ) : (
                <View style={styles.timelineContainer}>
                  {history.map((item, index) => {
                    const isLast = index === history.length - 1;
                    const getEventBadge = (type: string) => {
                      switch (type?.toUpperCase()) {
                        case 'ACTIVATED':
                          return { bg: '#DCFCE7', text: '#15803D', label: 'Activated' };
                        case 'PURCHASED':
                          return { bg: '#EFF6FF', text: '#1D4ED8', label: 'Purchased' };
                        case 'RENEWED':
                          return { bg: '#F3E8FF', text: '#7E22CE', label: 'Renewed' };
                        case 'UPGRADED':
                          return { bg: '#FEF3C7', text: '#B45309', label: 'Upgraded' };
                        case 'GRACE_PERIOD_STARTED':
                          return { bg: '#FFEDD5', text: '#C2410C', label: 'Grace Period' };
                        case 'EXPIRED':
                          return { bg: '#FEE2E2', text: '#B91C1C', label: 'Expired' };
                        case 'CANCELLED':
                          return { bg: '#F3F4F6', text: '#4B5563', label: 'Cancelled' };
                        default:
                          return { bg: '#F3F4F6', text: '#374151', label: type || 'Status Update' };
                      }
                    };
                    const badge = getEventBadge(item.eventType);

                    return (
                      <View key={`hist-${item.id}-${index}`} style={styles.timelineItem}>
                        <View style={styles.timelineLeftColumn}>
                          <View
                            style={[
                              styles.timelineDot,
                              { backgroundColor: badge.text },
                            ]}
                          />
                          {!isLast && <View style={styles.timelineLine} />}
                        </View>

                        <View style={styles.timelineContent}>
                          <View style={styles.timelineRowTop}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                              <Text style={styles.timelinePlanName}>
                                {item.subscriptionName || item.subscriptionCode || 'Subscription Plan'}
                              </Text>
                              <View style={[styles.eventBadge, { backgroundColor: badge.bg }]}>
                                <Text style={[styles.eventBadgeText, { color: badge.text }]}>
                                  {badge.label}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.timelineDate}>
                              {item.createdDateUtc ? new Date(item.createdDateUtc).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              }) : ''}
                            </Text>
                          </View>

                          {/* Remarks / Details */}
                          {item.remarks && (
                            <Text style={styles.timelineRemarks}>{item.remarks}</Text>
                          )}

                          {/* Upgrade & Proration Details */}
                          {item.proratedRefundAmount !== undefined && item.proratedRefundAmount !== null && item.proratedRefundAmount > 0 && (
                            <View style={styles.prorationCard}>
                              <Sparkles size={12} color="#059669" />
                              <Text style={styles.prorationText}>
                                Prorated Wallet Credit: ₹{item.proratedRefundAmount.toLocaleString('en-IN')}
                              </Text>
                            </View>
                          )}

                          {/* Metadata Chips: Amount, Period, Source */}
                          <View style={styles.timelineChipsRow}>
                            {item.amountPaid > 0 && (
                              <View style={styles.timelineChip}>
                                <CreditCard size={11} color="#6B7280" />
                                <Text style={styles.timelineChipText}>₹{item.amountPaid.toLocaleString('en-IN')}</Text>
                              </View>
                            )}
                            {item.startDate && item.endDate && (
                              <View style={styles.timelineChip}>
                                <Text style={styles.timelineChipText}>
                                  {new Date(item.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} - {new Date(item.endDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                </Text>
                              </View>
                            )}
                            {item.actionSource && (
                              <View style={styles.timelineChip}>
                                <Text style={styles.timelineChipText}>{item.actionSource}</Text>
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>
        )}

        {/* PAYMENT PROCESSING OVERLAY */}
        {processingOrder && (
          <PaymentProcessingScreen
            visible={!!processingOrder}
            orderId={processingOrder.orderId}
            planName={processingOrder.planName}
            amount={processingOrder.amount}
            restaurantId={processingOrder.restaurantId}
            subscriptionConfigurationId={processingOrder.subscriptionConfigurationId}
            paymentLink={processingOrder.paymentLink}
            gateway={processingOrder.gateway}
            keyId={processingOrder.keyId}
            onSuccess={() => {
              setProcessingOrder(null);
              apiCacheManager.invalidate('/Subscription');
              WalletEvents.emit();
              SubscriptionEvents.emitUpdated();
              loadSubscriptionData();
            }}
            onClose={() => {
              setProcessingOrder(null);
              WalletEvents.emit();
              SubscriptionEvents.emitUpdated();
              loadSubscriptionData();
            }}
          />
        )}

        {/* SUBSCRIPTION RENEWAL / UPGRADE CONFIRMATION BREAKDOWN MODAL */}
        {selectedPlanForRenewal && (
          <SubscriptionRenewalModal
            visible={!!selectedPlanForRenewal}
            onClose={() => setSelectedPlanForRenewal(null)}
            plan={selectedPlanForRenewal.plan}
            currentSubscription={subscription}
            calculation={selectedPlanForRenewal.calculation}
            onConfirmPay={async (planToPay) => {
              setSelectedPlanForRenewal(null);
              await executeRenew(planToPay);
            }}
          />
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF7F2',
  },
  container: {
    flex: 1,
    backgroundColor: '#FAF7F2',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 8,
    borderBottomWidth: 1.2,
    borderBottomColor: '#E7E1DA',
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerLogo: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  headerOutletTitle: {
    color: '#1F2937',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  headerOutletSubtitle: {
    color: '#78716C',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  closeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E1DA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  activePlanCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Spacing.borderRadius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: '#E7E1DA',
    shadowColor: '#3C2F00',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  activePlanHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  activePlanLabel: {
    color: '#D96B14',
    fontSize: 10,
    fontWeight: Typography.fontWeight.bold,
    letterSpacing: 1,
  },
  activePlanTitle: {
    color: '#1F2937',
    fontSize: 26,
    fontWeight: Typography.fontWeight.bold,
    marginTop: 2,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  countdownDays: {
    color: '#DE8626',
    fontSize: 36,
    fontWeight: Typography.fontWeight.bold,
  },
  countdownText: {
    color: '#1F2937',
    fontSize: Typography.fontSize.body2,
    fontWeight: Typography.fontWeight.bold,
  },
  countdownExpiry: {
    color: '#5C4E3D',
    fontSize: Typography.fontSize.xs,
  },
  progressBarBg: {
    height: 6,
    backgroundColor: '#EDE8E1',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#DE8626',
    borderRadius: 3,
  },
  featuresCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Spacing.borderRadius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E7E1DA',
    shadowColor: '#3C2F00',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    elevation: 1,
  },
  featuresTitle: {
    color: '#1F2937',
    fontSize: Typography.fontSize.h3,
    fontWeight: Typography.fontWeight.bold,
    marginBottom: Spacing.sm,
  },
  featureList: {
    gap: 8,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  featureText: {
    color: '#5C4E3D',
    fontSize: Typography.fontSize.body2,
  },
  plansTitle: {
    color: '#1F2937',
    fontSize: Typography.fontSize.h2,
    fontWeight: Typography.fontWeight.bold,
    marginTop: Spacing.xs,
  },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Spacing.borderRadius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E7E1DA',
    shadowColor: '#3C2F00',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    elevation: 1,
  },
  planCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  planName: {
    color: '#1F2937',
    fontSize: Typography.fontSize.h3,
    fontWeight: Typography.fontWeight.bold,
  },
  planDesc: {
    color: '#5C4E3D',
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  planPrice: {
    color: '#DE8626',
    fontSize: 24,
    fontWeight: Typography.fontWeight.bold,
  },
  renewBtn: {
    borderRadius: Spacing.borderRadius.md,
    overflow: 'hidden',
    shadowColor: '#D96B14',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  renewGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    gap: 8,
  },
  renewBtnText: {
    color: '#FFFFFF',
    fontSize: Typography.fontSize.body2,
    fontWeight: Typography.fontWeight.bold,
  },
  bonusWalletBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E4F5EC',
    borderColor: 'rgba(23, 132, 90, 0.3)',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 5,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  bonusWalletText: {
    color: '#17845A',
    fontSize: 11,
    fontWeight: Typography.fontWeight.bold,
  },
  currentActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  currentActiveBadgeText: {
    color: '#15803D',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  renewalQueuedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 8,
    marginTop: 10,
  },
  renewalQueuedText: {
    flex: 1,
    color: '#065F46',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: Spacing.borderRadius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: '#E7E1DA',
    marginTop: Spacing.lg,
    marginBottom: Spacing.xl,
    shadowColor: '#3C2F00',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    elevation: 1,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#F3EFEA',
    marginBottom: Spacing.sm,
  },
  historyTitle: {
    fontSize: Typography.fontSize.body1,
    fontWeight: Typography.fontWeight.bold,
    color: '#1F2937',
  },
  historyCountBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  historyCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  timelineContainer: {
    paddingTop: Spacing.xs,
  },
  timelineItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: Spacing.sm,
  },
  timelineLeftColumn: {
    width: 20,
    alignItems: 'center',
    marginRight: 10,
    paddingTop: 4,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    zIndex: 2,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: '#E5E7EB',
    marginTop: 4,
    minHeight: 40,
  },
  timelineContent: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  timelineRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  timelinePlanName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2937',
  },
  eventBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  eventBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  timelineDate: {
    fontSize: 11,
    color: '#6B7280',
  },
  timelineRemarks: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 16,
    marginTop: 2,
    marginBottom: 4,
  },
  prorationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 5,
    marginVertical: 4,
  },
  prorationText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#065F46',
  },
  timelineChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  timelineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 4,
  },
  timelineChipText: {
    fontSize: 10,
    color: '#6B7280',
    fontWeight: '500',
  },
  featuresSubtitle: {
    color: '#78716C',
    fontSize: 11,
    marginTop: 1,
  },
  featuresActiveCountBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  featuresActiveCountText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '800',
  },
  featureSubtext: {
    color: '#A89F91',
    fontSize: 10,
    marginTop: 1,
  },
  featureTextDisabled: {
    color: '#9CA3AF',
  },
  upgradeRequiredPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  upgradeRequiredText: {
    color: '#D97706',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  planFeaturesContainer: {
    marginTop: 6,
    marginBottom: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F0EAE1',
  },
  planFeaturesHeader: {
    fontSize: 10,
    fontWeight: '800',
    color: '#8C7A6B',
    letterSpacing: 0.5,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  planFeaturesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  planFeaturePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  planFeaturePillDisabled: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
  },
  planFeatureText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#15803D',
  },
  planFeatureTextDisabled: {
    color: '#9CA3AF',
    fontWeight: '500',
  },
  planFeatureBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#D97706',
    marginLeft: 2,
  },
});


