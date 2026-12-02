export interface PosOrderEventPayload {
  restaurantId: number;
  type: 'ORDER_CREATED' | 'ORDER_SETTLED' | 'ORDER_STATUS_CHANGED' | 'OFFLINE_SYNCED';
  orderId?: number;
  amount?: number;
  isNewOrder?: boolean;
  isSettled?: boolean;
  isOffline?: boolean;
}

type OrderEventListener = (payload: PosOrderEventPayload) => void;

class OrderEventEmitter {
  private listeners: Set<OrderEventListener> = new Set();

  subscribe(listener: OrderEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(payload: PosOrderEventPayload): void {
    this.listeners.forEach((listener) => {
      try {
        listener(payload);
      } catch (err) {
        console.warn('Order event listener error:', err);
      }
    });
  }
}

export const OrderEvents = new OrderEventEmitter();
