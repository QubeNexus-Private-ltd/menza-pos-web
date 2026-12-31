'use client';

import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  X,
  CreditCard,
  IndianRupee,
  CheckCircle2,
  Printer,
  MessageCircle,
  ArrowRight,
  ReceiptIndianRupee as Receipt,
  Sparkles,
  QrCode,
  Building2,
  FileText,
  Split,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { OrderMaster } from '@shared/domain/models/Order';
import { OrderRemoteDataSource } from '@shared/data/datasources/OrderRemoteDataSource';
import { WebPrinterService } from '@/services/webPrinterService';
import { WebWhatsAppService } from '@/services/whatsAppService';
import { WhatsAppShareModal } from './WhatsAppShareModal';
import { DeliveryDetailsCard } from './DeliveryDetailsCard';
import { CustomerContactBar } from './CustomerContactBar';
import {
  canViewCustomerContact,
  useRevealCustomerPhone,
} from '@/lib/utils/customerContact';
import { usePrinterStore } from '@shared/presentation/state/usePrinterStore';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { usePosCatalogStore } from '@/stores/usePosCatalogStore';
import { ReceiptData } from '@shared/core/printer/EscPosBuilder';
import { buildOrderReceiptData } from '@/lib/utils/receiptMapper';
import { isPlatformBilledOrderType, isUpiQrSuppressedOrderType } from '@shared/core/constants/appConstants';

interface OrderSettleModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: OrderMaster | null;
  onSettled: (orderId: number) => void;
}

const orderDataSource = new OrderRemoteDataSource();

export function OrderSettleModal({
  isOpen,
  onClose,
  order,
  onSettled,
}: OrderSettleModalProps) {
  const { user, activeRestaurant } = useAuthStore();
  const { paperWidth, customFooter, autoPrintReceipt, allowBrowserPopupOnAutoPrint } = usePrinterStore();
  const canViewContact = canViewCustomerContact(user, activeRestaurant);
  const headerPhone = useRevealCustomerPhone(order?.id, order?.mobileNumber, canViewContact);

  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'CARD' | 'DUE' | 'SPLIT' | 'RAZORPAY' | 'CASHFREE'>('CASH');
  const [discountInput, setDiscountInput] = useState<string>('');
  const [tenderedInput, setTenderedInput] = useState<string>('');
  const [isSettling, setIsSettling] = useState(false);
  const [settledSuccess, setSettledSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forceSettle, setForceSettle] = useState(false);
  const [settledReceiptOverride, setSettledReceiptOverride] = useState<{
    grandTotal?: number;
    paymentMode?: string;
  } | null>(null);

  // Split Payment State
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitDigital, setSplitDigital] = useState<string>('');
  const [splitDigitalMode, setSplitDigitalMode] = useState<'UPI' | 'CARD'>('UPI');

  // B2B GSTIN Corporate Billing
  const [showB2bFields, setShowB2bFields] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');

  // Show Dynamic UPI QR Code
  const [showUpiQr, setShowUpiQr] = useState(false);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string>('');

  const resolvedUpiId = (
    (activeRestaurant as any)?.bankerUpiId ||
    (activeRestaurant as any)?.upiId ||
    usePosCatalogStore.getState().restaurantConfig?.bankerUpiId ||
    ''
  ).trim();
  const restName = activeRestaurant?.restaurantName || order?.restaurantName || 'Menza';
  const originalTotalForQr = Number(order?.totalAmount || 0);
  const discountForQr = Math.max(0, parseFloat(discountInput) || 0);
  const payableForQr = Math.max(0, Math.round(originalTotalForQr - discountForQr));
  const upiPayableForQr = paymentMode === 'SPLIT' ? (parseFloat(splitDigital) || 0) : payableForQr;

  useEffect(() => {
    if (!isOpen || !order || !resolvedUpiId || upiPayableForQr <= 0) {
      setUpiQrDataUrl('');
      return;
    }
    const intent = `upi://pay?pa=${encodeURIComponent(resolvedUpiId)}&pn=${encodeURIComponent(
      restName
    )}&am=${upiPayableForQr.toFixed(2)}&tr=${order.id}&cu=INR`;
    let cancelled = false;
    QRCode.toDataURL(intent, { width: 180, margin: 1 })
      .then((url) => {
        if (!cancelled) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setUpiQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, order, resolvedUpiId, restName, upiPayableForQr]);

  useEffect(() => {
    if (isOpen && order) {
      const rawMode = String(order.paymentMode || '').trim().toUpperCase();
      const payStatus = String(order.paymentStatus || '').trim().toUpperCase();
      const isAlreadyPaid = payStatus === 'PAID' || payStatus === 'SUCCESS' || payStatus === 'CAPTURED';

      if (rawMode === 'RAZORPAY') {
        setPaymentMode('RAZORPAY');
      } else if (rawMode === 'CASHFREE' || rawMode === 'CASHFREE_SPLIT') {
        setPaymentMode('CASHFREE');
      } else if (rawMode === 'UPI') {
        setPaymentMode('UPI');
      } else if (rawMode === 'CARD') {
        setPaymentMode('CARD');
      } else if (rawMode === 'SPLIT' || rawMode.startsWith('SPLIT')) {
        setPaymentMode('SPLIT');
      } else if (rawMode === 'DUE' && !isAlreadyPaid) {
        setPaymentMode('DUE');
      } else {
        setPaymentMode('CASH');
      }

      setDiscountInput('');
      setTenderedInput('');
      setSettledSuccess(false);
      setErrorMsg(null);
      setShowUpiQr(false);
      setShowB2bFields(false);
      setCompanyName('');
      setCustomerGstin('');
      setForceSettle(false);
      setSettledReceiptOverride(null);

      const total = Number(order.totalAmount || 0);
      setSplitCash(String(Math.floor(total / 2)));
      setSplitDigital(String(Math.ceil(total / 2)));
    }
  }, [isOpen, order]);

  if (!isOpen || !order) return null;

  const originalTotal = Number(order.totalAmount || 0);
  const discountAmount = Math.max(0, parseFloat(discountInput) || 0);
  const payableAmount = Math.max(0, Math.round(originalTotal - discountAmount));
  const numericTendered = parseFloat(tenderedInput) || payableAmount;
  const changeToReturn = paymentMode === 'CASH' ? Math.max(0, numericTendered - payableAmount) : 0;

  // Split validation
  const numSplitCash = parseFloat(splitCash) || 0;
  const numSplitDigital = parseFloat(splitDigital) || 0;
  const splitTotal = numSplitCash + numSplitDigital;
  const isSplitBalanced = Math.abs(splitTotal - payableAmount) < 0.01;

  // Dynamic UPI String (uses store-configured UPI only — never falls back to a hardcoded platform VPA)
  const upiId = resolvedUpiId;
  const upiPayable = paymentMode === 'SPLIT' ? numSplitDigital : payableAmount;

  const orderPayStatusUpper = String(order.paymentStatus || '').trim().toUpperCase();
  const isOrderAlreadyPaid =
    orderPayStatusUpper === 'PAID' ||
    orderPayStatusUpper === 'SUCCESS' ||
    orderPayStatusUpper === 'CAPTURED';
  const isDeliveryOrPickupOrder =
    Number(order.orderTypeId || 0) === 2 ||
    Number(order.orderTypeId || 0) === 3 ||
    Boolean(order.isDeliveryOrder) ||
    /delivery|pickup|takeaway/i.test(String(order.orderTypeName || ''));
  const needsHandoverOtp =
    isDeliveryOrPickupOrder &&
    !(order as any).isHandoverOtpVerified &&
    !['DELIVERED', 'PICKEDUP', 'PICKED_UP', 'COMPLETED', 'SETTLED'].includes(
      String(order.status || '').trim().toUpperCase()
    );

  const handleSettle = async () => {
    try {
      setIsSettling(true);
      setErrorMsg(null);

      if (discountAmount > originalTotal) {
        setErrorMsg(`Discount (₹${discountAmount}) cannot exceed order total (₹${originalTotal}).`);
        setIsSettling(false);
        return;
      }

      if (paymentMode === 'SPLIT' && !isSplitBalanced) {
        setErrorMsg(`Split sum (₹${splitTotal}) does not match payable total (₹${payableAmount})`);
        setIsSettling(false);
        return;
      }

      if (showB2bFields && customerGstin.trim()) {
        const cleanGst = customerGstin.trim().toUpperCase();
        if (cleanGst.length !== 15) {
          setErrorMsg('Customer GSTIN must be exactly 15 characters.');
          setIsSettling(false);
          return;
        }
      }

      const effectiveRemarks = (() => {
        const parts: string[] = [];
        if (paymentMode === 'SPLIT') {
          parts.push(`Split: Cash ₹${numSplitCash} + ${splitDigitalMode} ₹${numSplitDigital}`);
        }
        if (showB2bFields && customerGstin.trim()) {
          parts.push(`B2B: ${companyName.trim()} | GSTIN: ${customerGstin.trim().toUpperCase()}`);
        }
        return parts.join(' | ') || undefined;
      })();

      const effectivePaymentMode =
        paymentMode === 'SPLIT'
          ? `SPLIT (Cash ₹${numSplitCash} + ${splitDigitalMode} ₹${numSplitDigital})`
          : paymentMode;

      const settleRes = await orderDataSource.settleOrder(order.id, {
        orderId: order.id,
        paymentMode: effectivePaymentMode,
        discountAmount,
        tenderedAmount: paymentMode === 'CASH' ? numericTendered : undefined,
        changeAmount: paymentMode === 'CASH' ? changeToReturn : undefined,
        remarks: effectiveRemarks,
        orderStatus: 'Settled',
        forceSettle: needsHandoverOtp ? forceSettle : false,
      });

      const resolvedReceiptOverride = {
        grandTotal: (settleRes?.totalAmount ?? 0) > 0 ? settleRes.totalAmount : payableAmount,
        paymentMode: settleRes?.paymentMode || effectivePaymentMode,
      };
      setSettledReceiptOverride(resolvedReceiptOverride);

      setSettledSuccess(true);
      onSettled(order.id);

      // Auto-print receipt if configured (using authoritative server totals; respects silent-only preference)
      if (autoPrintReceipt) {
        handlePrintReceipt(resolvedReceiptOverride, true);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to settle order. Please check connection.');
    } finally {
      setIsSettling(false);
    }
  };

  const buildReceiptData = (override?: { grandTotal?: number; paymentMode?: string }): ReceiptData => {
    const restCfg = usePosCatalogStore.getState().restaurantConfig;
    const baseReceipt = buildOrderReceiptData(order, {
      restaurantConfig: restCfg,
      activeRestaurant,
      customFooter,
    });
    const isPlatformBilled = isPlatformBilledOrderType({
      orderType: baseReceipt.orderType,
      orderTypeId: order.orderTypeId,
      isDeliveryOrder: order.isDeliveryOrder,
      isEcoSection95: order.isEcoSection95,
      billedByPlatform: baseReceipt.billedByPlatform,
    });
    const isQrSuppressed = isUpiQrSuppressedOrderType({
      orderType: baseReceipt.orderType,
      orderTypeId: order.orderTypeId,
      isDeliveryOrder: order.isDeliveryOrder,
      isEcoSection95: order.isEcoSection95,
      billedByPlatform: baseReceipt.billedByPlatform,
    });
    return {
      ...baseReceipt,
      customerName: companyName.trim() || baseReceipt.customerName,
      discountAmount,
      grandTotal: override?.grandTotal ?? settledReceiptOverride?.grandTotal ?? payableAmount,
      paymentMode:
        override?.paymentMode ??
        settledReceiptOverride?.paymentMode ??
        (paymentMode === 'SPLIT'
          ? `SPLIT (Cash ₹${numSplitCash} + ${splitDigitalMode} ₹${numSplitDigital})`
          : paymentMode),
      tenderedAmount: paymentMode === 'CASH' ? numericTendered : undefined,
      changeAmount: paymentMode === 'CASH' ? changeToReturn : undefined,
      date: new Date().toLocaleString('en-IN'),
      showUpiQr:
        !isQrSuppressed &&
        restCfg?.printUpiQrOnReceipts !== false &&
        (activeRestaurant as any)?.printUpiQrOnReceipts !== false,
    };
  };

  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);

  const handlePrintReceipt = (
    override?: { grandTotal?: number; paymentMode?: string },
    isAuto = false
  ) => {
    WebPrinterService.printReceipt(buildReceiptData(override), paperWidth, {
      isAuto,
      allowBrowserFallback: allowBrowserPopupOnAutoPrint,
      dedupKey: `settle:${order.id}`,
    }).catch((err) =>
      console.warn('Print receipt error:', err)
    );
  };

  const handleShareWhatsApp = () => {
    setShowWhatsAppModal(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-2xl max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
        {!settledSuccess ? (
          <div className="space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Receipt className="h-5 w-5 text-[#E87916]" />
                  <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                    Settle Bill • Order #{order.id}
                  </h3>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  {order.tableName || order.orderTypeName || 'Counter'} • {order.customerName || 'Walk-in Guest'}
                  {headerPhone.displayPhone ? ` • ${headerPhone.displayPhone}` : ''}
                </p>
              </div>
              <button
                onClick={onClose}
                className="rounded-xl p-1.5 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <DeliveryDetailsCard order={order} variant="compact" />
            <CustomerContactBar order={order} variant="compact" />

            {errorMsg && (
              <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626] font-semibold">
                {errorMsg}
              </div>
            )}

            {isOrderAlreadyPaid && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 p-3 text-xs text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Payment already received via <strong>{order.paymentMode || 'ONLINE'}</strong>.
                  Keep the same mode unless you are correcting it.
                </span>
              </div>
            )}

            {/* Total Payable Display & Discount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E87916]/25 bg-[#FFEBD6]/60 dark:bg-[#E87916]/15 p-4 flex flex-col justify-center">
                <span className="text-[11px] font-bold uppercase text-[#E87916]">
                  Payable Total
                </span>
                <span className="text-3xl font-extrabold text-[#E87916] tabular-nums">
                  ₹{payableAmount}
                </span>
                {discountAmount > 0 && (
                  <span className="text-[10px] text-[#087A50] font-bold mt-0.5 tabular-nums">
                    Discount Applied: ₹{discountAmount}
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                  Discount (₹ Optional)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#64748B]">₹</span>
                  <input
                    type="number"
                    min="0"
                    max={originalTotal}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-8 pr-3 py-3 text-sm font-bold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div>
              <label className="block text-xs font-semibold text-[#64748B] uppercase mb-2">
                Payment Method
              </label>
              <div className="grid grid-cols-5 gap-2">
                {(['CASH', 'UPI', 'CARD', 'DUE', 'SPLIT'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setPaymentMode(mode);
                      setShowUpiQr(mode === 'UPI');
                    }}
                    className={`rounded-xl border py-2.5 text-xs font-bold transition-all ${
                      paymentMode === mode
                        ? 'border-transparent bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-md shadow-[#E87916]/20'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/40'
                    }`}
                  >
                    {mode === 'SPLIT' ? 'SPLIT ⚡' : mode}
                  </button>
                ))}
              </div>
            </div>

            {/* SPLIT Payment Configuration */}
            {paymentMode === 'SPLIT' && (
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#E87916] uppercase flex items-center gap-1.5">
                    <Split className="h-4 w-4" />
                    <span>Split Settlement</span>
                  </span>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full tabular-nums ${
                      isSplitBalanced
                        ? 'bg-[#EDF9F0] text-[#087A50]'
                        : 'bg-[#FEF2F2] text-[#DC2626]'
                    }`}
                  >
                    {isSplitBalanced
                      ? 'Balanced (₹' + splitTotal + ')'
                      : `Difference: ₹${(payableAmount - splitTotal).toFixed(2)}`}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                      Cash Portion (₹)
                    </label>
                    <input
                      type="number"
                      value={splitCash}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSplitCash(val);
                        const c = parseFloat(val) || 0;
                        setSplitDigital(String(Math.max(0, payableAmount - c)));
                      }}
                      className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                      Digital Portion ({splitDigitalMode}) (₹)
                    </label>
                    <input
                      type="number"
                      value={splitDigital}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSplitDigital(val);
                        const d = parseFloat(val) || 0;
                        setSplitCash(String(Math.max(0, payableAmount - d)));
                      }}
                      className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSplitDigitalMode('UPI')}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold border ${
                      splitDigitalMode === 'UPI'
                        ? 'border-[#E87916] bg-[#FFEBD6] text-[#E87916]'
                        : 'border-[#E8E5DF] text-[#64748B]'
                    }`}
                  >
                    Digital via UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitDigitalMode('CARD')}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold border ${
                      splitDigitalMode === 'CARD'
                        ? 'border-[#E87916] bg-[#FFEBD6] text-[#E87916]'
                        : 'border-[#E8E5DF] text-[#64748B]'
                    }`}
                  >
                    Digital via Card
                  </button>
                </div>
              </div>
            )}

            {/* Dynamic UPI QR Code Display (When UPI or Split UPI selected) */}
            {(paymentMode === 'UPI' || (paymentMode === 'SPLIT' && splitDigitalMode === 'UPI')) && (
              <div className="rounded-2xl border border-dashed border-[#E87916]/50 bg-[#FFEBD6]/35 dark:bg-[#E87916]/10 p-4 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#E87916]">
                    <QrCode className="h-4 w-4" />
                    <span>Scan Counter UPI QR</span>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    Pay exact ₹{upiPayable} via PhonePe, GPay, or Paytm
                  </p>
                  <p className="text-[10px] font-mono text-[#64748B] opacity-80 truncate max-w-[200px]">
                    {upiId ? `UPI ID: ${upiId}` : 'Configure UPI ID in Settings → Bank & Payments'}
                  </p>
                </div>

                {upiQrDataUrl ? (
                  <div className="bg-white p-2 rounded-xl shadow-sm border border-[#E8E5DF] shrink-0">
                    <img
                      src={upiQrDataUrl}
                      alt="UPI QR Code"
                      className="h-24 w-24 object-contain"
                    />
                  </div>
                ) : (
                  <div className="h-24 w-24 rounded-xl border border-dashed border-[#E87916]/40 bg-white/70 dark:bg-[#11151B] flex items-center justify-center text-[10px] text-center text-[#64748B] px-2 shrink-0">
                    {upiId ? 'Generating QR...' : 'No UPI ID set'}
                  </div>
                )}
              </div>
            )}

            {/* Cash Tendered & Change Return */}
            {paymentMode === 'CASH' && (
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
                    Cash Tendered by Customer
                  </label>
                  {tenderedInput !== '' && !isNaN(parseFloat(tenderedInput)) && (
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full tabular-nums ${
                        parseFloat(tenderedInput) >= payableAmount
                          ? 'bg-[#EDF9F0] text-[#087A50] dark:text-emerald-400'
                          : 'bg-[#FEF2F2] text-[#DC2626] dark:text-red-400'
                      }`}
                    >
                      {parseFloat(tenderedInput) >= payableAmount
                        ? `Change: ₹${changeToReturn.toFixed(2)}`
                        : `Short: ₹${(payableAmount - parseFloat(tenderedInput)).toFixed(2)}`}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-xs text-[#E87916]">₹</span>
                  <input
                    type="number"
                    value={tenderedInput}
                    onChange={(e) => setTenderedInput(e.target.value)}
                    placeholder={String(payableAmount)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] pl-8 pr-3 py-2 text-sm font-bold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] tabular-nums"
                  />
                </div>

                {/* Quick Cash Preset Chips */}
                <div className="flex flex-wrap gap-1.5 pt-1 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setTenderedInput(payableAmount.toFixed(0))}
                    className="rounded-lg border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-2.5 py-1 text-xs font-bold text-[#E87916] hover:opacity-90"
                  >
                    Exact (₹{payableAmount})
                  </button>
                  {[
                    Math.ceil((payableAmount + 1) / 50) * 50,
                    Math.ceil((payableAmount + 1) / 100) * 100,
                    500,
                    1000,
                    2000,
                  ]
                    .filter((val, idx, arr) => val > payableAmount && arr.indexOf(val) === idx)
                    .slice(0, 3)
                    .map((val) => (
                      <button
                        key={`settle-chip-${val}`}
                        type="button"
                        onClick={() => setTenderedInput(val.toString())}
                        className="rounded-lg border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-2.5 py-1 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]"
                      >
                        ₹{val}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* B2B Corporate Invoice Accordion */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3">
              <button
                type="button"
                onClick={() => setShowB2bFields(!showB2bFields)}
                className="flex items-center justify-between w-full text-xs font-bold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]"
              >
                <div className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[#E87916]" />
                  <span>B2B Corporate Invoice (Customer GSTIN)</span>
                </div>
                {showB2bFields ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showB2bFields && (
                <div className="grid grid-cols-2 gap-2.5 pt-3 mt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                  <div>
                    <label className="block text-[10px] font-semibold text-[#64748B] uppercase mb-1">
                      Company Name
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Acme Infotech Pvt Ltd"
                      className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-1.5 text-xs text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-[#64748B] uppercase mb-1">
                      Customer GSTIN (15 Digits)
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={customerGstin}
                      onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                      placeholder="e.g. 29ABCDE1234F1Z5"
                      className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-1.5 text-xs font-mono text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Optional Staff OTP Bypass for Delivery / Self-Pickup */}
            {needsHandoverOtp && (
              <label className="flex items-start gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceSettle}
                  onChange={(e) => setForceSettle(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#087A50]"
                />
                <div className="text-xs space-y-0.5">
                  <span className="font-bold text-amber-900 dark:text-amber-200 block">
                    Close &amp; Mark Settled now (skip handover OTP)
                  </span>
                  <span className="text-[11px] text-amber-800/80 dark:text-amber-300/80 block">
                    Optional for Owner / Cashier. If unchecked, payment is recorded and the order stays active until handover OTP is verified.
                  </span>
                </div>
              </label>
            )}

            {/* Action Buttons */}
            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] py-3 text-xs font-semibold text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSettling}
                onClick={handleSettle}
                className="flex-2 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#087A50] to-[#063D30] py-3 text-xs font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50 transition-opacity"
              >
                <span>{isSettling ? 'Settling Bill...' : `Confirm & Collect ₹${payableAmount}`}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          /* Settlement Complete Screen */
          <div className="flex flex-col items-center text-center space-y-4 py-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDF9F0] text-[#087A50]">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <h3 className="text-xl font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                Bill Settled Successfully!
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 tabular-nums">
                Order #{order.id} • {paymentMode} • Total ₹{payableAmount}
              </p>
              {order.tableId && (
                <span className="inline-block mt-2 rounded-full bg-[#EDF9F0] border border-[#CBEAD4] px-3 py-1 text-[11px] font-bold text-[#087A50]">
                  {order.tableName || `Table ${order.tableId}`} is now Available
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full pt-4">
              <button
                onClick={() => handlePrintReceipt()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 py-2.5 text-xs font-bold text-[#E87916] hover:opacity-90 transition-opacity"
              >
                <Printer className="h-4 w-4" />
                <span>Print Receipt</span>
              </button>
              <button
                onClick={handleShareWhatsApp}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#CBEAD4] bg-[#EDF9F0] py-2.5 text-xs font-bold text-[#087A50] hover:opacity-90 transition-opacity"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
              </button>
              <button
                onClick={onClose}
                className="flex items-center justify-center rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] py-2.5 text-xs font-bold text-white shadow-md hover:opacity-95 transition-opacity"
              >
                <span>Done</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {showWhatsAppModal && (
        <WhatsAppShareModal
          isOpen={showWhatsAppModal}
          onClose={() => setShowWhatsAppModal(false)}
          order={order}
        />
      )}
    </div>
  );
}
