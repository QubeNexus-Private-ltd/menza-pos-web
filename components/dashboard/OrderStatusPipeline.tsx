'use client';

import React, { useMemo } from 'react';
import {
  Package,
  ShoppingCart,
  ChefHat,
  ConciergeBell,
  UtensilsCrossed,
  CheckSquare,
  TrendingUp,
} from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import {
  DashboardPipelineStages,
  PipelineStageKey,
  normalizeOrderStatus,
  OrderStatuses,
  isOrderSettled,
} from '@/lib/utils/orderStatusEngine';

interface OrderStatusPipelineProps {
  orders: OrderMaster[];
  activeStage: PipelineStageKey;
  onSelectStage: (stage: PipelineStageKey) => void;
  className?: string;
}

export const OrderStatusPipeline: React.FC<OrderStatusPipelineProps> = ({
  orders,
  activeStage,
  onSelectStage,
  className = '',
}) => {
  // Compute counts and total amounts for each pipeline stage
  const stageMetrics = useMemo(() => {
    const metrics: Record<PipelineStageKey, { count: number; amount: number }> = {
      ALL: { count: 0, amount: 0 },
      NEW: { count: 0, amount: 0 },
      COOKING: { count: 0, amount: 0 },
      READY: { count: 0, amount: 0 },
      SERVED: { count: 0, amount: 0 },
      SETTLED: { count: 0, amount: 0 },
      CANCELLED: { count: 0, amount: 0 },
    };

    orders.forEach((order) => {
      const norm = normalizeOrderStatus(order.status);
      const isSettled = isOrderSettled(order);
      const isCancelled = norm === OrderStatuses.Cancelled;
      const amt = Number(order.totalAmount || 0);

      if (isCancelled) {
        metrics.CANCELLED.count += 1;
        metrics.CANCELLED.amount += amt;
        return;
      }

      if (isSettled) {
        metrics.SETTLED.count += 1;
        metrics.SETTLED.amount += amt;
        return;
      }

      // Active Orders count towards ALL
      metrics.ALL.count += 1;
      metrics.ALL.amount += amt;

      if (norm === OrderStatuses.PendingPayment || norm === OrderStatuses.Placed || norm === OrderStatuses.Confirmed) {
        metrics.NEW.count += 1;
        metrics.NEW.amount += amt;
      } else if (norm === OrderStatuses.Preparing) {
        metrics.COOKING.count += 1;
        metrics.COOKING.amount += amt;
      } else if (
        norm === OrderStatuses.Ready ||
        norm === OrderStatuses.OutForDelivery ||
        norm === OrderStatuses.DeliveryFailed
      ) {
        metrics.READY.count += 1;
        metrics.READY.amount += amt;
      } else if (
        norm === OrderStatuses.Served ||
        norm === OrderStatuses.Delivered ||
        norm === OrderStatuses.PickedUp
      ) {
        metrics.SERVED.count += 1;
        metrics.SERVED.amount += amt;
      }
    });

    return metrics;
  }, [orders]);

  const renderStageIcon = (key: PipelineStageKey, className: string) => {
    switch (key) {
      case 'ALL':
        return <Package className={className} />;
      case 'NEW':
        return <ShoppingCart className={className} />;
      case 'COOKING':
        return <ChefHat className={className} />;
      case 'READY':
        return <ConciergeBell className={className} />;
      case 'SERVED':
        return <UtensilsCrossed className={className} />;
      case 'SETTLED':
        return <CheckSquare className={className} />;
      default:
        return <Package className={className} />;
    }
  };

  return (
    <div className={`space-y-2.5 ${className}`}>
      {/* Pipeline Header Matching Mockup */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFF3E6] dark:bg-orange-500/15 text-[#E87916]">
            <TrendingUp className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs sm:text-[13px] font-extrabold text-[#172033] dark:text-[#F8FAFC] uppercase tracking-wider">
            LIVE ORDER STATUS FUNNEL
          </h2>
        </div>
        <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
          <span className="inline-block h-2 w-2 rounded-full bg-[#16A34A]" />
          <span>Real-time kitchen &amp; floor lifecycle</span>
          {activeStage !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectStage('ALL')}
              className="ml-1 font-semibold text-[#E87916] hover:underline"
            >
              Reset ({stageMetrics.ALL.count})
            </button>
          )}
        </div>
      </div>

      {/* 6 Horizontal Pipeline Funnel Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {DashboardPipelineStages.map((stage) => {
          const isSelected = activeStage === stage.key;
          const isSettledStage = stage.key === 'SETTLED';
          const data = stageMetrics[stage.key] || { count: 0, amount: 0 };
          const hasSettledItems = isSettledStage && data.count > 0;

          const cardClass = isSelected
            ? isSettledStage
              ? 'border-[#16A34A] bg-[#E8F8ED] dark:bg-emerald-950/35 shadow-card'
              : 'border-[#E87916] bg-[#FFFBF7] dark:bg-orange-950/20 shadow-card'
            : hasSettledItems
            ? 'border-[#CBEAD4] dark:border-emerald-500/30 bg-[#EDF9F0] dark:bg-emerald-950/25 shadow-card hover:border-[#16A34A]/60'
            : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-card hover:border-[#E87916]/45';

          const iconClass = isSettledStage && (isSelected || hasSettledItems)
            ? 'text-[#16A34A] dark:text-emerald-400'
            : stage.key === 'ALL' && isSelected
            ? 'text-[#E87916]'
            : 'text-[#172033] dark:text-[#CBD5E1]';

          const badgeClass = isSettledStage && (isSelected || hasSettledItems)
            ? 'bg-[#168A3E] text-white'
            : isSelected
            ? 'bg-[#E5E7EB]/80 dark:bg-white/15 text-[#172033] dark:text-white'
            : 'bg-[#E5E7EB]/70 dark:bg-[#26323E] text-[#172033] dark:text-[#E2E8F0]';

          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => onSelectStage(stage.key)}
              className={`relative flex flex-col justify-between px-3.5 py-3 rounded-2xl border text-left transition-all ${cardClass}`}
            >
              {/* Top row: Stage Icon & Pill Counter Badge */}
              <div className="flex items-center justify-between w-full mb-2">
                {renderStageIcon(stage.key, `h-[18px] w-[18px] ${iconClass}`)}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums transition-colors ${badgeClass}`}
                >
                  {data.count}
                </span>
              </div>

              {/* Stage Title */}
              <div>
                <span className="text-xs font-bold truncate text-[#172033] dark:text-[#F8FAFC] block">
                  {stage.shortLabel}
                </span>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
                  {stage.label}
                </p>
              </div>

              {/* Volume Footer */}
              <div className="mt-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between text-[11px]">
                <span className="text-[#64748B] dark:text-[#94A3B8] font-medium">Vol</span>
                <span className="font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  ₹{data.amount.toLocaleString('en-IN')}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
