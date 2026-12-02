import {
  RestaurantSubscriptionHistory,
  SubscriptionPlan,
} from '../../domain/models/Subscription';

export interface SubscriptionStatusLike {
  subscriptionConfigurationId?: number;
  planId?: number;
  status?: string;
}

export function isOneTimeTrialPlan(plan?: Partial<SubscriptionPlan> | null): boolean {
  if (!plan) return false;
  const subType = String((plan as any).subscriptionType || '').trim().toUpperCase();
  const subCode = String(plan.subscriptionCode || '').trim().toUpperCase();
  return Boolean(
    (plan as any).isTrial ||
      (plan as any).isOneTimePerRestaurant ||
      subType === 'TRIAL' ||
      subType === 'FREE_TRIAL' ||
      subCode === 'FREE_TRIAL'
  );
}

export function hasRestaurantClaimedPlan(
  plan: Partial<SubscriptionPlan> & { id: number; planId?: number },
  currentSub: SubscriptionStatusLike | null | undefined,
  history: RestaurantSubscriptionHistory[] = []
): boolean {
  if (!isOneTimeTrialPlan(plan)) return false;
  if ((plan as any).isAlreadyClaimed === true || (plan as any).canSelect === false) return true;

  const planId = plan.id || plan.planId || 0;

  if (
    currentSub &&
    (currentSub.subscriptionConfigurationId === planId || currentSub.planId === planId) &&
    String(currentSub.status || '').trim().toUpperCase() !== 'PENDING'
  ) {
    return true;
  }

  return (history || []).some((item) => {
    const status = String(item.newStatus || '').trim().toUpperCase();
    const evt = String(item.eventType || '').trim().toUpperCase();
    const sameId = item.subscriptionConfigurationId === planId;
    const sameCode =
      Boolean(plan.subscriptionCode) &&
      String(item.subscriptionCode || '').trim().toUpperCase() ===
        String(plan.subscriptionCode).trim().toUpperCase();

    return (
      (sameId || sameCode) &&
      status !== 'PENDING' &&
      status !== 'FAILED' &&
      evt !== 'FAILED'
    );
  });
}
