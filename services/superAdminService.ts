import { SuperAdminRemoteDataSource } from '@shared/data/datasources/SuperAdminRemoteDataSource';
import type { OnboardRestaurantRequest } from '@shared/domain/models/OnboardRestaurantRequest';
import type { RestaurantDetail } from '@/types/auth';

const superAdminDataSource = new SuperAdminRemoteDataSource();

export interface PaginatedRestaurantsResponse {
  items: RestaurantDetail[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
}

export interface OnboardRestaurantPayload extends Omit<OnboardRestaurantRequest, 'contactNumber' | 'ownerName' | 'ownerMobile'> {
  ownerName?: string;
  ownerMobile?: string;
  contactNumber?: string;
}

/**
 * Facade delegating SuperAdmin store listing, onboarding (with GPS & delivery settings),
 * and store activation to the shared SuperAdminRemoteDataSource.
 */
export class SuperAdminService {
  static async getAllRestaurants(
    resName?: string,
    city?: string,
    state?: string,
    resId?: number,
    pageNumber: number = 1,
    pageSize: number = 20
  ): Promise<PaginatedRestaurantsResponse> {
    try {
      const res = await superAdminDataSource.getAllRestaurants(resName, city, state, resId, pageNumber, pageSize);
      return res as unknown as PaginatedRestaurantsResponse;
    } catch (err) {
      console.warn('[SuperAdminService] Failed to load restaurants:', err);
      return { items: [], totalCount: 0, pageNumber, pageSize };
    }
  }

  static async getRestaurants(
    search?: string,
    pageNumber: number = 1,
    pageSize: number = 20
  ): Promise<PaginatedRestaurantsResponse> {
    return this.getAllRestaurants(search, undefined, undefined, undefined, pageNumber, pageSize);
  }

  static async onboardRestaurant(
    request: OnboardRestaurantPayload
  ): Promise<{ restaurantId: number; success: boolean }> {
    return superAdminDataSource.onboardRestaurant({
      ...request,
      contactNumber: request.contactNumber || request.ownerMobile || '',
      ownerName: request.ownerName || '',
      ownerMobile: request.ownerMobile || '',
    });
  }

  static async toggleRestaurantStatus(restaurantId: number, isActive: boolean): Promise<boolean> {
    return superAdminDataSource.toggleRestaurantStatus(restaurantId, isActive);
  }

  static async toggleRestaurantActive(restaurantId: number, isActive: boolean): Promise<boolean> {
    return this.toggleRestaurantStatus(restaurantId, isActive);
  }
}
