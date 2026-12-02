'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { QrCode, Printer, X, Download, Copy, Check, Clock, RefreshCw, Sparkles } from 'lucide-react';
import { WebTableQrService, TableQrResponseDTO } from '@/services/tableQrService';

interface TableQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  tableId: number;
  tableNumber: string;
  restaurantName: string;
  restaurantId: number;
}

export function TableQrModal({
  isOpen,
  onClose,
  tableId,
  tableNumber,
  restaurantName,
  restaurantId,
}: TableQrModalProps) {
  const [mode, setMode] = useState<'rolling' | 'sticker'>('rolling');
  const [qrData, setQrData] = useState<TableQrResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(900); // 15 mins in seconds

  const loadQr = useCallback(async () => {
    if (!tableId) return;
    setLoading(true);
    try {
      if (mode === 'rolling') {
        const data = await WebTableQrService.getRollingTableQr(tableId, 15);
        setQrData(data);
        setTimeLeft(data?.ttlSeconds ?? 900);
      } else {
        const data = await WebTableQrService.getTableQr(tableId, restaurantId);
        setQrData(data);
        setTimeLeft(0);
      }
    } finally {
      setLoading(false);
    }
  }, [tableId, restaurantId, mode]);

  useEffect(() => {
    if (!isOpen || !tableId) return;
    loadQr();
  }, [isOpen, tableId, mode, loadQr]);

  // Rolling countdown timer
  useEffect(() => {
    if (!isOpen || mode !== 'rolling' || timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Auto refresh QR when expired
          loadQr();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen, mode, timeLeft, loadQr]);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const customerUrl = qrData?.qrUrl || `${process.env.NEXT_PUBLIC_CUSTOMER_ORDERING_BASE_URL || 'https://lemon-mud-097d55a00.7.azurestaticapps.net'}?restId=${restaurantId}&table=${tableNumber}`;
  const qrImageSrc = qrData?.qrCodeBase64
    ? (qrData.qrCodeBase64.startsWith('data:') ? qrData.qrCodeBase64 : `data:image/png;base64,${qrData.qrCodeBase64}`)
    : `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(customerUrl)}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(customerUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert(`Direct Order URL:\n${customerUrl}`);
    }
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = qrImageSrc;
    a.download = `${restaurantName.replace(/\s+/g, '_')}_Table_${tableNumber}_${mode}_QR.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916]">
              <QrCode className="h-4 w-4" />
            </div>
            <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC] truncate">
              Table #{tableNumber} QR
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#64748B] hover:bg-black/5 dark:hover:bg-white/5 shrink-0 transition-colors"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Mode Selector */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F8F7F4] dark:bg-[#11151B] p-1 border border-[#E8E5DF] dark:border-[#26323E] text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode('rolling')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg whitespace-nowrap transition-all ${
                mode === 'rolling'
                  ? 'bg-white dark:bg-[#161B22] text-[#E87916] shadow-sm border border-[#E8E5DF] dark:border-[#26323E]'
                  : 'text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Dynamic (15m TTL)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('sticker')}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg whitespace-nowrap transition-all ${
                mode === 'sticker'
                  ? 'bg-white dark:bg-[#161B22] text-[#E87916] shadow-sm border border-[#E8E5DF] dark:border-[#26323E]'
                  : 'text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
              }`}
            >
              <Printer className="h-3.5 w-3.5 shrink-0" />
              <span>Print Sticker</span>
            </button>
          </div>

          {/* Expiry Banner / Info */}
          {mode === 'rolling' ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FFEBD6]/55 dark:bg-amber-950/30 border border-[#E87916]/25 dark:border-amber-800/40 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-1.5 text-[#B45309] dark:text-amber-400 font-semibold min-w-0">
                <Clock className="h-4 w-4 shrink-0" />
                <span className="truncate">Valid for order claim:</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono font-extrabold text-[#B45309] dark:text-amber-300 tabular-nums">
                  {formatCountdown(timeLeft)}
                </span>
                <button
                  type="button"
                  onClick={loadQr}
                  className="p-1 hover:bg-[#FFEBD6] rounded-lg text-[#B45309] dark:hover:bg-amber-900 transition-colors"
                  title="Refresh QR"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#EDF9F0] dark:bg-emerald-950/30 border border-[#CBEAD4] dark:border-emerald-800/40 px-3.5 py-2.5 text-[11px] text-[#087A50] dark:text-emerald-300 leading-relaxed">
              📌 <strong>Physical Sticker QR:</strong> Valid for 15 minutes upon initial guest scan; automatically stays active once order is confirmed until the bill is settled or cancelled.
            </div>
          )}

          {/* Printable Standee / Sticker Preview */}
          <div
            id="printable-table-qr"
            className="rounded-2xl border-2 border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#161D26] p-5 text-center shadow-md space-y-3"
          >
            <div className="space-y-1.5">
              <span className="inline-block max-w-full truncate text-[10px] font-black uppercase tracking-wider text-[#92400E] dark:text-[#FDE68A] bg-[#FEF3C7] dark:bg-[#78350F]/40 px-3 py-1 rounded-full border border-[#F59E0B]">
                {restaurantName}
              </span>
              <h4 className="text-xl sm:text-2xl font-black text-[#0B1320] dark:text-[#FFFFFF] tracking-tight">
                TABLE #{tableNumber}
              </h4>
            </div>

            <div className="relative mx-auto w-fit p-3 bg-white rounded-2xl shadow-xs border-2 border-[#CBD5E1]">
              <div className="relative flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrImageSrc}
                  alt={`Table ${tableNumber} QR`}
                  className={`h-40 w-40 object-contain ${loading ? 'opacity-40 animate-pulse' : ''}`}
                />
                {/* Small, perfectly fitted circular Panda emblem with protective halo ring */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center h-9 w-9 rounded-full bg-white border-2 border-[#DE8626] shadow-sm p-1 pointer-events-none ring-4 ring-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/brand/panda_chef_clean.png"
                    alt="Panda"
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-0.5">
              <p className="text-xs font-extrabold text-[#0B1320] dark:text-[#FFFFFF]">Scan to View Menu & Order</p>
              <p className="text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1]">
                {mode === 'rolling' ? 'Valid until bill settlement' : 'Contactless Digital Dining'}
              </p>
            </div>

            {/* Footer - Mention Powered by Menza */}
            <div className="pt-2 border-t border-[#CBD5E1] dark:border-[#334155] flex flex-col items-center justify-center gap-0.5">
              <div className="flex items-center gap-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/menza_logo_clean.png"
                  alt="Menza"
                  className="h-3.5 w-3.5 object-contain"
                />
                <span>Powered by <strong className="font-black text-[#DE8626]">Menza</strong></span>
              </div>
              <p className="text-[10px] font-bold text-[#334155] dark:text-[#CBD5E1]">
                Smart Dining. Seamless Ordering.
              </p>
            </div>
          </div>

          {/* Quick Share Link */}
          <div className="flex items-center gap-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-2 text-xs">
            <input
              type="text"
              readOnly
              value={customerUrl}
              className="flex-1 min-w-0 bg-transparent text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] outline-none truncate px-1"
            />
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex items-center gap-1 rounded-lg bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] px-2.5 py-1.5 text-[10px] font-bold text-[#E87916] hover:bg-black/5 dark:hover:bg-white/5 shrink-0 whitespace-nowrap transition-colors"
            >
              {copied ? <Check className="h-3 w-3 text-[#16A34A]" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Pinned Modal Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownload}
            className="shrink-0 flex items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-2.5 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/50 whitespace-nowrap transition-colors"
            title="Download QR Image"
          >
            <Download className="h-4 w-4 text-[#E87916] shrink-0" />
            <span>Download</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 min-w-0 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-4 py-2.5 text-xs font-bold text-white shadow-md whitespace-nowrap transition-all"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>Print {mode === 'sticker' ? 'Sticker' : 'QR'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="shrink-0 px-3.5 py-2.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-xs font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] whitespace-nowrap transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
