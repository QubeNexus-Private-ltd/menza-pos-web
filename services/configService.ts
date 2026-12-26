import { RestaurantConfigRemoteDataSource } from '@shared/data/datasources/RestaurantConfigRemoteDataSource';
import { RestaurantBankRemoteDataSource } from '@shared/data/datasources/RestaurantBankRemoteDataSource';
import type {
  RestaurantConfig as SharedRestaurantConfig,
  StoreOperatingStatus as SharedStoreOperatingStatus,
  RestaurantDeliverySettings,
} from '@shared/domain/models/RestaurantConfig';
import type { RestaurantConfig, StoreOperatingStatus, RestaurantBankDetails } from '@/types/restaurant';

const configDataSource = new RestaurantConfigRemoteDataSource();
const bankDataSource = new RestaurantBankRemoteDataSource();

/**
 * Facade delegating configuration, operating hours, delivery settings, and bank operations
 * to the shared data sources so Web shares one API client, cache manager, and payload schema with Mobile.
 */
export class ConfigService {
  static async getRestaurantConfig(restaurantId: number): Promise<RestaurantConfig | null> {
    try {
      const cfg = await configDataSource.getConfig(restaurantId);
      return cfg as unknown as RestaurantConfig;
    } catch {
      return null;
    }
  }

  static async updateRestaurantConfig(id: number, config: Partial<RestaurantConfig>): Promise<boolean> {
    return configDataSource.updateConfig(id, config as unknown as Partial<SharedRestaurantConfig>);
  }

  static async getOperatingStatus(restaurantId: number): Promise<StoreOperatingStatus | null> {
    const status = await configDataSource.getOperatingStatus(restaurantId);
    return status as unknown as StoreOperatingStatus | null;
  }

  static async toggleOrdering(
    restaurantId: number,
    payload: { isOpen?: boolean; isAccepting?: boolean; temporaryClosureReason?: string; reason?: string; mode?: 'MANUAL' | 'SCHEDULE' }
  ): Promise<StoreOperatingStatus | null> {
    try {
      const isAccepting = payload.isAccepting ?? payload.isOpen;
      const res: SharedStoreOperatingStatus | null = await configDataSource.toggleOrdering(restaurantId, {
        isAccepting,
        reason: payload.reason ?? payload.temporaryClosureReason,
        mode: payload.mode ?? (typeof isAccepting === 'boolean' ? 'MANUAL' : undefined),
      });
      return res as unknown as StoreOperatingStatus | null;
    } catch (err) {
      console.warn('[ConfigService] Failed to toggle ordering:', err);
      return null;
    }
  }

  static async updateOperatingHours(
    restaurantId: number,
    payload: { openingTime?: string; closingTime?: string; orderingMode?: string; lastOrderBufferMinutes?: number }
  ): Promise<boolean> {
    try {
      await configDataSource.updateOperatingHours(restaurantId, {
        openingTime: payload.openingTime,
        closingTime: payload.closingTime,
        orderingMode: payload.orderingMode === 'MANUAL' ? 'MANUAL' : 'SCHEDULE',
        lastOrderBufferMinutes: payload.lastOrderBufferMinutes,
      });
      return true;
    } catch {
      return false;
    }
  }

  static async getRestaurantBank(restaurantId: number): Promise<RestaurantBankDetails | null> {
    try {
      const data = await bankDataSource.getBankAccount(restaurantId);
      return data as unknown as RestaurantBankDetails | null;
    } catch {
      return null;
    }
  }

  static async updateRestaurantBank(
    restaurantId: number,
    payload: Partial<RestaurantBankDetails>
  ): Promise<boolean> {
    try {
      await bankDataSource.registerBankAccount(restaurantId, payload as any);
      return true;
    } catch {
      return false;
    }
  }

  static async getDeliverySettings(restaurantId: number): Promise<RestaurantDeliverySettings | null> {
    return configDataSource.getDeliverySettings(restaurantId);
  }

  static async updateDeliverySettings(
    restaurantId: number,
    payload: Partial<RestaurantDeliverySettings>
  ): Promise<RestaurantDeliverySettings> {
    return configDataSource.updateDeliverySettings(restaurantId, payload);
  }
}
