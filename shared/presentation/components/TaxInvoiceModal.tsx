import React, { useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { X, Printer, Share2, FileText } from 'lucide-react-native';
import {
  PLATFORM_SUPPLIER_DEFAULTS,
  computeInclusiveGstBreakup,
} from '../../core/constants/platformSupplier';

export interface TaxInvoiceItem {
  invoiceNumber: string;
  invoiceDate: string | Date;
  description: string;
  totalAmount: number;
  sacCode?: string;
  isWalletRecharge?: boolean;
  supplierLegalName?: string;
  supplierTradeName?: string;
  supplierGstin?: string;
  supplierPan?: string;
  supplierCin?: string;
  supplierStateCode?: string;
  supplierStateName?: string;
  supplierAddress?: string;
  supplierEmail?: string;
  supplierPhone?: string;
  recipientName?: string;
  recipientAddress?: string;
  recipientCity?: string;
  recipientState?: string;
  recipientStateCode?: string;
  customerGstin?: string;
  cgstPercentage?: number;
  sgstPercentage?: number;
  igstPercentage?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  paymentMode?: string;
  transactionRef?: string;
}

export interface TaxInvoiceModalProps {
  visible: boolean;
  invoice: TaxInvoiceItem | null;
  onClose: () => void;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return `${h ? `${ONES[h]} Hundred${rem ? ' ' : ''}` : ''}${rem ? twoDigits(rem) : ''}`;
}

export function amountInWordsInr(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const totalPaise = Math.round(safe * 100);
  let rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  if (rupees === 0 && paise === 0) return 'INR Zero Only';

  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000);
  rupees %= 10000000;
  const lakh = Math.floor(rupees / 100000);
  rupees %= 100000;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rupees) parts.push(threeDigits(rupees));

  const rWords = parts.join(' ');
  const pWords = paise ? `${twoDigits(paise)} Paise` : '';
  if (rWords && pWords) return `INR ${rWords} and ${pWords} Only`;
  return rWords ? `INR ${rWords} Only` : `INR ${pWords} Only`;
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const TaxInvoiceModal: React.FC<TaxInvoiceModalProps> = ({
  visible,
  invoice,
  onClose,
}) => {
  const [busy, setBusy] = useState(false);

  const computed = useMemo(() => {
    if (!invoice) return null;
    const supplierLegalName = invoice.supplierLegalName || PLATFORM_SUPPLIER_DEFAULTS.platformLegalName;
    const supplierTradeName = invoice.supplierTradeName || PLATFORM_SUPPLIER_DEFAULTS.platformTradeName;
    const supplierGstin = invoice.supplierGstin || PLATFORM_SUPPLIER_DEFAULTS.platformGstin;
    const supplierPan = invoice.supplierPan || PLATFORM_SUPPLIER_DEFAULTS.platformPan;
    const supplierCin = invoice.supplierCin || PLATFORM_SUPPLIER_DEFAULTS.platformCin;
    const supplierStateCode = invoice.supplierStateCode || PLATFORM_SUPPLIER_DEFAULTS.platformStateCode;
    const supplierStateName = invoice.supplierStateName || PLATFORM_SUPPLIER_DEFAULTS.platformStateName;
    const supplierAddress = invoice.supplierAddress || PLATFORM_SUPPLIER_DEFAULTS.platformAddress;
    const sacCode =
      invoice.sacCode ||
      (invoice.isWalletRecharge
        ? PLATFORM_SUPPLIER_DEFAULTS.walletSacCode
        : PLATFORM_SUPPLIER_DEFAULTS.subscriptionSacCode);

    const gst = computeInclusiveGstBreakup({
      totalAmount: Number(invoice.totalAmount || 0),
      cgstPercentage: invoice.cgstPercentage,
      sgstPercentage: invoice.sgstPercentage,
      igstPercentage: invoice.igstPercentage,
      cgstAmount: invoice.cgstAmount,
      sgstAmount: invoice.sgstAmount,
      igstAmount: invoice.igstAmount,
      supplierStateCode,
      recipientStateCode: invoice.recipientStateCode,
      recipientState: invoice.recipientState,
      recipientGstin: invoice.customerGstin,
    });

    const formattedDate =
      typeof invoice.invoiceDate === 'string'
        ? invoice.invoiceDate
        : invoice.invoiceDate.toLocaleDateString('en-IN');

    return {
      supplierLegalName,
      supplierTradeName,
      supplierGstin,
      supplierPan,
      supplierCin,
      supplierStateCode,
      supplierStateName,
      supplierAddress,
      sacCode,
      gst,
      formattedDate,
      words: amountInWordsInr(Number(invoice.totalAmount || 0)),
    };
  }, [invoice]);

  const buildHtml = () => {
    if (!invoice || !computed) return '';
    const { gst } = computed;
    const taxRows = gst.isInterState
      ? `<div class="row"><span>IGST (${gst.igstPercentage}%)</span><span>₹${gst.igstAmount.toFixed(2)}</span></div>`
      : `<div class="row"><span>CGST (${gst.cgstPercentage}%)</span><span>₹${gst.cgstAmount.toFixed(2)}</span></div>
         <div class="row"><span>SGST (${gst.sgstPercentage}%)</span><span>₹${gst.sgstAmount.toFixed(2)}</span></div>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  body { font-family: "Noto Sans Devanagari", Arial, sans-serif; color: #111; padding: 20px; font-size: 12px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #DE8626; padding-bottom: 12px; margin-bottom: 14px; }
  .title { font-size: 20px; font-weight: 800; color: #DE8626; }
  .box { border: 1px solid #E5E7EB; border-radius: 6px; padding: 10px; margin-bottom: 12px; }
  .label { font-size: 10px; text-transform: uppercase; color: #6B7280; font-weight: 700; margin-bottom: 4px; }
  .row { display: flex; justify-content: space-between; padding: 4px 0; }
  .total { font-size: 15px; font-weight: 800; border-top: 2px solid #111; padding-top: 8px; margin-top: 6px; }
  .words { margin-top: 8px; font-size: 11px; color: #374151; font-style: italic; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">TAX INVOICE</div>
      <div><b>${esc(computed.supplierLegalName)}</b> (${esc(computed.supplierTradeName)})</div>
      <div>${esc(computed.supplierAddress)}</div>
      <div>GSTIN: <b>${esc(computed.supplierGstin)}</b> • PAN: ${esc(computed.supplierPan)}</div>
      <div>CIN: ${esc(computed.supplierCin)}</div>
    </div>
    <div style="text-align:right">
      <div>Invoice #: <b>${esc(invoice.invoiceNumber)}</b></div>
      <div>Date: ${esc(computed.formattedDate)}</div>
      <div>SAC: <b>${esc(computed.sacCode)}</b></div>
      ${invoice.paymentMode ? `<div>Mode: ${esc(invoice.paymentMode)}</div>` : ''}
    </div>
  </div>
  <div class="box">
    <div class="label">Bill To</div>
    <div><b>${esc(invoice.recipientName || 'Customer')}</b></div>
    ${invoice.recipientAddress ? `<div>${esc(invoice.recipientAddress)}</div>` : ''}
    ${invoice.recipientCity || invoice.recipientState ? `<div>${esc([invoice.recipientCity, invoice.recipientState].filter(Boolean).join(', '))}</div>` : ''}
    ${invoice.customerGstin ? `<div>Customer GSTIN: <b>${esc(invoice.customerGstin)}</b></div>` : ''}
  </div>
  <div class="box">
    <div class="label">Particulars</div>
    <div class="row"><span>${esc(invoice.description)} (SAC ${esc(computed.sacCode)})</span><b>₹${gst.taxableValue.toFixed(2)}</b></div>
    ${taxRows}
    <div class="row total"><span>Grand Total</span><span>₹${Number(invoice.totalAmount || 0).toFixed(2)}</span></div>
    <div class="words">${esc(computed.words)}</div>
  </div>
</body>
</html>`;
  };

  const handlePrint = async () => {
    try {
      setBusy(true);
      await Print.printAsync({ html: buildHtml() });
    } catch (err: any) {
      Alert.alert('Print Error', err?.message || 'Failed to print invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleSharePdf = async () => {
    try {
      setBusy(true);
      const { uri } = await Print.printToFileAsync({ html: buildHtml() });
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert('Sharing Unavailable', 'File sharing is not supported on this device.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Tax Invoice ${invoice?.invoiceNumber || ''}`,
      });
    } catch (err: any) {
      Alert.alert('Share Error', err?.message || 'Failed to export PDF invoice.');
    } finally {
      setBusy(false);
    }
  };

  if (!invoice || !computed) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <FileText size={18} color="#DE8626" />
            <Text style={styles.headerTitle}>Tax Invoice #{invoice.invoiceNumber}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <X size={20} color="#4B5563" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>SUPPLIER</Text>
            <Text style={styles.bold}>{computed.supplierLegalName}</Text>
            <Text style={styles.sub}>{computed.supplierAddress}</Text>
            <Text style={styles.sub}>GSTIN: {computed.supplierGstin} • PAN: {computed.supplierPan}</Text>
            <Text style={styles.sub}>State: {computed.supplierStateName} ({computed.supplierStateCode})</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>BILL TO</Text>
            <Text style={styles.bold}>{invoice.recipientName || 'Customer'}</Text>
            {invoice.recipientAddress ? <Text style={styles.sub}>{invoice.recipientAddress}</Text> : null}
            {invoice.customerGstin ? <Text style={styles.sub}>GSTIN: {invoice.customerGstin}</Text> : null}
            <Text style={styles.sub}>Invoice Date: {computed.formattedDate} • SAC: {computed.sacCode}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>TAX BREAKUP</Text>
            <View style={styles.row}>
              <Text style={styles.sub}>{invoice.description}</Text>
              <Text style={styles.bold}>₹{computed.gst.taxableValue.toFixed(2)}</Text>
            </View>
            {computed.gst.isInterState ? (
              <View style={styles.row}>
                <Text style={styles.sub}>IGST ({computed.gst.igstPercentage}%)</Text>
                <Text style={styles.sub}>₹{computed.gst.igstAmount.toFixed(2)}</Text>
              </View>
            ) : (
              <>
                <View style={styles.row}>
                  <Text style={styles.sub}>CGST ({computed.gst.cgstPercentage}%)</Text>
                  <Text style={styles.sub}>₹{computed.gst.cgstAmount.toFixed(2)}</Text>
                </View>
                <View style={styles.row}>
                  <Text style={styles.sub}>SGST ({computed.gst.sgstPercentage}%)</Text>
                  <Text style={styles.sub}>₹{computed.gst.sgstAmount.toFixed(2)}</Text>
                </View>
              </>
            )}
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.grandLabel}>Grand Total</Text>
              <Text style={styles.grandValue}>₹{Number(invoice.totalAmount || 0).toFixed(2)}</Text>
            </View>
            <Text style={styles.words}>{computed.words}</Text>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={handleSharePdf} disabled={busy}>
            {busy ? <ActivityIndicator size="small" color="#DE8626" /> : (
              <>
                <Share2 size={16} color="#DE8626" />
                <Text style={styles.secondaryBtnText}>Share PDF</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.primaryBtn} onPress={handlePrint} disabled={busy}>
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : (
              <>
                <Printer size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Print Invoice</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FBF9F6' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFE6DC',
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#1F1A17' },
  closeBtn: { padding: 6, borderRadius: 20, backgroundColor: '#F3EFEA' },
  body: { padding: 16, gap: 12 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFE6DC',
    padding: 14,
  },
  sectionLabel: { fontSize: 10, fontWeight: '800', color: '#DE8626', letterSpacing: 0.6, marginBottom: 6 },
  bold: { fontSize: 13, fontWeight: '700', color: '#1F1A17' },
  sub: { fontSize: 12, color: '#5A4E44', marginTop: 2, flexShrink: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4, gap: 10 },
  divider: { height: 1, backgroundColor: '#EFE6DC', marginVertical: 8 },
  grandLabel: { fontSize: 14, fontWeight: '800', color: '#1F1A17' },
  grandValue: { fontSize: 16, fontWeight: '800', color: '#DE8626' },
  words: { fontSize: 11, color: '#6B5B4E', fontStyle: 'italic', marginTop: 8 },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EFE6DC',
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DE8626',
    backgroundColor: '#FFF7ED',
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700', color: '#DE8626' },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#DE8626',
  },
  primaryBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
});
