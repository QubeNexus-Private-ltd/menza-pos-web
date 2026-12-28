'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  RefreshCw,
  Download,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  Wallet,
  FileText,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import {
  OrderRefundDTO,
  OrderService,
  RestaurantRefundStatementDTO,
} from '@/services/orderService';

const EMPTY_STATEMENT: RestaurantRefundStatementDTO = {
  restaurantId: 0,
  count: 0,
  totalRefunded: 0,
  totalPending: 0,
  totalFailed: 0,
  totalCommissionReversed: 0,
  items: [],
};

export default function RefundsStatementPage() {
  const activeRestaurant = useAuthStore((s) => s.activeRestaurant);
  const restaurants = useAuthStore((s) => s.restaurants);
  const restaurantId =
    activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);

  const [statement, setStatement] = useState<RestaurantRefundStatementDTO>(EMPTY_STATEMENT);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const loadRefunds = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const data = await OrderService.getRestaurantRefunds(restaurantId, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        refundMode: modeFilter !== 'ALL' ? modeFilter : undefined,
      });
      setStatement(data);
    } catch {
      setStatement({ ...EMPTY_STATEMENT, restaurantId });
    } finally {
      setLoading(false);
    }
  }, [restaurantId, fromDate, toDate, statusFilter, modeFilter]);

  useEffect(() => {
    void loadRefunds();
  }, [loadRefunds]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return statement.items;
    return statement.items.filter(
      (r) =>
        String(r.foodOrderId ?? '').includes(q) ||
        r.orderId.toLowerCase().includes(q) ||
        r.refundId.toLowerCase().includes(q) ||
        (r.cfRefundId || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q)
    );
  }, [statement.items, search]);

  const handleExportCsv = () => {
    const headers = [
      'Date (IST)',
      'Order ID',
      'Gateway Order ID',
      'Refund ID',
      'Gateway Refund Ref',
      'Type',
      'Mode',
      'Speed',
      'Status',
      'Refund Amount (INR)',
      'Commission Reversed (INR)',
      'Reason',
    ];
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = filteredItems.map((r) => [
      new Date(r.createdDateUtc).toLocaleString('en-IN'),
      r.foodOrderId ?? '',
      r.orderId,
      r.refundId,
      r.cfRefundId ?? '',
      r.refundType,
      r.refundMode,
      r.refundSpeed,
      r.refundStatus,
      Number(r.refundAmount || 0).toFixed(2),
      Number(r.commissionReversed || 0).toFixed(2),
      r.reason ?? '',
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `refund-statement-${restaurantId}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintCreditNote = (r: OrderRefundDTO) => {
    const esc = (val: unknown) =>
      String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const total = Number(r.refundAmount || 0);
    const taxable = Number((total / 1.05).toFixed(2));
    const totalTax = Number((total - taxable).toFixed(2));
    const cgst = Number((totalTax / 2).toFixed(2));
    const sgst = Number((totalTax - cgst).toFixed(2));
    const restName = activeRestaurant?.restaurantName || `Restaurant #${restaurantId}`;
    const restAddress = [
      activeRestaurant?.address,
      activeRestaurant?.city,
      activeRestaurant?.state,
    ]
      .filter(Boolean)
      .join(', ');
    const issueDate = new Date(r.processedDateUtc || r.createdDateUtc).toLocaleString('en-IN');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>GST Credit Note - ${esc(r.refundId)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #172033; margin: 28px; font-size: 12px; }
    .box { border: 1px solid #d1d5db; border-radius: 8px; padding: 20px; max-width: 720px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #e87916; padding-bottom: 12px; margin-bottom: 16px; }
    .title { font-size: 20px; font-weight: 800; color: #e87916; }
    .muted { color: #64748b; font-size: 11px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 20px; margin-bottom: 16px; }
    .label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .value { font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #e5e7eb; padding: 8px 10px; text-align: left; }
    th { background: #faf8f5; font-size: 10px; text-transform: uppercase; color: #64748b; }
    .num { text-align: right; }
    .total td { font-weight: 800; font-size: 13px; background: #edf9f0; color: #065f46; }
    .footer { margin-top: 28px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    @media print { body { margin: 0; } .box { border: none; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <div class="title">CREDIT NOTE</div>
        <div class="muted">GST Credit Note (Section 34, CGST Act)</div>
      </div>
      <div style="text-align:right">
        <div class="value">${esc(restName)}</div>
        ${restAddress ? `<div class="muted">${esc(restAddress)}</div>` : ''}
      </div>
    </div>
    <div class="grid">
      <div><div class="label">Credit Note No.</div><div class="value">CN-${esc(r.refundId)}</div></div>
      <div><div class="label">Date Issued (IST)</div><div class="value">${esc(issueDate)}</div></div>
      <div><div class="label">Original Order Ref</div><div class="value">#${esc(r.foodOrderId ?? r.orderId)}</div></div>
      <div><div class="label">Gateway Refund Ref</div><div class="value">${esc(r.cfRefundId || r.refundId)}</div></div>
      <div><div class="label">Refund Channel</div><div class="value">${esc(r.refundMode)} (${esc(r.refundType)} / ${esc(r.refundSpeed)})</div></div>
      <div><div class="label">Status</div><div class="value">${esc(r.refundStatus)}</div></div>
    </div>
    <div style="margin-bottom:14px">
      <div class="label">Reason for Credit Note</div>
      <div class="value">${esc(r.reason || 'Order cancellation / refund adjustment')}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>SAC</th>
          <th class="num">Taxable Value</th>
          <th class="num">CGST (2.5%)</th>
          <th class="num">SGST (2.5%)</th>
          <th class="num">Total (INR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Refund against Order #${esc(r.foodOrderId ?? r.orderId)}</td>
          <td>996331</td>
          <td class="num">₹${taxable.toFixed(2)}</td>
          <td class="num">₹${cgst.toFixed(2)}</td>
          <td class="num">₹${sgst.toFixed(2)}</td>
          <td class="num">₹${total.toFixed(2)}</td>
        </tr>
        <tr class="total">
          <td colspan="5">Total Credit Note Amount</td>
          <td class="num">₹${total.toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
    <div class="muted" style="margin-top:10px">
      * Tax breakup reflects standard 5% inclusive GST estimate for restaurant food supply (SAC 996331). Please reconcile against the original tax invoice before filing GSTR-1.
    </div>
    <div class="footer">
      <div>System-generated document</div>
      <div>For <strong>${esc(restName)}</strong> — Authorized Signatory</div>
    </div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
                <RotateCcw className="h-5 w-5 text-[#E87916]" />
                <span>Refund Statement</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Track all customer order refunds, gateway references, and commission reversals.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredItems.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 text-[#E87916]" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void loadRefunds()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E87916] hover:bg-[#D96B14] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[#CBEAD4] dark:border-emerald-900/40 bg-[#EDF9F0] dark:bg-emerald-950/20 p-4">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#087A50] dark:text-emerald-400">
                <span>Total Refunded</span>
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div className="text-xl font-black text-[#065F46] dark:text-emerald-300 mt-1">
                ₹{Number(statement.totalRefunded || 0).toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-4">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-400">
                <span>Pending / Initiated</span>
                <Clock className="h-4 w-4" />
              </div>
              <div className="text-xl font-black text-amber-800 dark:text-amber-300 mt-1">
                ₹{Number(statement.totalPending || 0).toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-[#FECACA] dark:border-red-900/40 bg-[#FEF2F2] dark:bg-red-950/20 p-4">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#DC2626] dark:text-red-400">
                <span>Failed Refunds</span>
                <AlertCircle className="h-4 w-4" />
              </div>
              <div className="text-xl font-black text-[#DC2626] dark:text-red-300 mt-1">
                ₹{Number(statement.totalFailed || 0).toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#64748B]">
                <span>Commission Reversed</span>
                <Wallet className="h-4 w-4 text-[#E87916]" />
              </div>
              <div className="text-xl font-black text-[#172033] dark:text-[#F8FAFC] mt-1">
                ₹{Number(statement.totalCommissionReversed || 0).toFixed(2)}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order #, refund ref, reason..."
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] pl-8 pr-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] px-3 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC]"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUCCESS">Success</option>
              <option value="PENDING">Pending</option>
              <option value="INITIATED">Initiated</option>
              <option value="FAILED">Failed</option>
            </select>
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] px-3 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC]"
            >
              <option value="ALL">All Channels</option>
              <option value="ONLINE">Online (PG)</option>
              <option value="CASH">Cash Drawer</option>
            </select>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-1/2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] px-2 py-2 text-[11px] text-[#172033] dark:text-[#F8FAFC]"
                aria-label="From date"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-1/2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] px-2 py-2 text-[11px] text-[#172033] dark:text-[#F8FAFC]"
                aria-label="To date"
              />
            </div>
          </div>

          {/* Refunds Table */}
          <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] overflow-x-auto">
            {loading ? (
              <div className="p-10 text-center text-xs text-[#64748B]">Loading refund statement...</div>
            ) : filteredItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#64748B]">
                No refunds found for the selected filters.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] text-[10px] uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-4">Refund Ref</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Comm. Reversed</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4 text-right">Credit Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E5DF] dark:divide-[#26323E]">
                  {filteredItems.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAF8F5]/60 dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4 whitespace-nowrap text-[#64748B]">
                        {new Date(r.createdDateUtc).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#172033] dark:text-[#F8FAFC]">
                        #{r.foodOrderId ?? r.orderId}
                      </td>
                      <td className="py-3 px-4 font-mono text-[10.5px] text-[#64748B]">
                        {r.cfRefundId || r.refundId}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">
                          {r.refundMode}
                        </span>{' '}
                        <span className="text-[10px] text-[#64748B]">({r.refundType})</span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            r.refundStatus === 'SUCCESS'
                              ? 'bg-emerald-100 text-emerald-700'
                              : r.refundStatus === 'FAILED'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {r.refundStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-black text-[#172033] dark:text-[#F8FAFC]">
                        ₹{Number(r.refundAmount || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right text-[#087A50] font-semibold">
                        ₹{Number(r.commissionReversed || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-[#64748B] max-w-xs truncate">
                        {r.reason || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {r.refundStatus === 'SUCCESS' ? (
                          <button
                            type="button"
                            onClick={() => handlePrintCreditNote(r)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] px-2.5 py-1 text-[10.5px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] hover:text-[#E87916]"
                          >
                            <FileText className="h-3 w-3" />
                            <span>PDF</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </AppShell>
    </AuthGuard>
  );
}
