export interface OnboardRestaurantRequest {
  restaurantName: string;
  address?: string;
  city?: string;
  state?: string;
  contactNumber: string;
  email?: string;
  gstNumber?: string;
  fssaiNumber: string;
  fssaiExpiryDate: string;
  fssaiDocumentBlobName: string;
  fssaiDocumentFileName?: string;
  fssaiDocumentContentType?: string;
  imageUrl?: string;
  logoUrl?: string;
  ownerName: string;
  ownerMobile: string;
  latitude?: number;
  longitude?: number;
  dietaryType?: 'PURE_VEG' | 'NON_VEG' | 'BOTH' | string;
  cuisines?: string;
  isDeliveryEnabled?: boolean;
  deliveryRadiusKm?: number;
  deliveryFee?: number;
  freeDeliveryAbove?: number;
  minDeliveryOrderAmount?: number;
  avgPrepTimeMinutes?: number;
}
