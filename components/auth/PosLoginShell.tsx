'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Clock,
  Wifi,
  WifiOff,
  Printer,
  Maximize2,
  Minimize2,
  Settings,
  RefreshCw,
  Calculator,
  UtensilsCrossed,
  ShoppingBag,
  Bike,
  BarChart3,
  Database,
  Sun,
  Moon,
  HelpCircle,
  Bluetooth,
  RotateCcw,
} from 'lucide-react';
import { MenzaLogo } from '@/components/common/MenzaLogo';
import { WebPrinterService } from '@/services/webPrinterService';
import { useWebTheme } from '@/components/theme/ThemeProvider';

interface PosLoginShellProps {
  isOverlay?: boolean;
  restaurantName: string;
  restaurantSubtitle?: string;
  currentTime: string;
  title?: string;
  subtitle?: string;
  onHelpClick?: () => void;
  footerActions?: React.ReactNode;
  children: React.ReactNode;
}

const POS_FEATURES = [
  { label: 'Quick Billing', icon: Calculator },
  { label: 'Table Service', icon: UtensilsCrossed },
  { label: 'Takeaway', icon: ShoppingBag },
  { label: 'Delivery', icon: Bike },
  { label: 'Reports', icon: BarChart3 },
];

export const PosLoginShell: React.FC<PosLoginShellProps> = ({
  isOverlay = false,
  restaurantName,
  restaurantSubtitle = 'Terminal Active',
  currentTime,
  title = 'Staff Login',
  subtitle = 'Enter your PIN to continue',
  onHelpClick,
  footerActions,
  children,
}) => {
  const { toggleTheme, isDark } = useWebTheme();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [activePopover, setActivePopover] = useState<'network' | 'printer' | 'settings' | null>(null);
  const [printerStatus, setPrinterStatus] = useState({
    channel: 'auto',
    bleConnected: false,
    hasSavedBle: false,
    serialConnected: false,
    deviceName: null as string | null,
    reconnecting: false,
  });
  const headerActionsRef = useRef<HTMLDivElement>(null);

  const syncPrinterState = () => {
    setPrinterStatus((prev) => ({
      ...prev,
      channel: WebPrinterService.getPrintChannel(),
      bleConnected: WebPrinterService.isBluetoothConnected(),
      hasSavedBle: WebPrinterService.hasSavedBluetoothDevice(),
      serialConnected: WebPrinterService.isSerialConnected(),
      deviceName: WebPrinterService.getConnectedBluetoothDeviceName(),
    }));
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    syncPrinterState();
    const unsubPrinter = WebPrinterService.onBluetoothStatusChange(() => syncPrinterState());
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const handleOutside = (e: MouseEvent) => {
      if (headerActionsRef.current && !headerActionsRef.current.contains(e.target as Node)) {
        setActivePopover(null);
      }
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('mousedown', handleOutside);
    return () => {
      unsubPrinter();
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, []);

  const handleReconnectPrinter = async () => {
    setPrinterStatus((p) => ({ ...p, reconnecting: true }));
    try {
      await WebPrinterService.reconnectBluetooth();
    } catch {}
    syncPrinterState();
    setPrinterStatus((p) => ({ ...p, reconnecting: false }));
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {}
  };

  const isPrinterConnected = printerStatus.bleConnected || printerStatus.serialConnected;
  const channelLabel =
    printerStatus.channel === 'web_bluetooth'
      ? 'Web Bluetooth BLE'
      : printerStatus.channel === 'rawbt'
      ? 'Android RawBT'
      : printerStatus.channel === 'web_serial'
      ? 'USB / COM Serial'
      : printerStatus.channel === 'browser_spooler'
      ? 'Browser Spooler'
      : 'Auto Smart Print';

  return (
    <div
      className={`flex min-h-[100dvh] w-full flex-col justify-between select-none transition-colors ${
        isOverlay
          ? 'fixed inset-0 z-50 overflow-y-auto bg-[#F8F7F4] dark:bg-[#0E1217]'
          : 'relative overflow-x-hidden bg-[#F8F7F4] dark:bg-[#0E1217]'
      }`}
    >
      {/* Blurred Restaurant Ambiance Canvas Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center scale-105 blur-[4px] opacity-85 dark:opacity-25"
        style={{ backgroundImage: "url('/brand/pos_login_ambient_bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#063D30]/15 via-[#F8F7F4]/40 to-[#F8F7F4]/85 dark:from-[#063D30]/50 dark:via-[#0E1217]/80 dark:to-[#0E1217]/95"
      />

      {/* 1. TOP DARK FOREST-GREEN SUITE HEADER */}
      <header className="relative z-20 flex h-14 sm:h-15 w-full items-center justify-between gap-2 border-b border-[#042D23] bg-[#063D30] px-3 sm:px-6 text-white shadow-sm shrink-0">
        {/* Left: Menza Brand Mark */}
        <div className="flex items-center gap-2.5 shrink-0">
          <MenzaLogo variant="badge" className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <span className="block text-sm sm:text-base font-extrabold tracking-tight text-white leading-none whitespace-nowrap">
              Menza
            </span>
            <span className="mt-0.5 block text-[9px] sm:text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-[#F59E0B] leading-none whitespace-nowrap">
              Restaurant Suite
            </span>
          </div>
        </div>

        {/* Right: Active Terminal Pill, Live Clock & Utilities */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Active Outlet Status Pill */}
          <div className="hidden sm:flex items-center gap-2 rounded-full border border-white/15 bg-[#042D23]/90 px-3 py-1">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                isOnline ? 'bg-[#22C55E] animate-pulse' : 'bg-[#F59E0B]'
              }`}
            />
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] sm:text-xs font-extrabold text-white truncate max-w-[120px] sm:max-w-[200px]">
                {restaurantName}
              </p>
              <p className="hidden sm:block text-[9.5px] font-medium text-white/65 truncate max-w-[180px]">
                {restaurantSubtitle}
              </p>
            </div>
          </div>

          {/* Live Terminal Clock Pill */}
          {currentTime && (
            <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-white/15 bg-[#042D23]/90 px-3 py-1.5 text-xs font-bold text-white tabular-nums">
              <Clock className="h-3.5 w-3.5 text-white/75 shrink-0" />
              <span>{currentTime}</span>
            </div>
          )}

          {/* Header Utility Icons */}
          <div className="relative flex items-center gap-1 sm:gap-1.5 pl-0.5" ref={headerActionsRef}>
            {/* Network Status Button */}
            <button
              type="button"
              onClick={() => setActivePopover((p) => (p === 'network' ? null : 'network'))}
              className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                activePopover === 'network'
                  ? 'bg-white/20 text-white'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
              title={isOnline ? 'Network Connected' : 'Offline Mode'}
              aria-label="Network Status"
            >
              {isOnline ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4 text-amber-300" />}
              <span
                className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                  isOnline ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
                }`}
              />
            </button>

            {/* Thermal Printer Status Button */}
            <button
              type="button"
              onClick={() => {
                syncPrinterState();
                setActivePopover((p) => (p === 'printer' ? null : 'printer'));
              }}
              className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                activePopover === 'printer'
                  ? 'bg-white/20 text-white'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
              title="Printer Status & Test"
              aria-label="Printer Status"
            >
              <Printer className="h-4 w-4" />
              <span
                className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                  isPrinterConnected
                    ? 'bg-[#22C55E]'
                    : printerStatus.hasSavedBle
                    ? 'bg-[#F59E0B]'
                    : 'bg-white/40'
                }`}
              />
            </button>

            {/* Fullscreen Toggle Button */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-xl text-white/85 hover:bg-white/10 hover:text-white transition-colors"
              title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            {/* Settings / Terminal Controls Button */}
            <button
              type="button"
              onClick={() => setActivePopover((p) => (p === 'settings' ? null : 'settings'))}
              className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                activePopover === 'settings'
                  ? 'bg-white/20 text-white'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
              title="Terminal Controls & Help"
              aria-label="Terminal Settings"
            >
              <Settings className="h-4 w-4" />
            </button>

            {/* Header Popovers */}
            {activePopover === 'network' && (
              <div className="absolute right-0 top-11 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-3.5 text-[#172033] dark:text-[#F8FAFC] shadow-2xl z-50 space-y-2.5 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">Network Connection</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isOnline
                        ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4]'
                        : 'bg-[#FFEBD6] text-[#B45309] border border-[#E87916]/30'
                    }`}
                  >
                    {isOnline ? 'Online' : 'Offline'}
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {isOnline
                    ? 'Browser is connected to the Menza Cloud POS gateway.'
                    : 'No internet detected. Check local Wi-Fi or LAN connection.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
                    window.location.reload();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] py-2 text-xs font-bold hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh Terminal Connection</span>
                </button>
              </div>
            )}

            {activePopover === 'printer' && (
              <div className="absolute right-0 top-11 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-3.5 text-[#172033] dark:text-[#F8FAFC] shadow-2xl z-50 space-y-2.5 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold flex items-center gap-1.5">
                    <Printer className="h-3.5 w-3.5 text-[#E87916]" />
                    <span>Thermal Printer Status</span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isPrinterConnected
                        ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4]'
                        : printerStatus.hasSavedBle
                        ? 'bg-[#FFEBD6] text-[#B45309] border border-[#E87916]/30'
                        : 'bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] border border-[#E8E5DF] dark:border-[#26323E]'
                    }`}
                  >
                    {isPrinterConnected ? 'Connected' : printerStatus.hasSavedBle ? 'Saved (Offline)' : 'Standby'}
                  </span>
                </div>

                <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] p-2.5 text-[11px] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Mode:</span>
                    <span className="font-bold">{channelLabel}</span>
                  </div>
                  {printerStatus.deviceName && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#64748B]">Device:</span>
                      <span className="font-bold truncate">{printerStatus.deviceName}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  {printerStatus.hasSavedBle && !printerStatus.bleConnected && (
                    <button
                      type="button"
                      disabled={printerStatus.reconnecting}
                      onClick={handleReconnectPrinter}
                      className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] py-2 text-xs font-bold text-white shadow-xs disabled:opacity-60"
                    >
                      <Bluetooth className="h-3.5 w-3.5" />
                      <span>{printerStatus.reconnecting ? 'Reconnecting...' : 'Reconnect Bluetooth Printer'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActivePopover(null);
                      if (typeof window !== 'undefined') window.print();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] py-2 text-xs font-bold hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Open Print Dialog Check</span>
                  </button>
                </div>
              </div>
            )}

            {activePopover === 'settings' && (
              <div className="absolute right-0 top-11 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-2 text-[#172033] dark:text-[#F8FAFC] shadow-2xl z-50 space-y-1 animate-in fade-in zoom-in-95 duration-150">
                <button
                  type="button"
                  onClick={() => {
                    toggleTheme();
                    setActivePopover(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
                >
                  <span className="flex items-center gap-2">
                    {isDark ? <Sun className="h-3.5 w-3.5 text-[#F59E0B]" /> : <Moon className="h-3.5 w-3.5 text-[#64748B]" />}
                    <span>Switch to {isDark ? 'Light' : 'Dark'} Mode</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivePopover(null);
                    toggleFullscreen();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5 text-[#E87916]" /> : <Maximize2 className="h-3.5 w-3.5 text-[#E87916]" />}
                  <span>{isFullscreen ? 'Exit Fullscreen' : 'Enter Kiosk Fullscreen'}</span>
                </button>

                {onHelpClick && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePopover(null);
                      onHelpClick();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-[#087A50]" />
                    <span>Staff PIN Guide & Shortcuts</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#64748B]" />
                  <span>Reload Terminal</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. CENTERED SPLIT LOGIN WORKSPACE */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-[960px] rounded-[28px] border border-white/75 dark:border-[#26323E] bg-[#FAF9F6] dark:bg-[#161B22] shadow-2xl shadow-[#063D30]/15 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT: DARK FOREST-GREEN BRAND & CULINARY SHOWCASE PANEL */}
          <div className="relative lg:col-span-6 flex flex-col justify-between bg-[#063D30] text-white p-6 sm:p-8 lg:min-h-[550px] overflow-hidden">
            {/* Ambient warm dining glow & editorial texture */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(90% 60% at 85% 95%, rgba(232,121,22,0.34) 0%, rgba(8,122,80,0.30) 42%, transparent 74%), radial-gradient(80% 55% at 15% 15%, rgba(16,185,129,0.22) 0%, transparent 65%), linear-gradient(180deg, #063D30 0%, #053328 55%, #03221B 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-12 left-0 right-0 h-56 opacity-25 bg-cover bg-center mix-blend-luminosity"
              style={{ backgroundImage: "url('/brand/pos_login_ambient_bg.jpg')" }}
            />

            {/* Brand Mark + Headline */}
            <div className="relative z-10 flex flex-col items-start">
              {/* Signature Crisp Menza Cloche + QR Brand Logo */}
              <div className="self-center lg:self-start mb-5 sm:mb-6">
                <MenzaLogo variant="full" theme="dark" />
              </div>

              {/* Hero Copy */}
              <h2 className="text-2xl sm:text-[32px] font-black tracking-tight text-white leading-tight">
                Restaurant POS
              </h2>
              <p className="mt-1.5 text-xs sm:text-[13px] font-medium text-white/80">
                Faster Billing • Table Service • Takeaway • Delivery
              </p>
              <div className="mt-3.5 h-1 w-14 rounded-full bg-gradient-to-r from-[#FF7E0F] to-[#F59E0B]" />
            </div>

            {/* Bottom Operational Capabilities Highlight Strip */}
            <div className="relative z-10 mt-6 lg:mt-8">
              <div className="hidden lg:flex items-center justify-between mb-4 rounded-2xl border border-white/10 bg-white/[0.06] backdrop-blur-md px-4 py-3">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#F59E0B]">
                    Enterprise Suite Ready
                  </p>
                  <p className="text-xs font-semibold text-white/90 mt-0.5">
                    Real-time KOT routing, table tabs & instant GST settlement
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#16A34A]/25 border border-[#22C55E]/40 px-2.5 py-0.5 text-[10px] font-extrabold text-[#4ADE80]">
                  LIVE SYNC
                </span>
              </div>

              <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-5 gap-1.5 sm:gap-2">
                {POS_FEATURES.map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.label}
                      className="flex flex-col items-center justify-center rounded-xl border border-white/15 bg-[#042D23]/75 backdrop-blur-md px-1 py-2.5 text-center"
                    >
                      <Icon className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-white/90 mb-1 shrink-0" />
                      <span className="text-[9.5px] sm:text-[10px] font-bold text-white/90 leading-tight">
                        {feat.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT: CLEAN WARM-CREAM AUTHENTICATION PANEL */}
          <div className="lg:col-span-6 flex flex-col justify-center bg-[#FAF9F6] dark:bg-[#161B22] p-5 sm:p-8">
            <div className="w-full max-w-[390px] mx-auto flex flex-col items-center">
              <div className="text-center mb-4">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                  {title}
                </h1>
                <p className="mt-0.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                  {subtitle}
                </p>
              </div>

              {children}
            </div>
          </div>
        </div>
      </main>

      {/* 3. BOTTOM ENTERPRISE STATUS BAR */}
      <footer className="relative z-20 w-full border-t border-[#E8E5DF] dark:border-[#26323E] bg-white/95 dark:bg-[#161B22]/95 px-4 sm:px-6 py-2.5 shrink-0">
        <div className="mx-auto max-w-[1400px] flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-[#64748B] dark:text-[#94A3B8]">
            {footerActions}

            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold">
              <Database className="h-3.5 w-3.5 text-[#64748B]" />
              <span>MenzaPOS • Order • Dine • Delight</span>
            </div>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
              isOnline
                ? 'border-[#CBEAD4] bg-[#EDF9F0] text-[#087A50] dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-400'
                : 'border-[#E87916]/30 bg-[#FFEBD6] text-[#B45309] dark:bg-amber-950/30 dark:text-amber-300'
            }`}
          >
            <RefreshCw className="h-3 w-3 shrink-0" />
            <span>{isOnline ? 'Connected & Synced' : 'Offline Mode'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
