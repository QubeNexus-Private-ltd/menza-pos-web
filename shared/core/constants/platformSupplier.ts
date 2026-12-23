export const PLATFORM_SUPPLIER_DEFAULTS = {
  platformLegalName: 'Qubenexus Technologies Private Limited',
  platformTradeName: 'Menza',
  platformGstin: '23AABCQ2654A1Z1',
  platformPan: 'AABCQ2654A',
  platformCin: 'U62099MP2026PTC083745',
  platformStateCode: '23',
  platformStateName: 'Madhya Pradesh',
  platformAddress: 'Plot No 31 Sage Sun City Phase-2, Katara Extension, Bhopal, Madhya Pradesh - 462043',
  supportEmail: 'admin@qubenexus.co.in',
  supportPhone: '',
  websiteUrl: 'https://qubenexus.co.in',
  defaultGstPercentage: 18,
  cgstPercentage: 9,
  sgstPercentage: 9,
  walletSacCode: '998599',
  subscriptionSacCode: '997331',
} as const;

const STATE_CODE_TO_NAME: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const STATE_NAME_TO_CODE: Array<[string, string]> = [
  ['jammu', '01'],
  ['himachal', '02'],
  ['punjab', '03'],
  ['chandigarh', '04'],
  ['uttarakhand', '05'],
  ['haryana', '06'],
  ['delhi', '07'],
  ['rajasthan', '08'],
  ['uttar pradesh', '09'],
  ['bihar', '10'],
  ['sikkim', '11'],
  ['arunachal', '12'],
  ['nagaland', '13'],
  ['manipur', '14'],
  ['mizoram', '15'],
  ['tripura', '16'],
  ['meghalaya', '17'],
  ['assam', '18'],
  ['west bengal', '19'],
  ['jharkhand', '20'],
  ['odisha', '21'],
  ['orissa', '21'],
  ['chhattisgarh', '22'],
  ['madhya pradesh', '23'],
  ['gujarat', '24'],
  ['maharashtra', '27'],
  ['karnataka', '29'],
  ['goa', '30'],
  ['lakshadweep', '31'],
  ['kerala', '32'],
  ['tamil nadu', '33'],
  ['puducherry', '34'],
  ['andaman', '35'],
  ['telangana', '36'],
  ['andhra pradesh', '37'],
  ['ladakh', '38'],
];

export interface PlaceOfSupplyInfo {
  stateCode: string;
  stateName: string;
  isInterState: boolean;
}

export function resolvePlaceOfSupply(params: {
  supplierStateCode?: string;
  supplierStateName?: string;
  recipientStateCode?: string;
  recipientState?: string;
  recipientGstin?: string;
  recipientAddress?: string;
}): PlaceOfSupplyInfo {
  const supplierCode = (params.supplierStateCode || PLATFORM_SUPPLIER_DEFAULTS.platformStateCode).trim().padStart(2, '0');
  const supplierName = params.supplierStateName || STATE_CODE_TO_NAME[supplierCode] || PLATFORM_SUPPLIER_DEFAULTS.platformStateName;

  // 1. Explicit recipient state code
  if (params.recipientStateCode && /^\d{1,2}$/.test(params.recipientStateCode.trim())) {
    const code = params.recipientStateCode.trim().padStart(2, '0');
    if (STATE_CODE_TO_NAME[code]) {
      return {
        stateCode: code,
        stateName: params.recipientState?.trim() || STATE_CODE_TO_NAME[code],
        isInterState: code !== supplierCode,
      };
    }
  }

  // 2. GSTIN first 2 digits (authoritative for B2B registered restaurants)
  if (params.recipientGstin) {
    const cleanGst = params.recipientGstin.trim();
    if (/^\d{2}/.test(cleanGst)) {
      const code = cleanGst.slice(0, 2);
      if (STATE_CODE_TO_NAME[code]) {
        return {
          stateCode: code,
          stateName: STATE_CODE_TO_NAME[code],
          isInterState: code !== supplierCode,
        };
      }
    }
  }

  // 3. Recipient state name or address match
  const textToCheck = `${params.recipientState || ''} ${params.recipientAddress || ''}`.toLowerCase();
  if (textToCheck.trim()) {
    for (const [needle, code] of STATE_NAME_TO_CODE) {
      if (textToCheck.includes(needle)) {
        return {
          stateCode: code,
          stateName: STATE_CODE_TO_NAME[code],
          isInterState: code !== supplierCode,
        };
      }
    }
  }

  // 4. Default to supplier state (intra-state)
  return {
    stateCode: supplierCode,
    stateName: supplierName,
    isInterState: false,
  };
}

export interface GstBreakup {
  total: number;
  baseAmount: number;
  taxAmount: number;
  taxPercentage: number;
  isInterState: boolean;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
}

export function computeInclusiveGstBreakup(params: {
  totalAmount: number;
  taxPercentage?: number;
  baseAmount?: number;
  taxAmount?: number;
  cgstPercentage?: number;
  sgstPercentage?: number;
  igstPercentage?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  supplierStateCode?: string;
  supplierStateName?: string;
  recipientStateCode?: string;
  recipientState?: string;
  recipientGstin?: string;
  recipientAddress?: string;
}): GstBreakup {
  const total = Number(params.totalAmount || 0);
  const taxPct = Number(params.taxPercentage ?? PLATFORM_SUPPLIER_DEFAULTS.defaultGstPercentage);

  const pos = resolvePlaceOfSupply({
    supplierStateCode: params.supplierStateCode,
    supplierStateName: params.supplierStateName,
    recipientStateCode: params.recipientStateCode,
    recipientState: params.recipientState,
    recipientGstin: params.recipientGstin,
    recipientAddress: params.recipientAddress,
  });

  const base =
    params.baseAmount !== undefined && params.baseAmount !== null && !isNaN(Number(params.baseAmount))
      ? Number(params.baseAmount)
      : Math.round((total / (1 + taxPct / 100)) * 100) / 100;

  const totalTax =
    params.taxAmount !== undefined && params.taxAmount !== null && !isNaN(Number(params.taxAmount))
      ? Number(params.taxAmount)
      : Math.round((total - base) * 100) / 100;

  if (pos.isInterState) {
    const igstRate = params.igstPercentage !== undefined ? Number(params.igstPercentage) : taxPct;
    const igstAmount =
      params.igstAmount !== undefined && params.igstAmount !== null && Number(params.igstAmount) > 0
        ? Number(params.igstAmount)
        : totalTax;
    return {
      total,
      baseAmount: base,
      taxAmount: totalTax,
      taxPercentage: taxPct,
      isInterState: true,
      cgstRate: 0,
      sgstRate: 0,
      igstRate,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount,
      placeOfSupplyCode: pos.stateCode,
      placeOfSupplyName: pos.stateName,
    };
  }

  const cgstRate =
    params.cgstPercentage !== undefined && Number(params.cgstPercentage) > 0
      ? Number(params.cgstPercentage)
      : taxPct / 2;
  const sgstRate =
    params.sgstPercentage !== undefined && Number(params.sgstPercentage) > 0
      ? Number(params.sgstPercentage)
      : taxPct - cgstRate;

  const hasBackendSplit =
    params.cgstAmount !== undefined &&
    params.cgstAmount !== null &&
    params.sgstAmount !== undefined &&
    params.sgstAmount !== null &&
    Math.abs(Number(params.cgstAmount) + Number(params.sgstAmount) - totalTax) <= 0.02;

  const cgstAmount = hasBackendSplit
    ? Number(params.cgstAmount)
    : Math.round(totalTax * (cgstRate / (taxPct || 18)) * 100) / 100;
  const sgstAmount = hasBackendSplit
    ? Number(params.sgstAmount)
    : Math.round((totalTax - cgstAmount) * 100) / 100;

  return {
    total,
    baseAmount: base,
    taxAmount: totalTax,
    taxPercentage: taxPct,
    isInterState: false,
    cgstRate,
    sgstRate,
    igstRate: 0,
    cgstAmount,
    sgstAmount,
    igstAmount: 0,
    placeOfSupplyCode: pos.stateCode,
    placeOfSupplyName: pos.stateName,
  };
}
