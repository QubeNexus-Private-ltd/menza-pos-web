'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  CreditCard,
  ArrowLeft,
  Save,
  Check,
  Building2,
  ShieldCheck,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  QrCode,
  RefreshCw,
  ExternalLink,
  Unlink,
  Zap,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { RazorpayOnboardingPrepPanel } from '@/components/settings/RazorpayOnboardingPrepPanel';
import { RazorpayPartnerOnboardingWizardModal } from '@/components/settings/RazorpayPartnerOnboardingWizardModal';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { usePosCatalogStore } from '@/stores/usePosCatalogStore';
import { BankConfigSkeleton } from '@/components/common/Skeleton';
import { FloatingToast, useToast } from '@/components/common/FloatingToast';
import {
  RestaurantBankRemoteDataSource,
  RestaurantBankAccountResponse,
  VerifyBankAccountResponse,
  RazorpayOAuthStatus,
  RazorpayPartnerOnboardingStatus,
} from '@shared/data/datasources/RestaurantBankRemoteDataSource';

const bankDataSource = new RestaurantBankRemoteDataSource();

export default function BankAccountPage() {
  const router = useRouter();
  const { activeRestaurant, restaurants } = useAuthStore();
  const currentRestId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);


  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { toast, showToast, dismissToast } = useToast(4500);
  const [existingAccount, setExistingAccount] = useState<RestaurantBankAccountResponse | null>(null);
  const [verificationResult, setVerificationResult] = useState<VerifyBankAccountResponse | null>(null);
  const [oauthStatus, setOauthStatus] = useState<RazorpayOAuthStatus | null>(null);
  const [partnerOnboardingStatus, setPartnerOnboardingStatus] = useState<RazorpayPartnerOnboardingStatus | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [inviteCopying, setInviteCopying] = useState(false);

  // Form Fields
  const [accountNumber, setAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [bankName, setBankName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [printUpiQrOnReceipts, setPrintUpiQrOnReceipts] = useState(true);

  // Clean slate upon restaurant switch
  useEffect(() => {
    setExistingAccount(null);
    setOauthStatus(null);
    setPartnerOnboardingStatus(null);
    setWizardOpen(false);
    setAccountHolder('');
    setAccountNumber('');
    setConfirmAccountNumber('');
    setIfsc('');
    setBankName('');
    setUpiId('');
    setLoading(true);
  }, [currentRestId]);


  const gwConfig = bankDataSource.getPaymentGatewayConfig();

  const loadBank = useCallback(async () => {
    if (!currentRestId) return;
    try {
      setLoading(true);
      setErrorMsg(null);
      const [acc, rzpOauth, rzpPartner] = await Promise.all([
        bankDataSource.getBankAccount(currentRestId),
        bankDataSource.getRazorpayOAuthStatus(currentRestId).catch(() => null),
        bankDataSource.getRazorpayPartnerOnboardingStatus(currentRestId).catch(() => null),
      ]);
      if (rzpOauth) {
        setOauthStatus(rzpOauth);
      }
      if (rzpPartner) {
        setPartnerOnboardingStatus(rzpPartner);
      }
      if (acc) {
        setExistingAccount(acc);
        setAccountHolder(acc.accountHolder || '');
        setIfsc(acc.ifsc || '');
        setBankName(acc.bankName || '');
        setUpiId(acc.upiId || '');
        if (acc.printUpiQrOnReceipts !== undefined) {
          setPrintUpiQrOnReceipts(acc.printUpiQrOnReceipts);
        }
      }
    } catch (err: any) {
      console.warn('Bank load error', err);
      setErrorMsg(err?.response?.data?.message || err?.message || 'Could not load existing bank details.');
    } finally {
      setLoading(false);
    }
  }, [currentRestId]);

  useEffect(() => {
    loadBank();
  }, [loadBank]);

  // Handle Razorpay OAuth redirect callback query params
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const oauthResult = params.get('razorpay_oauth');
    if (!oauthResult) return;

    const msg = params.get('message');
    const accId = params.get('accountId');

    if (oauthResult === 'connected') {
      const okMsg = `Razorpay account ${accId ? `(${accId}) ` : ''}connected! Customer online payments will deposit directly into your Razorpay account.`;
      setSuccessMsg(okMsg);
      showToast(okMsg, 'success', 'Razorpay Connected');
      loadBank();
    } else if (oauthResult === 'error') {
      const errText = msg || 'Razorpay authorization was cancelled or failed.';
      setErrorMsg(errText);
      showToast(errText, 'danger', 'Razorpay Connection Failed');
    }

    params.delete('razorpay_oauth');
    params.delete('accountId');
    params.delete('message');
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`;
    window.history.replaceState({}, '', cleanUrl);
  }, [loadBank, showToast]);

  const handleConnectRazorpayOAuth = async () => {
    if (!currentRestId) return;
    try {
      setOauthLoading(true);
      setErrorMsg(null);
      const returnUrl = `${window.location.origin}/settings/bank`;
      const res = await bankDataSource.getRazorpayOAuthAuthorizeUrl(currentRestId, returnUrl);
      if (!res?.authorizeUrl) {
        throw new Error('Unable to generate Razorpay OAuth authorization URL.');
      }
      window.location.href = res.authorizeUrl;
    } catch (err: any) {
      const errMessage = err?.response?.data?.message || err?.message || 'Failed to start Razorpay OAuth connection.';
      setErrorMsg(errMessage);
      showToast(errMessage, 'danger', 'Razorpay Connect Error');
      setOauthLoading(false);
    }
  };

  const handleRefreshRazorpayOAuth = async () => {
    if (!currentRestId) return;
    try {
      setOauthLoading(true);
      setErrorMsg(null);
      const updated = await bankDataSource.refreshRazorpayOAuth(currentRestId);
      setOauthStatus(updated);
      showToast('Razorpay OAuth token refreshed successfully.', 'success', 'Token Refreshed');
    } catch (err: any) {
      const errMessage = err?.response?.data?.message || err?.message || 'Failed to refresh Razorpay OAuth token.';
      setErrorMsg(errMessage);
      showToast(errMessage, 'danger', 'Refresh Failed');
    } finally {
      setOauthLoading(false);
    }
  };

  const handleCopyOwnerConnectLink = async () => {
    if (!currentRestId) return;
    try {
      setInviteCopying(true);
      const returnUrl = `${window.location.origin}/settings/bank`;
      const res = await bankDataSource.createRazorpayOAuthInviteLink(currentRestId, returnUrl, 48);
      if (!res?.inviteUrl) throw new Error('Could not generate connect link.');
      await navigator.clipboard.writeText(res.inviteUrl);
      showToast('48-hour Razorpay connect link copied! Share it with the store owner.', 'success', 'Link Copied');
    } catch (err: any) {
      const errMessage = err?.response?.data?.message || err?.message || 'Failed to generate connect link.';
      setErrorMsg(errMessage);
      showToast(errMessage, 'danger', 'Invite Link Failed');
    } finally {
      setInviteCopying(false);
    }
  };

  const handleDisconnectRazorpayOAuth = async () => {
    if (!currentRestId) return;
    try {
      setOauthLoading(true);
      setErrorMsg(null);
      const updated = await bankDataSource.disconnectRazorpayOAuth(currentRestId);
      setOauthStatus(updated);
      showToast('Razorpay account disconnected. Online checkout for this store is now paused until reconnected.', 'success', 'Disconnected');
    } catch (err: any) {
      const errMessage = err?.response?.data?.message || err?.message || 'Failed to disconnect Razorpay account.';
      setErrorMsg(errMessage);
      showToast(errMessage, 'danger', 'Disconnect Failed');
    } finally {
      setOauthLoading(false);
    }
  };

  const handleVerifyAccount = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanAcct = accountNumber.trim();
    const cleanIfsc = ifsc.trim().toUpperCase();

    if (!cleanAcct) {
      setErrorMsg('Please enter the bank account number first to verify.');
      return;
    }

    if (cleanAcct.length < 9 || cleanAcct.length > 20) {
      setErrorMsg('Bank account numbers must typically be between 9 and 20 digits.');
      return;
    }

    if (confirmAccountNumber.trim() && cleanAcct !== confirmAccountNumber.trim()) {
      setErrorMsg('Bank account numbers do not match.');
      return;
    }

    if (cleanIfsc.length !== 11) {
      setErrorMsg('Please enter a valid 11-character IFSC code (e.g. HDFC0001234).');
      return;
    }

    try {
      setVerifying(true);
      const res = await bankDataSource.verifyBankAccount({
        accountNumber: cleanAcct,
        ifsc: cleanIfsc,
        accountHolder: accountHolder.trim() || undefined,
        restaurantId: currentRestId,
        isRazorpay: gwConfig.isRazorpay,
        gateway: gwConfig.gateway,
      });

      setVerificationResult(res);

      if (res.isValid) {
        if (res.registeredName && !accountHolder.trim()) {
          setAccountHolder(res.registeredName);
        }
        if (res.bankName && !bankName.trim()) {
          setBankName(res.bankName);
        }
      } else {
        setErrorMsg(res.message || 'Verification failed. Please check account number and IFSC.');
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Account verification encountered an error.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentRestId) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    if (!accountNumber.trim()) {
      const msg = 'Please enter bank account number.';
      setErrorMsg(msg);
      showToast(msg, 'warning', 'Missing Field');
      return;
    }

    if (accountNumber.trim() !== confirmAccountNumber.trim()) {
      const msg = 'Bank account numbers do not match.';
      setErrorMsg(msg);
      showToast(msg, 'warning', 'Account Mismatch');
      return;
    }

    if (ifsc.trim().length !== 11) {
      const msg = 'Please enter a valid 11-character IFSC code.';
      setErrorMsg(msg);
      showToast(msg, 'warning', 'Invalid IFSC');
      return;
    }

    if (upiId.trim()) {
      const upiRegex = /^[\w.\-_]{2,256}@[a-zA-Z]{2,64}$/;
      if (!upiRegex.test(upiId.trim())) {
        const msg = 'Please enter a valid UPI ID format (e.g. restaurant@icici or 9876543210@paytm).';
        setErrorMsg(msg);
        showToast(msg, 'warning', 'Invalid UPI ID');
        return;
      }
    }

    try {
      setSaving(true);
      showToast('Saving bank account & UPI settings...', 'loading');

      await bankDataSource.registerBankAccount(currentRestId, {
        accountNumber: accountNumber.trim(),
        accountHolder: accountHolder.trim(),
        ifsc: ifsc.trim().toUpperCase(),
        bankName: bankName.trim() || undefined,
        upiId: upiId.trim() || undefined,
        printUpiQrOnReceipts,
        isRazorpay: gwConfig.isRazorpay,
        gateway: gwConfig.gateway,
      });

      const updated = await bankDataSource.getBankAccount(currentRestId);
      if (updated) {
        setExistingAccount(updated);
        if (updated.upiId) setUpiId(updated.upiId);
        if (updated.printUpiQrOnReceipts !== undefined) {
          setPrintUpiQrOnReceipts(updated.printUpiQrOnReceipts);
        }

        // Synchronize banker details into activeRestaurant session store
        const activeRest = useAuthStore.getState().activeRestaurant;
        if (activeRest) {
          useAuthStore.getState().setActiveRestaurant({
            ...activeRest,
            bankerUpiId: updated.upiId,
            bankerAccountHolderName: updated.accountHolder,
            printUpiQrOnReceipts: updated.printUpiQrOnReceipts,
          } as any);
        }

        // Invalidate and refresh POS catalog cache so new UPI ID is instantly live
        const currentCfg = usePosCatalogStore.getState().restaurantConfig;
        if (currentCfg) {
          usePosCatalogStore.getState().updateRestaurantConfig({
            ...currentCfg,
            bankerUpiId: updated.upiId,
            bankerAccountHolderName: updated.accountHolder,
            printUpiQrOnReceipts: updated.printUpiQrOnReceipts,
          });
        }
        usePosCatalogStore.getState().invalidateCatalog();
      }

      const savedMessage = `Bank account & UPI details successfully registered with ${gwConfig.gateway}! Dynamic QR is now active for settlements and receipt printing.`;
      setSuccessMsg(savedMessage);
      showToast(savedMessage, 'success', 'Bank Settings Saved');
      setAccountNumber('');
      setConfirmAccountNumber('');
      setVerificationResult(null);
    } catch (err: any) {
      const errMessage = err?.response?.data?.message || err?.message || 'Failed to save bank account details';
      setErrorMsg(errMessage);
      showToast(errMessage, 'danger', 'Save Failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-2xl mx-auto">
          <FloatingToast toast={toast} onDismiss={dismissToast} />
          {/* Back link & Refresh */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => router.push('/settings')}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Settings</span>
            </button>
            <button
              onClick={loadBank}
              disabled={loading}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#E87916] transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-[#E87916]' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                Bank Account & QR Settlements
              </h1>
              <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#FFEBD6] dark:bg-[#E87916]/20 text-[#E87916] border border-[#E87916]/20">
                {gwConfig.isRazorpay ? 'DIRECT OAUTH' : `${gwConfig.gateway} DIRECT`}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Connect your own Razorpay account for direct online checkout settlements, and optionally configure offline UPI QR details for printed bills.
            </p>
          </div>

          {loading ? (
            <BankConfigSkeleton />
          ) : (
            <>
              {/* RAZORPAY OAUTH DIRECT MERCHANT SETTLEMENT CARD */}
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Zap className="h-4 w-4 text-[#2563EB]" />
                      <h2 className="text-sm font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                        Razorpay Direct Account Settlement (OAuth)
                      </h2>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          oauthStatus?.isConnected
                            ? 'bg-[#087A50]/15 text-[#087A50] dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {oauthStatus?.isConnected ? 'CONNECTED' : oauthStatus?.status || 'NOT CONNECTED'}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      Authorize your own Razorpay merchant account so customer online payments (UPI, Cards, Wallets) deposit directly into your Razorpay account.
                    </p>
                  </div>

                  {oauthStatus?.isConnected && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRefreshRazorpayOAuth}
                        disabled={oauthLoading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#2563EB] transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${oauthLoading ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDisconnectRazorpayOAuth}
                        disabled={oauthLoading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] dark:bg-red-950/20 px-3 py-2 text-xs font-bold text-[#DC2626] hover:bg-red-100 transition-colors cursor-pointer"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        <span>Disconnect</span>
                      </button>
                    </div>
                  )}
                </div>

                {!oauthStatus?.isConnected && (
                  <RazorpayOnboardingPrepPanel
                    oauthStatus={oauthStatus}
                    partnerStatus={partnerOnboardingStatus}
                    oauthLoading={oauthLoading}
                    inviteCopying={inviteCopying}
                    onConnectOAuth={handleConnectRazorpayOAuth}
                    onCopyOwnerLink={handleCopyOwnerConnectLink}
                    onOpenEmbeddedWizard={() => setWizardOpen(true)}
                  />
                )}

                <RazorpayPartnerOnboardingWizardModal
                  isOpen={wizardOpen}
                  onClose={() => setWizardOpen(false)}
                  restaurantId={currentRestId}
                  restaurantName={activeRestaurant?.restaurantName}
                  initialStatus={partnerOnboardingStatus}
                  bankDataSource={bankDataSource}
                  onStatusUpdated={(updated) => setPartnerOnboardingStatus(updated)}
                />

                {oauthStatus?.isConnected ? (
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#11151B] border border-[#E2E8F0] dark:border-[#26323E] p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <span className="text-[#64748B] block">Razorpay Account ID</span>
                      <strong className="text-[#172033] dark:text-[#F8FAFC] font-mono">
                        {oauthStatus.razorpayAccountId || 'Linked'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Public Checkout Token</span>
                      <strong className="text-[#172033] dark:text-[#F8FAFC] font-mono">
                        {oauthStatus.publicTokenMasked || 'Active'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Mode / Environment</span>
                      <strong className="text-[#087A50] dark:text-emerald-400">
                        {oauthStatus.environment || 'Live'} (Direct Settlement)
                      </strong>
                    </div>
                  </div>
                ) : oauthStatus?.status === 'REVOKED' ||
                  oauthStatus?.status === 'EXPIRED' ||
                  oauthStatus?.status === 'REJECTED' ||
                  oauthStatus?.status === 'SUSPENDED' ? (
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] dark:border-red-900/40 dark:bg-red-950/20 p-3 text-[11px] font-semibold text-[#DC2626] dark:text-red-300 flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Your Razorpay status is <strong>{oauthStatus.status}</strong>. Customer online payments (Delivery &amp; Self-Pickup) are paused until resolved or reconnected.
                    </span>
                  </div>
                ) : oauthStatus?.status === 'UNDER_REVIEW' || oauthStatus?.status === 'NEEDS_CLARIFICATION' ? (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800/40 dark:bg-amber-950/20 p-3 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      {oauthStatus.status === 'NEEDS_CLARIFICATION'
                        ? 'Razorpay KYC requires clarification. Please log in to your Razorpay Dashboard to complete verification.'
                        : 'Your Razorpay merchant account is currently under KYC review. Online checkout will unlock automatically once activated.'}
                    </span>
                  </div>
                ) : null}

                {oauthStatus?.isOAuthConfigured === false && !oauthStatus?.isConnected && (
                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    Configure Razorpay OAuth Client ID and Client Secret on the API server to enable one-click merchant onboarding.
                  </p>
                )}
              </div>

              {/* ACTIVE LINKED ACCOUNT BANNER */}
          {existingAccount && (
            <div className="rounded-2xl border border-[#CBEAD4] dark:border-emerald-800/60 bg-[#EDF9F0] dark:bg-emerald-950/25 p-4 space-y-1.5 text-xs shadow-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#087A50] dark:text-emerald-400 font-bold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Active Bank Account Linked</span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#087A50]/15 text-[#087A50] dark:text-emerald-300">
                  {existingAccount.status || 'ACTIVE'}
                </span>
              </div>
              <p className="text-[#172033] dark:text-[#F8FAFC] font-semibold text-sm">
                {existingAccount.accountHolder || 'Registered Restaurant'} • {existingAccount.accountNumberMasked || '••••••••'}
              </p>
              <p className="text-[#64748B] dark:text-[#94A3B8] text-[11px]">
                IFSC: <strong className="text-[#172033] dark:text-[#F8FAFC]">{existingAccount.ifsc}</strong> • Bank: {existingAccount.bankName || 'Verified Bank'}
              </p>
              {existingAccount.upiId && (
                <p className="text-[#64748B] dark:text-[#94A3B8] text-[11px] flex items-center gap-1.5 pt-0.5">
                  <QrCode className="h-3.5 w-3.5 text-[#E87916]" />
                  <span>Banker UPI: <strong className="text-[#172033] dark:text-[#F8FAFC]">{existingAccount.upiId}</strong></span>
                  <span className="text-[#087A50] dark:text-emerald-400 font-semibold">
                    ({existingAccount.printUpiQrOnReceipts !== false ? 'QR Print Enabled' : 'QR Print Disabled'})
                  </span>
                </p>
              )}
            </div>
          )}

          {/* ALERTS */}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] dark:border-red-900/40 dark:bg-red-950/20 p-3.5 text-xs font-semibold text-[#DC2626] dark:text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#CBEAD4] bg-[#EDF9F0] dark:border-emerald-900/40 dark:bg-emerald-950/20 p-3.5 text-xs font-semibold text-[#087A50] dark:text-emerald-400">
              <Check className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* FORM */}
          <form onSubmit={handleSubmit} className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E8E5DF] dark:border-[#26323E]">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#E87916]" />
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                  {existingAccount ? 'Offline Receipt UPI QR & Bank Info' : 'Register Offline Bank & UPI QR Info'}
                </h3>
              </div>
              <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] font-medium">
                Direct RestaurantConfig API
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                Account Holder Name (As per Bank Passbook) *
              </label>
              <input
                type="text"
                required
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="e.g. Royal Spice Hospitality LLP"
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
              />
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Must match the official account name registered with your bank branch.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                Bank Account Number *
              </label>
              <input
                type="password"
                required
                value={accountNumber}
                onChange={(e) => {
                  setAccountNumber(e.target.value.replace(/[^0-9]/g, ''));
                  setVerificationResult(null);
                }}
                placeholder="Enter 9 to 18 digit bank account number"
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                Confirm Account Number *
              </label>
              <input
                type="text"
                required
                value={confirmAccountNumber}
                onChange={(e) => {
                  setConfirmAccountNumber(e.target.value.replace(/[^0-9]/g, ''));
                  setVerificationResult(null);
                }}
                placeholder="Re-enter bank account number"
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                  IFSC Code (11 characters) *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={11}
                    value={ifsc}
                    onChange={(e) => {
                      setIfsc(e.target.value.toUpperCase().slice(0, 11));
                      setVerificationResult(null);
                    }}
                    placeholder="e.g. HDFC0001234"
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyAccount}
                    disabled={verifying || !accountNumber.trim() || ifsc.trim().length !== 11}
                    className="shrink-0 flex items-center gap-1.5 rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-3 py-2 text-xs font-bold text-[#E87916] hover:opacity-90 disabled:opacity-40 transition-opacity"
                  >
                    {verifying ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    <span>{verifying ? 'Verifying...' : 'Penny Drop'}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                  Bank Name (Optional)
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank, Indiranagar"
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                />
              </div>
            </div>

            {/* Verification Result Card */}
            {verificationResult && (
              <div
                className={`rounded-xl border p-3 text-xs space-y-1 ${
                  verificationResult.isValid
                    ? 'border-[#CBEAD4] bg-[#EDF9F0] dark:border-emerald-900/40 dark:bg-emerald-950/20 text-[#087A50] dark:text-emerald-300'
                    : 'border-[#FECACA] bg-[#FEF2F2] dark:border-red-900/40 dark:bg-red-950/20 text-[#DC2626] dark:text-red-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {verificationResult.isValid ? (
                    <CheckCircle2 className="h-4 w-4 text-[#087A50] dark:text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-[#DC2626] dark:text-red-400" />
                  )}
                  <span>
                    {verificationResult.isValid
                      ? `${gwConfig.gateway} Penny Drop Confirmed Active`
                      : 'Account Verification Failed'}
                  </span>
                </div>
                {verificationResult.registeredName && (
                  <p className="text-[11px]">
                    Official Registered Beneficiary: <strong>{verificationResult.registeredName}</strong>
                  </p>
                )}
                {verificationResult.bankName && (
                  <p className="text-[11px]">Bank: {verificationResult.bankName}</p>
                )}
                <p className="text-[10px] opacity-80">{verificationResult.message}</p>
              </div>
            )}

            {/* Banker UPI ID field */}
            <div>
              <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                Banker UPI ID / VPA (For Receipt QR Code)
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value.toLowerCase().trim())}
                placeholder="e.g. restaurant@icici or 9876543210@paytm"
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
              />
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Customers can scan the printed QR code on receipts and guest checks to pay directly to this UPI ID.
              </p>
            </div>

            {/* Print Dynamic UPI QR Toggle */}
            <div className="flex items-start gap-3 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3.5">
              <input
                type="checkbox"
                id="printUpiQrOnReceipts"
                checked={printUpiQrOnReceipts}
                onChange={(e) => setPrintUpiQrOnReceipts(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-[#E87916] focus:ring-[#E87916] cursor-pointer"
              />
              <label htmlFor="printUpiQrOnReceipts" className="text-xs select-none cursor-pointer">
                <span className="font-bold text-[#172033] dark:text-[#F8FAFC] block">
                  Print UPI Payment QR Code on Receipts & Invoices
                </span>
                <span className="text-[#64748B] dark:text-[#94A3B8] text-[11px] block mt-0.5">
                  When checked, Menza POS will dynamically generate and print the payment QR code with table, bill number, and amount on customer checks and tax receipts.
                </span>
              </label>
            </div>

            {/* Gateway Security Badge */}
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/40 bg-blue-50/60 dark:bg-blue-950/20 p-3 text-[11px] text-blue-700 dark:text-blue-300 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>
                Account verification active via <strong>{gwConfig.gateway}</strong> (penny-drop validation). Account holder name will be verified against banking records and persisted directly into <code>RestaurantConfig</code>.
              </span>
            </div>

            {/* Submit Button */}
            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-6 py-3 text-xs font-bold text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving to RestaurantConfig...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Save Bank Details</span>
                  </>
                )}
              </button>
            </div>
          </form>
            </>
          )}
        </div>
      </AppShell>
    </AuthGuard>
  );
}
