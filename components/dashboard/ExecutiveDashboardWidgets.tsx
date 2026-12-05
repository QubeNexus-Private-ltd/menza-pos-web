'use client';

import React from 'react';
import {
  TrendingUp,
  Check,
  ArrowRight,
  ShoppingCart,
  Layers,
  CheckCircle2,
  ReceiptIndianRupee,
  Table,
  Crown,
  Zap,
  AlertCircle,
  AlertTriangle,
  Plus,
} from 'lucide-react';
import { UserSubscriptionStatus } from '@/types/subscription';

/* -------------------------------------------------------------------------- */
/* 1. SUBSCRIPTION & ALERTS STRIP (MATCHES SINGLE-LINE PAIRED MOCKUP BARS)    */
/* -------------------------------------------------------------------------- */

interface TopStatusAndPulseStripProps {
  hasActiveSub: boolean;
  subscription: UserSubscriptionStatus | null;
  isCashier: boolean;
  isZeroCommission: boolean;
  walletBalance: number | null;
  isInventoryAllowed: boolean;
  lowStockItems: string[];
  wasteTodayAmount: number;
  onExplorePlans: () => void;
  onViewSubscription: () => void;
  onOpenWalletRecharge: () => void;
  onOpenStock: () => void;
  onOpenWaste: () => void;
}

export const TopStatusAndPulseStrip: React.FC<TopStatusAndPulseStripProps> = ({
  hasActiveSub,
  subscription,
  isCashier,
  isZeroCommission,
  walletBalance,
  isInventoryAllowed,
  lowStockItems,
  wasteTodayAmount,
  onExplorePlans,
  onViewSubscription,
  onOpenWalletRecharge,
  onOpenStock,
  onOpenWaste,
}) => {
  const showWalletWarning =
    !isZeroCommission && walletBalance !== null && (walletBalance <= 0 || walletBalance < 200);
  const isExhausted = walletBalance !== null && walletBalance <= 0;

  const remainingDaysText = subscription?.hasQueuedRenewal
    ? `${subscription?.totalDaysRemaining ?? subscription?.daysRemaining} Days Left`
    : `${subscription?.daysRemaining ?? 30} Days Left`;

  return (
    <div className="space-y-3">
      {/* Low / Exhausted Wallet Alert Banner (Conditional Critical Gate) */}
      {showWalletWarning && (
        <div
          className={`rounded-2xl border px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isExhausted
              ? 'bg-[#FEF2F2] border-[#FECACA] dark:bg-red-950/35 dark:border-red-500/30'
              : 'bg-[#FFFBEB] border-[#FDE68A] dark:bg-amber-950/35 dark:border-amber-500/30'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                isExhausted ? 'bg-[#FEE2E2] dark:bg-red-500/20' : 'bg-[#FEF3C7] dark:bg-amber-500/20'
              }`}
            >
              <AlertTriangle
                className={`h-4 w-4 ${isExhausted ? 'text-[#DC2626]' : 'text-[#F59E0B]'}`}
              />
            </div>
            <div className="min-w-0">
              <p
                className={`text-xs font-bold ${
                  isExhausted
                    ? 'text-[#991B1B] dark:text-red-300'
                    : 'text-[#92400E] dark:text-amber-300'
                }`}
              >
                {isExhausted
                  ? `Prepaid Wallet Exhausted (₹${walletBalance!.toFixed(2)})`
                  : `Low Wallet Balance: ₹${walletBalance!.toLocaleString('en-IN')}`}
              </p>
              <p
                className={`text-[11px] ${
                  isExhausted
                    ? 'text-[#7F1D1D] dark:text-red-400/90'
                    : 'text-[#B45309] dark:text-amber-400/90'
                }`}
              >
                {isExhausted
                  ? 'Recharge wallet to ensure uninterrupted order placement and automated fee deductions.'
                  : 'Add funds for uninterrupted order placement during busy hours.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenWalletRecharge}
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-xl px-3.5 text-xs font-bold text-white transition-colors shrink-0 ${
              isExhausted
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#E87916] hover:bg-[#D1690F]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isExhausted ? 'Recharge Now' : 'Add Funds'}</span>
          </button>
        </div>
      )}

      {/* Primary Two-Banner Paired Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Banner 1 (Mint Green): Subscription Status */}
        {hasActiveSub ? (
          <div
            onClick={onViewSubscription}
            className="lg:col-span-5 cursor-pointer rounded-2xl border border-[#CBEAD4] dark:border-emerald-500/30 bg-gradient-to-r from-[#EBF9EE] to-[#F4FBF6] dark:from-emerald-950/35 dark:to-emerald-900/20 px-4 py-2.5 flex items-center justify-between gap-3 transition-colors hover:border-[#087A50]/50"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white dark:bg-[#161B22] border border-[#CBEAD4] dark:border-emerald-500/30 shadow-2xs">
                <Crown className="h-3.5 w-3.5 text-[#E87916]" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-[#063D30] dark:text-emerald-300 truncate">
                {subscription?.planName || 'Pro Plan'} • {remainingDaysText}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isCashier) {
                  onViewSubscription();
                } else {
                  onExplorePlans();
                }
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#E87916] hover:text-[#C2410C] transition-colors shrink-0"
            >
              <span>{isCashier ? 'View Plan' : 'Upgrade'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="lg:col-span-5 rounded-2xl border border-[#FDE68A] dark:border-amber-500/30 bg-[#FFFBEB] dark:bg-amber-950/30 px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/15 text-[#E87916]">
                <Crown className="h-3.5 w-3.5" />
              </div>
              <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] truncate">
                {subscription ? 'Subscription Expired' : 'No Active Plan'}
              </span>
            </div>

            {!isCashier && (
              <button
                type="button"
                onClick={onExplorePlans}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#E87916] hover:text-[#C2410C] transition-colors shrink-0"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>{subscription ? 'Renew' : 'Upgrade'}</span>
              </button>
            )}
          </div>
        )}

        {/* Banner 2 (Soft Warm Peach/Rose): Low Stock Alert & Waste Today */}
        <div className="lg:col-span-7 rounded-2xl border border-[#F8D0C8] dark:border-orange-500/25 bg-gradient-to-r from-[#FFF1EB] via-[#FFF4F2] to-[#FFEAEA] dark:from-orange-950/30 dark:to-rose-950/25 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onOpenStock}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
          >
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F97316] text-white shadow-2xs">
              <AlertCircle className="h-3.5 w-3.5" />
            </div>
            <p className="text-xs sm:text-[13px] truncate">
              <span className="font-bold text-[#DC2626] dark:text-rose-400">Low Stock Alert: </span>
              <span className="font-medium text-[#172033] dark:text-[#E2E8F0] group-hover:underline">
                {!isInventoryAllowed
                  ? 'Upgrade for AI Inventory Alerts'
                  : lowStockItems.length > 0
                  ? lowStockItems.slice(0, 3).join(', ') +
                    (lowStockItems.length > 3 ? ` +${lowStockItems.length - 3} more` : '')
                  : 'All inventory levels healthy'}
              </span>
            </p>
          </button>

          <button
            type="button"
            onClick={onOpenWaste}
            className="inline-flex items-center gap-1 text-xs sm:text-[13px] font-bold text-[#DC2626] dark:text-rose-400 hover:underline shrink-0 tabular-nums"
          >
            <span>Waste Today: ₹{wasteTodayAmount.toLocaleString('en-IN')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. TODAY'S REVENUE HERO CARD (WITH SOFT BACKDROP & SETTLEMENT PROGRESS)    */
/* -------------------------------------------------------------------------- */

interface ExecutiveRevenueHeroCardProps {
  todayRevenue: number;
  ordersTodayCount: number;
  settledCount: number;
  growthPct?: number;
  hasYesterdayData: boolean;
  hasActiveSub: boolean;
  loading: boolean;
  bannerImageUrl?: string | null;
  onViewDetails: () => void;
}

export const ExecutiveRevenueHeroCard: React.FC<ExecutiveRevenueHeroCardProps> = ({
  todayRevenue,
  ordersTodayCount,
  settledCount,
  growthPct,
  hasYesterdayData,
  hasActiveSub,
  loading,
  bannerImageUrl,
  onViewDetails,
}) => {
  const roundedGrowth = growthPct ? Math.round(growthPct) : 0;
  const settlementPct =
    ordersTodayCount > 0 ? Math.min(100, Math.round((settledCount / ordersTodayCount) * 100)) : 0;

  return (
    <div
      onClick={onViewDetails}
      className="relative h-full min-h-[195px] flex flex-col justify-between overflow-hidden cursor-pointer rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 sm:p-6 shadow-card hover:shadow-card-hover transition-all"
    >
      {/* Subtle right-aligned ambient photo/warmth matching screenshot */}
      {bannerImageUrl && bannerImageUrl.trim().length > 0 ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 w-3/5 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerImageUrl.trim()}
            alt=""
            className="h-full w-full object-cover opacity-35 dark:opacity-20"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-white via-white/85 to-transparent dark:from-[#161B22] dark:via-[#161B22]/85" />
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-3/5 opacity-70 dark:opacity-20"
          style={{
            background:
              'radial-gradient(90% 85% at 85% 45%, rgba(245, 158, 11, 0.16) 0%, rgba(232, 121, 22, 0.06) 50%, transparent 80%)',
          }}
        />
      )}

      {/* Top Row: Label & View Orders Pill */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FFF3E6] dark:bg-orange-500/15 text-[#E87916]">
            <TrendingUp className="h-4 w-4" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-[#CBD5E1]">
            TODAY&apos;S REVENUE
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onViewDetails();
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#CBEAD4] dark:border-emerald-500/30 bg-[#EBF9EE] dark:bg-emerald-500/15 px-3.5 text-xs font-bold text-[#087A50] dark:text-emerald-300 hover:bg-[#DCF4E3] dark:hover:bg-emerald-500/25 transition-colors shrink-0"
        >
          <span>View Orders</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Middle Row: Big Revenue + Yesterday Comparison Pill */}
      <div className="relative z-10 my-3">
        <div className="flex items-center gap-3 flex-wrap">
          {loading ? (
            <div className="h-10 w-36 animate-pulse rounded-lg bg-black/10 dark:bg-white/10" />
          ) : (
            <h2 className="text-4xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC] tabular-nums">
              {hasActiveSub ? `₹${Math.round(todayRevenue).toLocaleString('en-IN')}` : '—'}
            </h2>
          )}

          {hasActiveSub && hasYesterdayData && (
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                roundedGrowth >= 0
                  ? 'bg-[#DDF5E6] text-[#15803D] dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-[#FEE2E2] text-[#DC2626] dark:bg-red-500/20 dark:text-red-300'
              }`}
            >
              {roundedGrowth >= 0 ? `+ ${roundedGrowth}%` : `${roundedGrowth}%`} vs yesterday
            </span>
          )}
        </div>

        {(!hasActiveSub || !hasYesterdayData) && (
          <p className="mt-1 text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {!hasActiveSub
              ? 'Activate a subscription plan to view live revenue telemetry'
              : ordersTodayCount > 0
              ? `${ordersTodayCount} orders placed today`
              : 'Ready for live billing'}
          </p>
        )}
      </div>

      {/* Bottom Row: Settlement Progress Bar */}
      <div className="relative z-10 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#16A34A] text-white">
              <Check className="h-2.5 w-2.5 stroke-[3]" />
            </span>
            <span>{settledCount} Settled</span>
          </span>
          <span className="font-semibold text-[#172033]/80 dark:text-[#CBD5E1] tabular-nums">
            Out of {ordersTodayCount} Orders ({settlementPct}%)
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-[#E5E7EB]/80 dark:bg-[#0E1217] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#16A34A] transition-all duration-500"
            style={{ width: `${settlementPct}%` }}
          />
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. FIVE COMPACT KPI CARDS (MATCHING SCREENSHOT PROPORTIONS & ACCENTS)      */
/* -------------------------------------------------------------------------- */

interface KpiFiveCardRowProps {
  totalOrders: number;
  activeOrders: number;
  settledOrders: number;
  avgBillValue: number;
  tableCount: { total: number; occupied: number };
  isTableOrderingActive: boolean;
  onSelectActive?: () => void;
  onSelectSettled?: () => void;
  onOpenTables?: () => void;
}

export const KpiFiveCardRow: React.FC<KpiFiveCardRowProps> = ({
  totalOrders,
  activeOrders,
  settledOrders,
  avgBillValue,
  tableCount,
  isTableOrderingActive,
  onSelectActive,
  onSelectSettled,
  onOpenTables,
}) => {
  const occupancyPct =
    isTableOrderingActive && tableCount.total > 0
      ? Math.round((tableCount.occupied / tableCount.total) * 100)
      : 0;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
      {/* 1. Total Orders */}
      <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-4 py-3.5 shadow-card flex flex-col justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#FFF3E6] dark:bg-orange-500/15 text-[#E87916]">
            <ShoppingCart className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold text-[#172033] dark:text-[#E2E8F0]">
            Total Orders
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC] tabular-nums">
          {totalOrders}
        </p>
        <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mt-1">
          Bills punched today
        </p>
      </div>

      {/* 2. Active Queue */}
      <button
        type="button"
        onClick={onSelectActive}
        className="text-left rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-4 py-3.5 shadow-card hover:border-[#E87916]/60 hover:shadow-card-hover transition-all flex flex-col justify-between"
      >
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#FFF3E6] dark:bg-orange-500/15 text-[#E87916]">
            <Layers className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold text-[#172033] dark:text-[#E2E8F0] flex items-center gap-1.5">
            Active Queue
            {activeOrders > 0 && (
              <span className="inline-flex h-1.5 w-1.5 rounded-full bg-[#E87916]" />
            )}
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC] tabular-nums">
          {activeOrders}
        </p>
        <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mt-1">
          In kitchen &amp; tables
        </p>
      </button>

      {/* 3. Settled Bills (Subtle Mint Green Card as in Mockup) */}
      <button
        type="button"
        onClick={onSelectSettled}
        className="text-left rounded-2xl border border-[#CBEAD4] dark:border-emerald-500/30 bg-[#EDF9F0] dark:bg-emerald-950/25 px-4 py-3.5 shadow-card hover:border-[#16A34A]/60 hover:shadow-card-hover transition-all flex flex-col justify-between"
      >
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#16A34A]/15 text-[#16A34A] dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold text-[#172033] dark:text-[#E2E8F0]">
            Settled Bills
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC] tabular-nums">
          {settledOrders}
        </p>
        <p className="text-[11px] font-medium text-[#087A50] dark:text-emerald-300/80 mt-1">
          Paid &amp; closed
        </p>
      </button>

      {/* 4. Average Bill (Warm Cream-Border Card as in Mockup) */}
      <div className="rounded-2xl border border-[#F6DFC4] dark:border-amber-500/25 bg-[#FFFDF9] dark:bg-[#161B22] px-4 py-3.5 shadow-card flex flex-col justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#FFF3E6] dark:bg-amber-500/15 text-[#E87916]">
            <ReceiptIndianRupee className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold text-[#172033] dark:text-[#E2E8F0]">
            Average Bill
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC] tabular-nums">
          ₹{avgBillValue.toLocaleString('en-IN')}
        </p>
        <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mt-1">
          Average ticket size
        </p>
      </div>

      {/* 5. Floor Occupancy */}
      <button
        type="button"
        onClick={() => (isTableOrderingActive ? onOpenTables?.() : undefined)}
        className={`text-left rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-4 py-3.5 shadow-card col-span-2 sm:col-span-1 flex flex-col justify-between transition-all ${
          isTableOrderingActive
            ? 'hover:border-[#E87916]/60 hover:shadow-card-hover cursor-pointer'
            : 'cursor-default'
        }`}
      >
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#FFF3E6] dark:bg-orange-500/15 text-[#E87916]">
            <Table className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-bold text-[#172033] dark:text-[#E2E8F0]">
            Floor Occupancy
          </span>
        </div>
        <p className="mt-2 text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC] tabular-nums">
          {isTableOrderingActive
            ? `${tableCount.occupied} / ${tableCount.total}`
            : 'QSR'}
        </p>
        <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
          {isTableOrderingActive
            ? tableCount.total > 0
              ? `Tables (${occupancyPct}%)`
              : 'No tables configured'
            : 'Counter service'}
        </p>
      </button>
    </div>
  );
};
