import * as Print from 'expo-print';
import { ReceiptData, PaperWidth } from './EscPosBuilder';
import {
  isPlatformBilledOrderType,
  isUpiQrSuppressedOrderType,
  PLATFORM_BILLING_INFO,
} from '../constants/appConstants';

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

export function hasDevanagari(value?: string | number | null): boolean {
  if (value === undefined || value === null) return false;
  return DEVANAGARI_REGEX.test(String(value));
}

export function receiptHasDevanagari(data: ReceiptData): boolean {
  if (!data) return false;
  if (
    hasDevanagari(data.restaurantName) ||
    hasDevanagari(data.address) ||
    hasDevanagari(data.city) ||
    hasDevanagari(data.state) ||
    hasDevanagari(data.customerName) ||
    hasDevanagari(data.tableName) ||
    hasDevanagari(data.sectionName) ||
    hasDevanagari(data.footerMessage) ||
    hasDevanagari(data.deliveryAddress) ||
    hasDevanagari(data.deliveryInstructions)
  ) {
    return true;
  }
  const items = Array.isArray(data.items) ? data.items : [];
  return items.some(
    (it: any) =>
      hasDevanagari(it?.itemName ?? it?.name ?? it?.ItemName) ||
      hasDevanagari(it?.cookingInstruction ?? it?.notes ?? it?.instruction)
  );
}

function esc(value: any): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(d?: Date | string): string {
  if (!d) return new Date().toLocaleString('en-IN');
  if (typeof d === 'string') return d;
  return d.toLocaleString('en-IN');
}

export function buildReceiptHtml(data: ReceiptData, paperWidth: PaperWidth = '58mm'): string {
  const widthMm = paperWidth === '80mm' ? '76mm' : '54mm';
  const fontSize = paperWidth === '80mm' ? '12px' : '11px';

  const isPlatformBilled = isPlatformBilledOrderType({
    orderType: data.orderType,
    orderTypeId: data.orderTypeId,
    isEcoSection95: data.isEcoSection95,
    billedByPlatform: data.billedByPlatform,
  });
  const isQrSuppressed = isUpiQrSuppressedOrderType({
    orderType: data.orderType,
    orderTypeId: data.orderTypeId,
    isEcoSection95: data.isEcoSection95,
    billedByPlatform: data.billedByPlatform,
  });

  const items = Array.isArray(data.items) ? data.items : [];
  const computedSubtotal = items.reduce((sum, it: any) => {
    const qty = Number(it?.quantity ?? 1) || 1;
    const price = Number(it?.unitPrice ?? it?.amount ?? it?.price ?? 0) || 0;
    const total = Number(it?.totalPrice ?? it?.totalAmount ?? qty * price) || 0;
    return sum + total;
  }, 0);

  const subtotal = data.subtotal !== undefined ? Number(data.subtotal) : computedSubtotal;
  const discount = Number(data.discountAmount || 0);
  const cgst = Number(data.cgstAmount || 0);
  const sgst = Number(data.sgstAmount || 0);
  const deliveryFee = Number(data.deliveryFee || 0);
  const deliveryGst = Number(data.deliveryGstAmount || 0);
  const platformFee = Number(data.platformFee || 0);
  const platformFeeGst = Number(data.platformFeeGstAmount || 0);
  const grandTotal = Number(data.grandTotal || 0);

  const showQr =
    !isQrSuppressed &&
    data.showUpiQr !== false &&
    Boolean(data.upiId && data.upiId.trim()) &&
    grandTotal > 0;
  const upiIntent = showQr
    ? `upi://pay?pa=${encodeURIComponent(data.upiId!.trim())}&pn=${encodeURIComponent(
        data.upiPayeeName || data.restaurantName || 'Menza'
      )}&am=${grandTotal.toFixed(2)}&cu=INR`
    : '';
  const qrUrl = showQr
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiIntent)}`
    : '';

  const addressParts = [data.address, data.city, data.state]
    .map((x) => (x || '').trim())
    .filter(Boolean);
  const addressLine = addressParts.join(', ');

  const itemRows = items
    .map((it: any) => {
      const name = String(it?.itemName ?? it?.name ?? 'Item');
      const qty = Number(it?.quantity ?? 1) || 1;
      const price = Number(it?.unitPrice ?? it?.amount ?? it?.price ?? 0) || 0;
      const lineTotal = Number(it?.totalPrice ?? it?.totalAmount ?? qty * price) || 0;
      const note = (it?.cookingInstruction ?? it?.notes ?? '').trim();
      return `
        <tr>
          <td class="item-name">${esc(name)}${note ? `<div class="note">* ${esc(note)}</div>` : ''}</td>
          <td class="item-qty">${qty}</td>
          <td class="item-total">₹${lineTotal.toFixed(2)}</td>
        </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="UTF-8" />
<style>
  @page { margin: 2mm; }
  body {
    width: ${widthMm};
    margin: 0 auto;
    font-family: "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", Arial, sans-serif;
    font-size: ${fontSize};
    color: #000;
    line-height: 1.35;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .title { font-size: 15px; font-weight: 700; line-height: 1.3; word-break: normal; overflow-wrap: break-word; }
  .title-long { font-size: 12.5px; }
  .hr { border-top: 1px dashed #000; margin: 5px 0; }
  .hr-solid { border-top: 1.5px solid #000; margin: 5px 0; }
  .row { display: flex; justify-content: space-between; margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; }
  th { border-bottom: 1px dashed #000; padding: 3px 0; font-size: 10px; }
  td { padding: 3px 0; vertical-align: top; }
  .item-name { text-align: left; }
  .item-qty { text-align: center; width: 28px; }
  .item-total { text-align: right; white-space: nowrap; }
  .note { font-size: 9px; color: #333; margin-top: 1px; }
  .grand { font-size: 14px; font-weight: 700; }
  .qr { margin-top: 6px; text-align: center; }
  .qr img { width: 120px; height: 120px; }
  .small { font-size: 9px; }
</style>
</head>
<body>
  <div class="center">
    <div class="title${(data.restaurantName || '').trim().length > (paperWidth === '80mm' ? 32 : 20) ? ' title-long' : ''}">${esc(data.restaurantName || 'Menza Restaurant')}</div>
    ${addressLine ? `<div class="small">${esc(addressLine)}</div>` : ''}
    ${data.contactPhone ? `<div class="small">Ph: ${esc(data.contactPhone)}</div>` : ''}
    ${data.gstNumber ? `<div class="small bold">GSTIN: ${esc(data.gstNumber)}</div>` : ''}
    ${isPlatformBilled ? `<div class="small bold">TAX INVOICE (u/s 9(5) ECO)</div><div class="small">${esc(data.platformLegalName || PLATFORM_BILLING_INFO.shortLegalName)}</div><div class="small">ECO GSTIN: ${esc(data.platformGstin || PLATFORM_BILLING_INFO.gstin)}</div>` : data.gstNumber ? `<div class="small bold">TAX INVOICE</div>` : ''}
  </div>
  <div class="hr-solid"></div>
  <div class="row"><span>Bill #:</span><span class="bold">${esc(data.foodInvoiceNumber || data.orderNumber || data.orderId)}</span></div>
  ${data.pickupToken ? `<div class="row"><span>Token:</span><span class="bold">#${esc(data.pickupToken)}</span></div>` : ''}
  ${data.tableName ? `<div class="row"><span>Table:</span><span>${esc(data.tableName)}</span></div>` : ''}
  ${data.orderType ? `<div class="row"><span>Type:</span><span>${esc(data.orderType)}</span></div>` : ''}
  ${data.customerName ? `<div class="row"><span>Guest:</span><span>${esc(data.customerName)}</span></div>` : ''}
  ${data.customerPhone ? `<div class="row"><span>Mobile:</span><span>${esc(data.customerPhone)}</span></div>` : ''}
  <div class="row"><span>Date:</span><span class="small">${esc(formatDate(data.date))}</span></div>
  <div class="hr"></div>
  <table>
    <thead><tr><th class="item-name">ITEM</th><th class="item-qty">QTY</th><th class="item-total">TOTAL</th></tr></thead>
    <tbody>${itemRows}</tbody>
  </table>
  <div class="hr"></div>
  <div class="row"><span>Subtotal</span><span>₹${subtotal.toFixed(2)}</span></div>
  ${discount > 0 ? `<div class="row"><span>Discount</span><span>-₹${discount.toFixed(2)}</span></div>` : ''}
  ${cgst > 0 ? `<div class="row"><span>CGST (${Number(data.cgstPercentage || 2.5)}%)</span><span>₹${cgst.toFixed(2)}</span></div>` : ''}
  ${sgst > 0 ? `<div class="row"><span>SGST (${Number(data.sgstPercentage || 2.5)}%)</span><span>₹${sgst.toFixed(2)}</span></div>` : ''}
  ${deliveryFee > 0 ? `<div class="row"><span>Delivery Fee</span><span>₹${deliveryFee.toFixed(2)}</span></div>` : ''}
  ${deliveryGst > 0 ? `<div class="row"><span>Delivery GST</span><span>₹${deliveryGst.toFixed(2)}</span></div>` : ''}
  ${platformFee > 0 ? `<div class="row"><span>Platform Fee</span><span>₹${platformFee.toFixed(2)}</span></div>` : ''}
  ${platformFeeGst > 0 ? `<div class="row"><span>Platform Fee GST</span><span>₹${platformFeeGst.toFixed(2)}</span></div>` : ''}
  <div class="hr-solid"></div>
  <div class="row grand"><span>GRAND TOTAL</span><span>₹${grandTotal.toFixed(2)}</span></div>
  ${data.paymentMode ? `<div class="row"><span>Payment</span><span class="bold">${esc(data.paymentMode)}</span></div>` : ''}
  ${data.tenderedAmount && data.tenderedAmount > 0 ? `<div class="row"><span>Tendered</span><span>₹${Number(data.tenderedAmount).toFixed(2)}</span></div>` : ''}
  ${data.changeAmount && data.changeAmount > 0 ? `<div class="row"><span>Change</span><span>₹${Number(data.changeAmount).toFixed(2)}</span></div>` : ''}
  ${qrUrl ? `<div class="qr"><img src="${qrUrl}" alt="UPI QR" /><div class="small">Scan to Pay ₹${grandTotal.toFixed(2)}</div></div>` : ''}
  <div class="hr"></div>
  <div class="center small">${esc(data.footerMessage || 'Thank you! Please visit again.')}</div>
  <div class="center small">Powered by Menza</div>
</body>
</html>`;
}

export function buildKotHtml(data: ReceiptData, paperWidth: PaperWidth = '58mm'): string {
  const widthMm = paperWidth === '80mm' ? '76mm' : '54mm';
  const items = Array.isArray(data.items) ? data.items : [];
  const rows = items
    .map((it: any) => {
      const name = String(it?.itemName ?? it?.name ?? 'Item');
      const qty = Number(it?.quantity ?? 1) || 1;
      const note = (it?.cookingInstruction ?? it?.notes ?? '').trim();
      return `<tr><td class="qty">${qty}x</td><td class="name">${esc(name)}${note ? `<div class="note">* ${esc(note)}</div>` : ''}</td></tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="UTF-8" />
<style>
  @page { margin: 2mm; }
  body {
    width: ${widthMm};
    margin: 0 auto;
    font-family: "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", Arial, sans-serif;
    font-size: 12px;
    color: #000;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .big { font-size: 18px; font-weight: 700; }
  .hr { border-top: 1.5px dashed #000; margin: 5px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 0; vertical-align: top; }
  .qty { width: 34px; font-weight: 700; font-size: 14px; }
  .name { font-size: 13px; font-weight: 600; }
  .note { font-size: 10px; font-weight: 400; margin-top: 1px; }
</style>
</head>
<body>
  <div class="center bold">KITCHEN ORDER TICKET (KOT)</div>
  ${data.restaurantName ? `<div class="center bold" style="font-size:11px; line-height:1.25; word-break:normal; overflow-wrap:break-word;">${esc(data.restaurantName)}${data.stationLabel ? ` • [${esc(data.stationLabel)}]` : ''}</div>` : ''}
  <div class="center big">#${esc(data.pickupToken || data.orderNumber || data.orderId)}</div>
  ${data.tableName ? `<div class="center bold">${esc(data.tableName)}</div>` : ''}
  ${data.orderType ? `<div class="center">${esc(data.orderType)}</div>` : ''}
  <div class="center" style="font-size:10px">${esc(formatDate(data.date))}</div>
  <div class="hr"></div>
  <table><tbody>${rows}</tbody></table>
  <div class="hr"></div>
</body>
</html>`;
}

export async function printUnicodeReceiptPdf(
  data: ReceiptData,
  paperWidth: PaperWidth = '58mm'
): Promise<boolean> {
  const html = buildReceiptHtml(data, paperWidth);
  await Print.printAsync({ html });
  return true;
}

export async function printUnicodeKotPdf(
  data: ReceiptData,
  paperWidth: PaperWidth = '58mm'
): Promise<boolean> {
  const html = buildKotHtml(data, paperWidth);
  await Print.printAsync({ html });
  return true;
}
