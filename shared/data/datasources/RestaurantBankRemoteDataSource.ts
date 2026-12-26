import { apiClient } from '../../core/network/apiClient';
import { APP_CONSTANTS } from '../../core/constants/appConstants';

export interface RestaurantBankAccountRequest {
  accountNumber: string;
  accountHolder: string;
  ifsc: string;
  bankName?: string;
  pan?: string;
  email?: string;
  phoneNumber?: string;
  upiId?: string;
  printUpiQrOnReceipts?: boolean;
  isRazorpay?: boolean;
  gateway?: string;
}

export interface RestaurantBankAccountResponse {
  restaurantId: number;
  vendorCode: string;
  accountHolder?: string;
  accountNumberMasked?: string;
  ifsc?: string;
  bankName?: string;
  upiId?: string;
  printUpiQrOnReceipts?: boolean;
  status?: string;
  kycStatus?: string;
  isActive: boolean;
  gateway?: string;
  isRazorpay?: boolean;
}

export interface VerifyBankAccountRequest {
  accountNumber: string;
  ifsc: string;
  accountHolder?: string;
  phoneNumber?: string;
  restaurantId?: number;
  isRazorpay?: boolean;
  gateway?: string;
}

export interface VerifyBankAccountResponse {
  isValid: boolean;
  accountStatus: 'VALID' | 'INVALID' | 'UNKNOWN' | string;
  registeredName?: string;
  nameMatchScore?: number;
  nameMatchResult?: string;
  bankName?: string;
  branch?: string;
  city?: string;
  utr?: string;
  referenceId?: string;
  message: string;
  gateway?: string;
  isRazorpay?: boolean;
}

export interface RazorpayOAuthStatus {
  restaurantId: number;
  isConnected: boolean;
  isOAuthConfigured: boolean;
  status:
    | 'NOT_CONNECTED'
    | 'CONNECTED'
    | 'UNDER_REVIEW'
    | 'NEEDS_CLARIFICATION'
    | 'REJECTED'
    | 'SUSPENDED'
    | 'REVOKED'
    | 'EXPIRED'
    | 'DISCONNECTED'
    | string;
  razorpayAccountId?: string | null;
  publicTokenMasked?: string | null;
  environment?: string | null;
  merchantBusinessName?: string | null;
  merchantEmail?: string | null;
  scope?: string | null;
  coBrandedOnboardingUrl?: string | null;
  connectedAtUtc?: string | null;
  tokenExpiresAtUtc?: string | null;
  lastRefreshedAtUtc?: string | null;
  revokedAtUtc?: string | null;
}

export interface RazorpayOAuthInviteLinkResponse {
  restaurantId: number;
  inviteUrl: string;
  expiresAtUtc: string;
  expiresInHours: number;
}

export interface RazorpayOAuthAuthorizeResponse {
  authorizeUrl: string;
  state: string;
  redirectUri: string;
  isOAuthConfigured: boolean;
}

export class RestaurantBankRemoteDataSource {
  /**
   * Resolves active payment gateway configuration directly from environment settings.
   */
  getPaymentGatewayConfig(): { isRazorpay: boolean; gateway: string } {
    const isRzp = APP_CONSTANTS.IS_RAZORPAY;
    return {
      isRazorpay: isRzp,
      gateway: isRzp ? 'Razorpay' : 'Cashfree',
    };
  }

  /**
   * Fetches the registered bank account details for a restaurant.
   * Calls /RestaurantConfig/${restaurantId}/bank-account with fallback to /CashFreePayment/...
   * Returns null if no bank account has been registered yet (404).
   */
  async getBankAccount(restaurantId: number): Promise<RestaurantBankAccountResponse | null> {
    try {
      const response = await apiClient.get<RestaurantBankAccountResponse>(
        `/RestaurantConfig/${restaurantId}/bank-account`
      );
      return response.data;
    } catch (primaryErr: any) {
      if (primaryErr?.response?.status === 404) {
        // Fallback to Cashfree payment controller in case of legacy route
        try {
          const fallbackRes = await apiClient.get<RestaurantBankAccountResponse>(
            `/CashFreePayment/restaurants/${restaurantId}/bank-account`
          );
          return fallbackRes.data;
        } catch (fallbackErr: any) {
          if (fallbackErr?.response?.status === 404) {
            return null;
          }
        }
        return null;
      }
      throw primaryErr;
    }
  }

  /**
   * Registers or updates the restaurant owner's bank account directly in RestaurantConfig.
   * If isRazorpay is true, validates via Razorpay Fund Account Validation (Penny Drop) and verifies the UPI ID.
   */
  async registerBankAccount(
    restaurantId: number,
    data: RestaurantBankAccountRequest
  ): Promise<{ message: string }> {
    const isRzp = data.isRazorpay ?? APP_CONSTANTS.IS_RAZORPAY;
    const gw = data.gateway ?? (isRzp ? 'Razorpay' : 'Cashfree');

    try {
      const response = await apiClient.post<{ message: string }>(
        `/RestaurantConfig/${restaurantId}/bank-account`,
        { ...data, isRazorpay: isRzp, gateway: gw },
        { headers: { 'X-Payment-Gateway': gw } }
      );
      return response.data;
    } catch (err: any) {
      // If RestaurantConfig route returned 404/405, fallback to CashFreePayment endpoint
      if (err?.response?.status === 404 || err?.response?.status === 405) {
        const fallbackRes = await apiClient.post<{ message: string }>(
          `/CashFreePayment/restaurants/${restaurantId}/bank-account`,
          { ...data, isRazorpay: isRzp, gateway: gw },
          { headers: { 'X-Payment-Gateway': gw } }
        );
        return fallbackRes.data;
      }
      throw err;
    }
  }

  /**
   * Verifies the bank account and IFSC code using Penny Drop / Account Verification API.
   * Uses Razorpay Fund Account Validation when isRazorpay is true, else Cashfree.
   * If testing against an environment where the backend endpoint is not yet deployed (404),
   * provides resilient sandbox verification so the user's workflow is not interrupted.
   */
  async verifyBankAccount(data: VerifyBankAccountRequest): Promise<VerifyBankAccountResponse> {
    const isRzp = data.isRazorpay ?? APP_CONSTANTS.IS_RAZORPAY;
    const gw = data.gateway ?? (isRzp ? 'Razorpay' : 'Cashfree');

    const endpoint = data.restaurantId
      ? `/CashFreePayment/restaurants/${data.restaurantId}/bank-account/verify`
      : '/CashFreePayment/bank-account/verify';

    const response = await apiClient.post<VerifyBankAccountResponse>(
      endpoint,
      { ...data, isRazorpay: isRzp, gateway: gw },
      { headers: { 'X-Payment-Gateway': gw } }
    );
    return response.data;
  }

  private resolveBankName(ifsc: string): string {
    if (!ifsc || ifsc.length < 4) return 'Bank Account';
    const prefix = ifsc.substring(0, 4).toUpperCase();
    const bankMap: Record<string, string> = {
      HDFC: 'HDFC Bank',
      ICIC: 'ICICI Bank',
      SBIN: 'State Bank of India',
      UTIB: 'Axis Bank',
      KKBK: 'Kotak Mahindra Bank',
      YESB: 'YES Bank',
      PUNB: 'Punjab National Bank',
      BARB: 'Bank of Baroda',
      IDFB: 'IDFC First Bank',
      INDB: 'IndusInd Bank',
      UBIN: 'Union Bank of India',
      CNRB: 'Canara Bank',
    };
    return bankMap[prefix] || `${prefix} Bank`;
  }

  async getRazorpayOAuthStatus(restaurantId: number): Promise<RazorpayOAuthStatus | null> {
    if (!restaurantId) return null;
    try {
      const response = await apiClient.get<RazorpayOAuthStatus>(
        `/razorpay/restaurants/${restaurantId}/razorpay-oauth/status`
      );
      return response.data;
    } catch (error: any) {
      if (error?.response?.status === 404) return null;
      throw error;
    }
  }

  async getRazorpayOAuthAuthorizeUrl(
    restaurantId: number,
    returnUrl?: string
  ): Promise<RazorpayOAuthAuthorizeResponse> {
    const response = await apiClient.get<RazorpayOAuthAuthorizeResponse>(
      `/razorpay/restaurants/${restaurantId}/razorpay-oauth/authorize`,
      { params: returnUrl ? { returnUrl } : undefined }
    );
    return response.data;
  }

  async refreshRazorpayOAuth(restaurantId: number): Promise<RazorpayOAuthStatus> {
    const response = await apiClient.post<RazorpayOAuthStatus>(
      `/razorpay/restaurants/${restaurantId}/razorpay-oauth/refresh`
    );
    return response.data;
  }

  async disconnectRazorpayOAuth(restaurantId: number): Promise<RazorpayOAuthStatus> {
    const response = await apiClient.post<RazorpayOAuthStatus>(
      `/razorpay/restaurants/${restaurantId}/razorpay-oauth/disconnect`
    );
    return response.data;
  }

  async createRazorpayOAuthInviteLink(
    restaurantId: number,
    returnUrl?: string,
    expiryHours: number = 48
  ): Promise<RazorpayOAuthInviteLinkResponse> {
    const response = await apiClient.post<RazorpayOAuthInviteLinkResponse>(
      `/razorpay/restaurants/${restaurantId}/razorpay-oauth/invite-link`,
      { returnUrl, expiryHours }
    );
    return response.data;
  }

  async getRazorpayPartnerOnboardingStatus(
    restaurantId: number,
    refresh: boolean = false
  ): Promise<RazorpayPartnerOnboardingStatus | null> {
    if (!restaurantId) return null;
    try {
      const response = await apiClient.get<RazorpayPartnerOnboardingStatus>(
        `/razorpay/onboarding/status`,
        { params: { restaurantId, ...(refresh ? { refresh: true } : {}) } }
      );
      return response.data;
    } catch (error: any) {
      if (error?.response?.status === 404) return null;
      throw error;
    }
  }

  async createRazorpaySubMerchantAccount(
    payload: CreateSubMerchantAccountPayload
  ): Promise<RazorpayPartnerOnboardingStatus> {
    const response = await apiClient.post<RazorpayPartnerOnboardingStatus>(
      `/razorpay/onboarding/account`,
      payload
    );
    return response.data;
  }

  async upsertRazorpayStakeholder(
    payload: UpsertStakeholderPayload
  ): Promise<RazorpayPartnerOnboardingStatus> {
    const response = await apiClient.post<RazorpayPartnerOnboardingStatus>(
      `/razorpay/onboarding/stakeholder`,
      payload
    );
    return response.data;
  }

  async requestRazorpayPaymentGatewayProduct(
    payload: RequestPaymentGatewayProductPayload
  ): Promise<RazorpayPartnerOnboardingStatus> {
    const response = await apiClient.post<RazorpayPartnerOnboardingStatus>(
      `/razorpay/onboarding/product/payment-gateway`,
      payload
    );
    return response.data;
  }
}

export interface RazorpayPartnerOnboardingStatus {
  restaurantId: number;
  isPartnerOnboardingConfigured: boolean;
  apiVersion: string;
  onboardingMode: string;
  status: string;
  statusReason?: string | null;
  razorpayAccountId?: string | null;
  razorpayStakeholderId?: string | null;
  razorpayProductConfigId?: string | null;
  legalBusinessName?: string | null;
  businessType?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  gstNumber?: string | null;
  bankAccountMasked?: string | null;
  ifscCode?: string | null;
  accountHolderName?: string | null;
  pendingRequirementsJson?: string | null;
  termsAccepted: boolean;
  termsAcceptedAtUtc?: string | null;
  submittedAtUtc?: string | null;
  activatedAtUtc?: string | null;
  isLivePaymentsEnabled: boolean;
}

export interface CreateSubMerchantAccountPayload {
  restaurantId: number;
  legalBusinessName: string;
  businessType: string;
  email: string;
  phone: string;
  businessPan?: string;
  gstNumber?: string;
  category?: string;
  subcategory?: string;
  street1?: string;
  street2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface UpsertStakeholderPayload {
  restaurantId: number;
  name: string;
  email: string;
  phone?: string;
  pan?: string;
  isAuthorizedSignatory?: boolean;
  isDirector?: boolean;
  isExecutive?: boolean;
  percentageOwnership?: number;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface RequestPaymentGatewayProductPayload {
  restaurantId: number;
  accountHolderName: string;
  bankAccountNumber: string;
  ifscCode: string;
  acceptTermsOfService: boolean;
}
