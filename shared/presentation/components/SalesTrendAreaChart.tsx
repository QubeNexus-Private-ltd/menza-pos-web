import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from 'react-native';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Path,
  Line,
  Circle,
  Text as SvgText,
  Rect,
} from 'react-native-svg';
import { DailySalesMetric } from '../../domain/models/Report';

export type SalesTrendPeriod = '7days' | '30days' | 'month';

interface SalesTrendAreaChartProps {
  data: DailySalesMetric[];
  period: SalesTrendPeriod;
  loading?: boolean;
  height?: number;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const formatAxisDate = (dateStr: string, period: SalesTrendPeriod): string => {
  if (!dateStr) return '';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (!isNaN(parsed.getTime())) {
    if (period === '7days') {
      return WEEK_DAYS[parsed.getDay()];
    }
    return `${parsed.getDate()}`;
  }
  return dateStr.slice(-2);
};

const formatCurrencyShort = (val: number): string => {
  const rounded = Math.round(val);
  if (rounded >= 100000) {
    return `₹${(rounded / 100000).toFixed(1)}L`;
  }
  if (rounded >= 1000) {
    return `₹${rounded.toLocaleString('en-IN')}`;
  }
  return `₹${rounded}`;
};

const buildSmoothCurvePath = (pts: { x: number; y: number }[]): string => {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, pts.length - 1)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
};

export const SalesTrendAreaChart: React.FC<SalesTrendAreaChartProps> = ({
  data,
  period,
  loading = false,
  height = 178,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const normalizedPoints = useMemo(() => {
    if (Array.isArray(data) && data.length > 0) {
      return data;
    }
    // Fallback zero baseline when restaurant has no orders yet in selected range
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
  }, [period, data?.length]);

  const chartWidth = Math.max(SCREEN_WIDTH - 60, 260);
  const paddingLeft = 36;
  const paddingRight = 18;
  const paddingTop = 28;
  const paddingBottom = 26;
  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = height - paddingTop - paddingBottom;

  const values = normalizedPoints.map((d) => Number(d.grossSales || 0));
  const rawMax = Math.max(...values, 0);
  const roundedMax =
    rawMax <= 0
      ? 1000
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

  // Highlight latest point by default (matching design), or selected point when tapped
  const activeIdx =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < coords.length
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
    normalizedPoints.length <= 7
      ? 1
      : Math.ceil(normalizedPoints.length / 7);

  const badgeLabel = activePt ? formatCurrencyShort(activePt.val) : '₹0';
  const badgeWidth = Math.max(54, badgeLabel.length * 8.5 + 16);
  const badgeX = activePt
    ? Math.min(
        Math.max(activePt.x - badgeWidth / 2, paddingLeft - 4),
        chartWidth - paddingRight - badgeWidth + 4
      )
    : paddingLeft;
  const badgeY = activePt ? Math.max(activePt.y - 30, 2) : 4;

  return (
    <View style={styles.wrapper}>
      <Svg width={chartWidth} height={height}>
        <Defs>
          <SvgLinearGradient id="salesTrendFillGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F97316" stopOpacity="0.24" />
            <Stop offset="1" stopColor="#F97316" stopOpacity="0.02" />
          </SvgLinearGradient>
        </Defs>

        {/* Horizontal dashed reference lines (0, mid, max) */}
        {[0, 0.5, 1].map((ratio) => {
          const y = paddingTop + innerHeight * (1 - ratio);
          const tickVal = Math.round(roundedMax * ratio);
          const tickText =
            tickVal >= 1000
              ? `${(tickVal / 1000).toFixed(tickVal % 1000 === 0 ? 0 : 1)}k`
              : `${tickVal}`;

          return (
            <React.Fragment key={`grid-${ratio}`}>
              <Line
                x1={paddingLeft}
                y1={y}
                x2={chartWidth - paddingRight}
                y2={y}
                stroke="#E5E7EB"
                strokeWidth="1"
                strokeDasharray={ratio === 0 ? undefined : '3,3'}
              />
              <SvgText
                x={paddingLeft - 8}
                y={y + 3.5}
                fill="#64748B"
                fontSize="10"
                fontWeight="600"
                textAnchor="end"
              >
                {tickText}
              </SvgText>
            </React.Fragment>
          );
        })}

        {/* Vertical guide lines for 7days */}
        {normalizedPoints.length <= 10 &&
          coords.map((pt) => (
            <Line
              key={`vgrid-${pt.idx}`}
              x1={pt.x}
              y1={paddingTop}
              x2={pt.x}
              y2={baselineY}
              stroke="#F3F4F6"
              strokeWidth="1"
            />
          ))}

        {/* Shaded Peach Area */}
        {areaPath ? <Path d={areaPath} fill="url(#salesTrendFillGrad)" /> : null}

        {/* Smooth Orange Trend Line */}
        {linePath ? (
          <Path
            d={linePath}
            fill="none"
            stroke="#F97316"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {/* Hollow Circle Markers + X-Axis Labels */}
        {coords.map((pt) => {
          const isCurrent = pt.idx === activeIdx;
          const showLabel =
            pt.idx % labelStep === 0 || pt.idx === coords.length - 1;
          const showDot = normalizedPoints.length <= 12 || isCurrent;

          return (
            <React.Fragment key={`pt-${pt.idx}`}>
              {showDot && (
                <Circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isCurrent ? 4.8 : 3.6}
                  fill="#FFFFFF"
                  stroke="#F97316"
                  strokeWidth={isCurrent ? 2.6 : 2}
                />
              )}
              {showLabel && (
                <SvgText
                  x={pt.x}
                  y={height - 6}
                  fill={isCurrent ? '#1E293B' : '#64748B'}
                  fontSize="10.5"
                  fontWeight={isCurrent ? '700' : '600'}
                  textAnchor="middle"
                >
                  {formatAxisDate(pt.item.date, period)}
                </SvgText>
              )}
            </React.Fragment>
          );
        })}

        {/* Floating Orange Value Tooltip Pill */}
        {activePt && (
          <>
            <Rect
              x={badgeX}
              y={badgeY}
              width={badgeWidth}
              height={22}
              rx={11}
              fill="#F97316"
            />
            <SvgText
              x={badgeX + badgeWidth / 2}
              y={badgeY + 14.5}
              fill="#FFFFFF"
              fontSize="11"
              fontWeight="800"
              textAnchor="middle"
            >
              {badgeLabel}
            </SvgText>
          </>
        )}
      </Svg>

      {/* Transparent Tap Targets Over Data Points */}
      <View
        style={[
          styles.touchLayer,
          {
            left: paddingLeft - 10,
            right: paddingRight - 10,
            top: 0,
            bottom: 0,
          },
        ]}
      >
        {coords.map((pt) => (
          <TouchableOpacity
            key={`hit-${pt.idx}`}
            style={{ flex: 1, height: '100%' }}
            activeOpacity={1}
            onPress={() => setSelectedIdx(pt.idx)}
          />
        ))}
      </View>

      {loading && (
        <View style={styles.loadingTag}>
          <Text style={styles.loadingTagText}>Updating...</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  touchLayer: {
    position: 'absolute',
    flexDirection: 'row',
  },
  loadingTag: {
    position: 'absolute',
    top: 4,
    right: 6,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  loadingTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#94A3B8',
  },
});
