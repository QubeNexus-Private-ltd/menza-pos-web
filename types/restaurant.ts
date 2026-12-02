export interface StoreOperatingStatus {
  restaurantId: number;
  restaurantName?: string;
  isOpen: boolean;
  isOrderingEnabled: boolean;
  orderingMode?: string;
  status?: string;
  statusMessage?: string;
  isKitchenAcceptingOrders?: boolean;
  isKitchenActive?: boolean;
  closingTime?: string;
  openingTime?: string;
  lastOrderTime?: string;
  lastOrderBufferMinutes?: number;
  temporaryClosureReason?: string | null;
  canPlaceOrder?: boolean;
  modifiedOnUtc?: string;
}

export interface RestaurantConfig {
  restaurantId: number;
  restaurantName: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  contactNumber?: string;
  email?: string;
  gstNumber?: string;
  fssaiNumber?: string;
  currencySymbol?: string;
  taxRate?: number;
  gstRate?: number;
  cgstPercentage?: number;
  sgstPercentage?: number;
  serviceChargeRate?: number;
  isGstEnabled?: boolean;
  isServiceChargeEnabled?: boolean;
  isSmsNotificationsEnabled?: boolean;
  isAutoKotPrintEnabled?: boolean;
  isAutoReceiptPrintEnabled?: boolean;
  bankerUpiId?: string;
  bankerAccountHolderName?: string;
  printUpiQrOnReceipts?: boolean;
  operatingStatus?: StoreOperatingStatus;
}

export interface RestaurantBankDetails {
  bankId?: number;
  restaurantId: number;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
  branchName?: string;
  isVerified?: boolean;
  upiId?: string;
}

export interface RestaurantDeliverySettings {
  restaurantId: number;
  restaurantName?: string;
  latitude?: number | null;
  longitude?: number | null;
  hasCoordinates?: boolean;
  isDeliveryEnabled: boolean;
  isSelfPickupEnabled?: boolean;
  isDineInEnabled?: boolean;
  isPaymentRequiredForDelivery?: boolean;
  allowCashOnDelivery?: boolean;
  deliveryRadiusKm: number;
  deliveryFee: number;
  freeDeliveryAbove?: number | null;
  minDeliveryOrderAmount: number;
  dietaryType: 'PURE_VEG' | 'NON_VEG' | 'BOTH' | string;
  cuisines?: string | null;
  avgPrepTimeMinutes: number;
  updatedDateUtc?: string | null;
}
