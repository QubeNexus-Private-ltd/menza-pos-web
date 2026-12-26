import { ReceiptData, ReceiptItem } from '@shared/core/printer/EscPosBuilder';
import { OrderMaster } from '@shared/domain/models/Order';
import { RestaurantConfig } from '@shared/domain/models/RestaurantConfig';
import {
  PLATFORM_BILLING_INFO,
  isPlatformBilledOrderType,
  isUpiQrSuppressedOrderType,
} from '@shared/core/constants/appConstants';
import {
  formatDeliveryAddress,
  resolveOrderTypeLabel,
  resolveKotTableName,
  buildDeliveryReceiptExtras,
} from '@shared/domain/utils/deliveryHelpers';

export interface BuildOrderReceiptOptions {
  restaurantConfig?: RestaurantConfig | null;
  activeRestaurant?: any;
  customFooter?: string;
  isDuplicate?: boolean;
  isProforma?: boolean;
  defaultTitleFallback?: string;
}

/**
 * Builds a complete Bill / Tax Receipt payload for thermal & HTML printing,
 * including customer name, phone, address, store GSTIN, and per-item + total GST breakup.
 */
export function buildOrderReceiptData(
  order: OrderMaster,
  options: BuildOrderReceiptOptions = {}
): ReceiptData {
  const {
    restaurantConfig,
    activeRestaurant,
    customFooter,
    isDuplicate = false,
    isProforma = false,
    defaultTitleFallback = 'Menza Restaurant',
  } = options;

  const itemsList = Array.isArray(order.items) ? order.items : [];
  const computedItemsSum = itemsList.reduce((acc, it) => {
    const qty = Number(it.quantity || 1);
    const unitP = Number(it.unitPrice || 0);
    const lineTotal = Number(it.totalPrice || qty * unitP);
    return acc + (Number.isFinite(lineTotal) ? lineTotal : 0);
  }, 0);

  const subtotal = Number(order.subtotal || computedItemsSum || order.totalAmount || 0);
  const discountAmount = Number(order.discountAmount || 0);
  const taxableBase = Math.max(0, subtotal - discountAmount);

  const cgstAmount = Number(order.cgst || 0);
  const sgstAmount = Number(order.sgst || 0);
  const totalTax = cgstAmount + sgstAmount;

  const inferredCgstPct =
    order.foodCgstPercentage != null && Number(order.foodCgstPercentage) > 0
      ? Number(order.foodCgstPercentage)
      : taxableBase > 0 && cgstAmount > 0
      ? Number(((cgstAmount / taxableBase) * 100).toFixed(2))
      : Number(restaurantConfig?.cgstPercentage ?? 0);
  const inferredSgstPct =
    order.foodSgstPercentage != null && Number(order.foodSgstPercentage) > 0
      ? Number(order.foodSgstPercentage)
      : taxableBase > 0 && sgstAmount > 0
      ? Number(((sgstAmount / taxableBase) * 100).toFixed(2))
      : Number(restaurantConfig?.sgstPercentage ?? 0);

  const effectiveCgstPct = cgstAmount > 0 || (order.foodCgstPercentage ?? 0) > 0 ? inferredCgstPct : 0;
  const effectiveSgstPct = sgstAmount > 0 || (order.foodSgstPercentage ?? 0) > 0 ? inferredSgstPct : 0;
  const orderGstPct = Number((effectiveCgstPct + effectiveSgstPct).toFixed(2));

  const resolvedOrderType = resolveOrderTypeLabel(order);
  const deliveryExtras = buildDeliveryReceiptExtras(order);
  const isPlatformBilled = isPlatformBilledOrderType({
    orderType: resolvedOrderType,
    orderTypeId: order.orderTypeId,
    isDeliveryOrder: order.isDeliveryOrder,
    isEcoSection95: order.isEcoSection95,
    billedByPlatform: order.isBilledByPlatform,
  });
  const isQrSuppressed = isUpiQrSuppressedOrderType({
    orderType: resolvedOrderType,
    orderTypeId: order.orderTypeId,
    isDeliveryOrder: order.isDeliveryOrder,
    isEcoSection95: order.isEcoSection95,
    billedByPlatform: order.isBilledByPlatform,
  });

  const enrichedItems: ReceiptItem[] = itemsList.map((it) => {
    const qty = Number(it.quantity || 1);
    const unitPrice = Number(it.unitPrice || 0);
    const lineTotal = Number(it.totalPrice || qty * unitPrice);

    const rawItemGstRate = Number(it.gstRate ?? 0);
    const rawItemGstAmount = Number(it.gstAmount ?? 0);

    let itemGstRate = rawItemGstRate > 0 ? rawItemGstRate : orderGstPct;
    let itemCgstRate = Number((itemGstRate / 2).toFixed(2));
    let itemSgstRate = Number((itemGstRate - itemCgstRate).toFixed(2));

    if (rawItemGstRate <= 0 && orderGstPct > 0) {
      itemCgstRate = effectiveCgstPct;
      itemSgstRate = effectiveSgstPct;
    }

    let itemGstAmount = rawItemGstAmount;
    if (itemGstAmount <= 0 && totalTax > 0 && computedItemsSum > 0) {
      const share = lineTotal / computedItemsSum;
      itemGstAmount = Number((totalTax * share).toFixed(2));
    } else if (itemGstAmount <= 0 && itemGstRate > 0) {
      itemGstAmount = Number(((lineTotal * itemGstRate) / 100).toFixed(2));
    }

    const itemCgstAmount = Number((itemGstAmount / 2).toFixed(2));
    const itemSgstAmount = Number((itemGstAmount - itemCgstAmount).toFixed(2));

    return {
      itemName: it.itemName,
      quantity: qty,
      unitPrice,
      totalPrice: lineTotal,
      cookingInstruction: it.cookingInstruction,
      stationName: it.stationName,
      stationCode: it.stationCode,
      hsnCode: it.hsnCode || ((orderGstPct > 0 || isPlatformBilled) ? PLATFORM_BILLING_INFO.foodSacCode : undefined),
      gstRate: itemGstRate > 0 ? itemGstRate : undefined,
      gstAmount: itemGstAmount > 0 ? itemGstAmount : undefined,
      cgstRate: itemCgstRate > 0 ? itemCgstRate : undefined,
      sgstRate: itemSgstRate > 0 ? itemSgstRate : undefined,
      cgstAmount: itemCgstAmount > 0 ? itemCgstAmount : undefined,
      sgstAmount: itemSgstAmount > 0 ? itemSgstAmount : undefined,
    };
  });

  // Never fall back to order.address because OrderDTO.address stores the restaurant address.
  const formattedCustomerAddress = formatDeliveryAddress(order) || '';

  const gstNumber =
    restaurantConfig?.gstNumber ||
    (activeRestaurant as any)?.gstNumber ||
    (activeRestaurant as any)?.gstin ||
    order.gstNumber ||
    undefined;

  const fssaiNumber =
    restaurantConfig?.fssaiNumber ||
    (activeRestaurant as any)?.fssaiNumber ||
    order.fssaiNumber ||
    undefined;

  const storeSlug =
    restaurantConfig?.storeSlug ||
    (activeRestaurant as any)?.storeSlug ||
    order.storeSlug ||
    undefined;

  const restaurantDisplayName =
    restaurantConfig?.restaurantName ||
    activeRestaurant?.restaurantName ||
    order.restaurantName ||
    defaultTitleFallback;

  const platformLegalName = order.platformLegalName || PLATFORM_BILLING_INFO.legalName;
  const platformGstin = order.platformGstin || order.ecoGstNumber || PLATFORM_BILLING_INFO.gstin;
  const platformAddress = order.platformAddress || PLATFORM_BILLING_INFO.address;
  const platformStateCode = order.platformStateCode || order.placeOfSupplyStateCode || PLATFORM_BILLING_INFO.stateCode;
  const platformStateName = order.platformStateName || PLATFORM_BILLING_INFO.stateName;

  return {
    restaurantName: restaurantDisplayName,
    logoUrl: restaurantConfig?.logoUrl || activeRestaurant?.logoUrl || order.logoUrl || undefined,
    address: restaurantConfig?.address || activeRestaurant?.address,
    city: restaurantConfig?.city || activeRestaurant?.city,
    state: restaurantConfig?.state || activeRestaurant?.state,
    contactPhone:
      restaurantConfig?.contactNumber ||
      (activeRestaurant as any)?.contactNumber ||
      activeRestaurant?.ownerMobile ||
      order.contactNumber ||
      order.contactPhone ||
      '',
    gstNumber,
    fssaiNumber,
    storeSlug,
    orderId: order.id,
    orderNumber: order.orderNumber,
    pickupToken:
      order.pickupToken ||
      (order.tokenNumber ? String(order.tokenNumber) : order.orderNumber || String(order.id)),
    tableName: resolveKotTableName(order),
    orderType: resolvedOrderType,
    orderTypeId: order.orderTypeId,
    source: order.source,
    billedByPlatform: isPlatformBilled,
    billedBy: isPlatformBilled ? platformLegalName : restaurantDisplayName,
    platformLegalName,
    platformGstin,
    platformAddress,
    platformStateCode,
    platformStateName,
    foodInvoiceNumber: order.foodInvoiceNumber || order.invoiceNumber,
    platformInvoiceNumber: order.platformInvoiceNumber,
    platformFeeGstAmount: order.platformFeeGstAmount,
    isEcoSection95: isPlatformBilled,
    date: order.createdAt
      ? new Date(order.createdAt).toLocaleDateString('en-IN')
      : new Date().toLocaleDateString('en-IN'),
    customerName: order.customerName || 'Walk-in Guest',
    customerPhone: order.mobileNumber,
    deliveryAddress: formattedCustomerAddress || undefined,
    ...deliveryExtras,
    ...(formattedCustomerAddress ? { deliveryAddress: formattedCustomerAddress } : {}),
    items: enrichedItems,
    subtotal,
    discountAmount,
    cgstAmount,
    sgstAmount,
    cgstPercentage: effectiveCgstPct,
    sgstPercentage: effectiveSgstPct,
    taxAmount: totalTax,
    taxPercentage: orderGstPct,
    grandTotal: Number(order.totalAmount || 0),
    paymentMode:
      order.paymentMode ||
      ((order as any).razorpayPaymentId || (order as any).razorpayOrderId
        ? 'RAZORPAY'
        : (order as any).cashfreeOrderId
        ? 'CASHFREE'
        : 'CASH'),
    paymentStatus: order.paymentStatus,
    tenderedAmount: order.tenderedAmount !== undefined ? Number(order.tenderedAmount) : undefined,
    changeAmount: order.changeAmount !== undefined ? Number(order.changeAmount) : undefined,
    footerMessage: customFooter || 'Thank you for dining with us! Please visit again.',
    isDuplicate,
    isProforma,
    upiId: (
      restaurantConfig?.bankerUpiId ||
      (restaurantConfig as any)?.upiId ||
      (activeRestaurant as any)?.bankerUpiId ||
      (activeRestaurant as any)?.upiId ||
      ''
    ).trim(),
    upiPayeeName:
      restaurantConfig?.bankerAccountHolderName ||
      restaurantConfig?.restaurantName ||
      activeRestaurant?.restaurantName ||
      defaultTitleFallback,
    // Never print UPI QR on Home Delivery, Self Pickup, or ECO orders
    showUpiQr:
      !isQrSuppressed &&
      restaurantConfig?.printUpiQrOnReceipts !== false &&
      (activeRestaurant as any)?.printUpiQrOnReceipts !== false,
  };
}
