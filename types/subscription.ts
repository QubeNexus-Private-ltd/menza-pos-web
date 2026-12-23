import { PlatformGstInfo } from './wallet';

export interface SubscriptionPlanEntitlementItem {
  id?: number;
  subscriptionConfigurationId?: number;
  orderConfigId: number;
  configKey: string;
  isAllowed: boolean;
  featureCommissionPercentage?: number;
  featureFlatFeePerOrder?: number;
}

export interface SubscriptionPlan {
  id: number;
  planId?: number;
  subscriptionCode?: string;
  subscriptionName?: string;
  planName: string;
  tier?: string;
  price: number;
  discountAmount?: number;
  finalPrice?: number;
  durationInDays?: number;
  durationDays?: number;
  billingCycle?: 'MONTHLY' | 'QUARTERLY' | 'HALFYEARLY' | 'ANNUALLY' | 'ANNUAL' | string;
  subscriptionType?: 'FREE_TRIAL' | 'TRIAL' | 'STANDARD' | 'STARTER' | 'PRO' | 'PREMIUM' | 'ENTERPRISE' | string;
  description: string;
  isTrial?: boolean;
  isOneTimePerRestaurant?: boolean;
  isAlreadyClaimed?: boolean;
  canSelect?: boolean;
  commissionType?: 'PERCENTAGE' | 'FLAT_PER_ORDER' | 'HYBRID' | 'FEATURE_DRIVEN' | string;
  baseCommissionPercentage?: number;
  baseFlatCommissionPerOrder?: number;
  minCommissionFloorPerOrder?: number;
  maxCommissionCapPerOrder?: number;
  includedWalletCredit?: number;
  allowTableOrdering?: boolean;
  allowCounterOrdering?: boolean;
  allowSelfPickup?: boolean;
  allowDelivery?: boolean;
  allowKds?: boolean;
  allowOnlinePayment?: boolean;
  allowSmsNotifications?: boolean;
  isActive: boolean;
  maxOutlets?: number;
  maxStaff?: number;
  entitlements?: SubscriptionPlanEntitlementItem[];
  applications?: Record<string, boolean>;
  features?: string[] | Record<string, boolean>;
  isMobilePosEnabled?: boolean;
  isPosWebEnabled?: boolean;
  isWaiterAppEnabled?: boolean;
  isKdsAppEnabled?: boolean;
  isPosOrderWebEnabled?: boolean;
  isPosTerminalEnabled?: boolean;
  isTableConfigurationEnabled?: boolean;
  isReservationEnabled?: boolean;
  isMenuOrderingEnabled?: boolean;
  isStaffPinLockEnabled?: boolean;
  isReportsEnabled?: boolean;
  isInventory?: boolean;
  isInventoryEnabled?: boolean;
}

export type SubscriptionLifecycleState =
  | 'ACTIVE'
  | 'GRACE_PERIOD'
  | 'EXPIRED'
  | 'PENDING'
  | 'UPGRADED'
  | 'SUSPENDED'
  | 'NONE';

export interface UserSubscriptionStatus {
  subscriptionId?: number;
  restaurantId?: number;
  planId?: number;
  subscriptionConfigurationId?: number;
  planName: string;
  startDate: string;
  endDate?: string;
  expiryDate?: string;
  isExpired: boolean;
  daysRemaining: number;
  isInGracePeriod?: boolean;
  graceDaysRemaining?: number;
  lifecycleState?: SubscriptionLifecycleState;
  status: string;
  amountPaid?: number;
  baseAmount?: number;
  taxAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  taxPercentage?: number;
  cgstPercentage?: number;
  sgstPercentage?: number;
  invoiceNumber?: string;
  paymentReferenceNo?: string;
  isAutoRenew?: boolean;
  effectiveCommissionPercentage?: number;
  effectiveFlatCommissionPerOrder?: number;
  effectiveMaxCommissionCap?: number;
  effectiveMinCommissionFloor?: number;
  entitlements?: SubscriptionPlanEntitlementItem[];
  hasQueuedRenewal?: boolean;
  effectiveCoverageEndDate?: string;
  totalDaysRemaining?: number;
  currentCycleDaysRemaining?: number;
  queuedRenewalDays?: number;
  restaurantName?: string;
  restaurantGstNumber?: string;
  platformGst?: PlatformGstInfo;
  allowTableOrdering?: boolean;
  allowCounterOrdering?: boolean;
  allowSelfPickup?: boolean;
  allowDelivery?: boolean;
  allowKds?: boolean;
  isKdsEnabled?: boolean;
  allowOnlinePayment?: boolean;
  allowSmsNotifications?: boolean;
  applications?: Record<string, boolean>;
  features?: Record<string, boolean>;
  isMobilePosEnabled?: boolean;
  isPosWebEnabled?: boolean;
  isWaiterAppEnabled?: boolean;
  isKdsAppEnabled?: boolean;
  isPosOrderWebEnabled?: boolean;
  isPosTerminalEnabled?: boolean;
  isTableConfigurationEnabled?: boolean;
  isReservationEnabled?: boolean;
  isMenuOrderingEnabled?: boolean;
  isStaffPinLockEnabled?: boolean;
  isReportsEnabled?: boolean;
  isInventory?: boolean;
  isInventoryEnabled?: boolean;
}

export interface RestaurantSubscriptionHistory {
  id: number;
  restaurantSubscriptionRelationshipId: number;
  restaurantId: number;
  subscriptionConfigurationId: number;
  subscriptionCode?: string;
  subscriptionName?: string;
  eventType: string;
  previousStatus?: string;
  newStatus: string;
  startDate: string;
  endDate: string;
  previousEndDate?: string;
  amountPaid: number;
  baseAmount?: number;
  taxAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  taxPercentage?: number;
  cgstPercentage?: number;
  sgstPercentage?: number;
  invoiceNumber?: string;
  paymentReferenceNo?: string;
  effectiveCommissionPercentage?: number;
  effectiveFlatCommissionPerOrder?: number;
  effectiveMaxCommissionCap?: number;
  supersededBySubscriptionId?: number;
  proratedRefundAmount?: number;
  walletTransactionRef?: string;
  actionSource?: string;
  actorUserId?: number;
  remarks?: string;
  restaurantName?: string;
  restaurantGstNumber?: string;
  platformGst?: PlatformGstInfo;
  createdDateUtc: string;
}

export interface SubscriptionPaymentRecord {
  id: number;
  restaurantSubscriptionId: number;
  transactionId: string;
  amount: number;
  baseAmount?: number;
  taxAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  taxPercentage?: number;
  cgstPercentage?: number;
  sgstPercentage?: number;
  invoiceNumber?: string;
  paymentMode: string;
  paymentStatus: string;
  paymentDate: string;
}
