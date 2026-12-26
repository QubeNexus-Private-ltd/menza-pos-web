'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  Loader2,
  Share2,
  ShieldCheck,
  Sparkles,
  Wallet,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  RazorpayOAuthStatus,
  RazorpayPartnerOnboardingStatus,
} from '@shared/data/datasources/RestaurantBankRemoteDataSource';

interface RazorpayOnboardingPrepPanelProps {
  oauthStatus: RazorpayOAuthStatus | null;
  partnerStatus?: RazorpayPartnerOnboardingStatus | null;
  oauthLoading: boolean;
  inviteCopying: boolean;
  onConnectOAuth: () => void;
  onCopyOwnerLink: () => void;
  onOpenEmbeddedWizard?: () => void;
}

interface KycChecklistItem {
  id: string;
  label: string;
  detail: string;
  required: boolean;
}

const KYC_CHECKLIST_ITEMS: readonly KycChecklistItem[] = [
  {
    id: 'business_pan',
    label: 'Business / Proprietorship PAN',
    detail: 'Matches the legal entity or proprietor name registered with your bank.',
    required: true,
  },
  {
    id: 'owner_kyc',
    label: 'Owner PAN & Aadhaar (ID + Address Proof)',
    detail: 'Required for primary stakeholder / authorized signatory verification.',
    required: true,
  },
  {
    id: 'bank_proof',
    label: 'Bank Account, IFSC & Cancelled Cheque',
    detail: 'Pre-printed business name cheque or latest bank statement/passbook.',
    required: true,
  },
  {
    id: 'business_proof',
    label: 'Business Proof (FSSAI / Shop Act / Incorporation)',
    detail: 'Helps Razorpay verify restaurant operations quickly (1–3 business days).',
    required: true,
  },
  {
    id: 'gst_cert',
    label: 'GST Certificate (if registered)',
    detail: 'Optional for non-GST stores; required if charging GST on invoices.',
    required: false,
  },
];

const ONBOARDING_STAGES = [
  { key: 'CONNECT', label: 'Account Setup' },
  { key: 'KYC', label: 'KYC Review' },
  { key: 'LIVE', label: 'Live Payments' },
] as const;

function resolveActiveStageIndex(status?: string | null, isConnected?: boolean): number {
  if (isConnected) return 3;
  const clean = String(status || '').toUpperCase().trim();
  if (clean === 'UNDER_REVIEW' || clean === 'NEEDS_CLARIFICATION' || clean === 'EDD_PENDING') {
    return 1;
  }
  return 0;
}

export const RazorpayOnboardingPrepPanel: React.FC<RazorpayOnboardingPrepPanelProps> = ({
  oauthStatus,
  partnerStatus,
  oauthLoading,
  inviteCopying,
  onConnectOAuth,
  onCopyOwnerLink,
  onOpenEmbeddedWizard,
}) => {
  const [showChecklist, setShowChecklist] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const toggleItem = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isOAuthDisabled = oauthLoading || oauthStatus?.isOAuthConfigured === false;
  const activeStageIndex = resolveActiveStageIndex(
    partnerStatus?.status && partnerStatus.status !== 'NOT_STARTED'
      ? partnerStatus.status
      : oauthStatus?.status,
    oauthStatus?.isConnected || partnerStatus?.isLivePaymentsEnabled
  );
  const requiredItems = KYC_CHECKLIST_ITEMS.filter((i) => i.required);
  const checkedRequiredCount = requiredItems.filter((i) => checkedIds[i.id]).length;
  const allRequiredReady = checkedRequiredCount === requiredItems.length;

  return (
    <div className="space-y-3 pt-1">
      {/* Compact 3-Step Onboarding Progress Indicator */}
      <div className="flex items-center gap-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] px-3 py-2.5">
        {ONBOARDING_STAGES.map((stage, idx) => {
          const isCompleted = idx < activeStageIndex;
          const isCurrent = idx === activeStageIndex;
          return (
            <React.Fragment key={stage.key}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                    isCompleted
                      ? 'bg-[#087A50] text-white'
                      : isCurrent
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#E2E8F0] dark:bg-[#26323E] text-[#64748B]'
                  }`}
                >
                  {isCompleted ? '✓' : idx + 1}
                </span>
                <span
                  className={`text-[11px] font-bold truncate ${
                    isCompleted
                      ? 'text-[#087A50] dark:text-emerald-400'
                      : isCurrent
                      ? 'text-[#172033] dark:text-[#F8FAFC]'
                      : 'text-[#64748B]'
                  }`}
                >
                  {stage.label}
                </span>
              </div>
              {idx < ONBOARDING_STAGES.length - 1 && (
                <div
                  className={`h-0.5 flex-1 rounded-full ${
                    idx < activeStageIndex ? 'bg-[#087A50]' : 'bg-[#E2E8F0] dark:bg-[#26323E]'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Two-Path Merchant Choice Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Path A: Existing Razorpay Merchant */}
        <div className="rounded-xl border border-[#E2E8F0] dark:border-[#26323E] bg-[#F8FAFC] dark:bg-[#11151B] p-3.5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
              <h3 className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                Already have a Razorpay account?
              </h3>
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              Connect via OAuth in one click so online orders settle directly into your Razorpay account.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onConnectOAuth}
              disabled={isOAuthDisabled}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 px-3 py-2 text-xs font-extrabold text-white transition-colors cursor-pointer"
            >
              {oauthLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" />
              )}
              <span>Connect Razorpay</span>
            </button>
            <button
              type="button"
              onClick={onCopyOwnerLink}
              disabled={inviteCopying || oauthStatus?.isOAuthConfigured === false}
              title="Copy 48-hour OAuth connect link to share with the store owner"
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] hover:border-[#E87916] px-2.5 py-2 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] transition-colors cursor-pointer disabled:opacity-50"
            >
              {inviteCopying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Share2 className="h-3.5 w-3.5 text-[#E87916]" />
              )}
              <span>Copy Link</span>
            </button>
          </div>
        </div>

        {/* Path B: New Merchant (No Razorpay Account Yet) */}
        <div className="rounded-xl border border-[#2563EB]/25 bg-[#EFF6FF]/60 dark:border-blue-800/40 dark:bg-blue-950/20 p-3.5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Sparkles className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
              <h3 className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                New to Razorpay?
              </h3>
              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300">
                No Account Yet
              </span>
            </div>
            <p className="text-[11px] text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
              Create your merchant account &amp; complete KYC via Razorpay. Embedded in-app creation arrives once Partner Onboarding API is enabled.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenEmbeddedWizard ? (
              <button
                type="button"
                onClick={onOpenEmbeddedWizard}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#161B22] border border-[#2563EB]/30 hover:bg-blue-50 dark:hover:bg-blue-950/40 px-3 py-2 text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {partnerStatus && partnerStatus.status !== 'NOT_STARTED'
                    ? `Resume Onboarding (${partnerStatus.status.replace(/_/g, ' ')})`
                    : 'Create Account Here'}
                </span>
              </button>
            ) : oauthStatus?.coBrandedOnboardingUrl ? (
              <a
                href={oauthStatus.coBrandedOnboardingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#161B22] border border-[#2563EB]/30 hover:bg-blue-50 dark:hover:bg-blue-950/40 px-3 py-2 text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Create Razorpay Account</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onConnectOAuth}
                disabled={isOAuthDisabled}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#161B22] border border-[#2563EB]/30 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-50 px-3 py-2 text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 transition-colors cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Sign Up via Razorpay</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowChecklist((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#2563EB]/25 bg-white/80 dark:bg-[#161B22] px-2.5 py-2 text-[11px] font-bold text-[#1D4ED8] dark:text-blue-300 hover:bg-white transition-colors cursor-pointer"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              <span>KYC Docs</span>
              {showChecklist ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable KYC Readiness Checklist */}
      {showChecklist && (
        <div className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF8F5] dark:bg-[#11151B] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <FileCheck2 className="h-4 w-4 text-[#E87916]" />
              <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                KYC Document Readiness Checklist
              </span>
            </div>
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                allRequiredReady
                  ? 'bg-[#087A50]/15 text-[#087A50] dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {checkedRequiredCount}/{requiredItems.length} Required Ready
            </span>
          </div>

          <div className="divide-y divide-[#E8E5DF]/70 dark:divide-[#26323E]">
            {KYC_CHECKLIST_ITEMS.map((item) => {
              const checked = Boolean(checkedIds[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className="w-full py-2 flex items-start gap-2.5 text-left hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {checked ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#087A50] dark:text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 mt-0.5 text-[#94A3B8]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-[11px] font-bold ${
                          checked
                            ? 'text-[#087A50] dark:text-emerald-300 line-through opacity-80'
                            : 'text-[#172033] dark:text-[#F8FAFC]'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${
                          item.required
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : 'bg-slate-500/10 text-[#64748B]'
                        }`}
                      >
                        {item.required ? 'Required' : 'Optional'}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Day-1 Fallback Payment Notice */}
      <div className="rounded-xl border border-[#CBEAD4] dark:border-emerald-900/40 bg-[#EDF9F0]/70 dark:bg-emerald-950/20 px-3 py-2 text-[11px] text-[#065F46] dark:text-emerald-300 flex items-start gap-2">
        <Wallet className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#087A50] dark:text-emerald-400" />
        <span>
          <strong>Cash, Pay at Counter, COD &amp; Offline Receipt UPI QR</strong> remain active while Razorpay onboarding or KYC review is pending. Online checkout unlocks automatically once activated.
        </span>
      </div>
    </div>
  );
};
