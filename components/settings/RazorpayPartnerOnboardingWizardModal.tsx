'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  RazorpayPartnerOnboardingStatus,
  RestaurantBankRemoteDataSource,
} from '@shared/data/datasources/RestaurantBankRemoteDataSource';

interface RazorpayPartnerOnboardingWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurantId: number;
  restaurantName?: string;
  initialStatus: RazorpayPartnerOnboardingStatus | null;
  bankDataSource: RestaurantBankRemoteDataSource;
  onStatusUpdated: (updated: RazorpayPartnerOnboardingStatus) => void;
}

const BUSINESS_TYPES = [
  { value: 'proprietorship', label: 'Proprietorship' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'llp', label: 'LLP' },
  { value: 'private_limited', label: 'Private Limited' },
  { value: 'public_limited', label: 'Public Limited' },
];

const WIZARD_STEPS = [
  { id: 1, title: 'Business', icon: Building2 },
  { id: 2, title: 'Owner KYC', icon: UserCheck },
  { id: 3, title: 'Bank & Terms', icon: Landmark },
  { id: 4, title: 'Status', icon: ShieldCheck },
] as const;

function parseRequirements(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          return String(item.description || item.field_reference || item.reason_code || JSON.stringify(item));
        }
        return '';
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function resolveInitialStep(status: RazorpayPartnerOnboardingStatus | null): number {
  if (!status || !status.razorpayAccountId) return 1;
  const st = String(status.status || '').toUpperCase();
  if (
    st === 'UNDER_REVIEW' ||
    st === 'NEEDS_CLARIFICATION' ||
    st === 'EDD_PENDING' ||
    st === 'ACTIVATED' ||
    st === 'REJECTED' ||
    st === 'SUSPENDED' ||
    status.razorpayProductConfigId
  ) {
    return 4;
  }
  if (!status.razorpayStakeholderId) return 2;
  return 3;
}

export const RazorpayPartnerOnboardingWizardModal: React.FC<RazorpayPartnerOnboardingWizardModalProps> = ({
  isOpen,
  onClose,
  restaurantId,
  restaurantName,
  initialStatus,
  bankDataSource,
  onStatusUpdated,
}) => {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<RazorpayPartnerOnboardingStatus | null>(initialStatus);

  // Step 1: Business Details
  const [legalBusinessName, setLegalBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('proprietorship');
  const [businessEmail, setBusinessEmail] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessPan, setBusinessPan] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [street1, setStreet1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');

  // Step 2: Owner / Stakeholder KYC
  const [stakeholderName, setStakeholderName] = useState('');
  const [stakeholderEmail, setStakeholderEmail] = useState('');
  const [stakeholderPhone, setStakeholderPhone] = useState('');
  const [stakeholderPan, setStakeholderPan] = useState('');
  const [isDirector, setIsDirector] = useState(false);
  const [isExecutive, setIsExecutive] = useState(true);
  const [ownershipPct, setOwnershipPct] = useState('');
  const [resStreet, setResStreet] = useState('');
  const [resCity, setResCity] = useState('');
  const [resState, setResState] = useState('');
  const [resPostalCode, setResPostalCode] = useState('');

  // Step 3: Bank & Terms
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [confirmBankAccountNumber, setConfirmBankAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [acceptTos, setAcceptTos] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStatus(initialStatus);
    setErrorMsg(null);
    setStep(resolveInitialStep(initialStatus));
    setLegalBusinessName(initialStatus?.legalBusinessName || restaurantName || '');
    setBusinessType(initialStatus?.businessType || 'proprietorship');
    setBusinessEmail(initialStatus?.contactEmail || '');
    setBusinessPhone(initialStatus?.contactPhone || '');
    setGstNumber(initialStatus?.gstNumber || '');
    setAccountHolderName(initialStatus?.accountHolderName || initialStatus?.legalBusinessName || restaurantName || '');
    setIfscCode(initialStatus?.ifscCode || '');
    setAcceptTos(Boolean(initialStatus?.termsAccepted));
  }, [isOpen, initialStatus, restaurantName]);

  const requirementItems = useMemo(
    () => parseRequirements(status?.pendingRequirementsJson),
    [status?.pendingRequirementsJson]
  );

  if (!isOpen) return null;

  const isConfigured = status?.isPartnerOnboardingConfigured !== false;

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!legalBusinessName.trim() || !businessEmail.trim() || !businessPhone.trim()) {
      setErrorMsg('Legal business name, email, and phone are required.');
      return;
    }
    try {
      setSubmitting(true);
      const updated = await bankDataSource.createRazorpaySubMerchantAccount({
        restaurantId,
        legalBusinessName: legalBusinessName.trim(),
        businessType,
        email: businessEmail.trim(),
        phone: businessPhone.trim(),
        businessPan: businessPan.trim() || undefined,
        gstNumber: gstNumber.trim() || undefined,
        street1: street1.trim() || undefined,
        city: city.trim() || undefined,
        state: stateName.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        country: 'IN',
      });
      setStatus(updated);
      onStatusUpdated(updated);
      if (!stakeholderEmail.trim()) setStakeholderEmail(businessEmail.trim());
      if (!stakeholderPhone.trim()) setStakeholderPhone(businessPhone.trim());
      if (!accountHolderName.trim()) setAccountHolderName(legalBusinessName.trim());
      setStep(2);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to create sub-merchant account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveStakeholder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!stakeholderName.trim() || !stakeholderEmail.trim()) {
      setErrorMsg('Owner/Stakeholder full name and email are required.');
      return;
    }
    try {
      setSubmitting(true);
      const parsedPct = ownershipPct.trim() ? Number(ownershipPct.trim()) : undefined;
      const updated = await bankDataSource.upsertRazorpayStakeholder({
        restaurantId,
        name: stakeholderName.trim(),
        email: stakeholderEmail.trim(),
        phone: stakeholderPhone.trim() || undefined,
        pan: stakeholderPan.trim() || undefined,
        isAuthorizedSignatory: true,
        isDirector,
        isExecutive,
        percentageOwnership: parsedPct && Number.isFinite(parsedPct) ? parsedPct : undefined,
        street: resStreet.trim() || undefined,
        city: resCity.trim() || undefined,
        state: resState.trim() || undefined,
        postalCode: resPostalCode.trim() || undefined,
        country: 'IN',
      });
      setStatus(updated);
      onStatusUpdated(updated);
      setStep(3);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to save owner KYC details.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitBankAndProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const acct = bankAccountNumber.trim();
    const confirmAcct = confirmBankAccountNumber.trim();
    const cleanIfsc = ifscCode.trim().toUpperCase();

    if (!accountHolderName.trim() || !acct || !cleanIfsc) {
      setErrorMsg('Account holder name, bank account number, and IFSC code are required.');
      return;
    }
    if (acct !== confirmAcct) {
      setErrorMsg('Bank account numbers do not match.');
      return;
    }
    if (cleanIfsc.length !== 11) {
      setErrorMsg('IFSC code must be exactly 11 characters.');
      return;
    }
    if (!acceptTos) {
      setErrorMsg('Please accept Razorpay Terms of Service to submit for KYC review.');
      return;
    }
    try {
      setSubmitting(true);
      const updated = await bankDataSource.requestRazorpayPaymentGatewayProduct({
        restaurantId,
        accountHolderName: accountHolderName.trim(),
        bankAccountNumber: acct,
        ifscCode: cleanIfsc,
        acceptTermsOfService: true,
      });
      setStatus(updated);
      onStatusUpdated(updated);
      setBankAccountNumber('');
      setConfirmBankAccountNumber('');
      setStep(4);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to submit Payment Gateway activation request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshLiveStatus = async () => {
    setErrorMsg(null);
    try {
      setRefreshing(true);
      const updated = await bankDataSource.getRazorpayPartnerOnboardingStatus(restaurantId, true);
      if (updated) {
        setStatus(updated);
        onStatusUpdated(updated);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to refresh status from Razorpay.');
    } finally {
      setRefreshing(false);
    }
  };

  const statusUpper = String(status?.status || 'NOT_STARTED').toUpperCase();
  const statusBadgeClass =
    statusUpper === 'ACTIVATED'
      ? 'bg-[#087A50]/15 text-[#087A50] dark:text-emerald-300'
      : statusUpper === 'NEEDS_CLARIFICATION' || statusUpper === 'EDD_PENDING' || statusUpper === 'UNDER_REVIEW'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
      : statusUpper === 'REJECTED' || statusUpper === 'SUSPENDED'
      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
      : 'bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300';

  const inputClass =
    'w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-2 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#2563EB]';
  const labelClass = 'block text-[10px] font-bold text-[#64748B] uppercase mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
              Create Razorpay Merchant Account
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Embedded Partner Onboarding • {restaurantName || `Restaurant #${restaurantId}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#64748B] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-5 pt-4 pb-2">
          <div className="grid grid-cols-4 gap-2">
            {WIZARD_STEPS.map((s) => {
              const Icon = s.icon;
              const isCurrent = step === s.id;
              const isDone =
                (s.id === 1 && Boolean(status?.razorpayAccountId)) ||
                (s.id === 2 && Boolean(status?.razorpayStakeholderId)) ||
                (s.id === 3 && Boolean(status?.razorpayProductConfigId)) ||
                (s.id === 4 && statusUpper === 'ACTIVATED');
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id === 1 || status?.razorpayAccountId) setStep(s.id);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                    isCurrent
                      ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/30 text-[#1D4ED8] dark:text-blue-300'
                      : isDone
                      ? 'border-[#CBEAD4] bg-[#EDF9F0] dark:border-emerald-900/50 dark:bg-emerald-950/20 text-[#087A50] dark:text-emerald-300'
                      : 'border-[#E8E5DF] dark:border-[#26323E] text-[#64748B]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{s.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {!isConfigured && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800/40 dark:bg-amber-950/20 p-3 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Razorpay Partner Onboarding API keys are not configured on the API server yet. Add <code>PartnerOnboardingKeyId</code> / <code>PartnerOnboardingKeySecret</code> (or <code>KeyId</code> / <code>KeySecret</code>) once Razorpay enables Partner Onboarding API access.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] dark:border-red-900/40 dark:bg-red-950/20 p-3 text-[11px] font-semibold text-[#DC2626] dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* STEP 1: Business Details */}
          {step === 1 && (
            <form onSubmit={handleSaveBusiness} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Legal Business Name *</label>
                  <input type="text" required value={legalBusinessName} onChange={(e) => setLegalBusinessName(e.target.value)} placeholder="e.g. Royal Spice LLP" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Business Type *</label>
                  <select value={businessType} onChange={(e) => setBusinessType(e.target.value)} className={inputClass}>
                    {BUSINESS_TYPES.map((bt) => (
                      <option key={bt.value} value={bt.value}>{bt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Business Email *</label>
                  <input type="email" required value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} placeholder="owner@restaurant.com" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Business Phone *</label>
                  <input type="tel" required value={businessPhone} onChange={(e) => setBusinessPhone(e.target.value)} placeholder="9876543210" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Business PAN</label>
                  <input type="text" maxLength={10} value={businessPan} onChange={(e) => setBusinessPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>GST Number (Optional)</label>
                  <input type="text" maxLength={15} value={gstNumber} onChange={(e) => setGstNumber(e.target.value.toUpperCase())} placeholder="23ABCDE1234F1Z5" className={inputClass} />
                </div>
              </div>
              <div>
                <label className={labelClass}>Registered Address</label>
                <input type="text" value={street1} onChange={(e) => setStreet1(e.target.value)} placeholder="Street / Building / Area" className={inputClass} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>City</label>
                  <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bhopal" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>State</label>
                  <input type="text" value={stateName} onChange={(e) => setStateName(e.target.value)} placeholder="Madhya Pradesh" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>PIN Code</label>
                  <input type="text" maxLength={6} value={postalCode} onChange={(e) => setPostalCode(e.target.value.replace(/[^0-9]/g, ''))} placeholder="462001" className={inputClass} />
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitting || !isConfigured}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 px-5 py-2.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  <span>Save &amp; Continue to Owner KYC</span>
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: Owner / Stakeholder KYC */}
          {step === 2 && (
            <form onSubmit={handleSaveStakeholder} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Owner / Signatory Name *</label>
                  <input type="text" required value={stakeholderName} onChange={(e) => setStakeholderName(e.target.value)} placeholder="Full name as per PAN" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Email *</label>
                  <input type="email" required value={stakeholderEmail} onChange={(e) => setStakeholderEmail(e.target.value)} placeholder="owner@restaurant.com" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Phone</label>
                  <input type="tel" value={stakeholderPhone} onChange={(e) => setStakeholderPhone(e.target.value)} placeholder="9876543210" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Personal PAN</label>
                  <input type="text" maxLength={10} value={stakeholderPan} onChange={(e) => setStakeholderPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Ownership % (Optional)</label>
                  <input type="number" min={0} max={100} value={ownershipPct} onChange={(e) => setOwnershipPct(e.target.value)} placeholder="e.g. 100" className={inputClass} />
                </div>
                <div className="flex items-end gap-4 pb-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] cursor-pointer">
                    <input type="checkbox" checked={isExecutive} onChange={(e) => setIsExecutive(e.target.checked)} className="rounded" />
                    <span>Executive</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] cursor-pointer">
                    <input type="checkbox" checked={isDirector} onChange={(e) => setIsDirector(e.target.checked)} className="rounded" />
                    <span>Director</span>
                  </label>
                </div>
              </div>
              <div>
                <label className={labelClass}>Residential Street</label>
                <input type="text" value={resStreet} onChange={(e) => setResStreet(e.target.value)} placeholder="Optional residential address" className={inputClass} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>City</label>
                  <input type="text" value={resCity} onChange={(e) => setResCity(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>State</label>
                  <input type="text" value={resState} onChange={(e) => setResState(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>PIN Code</label>
                  <input type="text" maxLength={6} value={resPostalCode} onChange={(e) => setResPostalCode(e.target.value.replace(/[^0-9]/g, ''))} className={inputClass} />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 text-xs font-bold text-[#64748B] cursor-pointer">
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting || !isConfigured}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 px-5 py-2.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  <span>Save &amp; Continue to Bank</span>
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Bank & Terms */}
          {step === 3 && (
            <form onSubmit={handleSubmitBankAndProduct} className="space-y-3">
              <div>
                <label className={labelClass}>Account Holder / Beneficiary Name *</label>
                <input type="text" required value={accountHolderName} onChange={(e) => setAccountHolderName(e.target.value)} placeholder="Matches bank records" className={inputClass} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Bank Account Number *</label>
                  <input type="password" required value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^0-9]/g, ''))} placeholder="9 to 18 digits" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Confirm Account Number *</label>
                  <input type="text" required value={confirmBankAccountNumber} onChange={(e) => setConfirmBankAccountNumber(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Re-enter account number" className={inputClass} />
                </div>
              </div>
              <div>
                <label className={labelClass}>IFSC Code (11 characters) *</label>
                <input type="text" required maxLength={11} value={ifscCode} onChange={(e) => setIfscCode(e.target.value.toUpperCase().slice(0, 11))} placeholder="HDFC0001234" className={inputClass} />
              </div>
              <label className="flex items-start gap-2.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] p-3 text-xs cursor-pointer">
                <input type="checkbox" checked={acceptTos} onChange={(e) => setAcceptTos(e.target.checked)} className="mt-0.5 rounded" />
                <span className="text-[#172033] dark:text-[#F8FAFC]">
                  I accept Razorpay&apos;s merchant Terms of Service and authorize submission of these business, KYC, and bank details for Payment Gateway activation.
                </span>
              </label>
              <div className="flex items-center justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 text-xs font-bold text-[#64748B] cursor-pointer">
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting || !isConfigured}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#087A50] hover:bg-[#065F46] disabled:opacity-50 px-5 py-2.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>Submit for Razorpay KYC</span>
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: Status & Verification */}
          {step === 4 && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                    Onboarding Status
                  </span>
                  <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${statusBadgeClass}`}>
                    {statusUpper.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <span className="text-[#64748B] block">Account ID</span>
                    <strong className="font-mono text-[#172033] dark:text-[#F8FAFC]">
                      {status?.razorpayAccountId || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Bank Account</span>
                    <strong className="font-mono text-[#172033] dark:text-[#F8FAFC]">
                      {status?.bankAccountMasked || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Product Config</span>
                    <strong className="font-mono text-[#172033] dark:text-[#F8FAFC]">
                      {status?.razorpayProductConfigId || 'Pending'}
                    </strong>
                  </div>
                </div>
                {status?.statusReason && (
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-lg p-2.5">
                    Reason: {status.statusReason}
                  </p>
                )}
                {requirementItems.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase text-[#64748B]">
                      Pending Requirements from Razorpay
                    </span>
                    <ul className="list-disc list-inside text-[11px] text-[#172033] dark:text-[#F8FAFC] space-y-0.5">
                      {requirementItems.map((req, idx) => (
                        <li key={idx}>{req}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep(statusUpper === 'NEEDS_CLARIFICATION' ? 3 : 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#2563EB] cursor-pointer"
                >
                  <span>Update / Resubmit Details</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshLiveStatus}
                    disabled={refreshing || !isConfigured}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 px-4 py-2 text-xs font-extrabold text-white cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span>Refresh Status</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] px-4 py-2 text-xs font-bold text-[#64748B] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
