import { apiClient } from '@/lib/api/client';
import {
  RestaurantBankAccountRequest,
  RestaurantBankAccountResponse,
  VerifyBankAccountRequest,
  VerifyBankAccountResponse,
} from '@/types/bank';

export class BankService {

  /**
   * Fetches registered bank account for a restaurant from RestaurantConfig with legacy fallback.
   */
  static async getBankAccount(restaurantId: number): Promise<RestaurantBankAccountResponse | null> {
    try {
      const response = await apiClient.get<RestaurantBankAccountResponse>(
        `/RestaurantConfig/${restaurantId}/bank-account`
      );
      return response.data;
    } catch (primaryErr: any) {
      if (primaryErr?.response?.status === 404) {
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
   * Registers bank account directly into RestaurantConfig table with Razorpay penny drop verification if enabled.
   */
  static async registerBankAccount(
    restaurantId: number,
    data: RestaurantBankAccountRequest
  ): Promise<{ message: string }> {
    const isRzp = data.isRazorpay ?? (process.env.NEXT_PUBLIC_IS_RAZORPAY === 'true');
    const gw = data.gateway ?? (isRzp ? 'Razorpay' : 'Cashfree');

    try {
      const response = await apiClient.post<{ message: string }>(
        `/RestaurantConfig/${restaurantId}/bank-account`,
        { ...data, isRazorpay: isRzp, gateway: gw },
        { headers: { 'X-Payment-Gateway': gw } }
      );
      return response.data;
    } catch (err: any) {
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
   * Verifies bank account via Penny Drop (Razorpay Fund Account Validation or Cashfree).
   */
  static async verifyBankAccount(data: VerifyBankAccountRequest): Promise<VerifyBankAccountResponse> {
    const isRzp = data.isRazorpay ?? (process.env.NEXT_PUBLIC_IS_RAZORPAY === 'true');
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

  private static resolveBankName(ifsc: string): string {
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
}
