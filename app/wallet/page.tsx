'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Plus,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Download,
  Search,
  RotateCcw,
  ReceiptIndianRupee as Receipt,
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { WalletSkeleton } from '@/components/common/Skeleton';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { WebWalletService, RestaurantWalletDTO, WalletTransactionDTO } from '@/services/walletService';
import { PaymentGatewayService, isRazorpayActive } from '@/payments/paymentGatewayService.web';
import { PdfLedgerGenerator } from '@shared/core/utils/pdfLedgerGenerator';
import { WalletEvents } from '@shared/core/utils/walletEvents';
import { TaxInvoiceModal, TaxInvoiceItem } from '@/components/invoice/TaxInvoiceModal';
import {
  PLATFORM_SUPPLIER_DEFAULTS,
  computeInclusiveGstBreakup,
} from '@shared/core/constants/platformSupplier';

type LedgerFilterTab = 'ALL' | 'CREDIT' | 'DEBIT' | 'REFUND';
type LedgerCategoryFilter = 'ALL' | 'PLATFORM_FEE' | 'RECHARGE' | 'REFUND' | 'BONUS' | 'ADJUSTMENT';
type DatePresetKey = 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'LAST_MONTH' | null;

function toLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatCurrency(val: number | undefined | null): string {
  const num = Number(val ?? 0);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatTransactionTypeLabel(type: string, direction: string): string {
  const upper = (type || '').toUpperCase();
  if (upper.includes('RECHARGE')) return 'Wallet Recharge';
  if (upper.includes('BONUS')) return 'Bonus Credit';
  if (upper.includes('REFUND')) return 'Platform Fee Refund';
  if (upper.includes('ORDER_COMMISSION') || upper.includes('COMMISSION') || upper.includes('PLATFORM_FEE')) {
    return 'Platform Fee';
  }
  if (upper.includes('ADJUST')) return direction === 'CREDIT' ? 'Manual Credit' : 'Manual Debit';
  return type ? type.replace(/_/g, ' ') : direction === 'CREDIT' ? 'Wallet Credit' : 'Wallet Debit';
}

function parseLocalDateBounds(fromDate: string, toDate: string): { fromMs?: number; toMs?: number } {
  let fromMs: number | undefined;
  let toMs: number | undefined;

  if (fromDate && fromDate.trim()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate.trim());
    const d = m
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
      : new Date(fromDate.trim());
    if (!isNaN(d.getTime())) fromMs = d.getTime();
  }

  if (toDate && toDate.trim()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate.trim());
    const d = m
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999)
      : new Date(toDate.trim());
    if (!isNaN(d.getTime())) toMs = d.getTime();
  }

  if (fromMs !== undefined && toMs !== undefined && fromMs > toMs) {
    const startOfTo = new Date(toMs).setHours(0, 0, 0, 0);
    const endOfFrom = new Date(fromMs).setHours(23, 59, 59, 999);
    fromMs = startOfTo;
    toMs = endOfFrom;
  }

  return { fromMs, toMs };
}

export default function WalletPage() {
  const { activeRestaurant, restaurants, user } = useAuthStore();
  const currentRestId =
    activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);


  const [wallet, setWallet] = useState<RestaurantWalletDTO | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Ledger Filters
  const [activeFilterTab, setActiveFilterTab] = useState<LedgerFilterTab>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<LedgerCategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activeDatePreset, setActiveDatePreset] = useState<DatePresetKey>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // Recharge Modal
  const [rechargeModalOpen, setRechargeModalOpen] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState<number>(1000);
  const [isRecharging, setIsRecharging] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  // Tax Invoice Modal
  const [selectedInvoice, setSelectedInvoice] = useState<TaxInvoiceItem | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  // Clean slate and show skeleton immediately upon restaurant switch
  useEffect(() => {
    setWallet(null);
    setTransactions([]);
    setLoading(true);
  }, [currentRestId]);


  const handleOpenInvoice = (tx: WalletTransactionDTO) => {
    if (!tx || Number(tx.amount || 0) <= 0) return;
    if (!tx.transactionType?.toUpperCase().includes('RECHARGE')) {
      alert('Tax Invoices are only issued for paid wallet recharges. Complimentary bonus credits and plan inclusions are covered under your Subscription Tax Invoice in Settings > Billing.');
      return;
    }
    if (!tx.invoiceNumber) {
      alert('A verified Tax Invoice number has not yet been generated for this recharge transaction.');
      return;
    }
    const invNumber = tx.invoiceNumber;

    const recipientGst =
      wallet?.restaurantGstNumber ||
      (activeRestaurant as any)?.gstNumber ||
      (activeRestaurant as any)?.gstin ||
      undefined;

    const pGst = wallet?.platformGst;

    const invoiceItem: TaxInvoiceItem = {
      type: 'WALLET_RECHARGE',
      invoiceNumber: invNumber,
      invoiceDate: tx.createdAt,
      paymentReference: tx.paymentReference,
      orderId: tx.orderId,

      // Supplier (Qubenexus Technologies Private Limited)
      supplierLegalName: pGst?.platformLegalName || PLATFORM_SUPPLIER_DEFAULTS.platformLegalName,
      supplierTradeName: pGst?.platformTradeName || PLATFORM_SUPPLIER_DEFAULTS.platformTradeName,
      supplierGstin: pGst?.platformGstin || PLATFORM_SUPPLIER_DEFAULTS.platformGstin,
      supplierPan: pGst?.platformPan || PLATFORM_SUPPLIER_DEFAULTS.platformPan,
      supplierCin: pGst?.platformCin || PLATFORM_SUPPLIER_DEFAULTS.platformCin,
      supplierStateCode: pGst?.platformStateCode || PLATFORM_SUPPLIER_DEFAULTS.platformStateCode,
      supplierStateName: pGst?.platformStateName || PLATFORM_SUPPLIER_DEFAULTS.platformStateName,
      supplierAddress: pGst?.platformAddress || PLATFORM_SUPPLIER_DEFAULTS.platformAddress,
      supplierEmail: pGst?.supportEmail || PLATFORM_SUPPLIER_DEFAULTS.supportEmail,
      supplierWebsite: pGst?.websiteUrl || PLATFORM_SUPPLIER_DEFAULTS.websiteUrl,

      // Restaurant (Recipient)
      restaurantName: wallet?.restaurantName || activeRestaurant?.restaurantName || 'Restaurant Partner',
      restaurantId: currentRestId,
      outletAddress: (activeRestaurant as any)?.address || (activeRestaurant as any)?.outletAddress || (activeRestaurant as any)?.restaurantAddress,
      recipientState: (activeRestaurant as any)?.state,
      recipientStateCode: (activeRestaurant as any)?.stateCode,
      ownerName: (activeRestaurant as any)?.ownerName || user?.name,
      contactPhone: user?.mobile || (activeRestaurant as any)?.ownerMobile || (activeRestaurant as any)?.phone,
      customerEmail: (user as any)?.email,
      customerGstin: recipientGst,

      itemTitle: 'Prepaid Platform Fee & SMS Top-Up Wallet Recharge',
      itemDescription: 'IT Business Support Services & prepaid credit top-up for order platform fees and transactional customer SMS',
      sacCode: pGst?.walletSacCode || PLATFORM_SUPPLIER_DEFAULTS.walletSacCode,
      totalAmount: tx.amount,
      baseAmount: tx.baseAmount,
      taxAmount: tx.taxAmount,
      cgstAmount: tx.cgstAmount,
      sgstAmount: tx.sgstAmount,
      taxPercentage: tx.taxPercentage || pGst?.defaultGstPercentage || PLATFORM_SUPPLIER_DEFAULTS.defaultGstPercentage,
      cgstPercentage: tx.cgstPercentage ?? pGst?.cgstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.cgstPercentage,
      sgstPercentage: tx.sgstPercentage ?? pGst?.sgstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.sgstPercentage,
    };
    setSelectedInvoice(invoiceItem);
    setInvoiceModalOpen(true);
  };

  const loadData = useCallback(
    async (background: boolean = false) => {
      if (!currentRestId) return;
      try {
        if (background) {
          setIsRefreshing(true);
        } else {
          setLoading(true);
        }
        const [wRes, txRes] = await Promise.allSettled([
          WebWalletService.getWallet(currentRestId),
          WebWalletService.getStatement(
            currentRestId,
            fromDate || undefined,
            toDate || undefined,
            1,
            500
          ),
        ]);

        let loadedWallet: RestaurantWalletDTO | null = null;
        if (wRes.status === 'fulfilled') {
          loadedWallet = wRes.value;
          setWallet(wRes.value);
        }
        if (txRes.status === 'fulfilled') {
          setTransactions(txRes.value);
        } else if (loadedWallet?.recentTransactions && loadedWallet.recentTransactions.length > 0) {
          setTransactions(loadedWallet.recentTransactions);
        } else {
          setTransactions([]);
        }
      } catch (err) {
        console.warn('Failed to load wallet data', err);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [currentRestId, fromDate, toDate]
  );

  // Initial load on restaurant change; background refresh on date changes
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  useEffect(() => {
    setHasLoadedOnce(false);
  }, [currentRestId]);

  useEffect(() => {
    loadData(hasLoadedOnce);
    if (!hasLoadedOnce) setHasLoadedOnce(true);
  }, [loadData, hasLoadedOnce]);

  // Real-time WalletEvents subscription (SignalR / POS order deduction / Modal top-up)
  useEffect(() => {
    const unsubscribe = WalletEvents.subscribe(() => {
      loadData(true);
    });
    return () => {
      unsubscribe();
    };
  }, [loadData]);

  // Reset pagination to Page 1 when any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeFilterTab, categoryFilter, searchQuery, fromDate, toDate, pageSize]);

  const handleApplyDatePreset = (preset: DatePresetKey) => {
    if (activeDatePreset === preset) {
      setActiveDatePreset(null);
      setFromDate('');
      setToDate('');
      return;
    }

    const now = new Date();
    const todayStr = toLocalYmd(now);

    if (preset === 'TODAY') {
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (preset === 'YESTERDAY') {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      const yestStr = toLocalYmd(yest);
      setFromDate(yestStr);
      setToDate(yestStr);
    } else if (preset === 'LAST_7_DAYS') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setFromDate(toLocalYmd(start));
      setToDate(todayStr);
    } else if (preset === 'THIS_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(toLocalYmd(start));
      setToDate(todayStr);
    } else if (preset === 'LAST_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      setFromDate(toLocalYmd(start));
      setToDate(toLocalYmd(end));
    }

    setActiveDatePreset(preset);
  };

  // Step 1: Filter by Date Range, Category, and Search Query
  const dateAndSearchFilteredTransactions = useMemo(() => {
    const { fromMs, toMs } = parseLocalDateBounds(fromDate, toDate);
    const rawQuery = searchQuery.trim().toLowerCase();
    const normalizedOrderQuery = rawQuery.replace(/^(order\s*#?|ord-|#)/i, '').trim();
    const normalizedAmountQuery = rawQuery.replace(/^[₹+\-\s]+/, '').replace(/,/g, '').trim();

    return transactions.filter((tx) => {
      // 1. Date Range Filter (inclusive of full start & end dates in local time)
      if (fromMs !== undefined || toMs !== undefined) {
        const txTime = new Date(tx.createdAt).getTime();
        if (!isNaN(txTime)) {
          if (fromMs !== undefined && txTime < fromMs) return false;
          if (toMs !== undefined && txTime > toMs) return false;
        }
      }

      // 2. Category Dropdown Filter
      const upperType = (tx.transactionType || '').toUpperCase();
      const lowerDesc = (tx.description || '').toLowerCase();
      const typeLabel = formatTransactionTypeLabel(tx.transactionType, tx.direction);

      if (categoryFilter !== 'ALL') {
        if (categoryFilter === 'PLATFORM_FEE') {
          const isPlatformFee =
            upperType.includes('COMMISSION') ||
            upperType.includes('PLATFORM_FEE') ||
            typeLabel === 'Platform Fee';
          if (!isPlatformFee) return false;
        } else if (categoryFilter === 'RECHARGE') {
          if (!upperType.includes('RECHARGE') && typeLabel !== 'Wallet Recharge') return false;
        } else if (categoryFilter === 'REFUND') {
          if (!upperType.includes('REFUND') && !lowerDesc.includes('refund')) return false;
        } else if (categoryFilter === 'BONUS') {
          if (!upperType.includes('BONUS') && !lowerDesc.includes('bonus')) return false;
        } else if (categoryFilter === 'ADJUSTMENT') {
          if (!upperType.includes('ADJUST')) return false;
        }
      }

      // 3. Multi-Criteria Search Query Filter
      if (rawQuery) {
        const idStr = (tx.id || '').toLowerCase();
        const descStr = lowerDesc;
        const refStr = (tx.paymentReference || '').toLowerCase();
        const ordStr = (tx.orderId || '').toLowerCase();
        const rawTypeStr = upperType.toLowerCase();
        const typeLabelStr = typeLabel.toLowerCase();
        const dirStr = (tx.direction || '').toLowerCase();
        const amtNumStr = String(tx.amount ?? '');
        const amtFmtStr = formatCurrency(tx.amount).toLowerCase();

        const dt = new Date(tx.createdAt);
        const dateFormatted = !isNaN(dt.getTime())
          ? `${dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} ${dt.toISOString().slice(0, 10)}`.toLowerCase()
          : '';

        const matchesId = idStr.includes(rawQuery);
        const matchesDesc = descStr.includes(rawQuery);
        const matchesRef = refStr.includes(rawQuery);
        const matchesOrd =
          ordStr.includes(rawQuery) ||
          (normalizedOrderQuery.length > 0 && ordStr.includes(normalizedOrderQuery)) ||
          (ordStr.length > 0 && `order #${ordStr}`.includes(rawQuery)) ||
          (ordStr.length > 0 && `ord-${ordStr}`.includes(rawQuery));
        const matchesType = rawTypeStr.includes(rawQuery) || typeLabelStr.includes(rawQuery);
        const matchesDir = dirStr.includes(rawQuery);
        const matchesAmt =
          amtFmtStr.includes(rawQuery) ||
          (normalizedAmountQuery.length > 0 && amtNumStr.includes(normalizedAmountQuery));
        const matchesDate = dateFormatted.includes(rawQuery);

        if (
          !matchesId &&
          !matchesDesc &&
          !matchesRef &&
          !matchesOrd &&
          !matchesType &&
          !matchesDir &&
          !matchesAmt &&
          !matchesDate
        ) {
          return false;
        }
      }

      return true;
    });
  }, [transactions, fromDate, toDate, categoryFilter, searchQuery]);

  // Step 2: Filter by Tab (ALL / CREDIT / DEBIT / REFUND)
  const filteredTransactions = useMemo(() => {
    return dateAndSearchFilteredTransactions.filter((tx) => {
      const upperType = (tx.transactionType || '').toUpperCase();
      const isRefund = upperType.includes('REFUND') || (tx.description || '').toLowerCase().includes('refund');
      const isCredit = tx.direction === 'CREDIT';

      if (activeFilterTab === 'CREDIT' && !isCredit) return false;
      if (activeFilterTab === 'DEBIT' && isCredit) return false;
      if (activeFilterTab === 'REFUND' && !isRefund) return false;

      return true;
    });
  }, [dateAndSearchFilteredTransactions, activeFilterTab]);

  // Step 3: Paginated slice for table view
  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedTransactions = useMemo(() => {
    const startIdx = (safeCurrentPage - 1) * pageSize;
    return filteredTransactions.slice(startIdx, startIdx + pageSize);
  }, [filteredTransactions, safeCurrentPage, pageSize]);

  // Filtered Period Financial Summary
  const filteredPeriodSummary = useMemo(() => {
    let credited = 0;
    let debited = 0;
    let refunded = 0;
    for (const tx of filteredTransactions) {
      const amt = Number(tx.amount || 0);
      const upperType = (tx.transactionType || '').toUpperCase();
      const isRefund = upperType.includes('REFUND') || (tx.description || '').toLowerCase().includes('refund');
      if (isRefund) {
        refunded += amt;
      }
      if (tx.direction === 'CREDIT') {
        credited += amt;
      } else {
        debited += amt;
      }
    }
    return {
      count: filteredTransactions.length,
      credited,
      debited,
      refunded,
      net: credited - debited,
    };
  }, [filteredTransactions]);

  // Tab Counts & Summary (reflects active date range, category, and search filters)
  const ledgerCounts = useMemo(() => {
    let credits = 0;
    let debits = 0;
    let refunds = 0;
    for (const tx of dateAndSearchFilteredTransactions) {
      const upperType = (tx.transactionType || '').toUpperCase();
      if (upperType.includes('REFUND') || (tx.description || '').toLowerCase().includes('refund')) {
        refunds++;
      }
      if (tx.direction === 'CREDIT') credits++;
      else debits++;
    }
    return {
      all: dateAndSearchFilteredTransactions.length,
      credits,
      debits,
      refunds,
    };
  }, [dateAndSearchFilteredTransactions]);

  const hasActiveFilters = Boolean(
    fromDate || toDate || searchQuery.trim() || categoryFilter !== 'ALL' || activeFilterTab !== 'ALL'
  );

  const handleExportCsv = async () => {
    if (!currentRestId) return;
    try {
      setExportingCsv(true);
      const hasClientFilters =
        Boolean(fromDate || toDate || searchQuery.trim() || activeFilterTab !== 'ALL' || categoryFilter !== 'ALL');

      let csvData = '';
      if (!hasClientFilters) {
        csvData = await WebWalletService.exportStatementCsv(
          currentRestId,
          fromDate || undefined,
          toDate || undefined
        );
      }

      if (!csvData && filteredTransactions.length > 0) {
        const headers = [
          'Transaction ID',
          'Date & Time',
          'Category',
          'Direction',
          'Order ID',
          'Payment Reference',
          'Particulars',
          'Amount (INR)',
          'Balance Before (INR)',
          'Balance After (INR)',
        ];
        const rows = filteredTransactions.map((t) => [
          t.id,
          `"${new Date(t.createdAt).toLocaleString('en-IN')}"`,
          formatTransactionTypeLabel(t.transactionType, t.direction),
          t.direction,
          t.orderId ? `#${t.orderId}` : '-',
          t.paymentReference || '-',
          `"${(t.description || '').replace(/"/g, '""')}"`,
          (t.direction === 'CREDIT' ? '+' : '-') + Number(t.amount || 0).toFixed(2),
          Number(t.balanceBefore || 0).toFixed(2),
          Number(t.balanceAfter || 0).toFixed(2),
        ]);
        csvData = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      }

      if (!csvData) {
        alert('No wallet ledger transactions available to export.');
        return;
      }

      const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `Wallet_Ledger_${activeRestaurant?.restaurantName?.replace(/\s+/g, '_') || currentRestId}_${new Date().toISOString().slice(0, 10)}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.warn('Failed to export wallet CSV', err);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportPdf = async () => {
    if (!currentRestId) return;
    try {
      setExportingPdf(true);
      await PdfLedgerGenerator.exportAndSharePdf({
        restaurantName: activeRestaurant?.restaurantName || 'Menza Store',
        restaurantId: currentRestId,
        outletAddress: activeRestaurant?.address
          ? `${activeRestaurant.address}, ${activeRestaurant.city || ''}`
          : undefined,
        contactNumber: activeRestaurant?.ownerMobile || user?.mobile,
        wallet: wallet as any,
        transactions: filteredTransactions as any,
        generatedBy: user?.name || activeRestaurant?.ownerName || 'Store Manager',
      });
    } catch (err: any) {
      alert(err?.message || 'Failed to generate PDF statement.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleInitiateRecharge = async () => {
    if (rechargeAmount < 100) {
      alert('Minimum recharge amount is ₹100.');
      return;
    }

    if (!currentRestId) {
      alert('Please select an active restaurant location first.');
      return;
    }

    try {
      setIsRecharging(true);
      const res = await WebWalletService.initiateRecharge(
        currentRestId,
        rechargeAmount,
        user?.mobile || '9999999999'
      );

      if (!res.success || !res.orderId) {
        alert(res.message || 'Could not initiate recharge order.');
        setIsRecharging(false);
        return;
      }

      const paymentResult = await PaymentGatewayService.startPayment({
        orderId: res.orderId,
        amount: rechargeAmount,
        currency: res.currency || 'INR',
        gateway: res.gateway,
        keyId: res.keyId,
        paymentSessionId: res.paymentSessionId,
        paymentLink: res.paymentLink,
        customerName: activeRestaurant?.restaurantName || user?.name || 'Restaurant Owner',
        customerPhone: user?.mobile || activeRestaurant?.ownerMobile || '9999999999',
        customerEmail: (user as any)?.email || 'billing@menza.com',
        orderNotes: `Platform Fee Wallet Top-up (₹${rechargeAmount})`,
      });

      if (!paymentResult.success) {
        alert(paymentResult.error || 'Payment checkout was cancelled or failed.');
        setIsRecharging(false);
        return;
      }

      const verifyRes = await WebWalletService.verifyRecharge(
        res.orderId,
        currentRestId,
        rechargeAmount,
        paymentResult.razorpayPaymentId,
        paymentResult.razorpaySignature
      );

      if (verifyRes.success) {
        setPaymentSuccess(true);
        WalletEvents.emit();
        loadData(true);
      } else {
        alert(verifyRes.message || 'Recharge verification pending.');
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to complete wallet recharge');
    } finally {
      setIsRecharging(false);
    }
  };

  const isHealthy = (wallet?.balance || 0) >= (wallet?.lowBalanceThreshold || 200);
  const recipientGst =
    wallet?.restaurantGstNumber ||
    (activeRestaurant as any)?.gstNumber ||
    (activeRestaurant as any)?.gstin ||
    undefined;

  const platformGstInfo = wallet?.platformGst;
  const gstRate = platformGstInfo?.defaultGstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.defaultGstPercentage;
  const rechargeGst = computeInclusiveGstBreakup({
    totalAmount: rechargeAmount,
    taxPercentage: gstRate,
    cgstPercentage: platformGstInfo?.cgstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.cgstPercentage,
    sgstPercentage: platformGstInfo?.sgstPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.sgstPercentage,
    supplierStateCode: platformGstInfo?.platformStateCode ?? PLATFORM_SUPPLIER_DEFAULTS.platformStateCode,
    supplierStateName: platformGstInfo?.platformStateName ?? PLATFORM_SUPPLIER_DEFAULTS.platformStateName,
    recipientStateCode: (activeRestaurant as any)?.stateCode,
    recipientState: (activeRestaurant as any)?.state,
    recipientGstin: recipientGst,
    recipientAddress: (activeRestaurant as any)?.address || (activeRestaurant as any)?.outletAddress,
  });
  const cgstRate = rechargeGst.cgstRate;
  const sgstRate = rechargeGst.sgstRate;
  const rechargeBaseAmount = rechargeGst.baseAmount;
  const rechargeCgstAmount = rechargeGst.cgstAmount;
  const rechargeSgstAmount = rechargeGst.sgstAmount;

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                  Prepaid Platform Fee & SMS Wallet
                </h1>
                <span
                  className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                    isHealthy
                      ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4] dark:bg-emerald-950/40 dark:text-emerald-400'
                      : 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] dark:bg-rose-950/40'
                  }`}
                >
                  {isHealthy ? 'Healthy Balance' : 'Low Balance'}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8]">
                Prepaid wallet ledger for transactional SMS, WhatsApp receipts, and order platform fee deductions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => loadData(true)}
                disabled={loading || isRefreshing}
                className="flex items-center gap-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4] dark:hover:bg-[#1D242E] shadow-2xs transition-colors"
              >
                <RefreshCw className={`h-4 w-4 text-[#64748B] ${loading || isRefreshing ? 'animate-spin text-[#E87916]' : ''}`} />
                <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={exportingPdf || transactions.length === 0}
                className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/40 hover:text-[#E87916] disabled:opacity-50 shadow-2xs transition-colors"
              >
                <FileText className="h-4 w-4 text-[#E87916]" />
                <span>{exportingPdf ? 'Generating...' : 'PDF Statement'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exportingCsv || transactions.length === 0}
                className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:border-[#087A50]/40 hover:text-[#087A50] disabled:opacity-50 shadow-2xs transition-colors"
              >
                <Download className="h-4 w-4 text-[#087A50]" />
                <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const latestRecharge = transactions.find(
                    (t) =>
                      t.direction === 'CREDIT' &&
                      t.transactionType.toUpperCase().includes('RECHARGE') &&
                      Boolean(t.invoiceNumber) &&
                      Number(t.amount || 0) > 0
                  );
                  if (latestRecharge) {
                    handleOpenInvoice(latestRecharge);
                  } else {
                    alert('No verified wallet recharge tax invoices found yet. Top up your wallet to generate a GST Tax Invoice, or visit Billing for your Subscription Tax Invoice.');
                  }
                }}
                className="flex items-center gap-1.5 rounded-xl border border-[#CBEAD4] dark:border-emerald-800/40 bg-[#EDF9F0] dark:bg-emerald-950/30 hover:opacity-90 px-3.5 py-2 text-xs font-bold text-[#087A50] dark:text-emerald-400 transition-opacity shadow-2xs cursor-pointer"
                title="Download / View Latest GST Tax Invoice"
              >
                <FileText className="h-4 w-4 text-[#087A50]" />
                <span>Tax Invoice</span>
                <Download className="h-3.5 w-3.5 opacity-80" />
              </button>

              <button
                type="button"
                onClick={() => setRechargeModalOpen(true)}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 transition-opacity"
              >
                <Plus className="h-4 w-4" />
                <span>Top Up Wallet</span>
              </button>
            </div>
          </div>

          {/* KPI Wallet Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Balance Card */}
            <div className="rounded-2xl border border-[#E87916]/30 bg-gradient-to-br from-[#FFEBD6]/60 to-[#FFFFFF] dark:from-[#2A1E11] dark:to-[#161B22] p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                  Available Balance
                </span>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-md shadow-[#E87916]/25">
                  <Wallet className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  ₹{formatCurrency(wallet?.balance)}
                </h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  Alert threshold: ₹{formatCurrency(wallet?.lowBalanceThreshold || 200)}
                </p>
              </div>
            </div>

            {/* Total Recharged */}
            <div className="rounded-2xl border border-[#CBEAD4] dark:border-emerald-800/40 bg-[#EDF9F0]/60 dark:bg-emerald-950/20 p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#087A50] dark:text-emerald-400 uppercase tracking-wider">
                  Total Recharges
                </span>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#087A50]/10 text-[#087A50]">
                  <ArrowDownLeft className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#087A50] dark:text-emerald-400 tabular-nums">
                  +₹{formatCurrency(wallet?.totalRecharged)}
                </h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  Lifetime credits via {isRazorpayActive() ? 'Razorpay' : 'Cashfree'} ({ledgerCounts.credits} txns)
                </p>
              </div>
            </div>

            {/* Deductions / Platform Fees */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                  Platform Fee Debited
                </span>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                  <ArrowUpRight className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  -₹{formatCurrency(wallet?.totalCommissionPaid)}
                </h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  Order platform fees & usage debits ({ledgerCounts.debits} txns)
                </p>
              </div>
            </div>

            {/* Refunds / Reversals */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                  Platform Fee Refunds
                </span>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
                  <RotateCcw className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-3">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                  ₹{formatCurrency(wallet?.totalRefunded)}
                </h2>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  Cancelled order reversals ({ledgerCounts.refunds} txns)
                </p>
              </div>
            </div>
          </div>

          {/* GST Platform Supplier & Restaurant GSTIN Disclosure Card */}
          <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs shadow-card">
            <div className="flex items-start sm:items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] font-black text-xs">
                GST
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                    Platform Supplier:
                  </span>
                  <span className="font-semibold text-[#172033] dark:text-[#E2E8F0]">
                    {platformGstInfo?.platformLegalName || PLATFORM_SUPPLIER_DEFAULTS.platformLegalName}
                  </span>
                  <span className="font-mono font-black text-[#E87916] bg-[#FFEBD6] dark:bg-[#E87916]/15 px-2 py-0.5 rounded border border-[#E87916]/25">
                    GSTIN: {platformGstInfo?.platformGstin || PLATFORM_SUPPLIER_DEFAULTS.platformGstin}
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Inclusive GST {gstRate}% ({rechargeGst.isInterState ? `IGST ${rechargeGst.igstRate}%` : `CGST ${cgstRate}% + SGST ${sgstRate}%`}) • SAC: {platformGstInfo?.walletSacCode || PLATFORM_SUPPLIER_DEFAULTS.walletSacCode} • Tax Invoice issued on every recharge
                </p>
              </div>
            </div>

            {recipientGst ? (
              <div className="flex items-center gap-2 self-start md:self-center shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[#E8E5DF] dark:border-[#26323E]">
                <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] font-semibold">Billed Restaurant GSTIN:</span>
                <span className="font-mono font-bold text-xs bg-[#EDF9F0] text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400 border border-[#CBEAD4] dark:border-emerald-800/40 px-2.5 py-1 rounded-xl">
                  {recipientGst}
                </span>
              </div>
            ) : null}
          </div>

          {/* Statement & Ledger Passbook */}
          <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E8E5DF] dark:border-[#26323E] pb-4">
              <div>
                <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                  Wallet Ledger Passbook & Statement
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Complete chronological audit trail of wallet recharges, order platform fee deductions, and opening/closing balances
                </p>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'ALL' as LedgerFilterTab, label: `All (${ledgerCounts.all})` },
                  { id: 'CREDIT' as LedgerFilterTab, label: `Credits (${ledgerCounts.credits})` },
                  { id: 'DEBIT' as LedgerFilterTab, label: `Debits (${ledgerCounts.debits})` },
                  { id: 'REFUND' as LedgerFilterTab, label: `Refunds (${ledgerCounts.refunds})` },
                ].map((tab) => {
                  const active = activeFilterTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilterTab(tab.id)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                        active
                          ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                          : 'bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Search, Category & Date Range Bar */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by Order #, Txn ID, Category, Amount, Reference, or Particulars..."
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-9 pr-4 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-1.5">
                    <span className="text-[11px] font-semibold text-[#64748B]">Category:</span>
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value as LedgerCategoryFilter)}
                      className="bg-transparent text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none cursor-pointer"
                    >
                      <option value="ALL">All Categories</option>
                      <option value="PLATFORM_FEE">Platform Fee</option>
                      <option value="RECHARGE">Wallet Recharge</option>
                      <option value="REFUND">Platform Fee Refund</option>
                      <option value="BONUS">Bonus Credit</option>
                      <option value="ADJUSTMENT">Manual Adjustment</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-1.5">
                    <span className="text-[11px] font-semibold text-[#64748B]">From:</span>
                    <input
                      type="date"
                      value={fromDate}
                      max={toDate || undefined}
                      onChange={(e) => {
                        setActiveDatePreset(null);
                        setFromDate(e.target.value);
                      }}
                      className="bg-transparent text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-1.5">
                    <span className="text-[11px] font-semibold text-[#64748B]">To:</span>
                    <input
                      type="date"
                      value={toDate}
                      min={fromDate || undefined}
                      onChange={(e) => {
                        setActiveDatePreset(null);
                        setToDate(e.target.value);
                      }}
                      className="bg-transparent text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none"
                    />
                  </div>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setFromDate('');
                        setToDate('');
                        setActiveDatePreset(null);
                        setSearchQuery('');
                        setCategoryFilter('ALL');
                        setActiveFilterTab('ALL');
                      }}
                      className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-2.5 py-1.5 text-[11px] font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Date Preset Chips */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#64748B] mr-1">
                    <Calendar className="h-3.5 w-3.5 text-[#E87916]" />
                    Quick Range:
                  </span>
                  {[
                    { id: 'TODAY' as DatePresetKey, label: 'Today' },
                    { id: 'YESTERDAY' as DatePresetKey, label: 'Yesterday' },
                    { id: 'LAST_7_DAYS' as DatePresetKey, label: 'Last 7 Days' },
                    { id: 'THIS_MONTH' as DatePresetKey, label: 'This Month' },
                    { id: 'LAST_MONTH' as DatePresetKey, label: 'Last Month' },
                  ].map((preset) => {
                    const isSelected = activeDatePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyDatePreset(preset.id)}
                        className={`rounded-lg px-2.5 py-1 font-semibold transition-all ${
                          isSelected
                            ? 'bg-[#FFEBD6] dark:bg-[#E87916]/20 text-[#E87916] border border-[#E87916]/30'
                            : 'bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] dark:text-[#94A3B8] border border-[#E8E5DF] dark:border-[#26323E] hover:border-[#E87916]/40 hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Filtered Period Summary Banner */}
                {hasActiveFilters && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] px-3 py-1.5 text-[11px] tabular-nums">
                    <span className="font-semibold text-[#64748B]">
                      Filtered ({filteredPeriodSummary.count}):
                    </span>
                    <span className="font-bold text-[#087A50] dark:text-emerald-400">
                      +₹{formatCurrency(filteredPeriodSummary.credited)} Credited
                    </span>
                    <span className="text-[#E8E5DF] dark:text-[#26323E]">|</span>
                    <span className="font-bold text-[#DC2626]">
                      -₹{formatCurrency(filteredPeriodSummary.debited)} Platform Fee / Debits
                    </span>
                    {filteredPeriodSummary.refunded > 0 && (
                      <>
                        <span className="text-[#E8E5DF] dark:text-[#26323E]">|</span>
                        <span className="font-bold text-blue-600">
                          ₹{formatCurrency(filteredPeriodSummary.refunded)} Refunded
                        </span>
                      </>
                    )}
                    <span className="text-[#E8E5DF] dark:text-[#26323E]">|</span>
                    <span
                      className={`font-extrabold ${
                        filteredPeriodSummary.net >= 0
                          ? 'text-[#087A50] dark:text-emerald-400'
                          : 'text-[#172033] dark:text-[#F8FAFC]'
                      }`}
                    >
                      Net: {filteredPeriodSummary.net >= 0 ? '+' : '-'}₹
                      {formatCurrency(Math.abs(filteredPeriodSummary.net))}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {loading && transactions.length === 0 ? (
              <div className="divide-y divide-[#E7E1DA]/60 dark:divide-[#2B3540]/60 animate-pulse p-4 space-y-3">
                {[1,2,3,4,5].map(i => (
                  <div key={i} className="pt-3 first:pt-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-xl bg-black/10 dark:bg-white/10" />
                      <div className="space-y-1.5">
                        <div className="h-3.5 w-36 rounded bg-black/10 dark:bg-white/10" />
                        <div className="h-3 w-20 rounded bg-black/10 dark:bg-white/10" />
                      </div>
                    </div>
                    <div className="h-5 w-20 rounded-lg bg-black/10 dark:bg-white/10" />
                  </div>
                ))}
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                No wallet ledger entries match the selected filter.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E8E5DF] dark:border-[#26323E] text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="pb-3 pr-3 font-bold">Txn ID / Reference</th>
                        <th className="pb-3 px-3 font-bold">Ledger Particulars</th>
                        <th className="pb-3 px-3 font-bold">Category</th>
                        <th className="pb-3 px-3 font-bold text-right">Amount</th>
                        <th className="pb-3 px-3 font-bold text-right">Opening Bal</th>
                        <th className="pb-3 px-3 font-bold text-right">Closing Bal</th>
                        <th className="pb-3 px-3 font-bold text-right">Date & Time</th>
                        <th className="pb-3 pl-3 font-bold text-center">Tax Invoice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8E5DF] dark:divide-[#26323E]">
                      {paginatedTransactions.map((tx) => {
                        const isCredit = tx.direction === 'CREDIT';
                        const typeLabel = formatTransactionTypeLabel(tx.transactionType, tx.direction);
                        const dt = new Date(tx.createdAt);
                        const validDate = !isNaN(dt.getTime());

                        return (
                          <tr
                            key={tx.id}
                            className="hover:bg-[#F8F7F4]/70 dark:hover:bg-white/5 transition-colors"
                          >
                            {/* Txn ID & Order / Payment Reference */}
                            <td className="py-3.5 pr-3 align-top">
                              <div className="font-mono text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                                {tx.id}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                {tx.orderId && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FFEBD6] dark:bg-[#E87916]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E87916] tabular-nums">
                                    <Receipt className="h-3 w-3" />
                                    Order #{tx.orderId}
                                  </span>
                                )}
                                {tx.paymentReference && tx.paymentReference !== `ORD-${tx.orderId}` && (
                                  <span className="font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                                    Ref: {tx.paymentReference}
                                  </span>
                                )}
                                {(isCredit && tx.transactionType.toUpperCase().includes('RECHARGE') && Boolean(tx.invoiceNumber)) && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenInvoice(tx)}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#EDF9F0] hover:opacity-90 text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400 border border-[#CBEAD4] dark:border-emerald-800/40 px-1.5 py-0.5 text-[10px] font-mono font-bold transition-opacity cursor-pointer shadow-2xs"
                                    title="View & Print GST Tax Invoice"
                                  >
                                    <FileText className="h-3 w-3 text-[#087A50]" />
                                    <span>{tx.invoiceNumber}</span>
                                  </button>
                                )}
                              </div>
                            </td>

                            {/* Description */}
                            <td className="py-3.5 px-3 align-top">
                              <div className="flex items-start gap-2.5">
                                <div
                                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                    isCredit
                                      ? 'bg-[#EDF9F0] text-[#087A50]'
                                      : 'bg-[#FEF2F2] text-[#DC2626]'
                                  }`}
                                >
                                  {isCredit ? (
                                    <ArrowDownLeft className="h-4 w-4" />
                                  ) : (
                                    <ArrowUpRight className="h-4 w-4" />
                                  )}
                                </div>
                                <div>
                                  <p className="font-bold text-[#172033] dark:text-[#F8FAFC]">
                                    {tx.description || typeLabel}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                                    {isCredit ? 'Credited to store prepaid wallet' : 'Deducted from store prepaid wallet'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* Category Badge */}
                            <td className="py-3.5 px-3 align-top">
                              <span
                                className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
                                  isCredit
                                    ? 'bg-[#EDF9F0] text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400'
                                    : 'bg-[#FEF2F2] text-[#DC2626] dark:bg-rose-950/40 dark:text-red-400'
                                }`}
                              >
                                {typeLabel}
                              </span>
                            </td>

                            {/* Amount */}
                            <td
                              className={`py-3.5 px-3 align-top text-right font-extrabold text-sm whitespace-nowrap tabular-nums ${
                                isCredit ? 'text-[#087A50] dark:text-emerald-400' : 'text-[#DC2626]'
                              }`}
                            >
                              {isCredit ? `+₹${formatCurrency(tx.amount)}` : `-₹${formatCurrency(tx.amount)}`}
                            </td>

                            {/* Balance Before */}
                            <td className="py-3.5 px-3 align-top text-right font-medium text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap tabular-nums">
                              ₹{formatCurrency(tx.balanceBefore)}
                            </td>

                            {/* Balance After */}
                            <td className="py-3.5 px-3 align-top text-right font-extrabold text-[#172033] dark:text-[#F8FAFC] whitespace-nowrap tabular-nums">
                              ₹{formatCurrency(tx.balanceAfter)}
                            </td>

                            {/* Date & Time */}
                            <td className="py-3.5 px-3 align-top text-right text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap tabular-nums">
                              {validDate ? (
                                <div>
                                  <div className="font-semibold text-[#172033] dark:text-[#F8FAFC]">
                                    {dt.toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </div>
                                  <div className="text-[10px]">
                                    {dt.toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </div>
                                </div>
                              ) : (
                                tx.createdAt
                              )}
                            </td>

                            {/* Dedicated Tax Invoice Download / View Column */}
                            <td className="py-3.5 pl-3 align-middle text-center whitespace-nowrap">
                              {isCredit && tx.transactionType.toUpperCase().includes('RECHARGE') && Boolean(tx.invoiceNumber) ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenInvoice(tx)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#EDF9F0] hover:opacity-90 text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400 border border-[#CBEAD4] dark:border-emerald-800/40 px-3 py-1.5 text-xs font-bold transition-opacity cursor-pointer shadow-2xs"
                                  title="Download / View Tax Invoice"
                                >
                                  <FileText className="h-3.5 w-3.5 text-[#087A50]" />
                                  <span>Invoice</span>
                                  <Download className="h-3 w-3 opacity-80" />
                                </button>
                              ) : isCredit && tx.transactionType.toUpperCase().includes('BONUS') ? (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold text-[#E87916] bg-[#FFEBD6] dark:bg-[#E87916]/15 border border-[#E87916]/25"
                                  title="Complimentary benefit included with your SaaS subscription. See Billing for your full Subscription Tax Invoice."
                                >
                                  Plan Perk
                                </span>
                              ) : (
                                <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[#E8E5DF] dark:border-[#26323E] pt-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <div className="flex items-center gap-2 tabular-nums">
                    <span>
                      Showing{' '}
                      <strong className="text-[#172033] dark:text-[#F8FAFC]">
                        {(safeCurrentPage - 1) * pageSize + 1}
                      </strong>
                      –
                      <strong className="text-[#172033] dark:text-[#F8FAFC]">
                        {Math.min(safeCurrentPage * pageSize, filteredTransactions.length)}
                      </strong>{' '}
                      of{' '}
                      <strong className="text-[#172033] dark:text-[#F8FAFC]">
                        {filteredTransactions.length}
                      </strong>{' '}
                      entries
                    </span>
                    <span className="text-[#E8E5DF] dark:text-[#26323E]">|</span>
                    <div className="flex items-center gap-1">
                      <span>Rows:</span>
                      <select
                        value={pageSize}
                        onChange={(e) => setPageSize(Number(e.target.value))}
                        className="rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-2 py-0.5 font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none"
                      >
                        <option value={20}>20</option>
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                      </select>
                    </div>
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <button
                        type="button"
                        disabled={safeCurrentPage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-2.5 py-1 font-semibold text-[#172033] dark:text-[#F8FAFC] disabled:opacity-40 hover:border-[#E87916]"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>Prev</span>
                      </button>
                      <span className="px-2 font-bold text-[#172033] dark:text-[#F8FAFC]">
                        Page {safeCurrentPage} of {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeCurrentPage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-2.5 py-1 font-semibold text-[#172033] dark:text-[#F8FAFC] disabled:opacity-40 hover:border-[#E87916]"
                      >
                        <span>Next</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Top Up Recharge Modal */}
        {rechargeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">Top Up Wallet</h3>
                </div>
                <button
                  onClick={() => setRechargeModalOpen(false)}
                  className="rounded-lg p-1 text-[#64748B] hover:bg-black/5"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {paymentSuccess ? (
                <div className="py-8 text-center space-y-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EDF9F0] text-[#087A50] mx-auto">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-[#087A50]">Recharge Successful!</h4>
                    <p className="text-xs text-[#64748B]">Your wallet has been credited with ₹{rechargeAmount}</p>
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const latestRecharge = transactions.find(
                          (t) =>
                            t.direction === 'CREDIT' &&
                            t.transactionType.toUpperCase().includes('RECHARGE') &&
                            Boolean(t.invoiceNumber)
                        );
                        if (latestRecharge) {
                          handleOpenInvoice(latestRecharge);
                        } else {
                          alert('Recharge invoice is being generated. You can download it shortly from your ledger below.');
                        }
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] hover:opacity-95 px-4 py-2.5 text-xs font-bold text-white shadow-md transition-opacity cursor-pointer"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Download Tax Invoice</span>
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRechargeModalOpen(false);
                        setPaymentSuccess(false);
                      }}
                      className="w-full sm:w-auto rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4]"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold mb-2 text-[#64748B]">Select Quick Amount</label>
                    <div className="grid grid-cols-4 gap-2">
                      {[500, 1000, 2000, 5000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setRechargeAmount(amt)}
                          className={`rounded-xl py-2.5 font-bold transition-all tabular-nums ${
                            rechargeAmount === amt
                              ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-md shadow-[#E87916]/20'
                              : 'border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC]'
                          }`}
                        >
                          ₹{amt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#172033] dark:text-[#F8FAFC] mb-1">Custom Amount (₹)</label>
                    <input
                      type="number"
                      min={100}
                      value={rechargeAmount}
                      onChange={(e) => setRechargeAmount(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-2.5 font-bold text-sm text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] tabular-nums"
                    />
                  </div>

                  {/* GST Bifurcated Breakdown Card */}
                  <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] border-b border-[#E8E5DF] dark:border-[#26323E] pb-1.5">
                      <span>GST Tax Invoice Breakdown</span>
                    </div>

                    <div className="space-y-1 text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      <div className="flex justify-between">
                        <span>Net Value (Taxable Base)</span>
                        <span className="font-mono font-semibold text-[#172033] dark:text-[#F8FAFC]">₹{formatCurrency(rechargeBaseAmount)}</span>
                      </div>
                      {rechargeGst.isInterState ? (
                        <div className="flex justify-between">
                          <span>Integrated GST (IGST @ {rechargeGst.igstRate}%)</span>
                          <span className="font-mono">₹{formatCurrency(rechargeGst.igstAmount)}</span>
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-between">
                            <span>Central GST (CGST @ {cgstRate}%)</span>
                            <span className="font-mono">₹{formatCurrency(rechargeCgstAmount)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>State GST (SGST @ {sgstRate}%)</span>
                            <span className="font-mono">₹{formatCurrency(rechargeSgstAmount)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between font-bold text-[#172033] dark:text-[#F8FAFC] pt-1 border-t border-[#E8E5DF] dark:border-[#26323E]">
                        <span>Total Payable (incl. {gstRate}% GST)</span>
                        <span className="font-mono text-[#E87916] font-extrabold">₹{formatCurrency(rechargeAmount)}</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#E8E5DF] dark:border-[#26323E] text-[10px] space-y-1 text-[#64748B] dark:text-[#94A3B8]">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span>Paying to: <strong>{platformGstInfo?.platformLegalName || PLATFORM_SUPPLIER_DEFAULTS.platformLegalName}</strong></span>
                        <span className="font-mono font-bold text-[#E87916]">GSTIN: {platformGstInfo?.platformGstin || PLATFORM_SUPPLIER_DEFAULTS.platformGstin}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span>CIN: <strong className="font-mono">{platformGstInfo?.platformCin || PLATFORM_SUPPLIER_DEFAULTS.platformCin}</strong></span>
                        <span>SAC: <strong className="font-mono">{platformGstInfo?.walletSacCode || PLATFORM_SUPPLIER_DEFAULTS.walletSacCode}</strong> • PoS: {rechargeGst.placeOfSupplyCode} - {rechargeGst.placeOfSupplyName}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Billed to: <strong>{wallet?.restaurantName || activeRestaurant?.restaurantName || 'Restaurant Partner'}</strong></span>
                        {recipientGst ? (
                          <span className="font-mono font-bold text-[#087A50] dark:text-emerald-400">
                            GSTIN: {recipientGst}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FFEBD6]/40 dark:bg-[#E87916]/10 border border-[#E87916]/25 p-3 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    <div className="flex items-center gap-1.5 font-bold text-[#E87916] mb-1">
                      <ShieldCheck className="h-4 w-4" />
                      <span>{isRazorpayActive() ? 'Secure Razorpay Payment Gateway' : 'Instant Cashfree Gateway'}</span>
                    </div>
                    <span>Supports UPI (Google Pay, PhonePe, Paytm), Netbanking, and Debit/Credit Cards.</span>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                    <button
                      type="button"
                      onClick={() => setRechargeModalOpen(false)}
                      className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 font-semibold text-[#64748B]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isRecharging}
                      onClick={handleInitiateRecharge}
                      className="rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-5 py-2 font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50"
                    >
                      {isRecharging ? 'Redirecting to Gateway...' : `Proceed to Pay ₹${rechargeAmount}`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* GST Tax Invoice Modal */}
        <TaxInvoiceModal
          isOpen={invoiceModalOpen}
          onClose={() => setInvoiceModalOpen(false)}
          invoice={selectedInvoice}
        />
      </AppShell>
    </AuthGuard>
  );
}
