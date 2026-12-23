import appConfig from '../../../app.json';

const DEFAULT_API_BASE_URL =
  'https://menzaapiprod.azurewebsites.net/api';
const DEFAULT_CUSTOMER_ORDERING_BASE_URL =
  'https://menzaorder.co.in';

export const APP_CONSTANTS = {
  APP_NAME:
    process.env.NEXT_PUBLIC_APP_NAME ||
    process.env.EXPO_PUBLIC_APP_NAME ||
    process.env.APP_NAME ||
    'Menza',
  APP_TAGLINE: 'Smart Multi-Tenant Restaurant Suite',
  APP_VERSION: appConfig.expo.version || '1.0.0',
  APP_BUILD_NUMBER: appConfig.expo.android?.versionCode ?? 1,
  APP_TYPE: 'POS_ADMIN',
  DEFAULT_STORE_URL:
    'https://play.google.com/store/apps/details?id=com.qubenexus.menzapos',
  // Live Azure Web API Endpoint (Configurable via .env, Vercel & EAS)
  API_BASE_URL:
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    process.env.API_BASE_URL ||
    DEFAULT_API_BASE_URL,
  // Configurable Customer QR Ordering Web App URL
  CUSTOMER_ORDERING_BASE_URL:
    process.env.NEXT_PUBLIC_CUSTOMER_ORDERING_BASE_URL ||
    process.env.EXPO_PUBLIC_CUSTOMER_ORDERING_BASE_URL ||
    process.env.CUSTOMER_ORDERING_BASE_URL ||
    DEFAULT_CUSTOMER_ORDERING_BASE_URL,
  // Cashfree Environment (SANDBOX or PRODUCTION)
  CASHFREE_ENV:
    process.env.NEXT_PUBLIC_CASHFREE_ENV ||
    process.env.EXPO_PUBLIC_CASHFREE_ENV ||
    process.env.CASHFRaEE_ENV ||
    'SANDBOX',
  // Active Payment Gateway Configuration (RAZORPAY or CASHFREE)
  PAYMENT_GATEWAY:
    process.env.EXPO_PUBLIC_PAYMENT_GATEWAY ||
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY ||
    process.env.PAYMENT_GATEWAY ||
    'RAZORPAY',
  IS_RAZORPAY:
    (
      process.env.EXPO_PUBLIC_IS_RAZORPAY ||
      process.env.NEXT_PUBLIC_IS_RAZORPAY ||
      process.env.IS_RAZORPAY ||
      'true'
    ).toLowerCase() === 'true' ||
    (
      process.env.EXPO_PUBLIC_PAYMENT_GATEWAY ||
      process.env.NEXT_PUBLIC_PAYMENT_GATEWAY ||
      process.env.PAYMENT_GATEWAY ||
      'RAZORPAY'
    ).toUpperCase() === 'RAZORPAY',
  ROLES: {
    SUPER_ADMIN: 'SuperAdmin',
    OWNER: 'Owner',
    MANAGER: 'Manager',
    CASHIER: 'Cashier',
    WAITER: 'Waiter',
    CHEF: 'Chef',
  },

  BILLING_MODES: {
    PRE_PAID: 'PRE_PAID',
    POST_PAID: 'POST_PAID',
    PAY_LATER: 'PAY_LATER',
    PAY_AND_SETTLE: 'PAY_AND_SETTLE',
  },

  POS_CHECKOUT_MODES: {
    KOT_PAY_LATER: 'KOT_PAY_LATER',
    PAY_AND_SETTLE: 'PAY_AND_SETTLE',
  },

  SPLASH_SLIDES: [
    {
      id: '1',
      badge: 'SMART RESTAURANT SUITE',
      title: 'Seamless Floor &\nTable Management',
      description: 'Streamline dining operations, track table states in real-time, and provide fast, automated table service.',
      iconName: 'layout-grid',
      gradient: ['#6366F1', '#4F46E5'],
    },
    {
      id: '2',
      badge: 'LIVE KDS & POS',
      title: 'Kitchen & Counter\nInstant Sync',
      description: 'Connect waiters, cashiers, and kitchen display systems (KDS) effortlessly with automated KOT ticketing.',
      iconName: 'utensils-crossed',
      gradient: ['#10B981', '#059669'],
    },
    {
      id: '3',
      badge: 'MULTI-STORE CONTROLLER',
      title: 'Powerful Multi-Store\nAnalytics & Roles',
      description: 'Switch between restaurant locations, monitor revenue growth, and manage staff roles with enterprise precision.',
      iconName: 'trending-up',
      gradient: ['#F59E0B', '#D97706'],
    },
  ]
};

export const PLATFORM_BILLING_INFO = {
  legalName: 'Qubenexus Technologies Private Limited',
  shortLegalName: 'Qubenexus Technologies Pvt. Ltd.',
  tradeName: 'Menza',
  gstin: '23AABCQ2654A1Z1',
  stateCode: '23',
  stateName: 'Madhya Pradesh',
  address: 'Plot No 31 Sage Sun City Phase-2, Katara Extension, Bhopal, Madhya Pradesh',
  foodSacCode: '996331',
  deliverySacCode: '996812',
  platformFeeSacCode: '998599',
  ecoFoodCgstRate: 2.5,
  ecoFoodSgstRate: 2.5,
} as const;

/**
 * Returns true ONLY when an order is explicitly billed under ECO Section 9(5)
 * by Qubenexus Technologies Private Limited. Under Direct B2B SaaS, restaurants
 * collect GST directly across Dine-In, Self-Pickup, and Home Delivery when they
 * have a registered GSTNumber.
 */
export function isPlatformBilledOrderType(params: {
  orderType?: string;
  orderTypeId?: number;
  isDeliveryOrder?: boolean;
  isHomeDelivery?: boolean;
  isEcoSection95?: boolean;
  billedByPlatform?: boolean;
}): boolean {
  return Boolean(params.billedByPlatform || params.isEcoSection95);
}

/**
 * Returns true when UPI QR code must be suppressed on printed receipts
 * (Home Delivery, Self Pickup, and legacy ECO Section 9(5) orders).
 */
export function isUpiQrSuppressedOrderType(params: {
  orderType?: string;
  orderTypeId?: number;
  isDeliveryOrder?: boolean;
  isHomeDelivery?: boolean;
  isEcoSection95?: boolean;
  billedByPlatform?: boolean;
}): boolean {
  if (
    isPlatformBilledOrderType(params) ||
    params.isDeliveryOrder ||
    params.isHomeDelivery
  ) {
    return true;
  }
  const typeId = Number(params.orderTypeId || 0);
  if (typeId === 2 || typeId === 3) {
    return true;
  }
  const norm = String(params.orderType || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  if (!norm) return false;
  return (
    norm.includes('delivery') ||
    norm.includes('selfpickup') ||
    norm.includes('pickup') ||
    norm.includes('takeaway')
  );
}

