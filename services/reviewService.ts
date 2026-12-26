import { apiClient } from '@/lib/api/client';

export interface OrderItemRatingDTO {
  itemId: number;
  itemName?: string;
  rating: number;
  comment?: string;
}

export interface OrderReviewDTO {
  id: number;
  orderId: number;
  restaurantId: number;
  orderTypeId: number;
  orderTypeLabel: string;
  customerName?: string;
  maskedMobile?: string;
  overallRating: number;
  foodQualityRating?: number;
  serviceOrPackagingRating?: number;
  deliverySpeedRating?: number;
  tags: string[];
  comment?: string;
  ownerReply?: string;
  ownerRepliedAtUtc?: string;
  isPublic: boolean;
  createdDateUtc: string;
  updatedDateUtc?: string;
  itemRatings: OrderItemRatingDTO[];
}

export interface OrderReviewSummaryDTO {
  averageRating: number;
  totalReviews: number;
  repliedCount: number;
  responseRatePercent: number;
  lowRatingCount: number;
  fiveStarCount: number;
  fourStarCount: number;
  threeStarCount: number;
  twoStarCount: number;
  oneStarCount: number;
}

export interface PagedOrderReviewsResponseDTO {
  summary: OrderReviewSummaryDTO;
  items: OrderReviewDTO[];
  totalCount: number;
  pageNumber: number;
  pageSize: number;
}

export interface ItemRatingSummaryDTO {
  itemId: number;
  itemName: string;
  averageRating: number;
  ratingCount: number;
  lastRatedAtUtc?: string;
  latestComment?: string;
}

export class ReviewService {
  static async getRestaurantReviews(
    restaurantId: number,
    params: {
      minRating?: number;
      maxRating?: number;
      orderTypeId?: number;
      unrepliedOnly?: boolean;
      search?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ): Promise<PagedOrderReviewsResponseDTO> {
    const res = await apiClient.get<PagedOrderReviewsResponseDTO>(
      `/reviews/restaurant/${restaurantId}`,
      { params }
    );
    return res.data;
  }

  static async getItemRatings(restaurantId: number): Promise<ItemRatingSummaryDTO[]> {
    const res = await apiClient.get<ItemRatingSummaryDTO[]>(
      `/reviews/restaurant/${restaurantId}/items`
    );
    return Array.isArray(res.data) ? res.data : [];
  }

  static async replyToReview(
    reviewId: number,
    restaurantId: number,
    reply: string
  ): Promise<OrderReviewDTO> {
    const res = await apiClient.post<OrderReviewDTO>(
      `/reviews/${reviewId}/reply`,
      { reply },
      { params: { restaurantId } }
    );
    return res.data;
  }
}
