'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { DailySalesMetric } from '@shared/domain/models/Report';

export type SalesTrendPeriod = '7days' | '30days' | 'month';

interface SalesTrendAreaChartWebProps {
  data: DailySalesMetric[];
  period: SalesTrendPeriod;
  onPeriodChange: (period: SalesTrendPeriod) => void;
  loading?: boolean;
}

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const formatAxisDate = (dateStr: string, period: SalesTrendPeriod): string => {
  if (!dateStr) return '';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (!isNaN(parsed.getTime())) {
    if (period === '7days') {
      return WEEK_DAYS[parsed.getDay()];
    }
    return `${parsed.getDate()} ${parsed.toLocaleDateString('en-IN', { month: 'short' })}`;
  }
  return dateStr.slice(-2);
};

const formatFullDate = (dateStr: string): string => {
  if (!dateStr) return '';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  }
  return dateStr;
};

const formatCurrencyShort = (val: number): string => {
  const rounded = Math.round(val);
  if (rounded >= 100000) {
    return `₹${(rounded / 100000).toFixed(1)}L`;
  }
  return `₹${rounded.toLocaleString('en-IN')}`;
};

const buildSmoothCurvePath = (pts: { x: number; y: number }[]): string => {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3Pt = pts[Math.min(i + 2, pts.length - 1)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3Pt.x - p1.x) / 6;
    const cp2y = p2.y - (p3Pt.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
};

export const SalesTrendAreaChartWeb: React.FC<SalesTrendAreaChartWebProps> = ({
  data,
  period,
  onPeriodChange,
  loading = false,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const normalizedPoints = useMemo(() => {
    if (Array.isArray(data) && data.length > 0) {
      return data;
    }
    const fallback: DailySalesMetric[] = [];
    const now = new Date();
    const count = period === '7days' ? 7 : period === 'month' ? 10 : 7;
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      fallback.push({
        date: d.toISOString().split('T')[0],
        grossSales: 0,
        netSales: 0,
        taxAmount: 0,
        discountAmount: 0,
        commissionDeducted: 0,
        totalOrders: 0,
        completedOrders: 0,
        cancelledOrders: 0,
        averageOrderValue: 0,
      });
    }
    return fallback;
  }, [data, period]);

  useEffect(() => {
    setSelectedIdx(null);
    setHoveredIdx(null);
  }, [period, data?.length]);

  const chartWidth = 640;
  const height = 148;
  const paddingLeft = 44;
  const paddingRight = 22;
  const paddingTop = 28;
  const paddingBottom = 26;
  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = height - paddingTop - paddingBottom;

  const values = normalizedPoints.map((d) => Number(d.grossSales || 0));
  const rawMax = Math.max(...values, 0);
  const roundedMax =
    rawMax <= 0
      ? 75
      : rawMax <= 75
      ? 75
      : rawMax <= 100
      ? 100
      : rawMax <= 500
      ? Math.ceil(rawMax / 100) * 100
      : rawMax <= 1000
      ? 1000
      : Math.ceil(rawMax / 500) * 500;

  const stepX =
    normalizedPoints.length > 1 ? innerWidth / (normalizedPoints.length - 1) : 0;

  const coords = normalizedPoints.map((item, idx) => {
    const val = Number(item.grossSales || 0);
    const x =
      normalizedPoints.length === 1
        ? paddingLeft + innerWidth / 2
        : paddingLeft + idx * stepX;
    const clampedRatio = Math.min(Math.max(val / roundedMax, 0), 1);
    const y = paddingTop + innerHeight * (1 - clampedRatio);
    return { x, y, val, item, idx };
  });

  const isInspecting = hoveredIdx !== null || selectedIdx !== null;
  const activeIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < coords.length
      ? hoveredIdx
      : selectedIdx !== null && selectedIdx >= 0 && selectedIdx < coords.length
      ? selectedIdx
      : coords.length - 1;
  const activePt = coords[activeIdx] || coords[0];

  const linePath = buildSmoothCurvePath(coords);
  const baselineY = paddingTop + innerHeight;
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${coords[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`
      : '';

  const labelStep =
    normalizedPoints.length <= 7 ? 1 : Math.ceil(normalizedPoints.length / 7);

  return (
    <div className="h-full min-h-[195px] rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-5 py-4 shadow-card flex flex-col justify-between">
      {/* Compact Header Row Matching Mockup */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-[15px] font-bold text-[#172033] dark:text-[#F8FAFC] leading-tight">
                Sales Trend
              </h3>
              {loading && (
                <span className="rounded-full bg-[#E87916]/10 px-2 py-0.5 text-[10px] font-semibold text-[#E87916]">
                  Updating...
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Hover or click any point to inspect daily revenue &amp; order volume
            </p>
          </div>
        </div>

        {/* Period Switcher Pills */}
        <div className="inline-flex items-center rounded-xl bg-[#F4F2EE] dark:bg-[#0E1217] border border-[#E8E5DF] dark:border-[#26323E] p-0.5 gap-0.5">
          {(
            [
              { key: '7days', label: '7 Days' },
              { key: '30days', label: '30 Days' },
              { key: 'month', label: 'This Month' },
            ] as const
          ).map((tabOpt) => {
            const active = period === tabOpt.key;
            return (
              <button
                key={tabOpt.key}
                type="button"
                onClick={() => onPeriodChange(tabOpt.key)}
                className={`h-7 px-3 rounded-[9px] text-[11px] font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-2xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {tabOpt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive SVG Area Chart */}
      <div className="relative w-full select-none flex-1 flex items-end">
        <svg
          viewBox={`0 0 ${chartWidth} ${height}`}
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="Sales Trend Area Chart"
        >
          <defs>
            <linearGradient id="webSalesTrendFillGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F97316" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#F97316" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal dashed reference lines (0, 33%, 66%, 100%) matching 0/25/50/75 rhythm */}
          {[0, 0.333, 0.666, 1].map((ratio) => {
            const y = paddingTop + innerHeight * (1 - ratio);
            const tickVal = Math.round(roundedMax * ratio);
            const tickText =
              tickVal >= 1000
                ? `₹${(tickVal / 1000).toFixed(tickVal % 1000 === 0 ? 0 : 1)}k`
                : `₹${tickVal}`;

            return (
              <g key={`grid-${ratio}`}>
                <line
                  x1={paddingLeft}
                  y1={y}
                  x2={chartWidth - paddingRight}
                  y2={y}
                  className="stroke-[#E8E5DF] dark:stroke-[#26323E]"
                  strokeWidth="1"
                  strokeDasharray={ratio === 0 ? undefined : '3,3'}
                />
                <text
                  x={paddingLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#64748B] dark:fill-[#94A3B8] text-[10px] font-medium tabular-nums"
                >
                  {tickText}
                </text>
              </g>
            );
          })}

          {/* Vertical subtle guides */}
          {normalizedPoints.length <= 12 &&
            coords.map((pt) => (
              <line
                key={`vgrid-${pt.idx}`}
                x1={pt.x}
                y1={paddingTop}
                x2={pt.x}
                y2={baselineY}
                className="stroke-[#F1EFEA] dark:stroke-[#1D2530]"
                strokeWidth="1"
              />
            ))}

          {/* Shaded Peach Area */}
          {areaPath ? <path d={areaPath} fill="url(#webSalesTrendFillGrad)" /> : null}

          {/* Smooth Orange Trend Line */}
          {linePath ? (
            <path
              d={linePath}
              fill="none"
              stroke="#E87916"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Vertical cursor line when inspecting */}
          {activePt && (
            <line
              x1={activePt.x}
              y1={activePt.y}
              x2={activePt.x}
              y2={baselineY}
              stroke="#E87916"
              strokeOpacity="0.35"
              strokeWidth="1.25"
              strokeDasharray="3,3"
            />
          )}

          {/* Hollow Circle Markers + X-Axis Labels */}
          {coords.map((pt) => {
            const isCurrent = pt.idx === activeIdx;
            const showLabel =
              pt.idx % labelStep === 0 || pt.idx === coords.length - 1;
            const showDot = normalizedPoints.length <= 16 || isCurrent;

            return (
              <g key={`pt-${pt.idx}`}>
                {showDot && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isCurrent ? 4.5 : 3.5}
                    className="fill-white dark:fill-[#161B22]"
                    stroke="#E87916"
                    strokeWidth={isCurrent ? 2.5 : 2}
                  />
                )}
                {showLabel && (
                  <text
                    x={pt.x}
                    y={height - 6}
                    textAnchor="middle"
                    className={`text-[10px] ${
                      isCurrent
                        ? 'fill-[#172033] dark:fill-white font-bold'
                        : 'fill-[#64748B] dark:fill-[#94A3B8] font-medium'
                    }`}
                  >
                    {formatAxisDate(pt.item.date, period)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Floating Orange Pill Tooltip (Compact ₹val by default, expanded with Date + Orders on hover/click) */}
          {activePt && (() => {
            const labelText = isInspecting
              ? `${formatFullDate(activePt.item.date)}: ${formatCurrencyShort(activePt.val)} • ${activePt.item.totalOrders || 0} ord`
              : formatCurrencyShort(activePt.val);
            const pillW = Math.max(52, labelText.length * 6.8 + 18);
            const pillX = Math.min(
              Math.max(activePt.x - pillW / 2, paddingLeft - 4),
              chartWidth - paddingRight - pillW + 8
            );
            const pillY = Math.max(activePt.y - 30, 2);

            return (
              <g>
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={22}
                  rx={8}
                  fill="#D95D0D"
                />
                <text
                  x={pillX + pillW / 2}
                  y={pillY + 14.5}
                  fill="#FFFFFF"
                  fontSize="10.5"
                  fontWeight="700"
                  textAnchor="middle"
                >
                  {labelText}
                </text>
              </g>
            );
          })()}

          {/* Invisible interactive hit columns */}
          {coords.map((pt) => {
            const hitWidth =
              coords.length > 1
                ? Math.max(innerWidth / coords.length, 18)
                : innerWidth;
            return (
              <rect
                key={`hit-${pt.idx}`}
                x={pt.x - hitWidth / 2}
                y={0}
                width={hitWidth}
                height={height}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(pt.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => setSelectedIdx(pt.idx)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
};
