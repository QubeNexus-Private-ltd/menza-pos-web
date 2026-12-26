'use client';

import React, { useState } from 'react';
import { ShieldCheck, FileText, Upload, Loader2, AlertTriangle, X, ExternalLink } from 'lucide-react';
import {
  FSSAI_CONSTANTS,
  FssaiDocumentValue,
  getFssaiExpiryStatus,
  getTodayIsoDate,
  normalizeFssaiNumber,
  validateFssaiUploadFile,
} from '@shared/domain/utils/fssaiHelpers';
import { FssaiComplianceRemoteDataSource } from '@shared/data/datasources/FssaiComplianceRemoteDataSource';

const fssaiDataSource = new FssaiComplianceRemoteDataSource();

export interface FssaiLicenseSectionProps {
  value: FssaiDocumentValue;
  onChange: (patch: Partial<FssaiDocumentValue>) => void;
  /** Enforces required fields and future-only expiry date (Onboarding mode). */
  required?: boolean;
  /** Restaurant ID enables authenticated viewing of an already-saved private document. */
  restaurantId?: number;
  /** Allows removing a staged upload before submitting onboarding. */
  allowRemove?: boolean;
  /** Input element ID prefix to avoid DOM collisions. */
  inputId?: string;
  /** Reports upload-in-progress state so parent forms can block submission. */
  onUploadingChange?: (uploading: boolean) => void;
}

export const FssaiLicenseSection: React.FC<FssaiLicenseSectionProps> = ({
  value,
  onChange,
  required = false,
  restaurantId,
  allowRemove = false,
  inputId = 'fssai-doc-upload',
  onUploadingChange,
}) => {
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayIso = getTodayIsoDate();
  const cleanNumber = normalizeFssaiNumber(value.fssaiNumber);
  const expiryStatus = getFssaiExpiryStatus(value.fssaiExpiryDate);

  const setUploadingState = (next: boolean) => {
    setUploading(next);
    onUploadingChange?.(next);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    const localError = validateFssaiUploadFile(file);
    if (localError) {
      setErrorMsg(localError);
      return;
    }

    try {
      setUploadingState(true);
      const uploaded = await fssaiDataSource.uploadDocument(file);
      onChange({
        fssaiDocumentBlobName: uploaded.blobName,
        fssaiDocumentFileName: uploaded.fileName,
        fssaiDocumentContentType: uploaded.contentType,
        fssaiDocumentSizeBytes: uploaded.size,
      });
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to upload FSSAI document.');
    } finally {
      setUploadingState(false);
    }
  };

  const handleViewDocument = async () => {
    if (!restaurantId || restaurantId <= 0) return;
    setErrorMsg(null);
    try {
      setViewing(true);
      await fssaiDataSource.openDocumentInNewTab(restaurantId);
    } catch {
      setErrorMsg('Could not open document. Save settings first if newly uploaded.');
    } finally {
      setViewing(false);
    }
  };

  const handleRemoveDocument = () => {
    setErrorMsg(null);
    onChange({
      fssaiDocumentBlobName: '',
      fssaiDocumentFileName: '',
      fssaiDocumentContentType: '',
      fssaiDocumentSizeBytes: 0,
    });
  };

  return (
    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/15 p-4 space-y-4">
      <div>
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1E2930] dark:text-[#F3F4F6] flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>
            FSSAI Food Safety License {required ? '(Mandatory) *' : ''}
          </span>
        </h3>
        <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] mt-0.5">
          {required
            ? 'Required before onboarding. Certificate is stored securely in a dedicated private container.'
            : 'Displayed on digital storefronts & printed bills. Certificate is accessible only to authorized staff.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-bold text-[#667085] dark:text-[#94A3B8] uppercase tracking-wider">
              FSSAI Number ({FSSAI_CONSTANTS.LICENSE_DIGITS} Digits) {required ? '*' : ''}
            </label>
            <span
              className={`text-[10px] font-bold tabular-nums ${
                cleanNumber.length === FSSAI_CONSTANTS.LICENSE_DIGITS ? 'text-emerald-600' : 'text-[#667085]'
              }`}
            >
              {cleanNumber.length}/{FSSAI_CONSTANTS.LICENSE_DIGITS}
            </span>
          </div>
          <input
            type="text"
            required={required}
            maxLength={FSSAI_CONSTANTS.LICENSE_DIGITS}
            inputMode="numeric"
            placeholder="e.g. 11423850000123"
            value={cleanNumber}
            onChange={(e) => onChange({ fssaiNumber: normalizeFssaiNumber(e.target.value) })}
            className="w-full rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#151A20] px-3.5 py-2.5 text-xs font-mono font-semibold text-[#1E2930] dark:text-[#F3F4F6] outline-hidden focus:border-[#DE8626]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#667085] dark:text-[#94A3B8] uppercase tracking-wider mb-1">
            FSSAI Expiry Date {required ? '*' : ''}
          </label>
          <input
            type="date"
            required={required}
            min={required ? todayIso : undefined}
            value={value.fssaiExpiryDate || ''}
            onChange={(e) => onChange({ fssaiExpiryDate: e.target.value })}
            className="w-full rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#151A20] px-3.5 py-2.5 text-xs font-semibold text-[#1E2930] dark:text-[#F3F4F6] outline-hidden focus:border-[#DE8626]"
          />
          {expiryStatus.state === 'expired' && (
            <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-red-600">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>FSSAI license has expired. Please renew and upload updated certificate.</span>
            </p>
          )}
          {expiryStatus.state === 'expiring_soon' && expiryStatus.daysLeft !== null && (
            <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-amber-600">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>
                Expires in {expiryStatus.daysLeft} day{expiryStatus.daysLeft === 1 ? '' : 's'}.
              </span>
            </p>
          )}
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold text-[#667085] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
          FSSAI Supporting Certificate / Document {required ? '*' : '(Private Storage)'}
        </label>
        <input
          id={inputId}
          type="file"
          accept={FSSAI_CONSTANTS.ACCEPT_ATTR}
          onChange={handleFileChange}
          className="hidden"
        />

        {value.fssaiDocumentBlobName ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-[#151A20] px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <FileText className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1E2930] dark:text-[#F3F4F6] truncate">
                  {value.fssaiDocumentFileName || 'FSSAI Certificate'}
                </p>
                <p className="text-[10px] text-emerald-600 font-semibold">
                  Stored in private vault
                  {value.fssaiDocumentSizeBytes && value.fssaiDocumentSizeBytes > 0
                    ? ` • ${(value.fssaiDocumentSizeBytes / 1024).toFixed(0)} KB`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {restaurantId && restaurantId > 0 && (
                <button
                  type="button"
                  disabled={viewing}
                  onClick={handleViewDocument}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E7E1DA] dark:border-[#2B3540] px-2.5 py-1 text-[11px] font-bold text-[#1E2930] dark:text-[#F3F4F6] hover:border-[#DE8626] disabled:opacity-60"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{viewing ? 'Opening...' : 'View'}</span>
                </button>
              )}
              <label
                htmlFor={inputId}
                className={`cursor-pointer rounded-lg border border-[#E7E1DA] dark:border-[#2B3540] px-2.5 py-1 text-[11px] font-bold text-[#DE8626] hover:border-[#DE8626] ${
                  uploading ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                {uploading ? 'Uploading...' : 'Replace'}
              </label>
              {allowRemove && (
                <button
                  type="button"
                  onClick={handleRemoveDocument}
                  className="rounded-lg p-1 text-red-500 hover:bg-red-500/10"
                  title="Remove document"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <label
            htmlFor={inputId}
            className={`w-full flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400 dark:border-emerald-700 bg-white dark:bg-[#151A20] py-5 px-4 text-center cursor-pointer hover:bg-emerald-500/5 transition-colors ${
              uploading ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            {uploading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Uploading securely to private storage...
                </span>
              </>
            ) : (
              <>
                <Upload className="h-5 w-5 text-emerald-600" />
                <span className="text-xs font-bold text-[#1E2930] dark:text-[#F3F4F6]">
                  Click to upload FSSAI Certificate
                </span>
                <span className="text-[10px] text-[#667085]">
                  PDF, JPG, PNG, or WEBP • Max 10 MB • Private &amp; encrypted
                </span>
              </>
            )}
          </label>
        )}

        {errorMsg && <p className="mt-1.5 text-[11px] font-bold text-red-600">{errorMsg}</p>}
      </div>
    </div>
  );
};
