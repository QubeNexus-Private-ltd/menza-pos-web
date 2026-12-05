import {
  RestaurantSubscriptionHistory,
  SubscriptionPlan,
  UserSubscriptionStatus,
} from '../../domain/models/Subscription';

export function isOneTimeTrialPlan(plan?: Partial<SubscriptionPlan> | null): boolean {
  if (!plan) return false;
  const subType = String(plan.subscriptionType || '').trim().toUpperCase();
  const subCode = String(plan.subscriptionCode || '').trim().toUpperCase();
  return Boolean(
    plan.isTrial ||
      plan.isOneTimePerRestaurant ||
      subType === 'TRIAL' ||
      subType === 'FREE_TRIAL' ||
      subCode === 'FREE_TRIAL'
  );
}

export function hasRestaurantClaimedPlan(
  plan: SubscriptionPlan,
  currentSub: UserSubscriptionStatus | null | undefined,
  history: RestaurantSubscriptionHistory[] = []
): boolean {
  if (!isOneTimeTrialPlan(plan)) return false;
  if (plan.isAlreadyClaimed === true || plan.canSelect === false) return true;

  const planId = plan.id;

  if (
    currentSub &&
    currentSub.subscriptionConfigurationId === planId &&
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
