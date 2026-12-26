/**
 * Single source of truth for FSSAI license and private supporting document rules,
 * mirroring MenzaAPI's FssaiConstants and FssaiDocumentValidator.
 */

export const FSSAI_CONSTANTS = {
  LICENSE_DIGITS: 14,
  MAX_FILE_BYTES: 10 * 1024 * 1024, // 10 MB
  EXPIRY_WARNING_DAYS: 30,
  ALLOWED_EXTENSIONS: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'] as readonly string[],
  ALLOWED_MIME_TYPES: [
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
  ] as readonly string[],
  ACCEPT_ATTR: '.pdf,.jpg,.jpeg,.png,.webp',
} as const;

export interface FssaiDocumentValue {
  fssaiNumber: string;
  fssaiExpiryDate: string;
  fssaiDocumentBlobName: string;
  fssaiDocumentFileName?: string;
  fssaiDocumentContentType?: string;
  fssaiDocumentSizeBytes?: number;
}

export type FssaiExpiryState = 'missing' | 'expired' | 'expiring_soon' | 'valid';

export interface FssaiExpiryStatus {
  state: FssaiExpiryState;
  daysLeft: number | null;
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function normalizeFssaiNumber(raw?: string | null): string {
  return String(raw || '').replace(/\D/g, '').slice(0, FSSAI_CONSTANTS.LICENSE_DIGITS);
}

export function validateFssaiUploadFile(file: File | null | undefined): string | null {
  if (!file || file.size <= 0) {
    return 'FSSAI supporting document file is required.';
  }
  if (file.size > FSSAI_CONSTANTS.MAX_FILE_BYTES) {
    return 'File size must be 10 MB or smaller.';
  }
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  if (!ext || !FSSAI_CONSTANTS.ALLOWED_EXTENSIONS.includes(ext)) {
    return 'Allowed formats: PDF, JPG, JPEG, PNG, or WEBP.';
  }
  if (file.type && !FSSAI_CONSTANTS.ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
    return 'Only PDF and image (JPG, PNG, WEBP) files are allowed.';
  }
  return null;
}

export function getFssaiExpiryStatus(expiryDate?: string | null): FssaiExpiryStatus {
  if (!expiryDate) {
    return { state: 'missing', daysLeft: null };
  }
  const clean = expiryDate.slice(0, 10);
  const today = getTodayIsoDate();
  const daysLeft = Math.ceil(
    (new Date(`${clean}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) /
      86_400_000
  );
  if (clean < today) {
    return { state: 'expired', daysLeft };
  }
  if (daysLeft <= FSSAI_CONSTANTS.EXPIRY_WARNING_DAYS) {
    return { state: 'expiring_soon', daysLeft };
  }
  return { state: 'valid', daysLeft };
}

export function validateMandatoryFssaiForOnboarding(params: {
  fssaiNumber?: string | null;
  fssaiExpiryDate?: string | null;
  fssaiDocumentBlobName?: string | null;
  isUploading?: boolean;
}): string | null {
  const cleanNumber = normalizeFssaiNumber(params.fssaiNumber);
  if (cleanNumber.length !== FSSAI_CONSTANTS.LICENSE_DIGITS) {
    return `Please enter a valid ${FSSAI_CONSTANTS.LICENSE_DIGITS}-digit FSSAI License / Registration Number.`;
  }
  if (!params.fssaiExpiryDate) {
    return 'Please select the FSSAI License Expiry Date.';
  }
  const expiry = getFssaiExpiryStatus(params.fssaiExpiryDate);
  if (expiry.state === 'expired') {
    return 'FSSAI License appears expired. Please provide a valid future expiry date.';
  }
  if (params.isUploading) {
    return 'Please wait for the FSSAI supporting document upload to finish.';
  }
  if (!params.fssaiDocumentBlobName) {
    return 'Please upload the FSSAI supporting certificate/document (PDF or Image).';
  }
  return null;
}
