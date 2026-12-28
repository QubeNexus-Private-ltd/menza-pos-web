import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Dimensions,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
  Image,
} from 'react-native';
import {
  X,
  ReceiptIndianRupee as Receipt,
  Check,
  CreditCard,
  IndianRupee,
  Smartphone,
  Globe,
  Percent,
  Calculator,
  Printer,
  Utensils,
  Clock,
  QrCode,
  Split,
  Building2,
} from 'lucide-react-native';
import { Typography } from '../../core/theme/typography';
import { OrderMaster, SettleOrderRequest, SettleOrderResponse } from '../../domain/models/Order';
import { OrderRemoteDataSource } from '../../data/datasources/OrderRemoteDataSource';
import { RestaurantConfigRemoteDataSource } from '../../data/datasources/RestaurantConfigRemoteDataSource';
import { usePrinterStore } from '../state/usePrinterStore';
import { ReceiptData } from '../../core/printer/EscPosBuilder';
import { getSanitizedErrorMessage } from '../../core/utils/errorSanitizer';
import { OrderEvents } from '../../core/utils/orderEvents';
import { WalletEvents } from '../../core/utils/walletEvents';
import { apiCacheManager } from '../../core/network/apiClient';
import {
  isPlatformBilledOrderType,
  isUpiQrSuppressedOrderType,
  PLATFORM_BILLING_INFO,
} from '../../core/constants/appConstants';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const orderDataSource = new OrderRemoteDataSource();
const configDataSource = new RestaurantConfigRemoteDataSource();

interface CashierSettlementModalProps {
  visible: boolean;
  order: OrderMaster | null;
  restaurantId: number;
  restaurantName?: string;
  onClose: () => void;
  onSettlementSuccess: (result: SettleOrderResponse) => void;
}

export const CashierSettlementModal: React.FC<CashierSettlementModalProps> = ({
  visible,
  order,
  restaurantId,
  restaurantName = 'Menza Bistro',
  onClose,
  onSettlementSuccess,
}) => {
  const connectedDevice = usePrinterStore((s) => s.connectedDevice);
  const printReceipt = usePrinterStore((s) => s.printReceipt);
  const isPrinting = usePrinterStore((s) => s.isPrinting);
  const [paymentMode, setPaymentMode] = useState<string>('CASH');
  const [discountText, setDiscountText] = useState<string>('');
  const [tenderedText, setTenderedText] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [autoPrint, setAutoPrint] = useState<boolean>(true);
  const [settling, setSettling] = useState<boolean>(false);
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitDigital, setSplitDigital] = useState<string>('');
  const [splitDigitalMode, setSplitDigitalMode] = useState<'UPI' | 'CARD'>('UPI');
  const [showB2bFields, setShowB2bFields] = useState<boolean>(false);
  const [customerGstin, setCustomerGstin] = useState<string>('');
  const [showUpiQr, setShowUpiQr] = useState<boolean>(false);
  const [storeGst, setStoreGst] = useState<{
    gstNumber?: string;
    cgstRate: number;
    sgstRate: number;
    upiId?: string;
    upiPayeeName?: string;
    printUpiQrOnReceipts?: boolean;
  } | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const height = e?.endCoordinates?.height || 280;
      setKeyboardHeight(height);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const dynamicScrollMaxHeight = useMemo(() => {
    if (keyboardHeight > 0) {
      const availableSpace = SCREEN_HEIGHT - keyboardHeight - 160;
      return Math.max(140, Math.min(availableSpace, 240));
    }
    return Math.min(SCREEN_HEIGHT * 0.65, 520);
  }, [keyboardHeight]);

  useEffect(() => {
    if (visible && order) {
      const initialMode = (order.paymentMode || 'CASH').toUpperCase();
      setPaymentMode(
        ['CASH', 'CARD', 'UPI', 'ONLINE', 'SPLIT', 'DUE'].includes(initialMode)
          ? initialMode
          : initialMode.startsWith('SPLIT')
          ? 'SPLIT'
          : 'CASH'
      );
      setDiscountText('');
      setRemarks('');
      setTenderedText('');
      setShowB2bFields(false);
      setCustomerGstin('');
      setShowUpiQr(false);
      setSplitDigitalMode('UPI');
      const totalAmt = Math.max(0, Number(order.totalAmount || 0));
      setSplitCash(totalAmt > 0 ? String(Math.floor(totalAmt / 2)) : '');
      setSplitDigital(totalAmt > 0 ? String(Math.ceil(totalAmt / 2)) : '');

      const targetRestId = order.restaurantId || restaurantId;
      if (targetRestId && targetRestId > 0) {
        configDataSource
          .getConfig(targetRestId)
          .then((cfg) => {
            setStoreGst({
              gstNumber: cfg.gstNumber?.trim() || undefined,
              cgstRate: cfg.cgstPercentage ?? 2.5,
              sgstRate: cfg.sgstPercentage ?? 2.5,
              upiId: (cfg.bankerUpiId || (cfg as any)?.upiId || '').trim() || undefined,
              upiPayeeName: cfg.bankerAccountHolderName || cfg.restaurantName || restaurantName || undefined,
              printUpiQrOnReceipts: cfg.printUpiQrOnReceipts !== false,
            });
          })
          .catch(() => {
            setStoreGst(null);
          });
      }
    }
  }, [visible, order, restaurantId]);

  // Calculations
  const calculations = useMemo(() => {
    if (!order) {
      return {
        baseSubtotal: 0,
        discountVal: 0,
        taxableAmount: 0,
        hasGst: false,
        effectiveGstNum: '',
        cgstRate: 0,
        sgstRate: 0,
        cgst: 0,
        sgst: 0,
        totalTax: 0,
        netTotal: 0,
        advancePaid: 0,
        balanceDue: 0,
        tenderedVal: 0,
        changeToReturn: 0,
      };
    }

    const items = order.items && order.items.length > 0 ? order.items : [];
    const itemsTotal = items.reduce((acc, it) => acc + (it.totalPrice || it.quantity * it.unitPrice), 0);
    const baseSubtotal = order.subtotal && order.subtotal > 0 ? order.subtotal : (itemsTotal > 0 ? itemsTotal : order.totalAmount);

    const discountVal = Math.min(Math.max(0, parseFloat(discountText) || 0), baseSubtotal);
    const taxableAmount = Math.max(0, baseSubtotal - discountVal);

    const effectiveGstNum = storeGst?.gstNumber || order.gstNumber;
    const hasGst = Boolean(effectiveGstNum && effectiveGstNum.trim().length > 0);

    const cgstRate = storeGst?.cgstRate ?? 2.5;
    const sgstRate = storeGst?.sgstRate ?? 2.5;

    let cgst = 0;
    let sgst = 0;
    if (hasGst) {
      cgst = Number(((taxableAmount * cgstRate) / 100).toFixed(2));
      sgst = Number(((taxableAmount * sgstRate) / 100).toFixed(2));
    }
    const totalTax = cgst + sgst;
    const netTotal = Math.round((taxableAmount + totalTax) * 100) / 100;

    const advancePaid = (order as any).tenderedAmount && Number((order as any).tenderedAmount) > 0
      ? Number((order as any).tenderedAmount)
      : 0;
    const balanceDue = Math.max(0, netTotal - advancePaid);
    const tenderedVal = parseFloat(tenderedText) || 0;
    const changeToReturn = Math.max(0, tenderedVal - (advancePaid > 0 ? balanceDue : netTotal));

    return {
      baseSubtotal,
      discountVal,
      taxableAmount,
      hasGst,
      effectiveGstNum,
      cgstRate,
      sgstRate,
      cgst,
      sgst,
      totalTax,
      netTotal,
      advancePaid,
      balanceDue,
      tenderedVal,
      changeToReturn,
    };
  }, [order, discountText, tenderedText, storeGst]);

  const targetPayable = calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal;
  const numSplitCash = parseFloat(splitCash) || 0;
  const numSplitDigital = parseFloat(splitDigital) || 0;
  const splitTotal = numSplitCash + numSplitDigital;
  const isSplitBalanced = Math.abs(splitTotal - targetPayable) < 0.01;

  const isPlatformBilled = Boolean(
    order &&
      isPlatformBilledOrderType({
        orderType: order.orderTypeName,
        orderTypeId: order.orderTypeId,
        isDeliveryOrder: order.isDeliveryOrder,
        isEcoSection95: order.isEcoSection95,
        billedByPlatform: order.isBilledByPlatform,
      })
  );
  const isUpiQrSuppressed = Boolean(
    order &&
      isUpiQrSuppressedOrderType({
        orderType: order.orderTypeName,
        orderTypeId: order.orderTypeId,
        isDeliveryOrder: order.isDeliveryOrder,
        isEcoSection95: order.isEcoSection95,
        billedByPlatform: order.isBilledByPlatform,
      })
  );
  const resolvedUpiId = (storeGst?.upiId || '').trim();
  const upiPayable = paymentMode === 'SPLIT' ? numSplitDigital : targetPayable;
  const canShowUpiQr =
    !isUpiQrSuppressed &&
    Boolean(resolvedUpiId) &&
    upiPayable > 0 &&
    (paymentMode === 'UPI' || (paymentMode === 'SPLIT' && splitDigitalMode === 'UPI'));

  const upiQrUri = useMemo(() => {
    if (!canShowUpiQr || !order) return '';
    const payee = storeGst?.upiPayeeName || order.restaurantName || restaurantName || 'Menza';
    const intent = `upi://pay?pa=${encodeURIComponent(resolvedUpiId)}&pn=${encodeURIComponent(
      payee
    )}&am=${upiPayable.toFixed(2)}&tr=${order.id}&cu=INR`;
    return `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(intent)}`;
  }, [canShowUpiQr, order, resolvedUpiId, storeGst?.upiPayeeName, restaurantName, upiPayable]);

  const handleQuickTender = (amt: number) => {
    setTenderedText(amt.toString());
  };

  const handleConfirmSettlement = async () => {
    if (!order) return;

    if (paymentMode === 'SPLIT' && !isSplitBalanced) {
      Alert.alert(
        'Split Mismatch',
        `Split total (₹${splitTotal.toFixed(2)}) must match payable total (₹${targetPayable.toFixed(2)}).`
      );
      return;
    }

    const cleanGstin = customerGstin.trim().toUpperCase();
    if (showB2bFields && cleanGstin && cleanGstin.length !== 15) {
      Alert.alert('Invalid GSTIN', 'Customer GSTIN must be exactly 15 characters.');
      return;
    }

    try {
      setSettling(true);

      const targetOrderId = (() => {
        if (typeof order.id === 'number' && !isNaN(order.id) && order.id > 0) return order.id;
        if (typeof (order as any).orderId === 'number' && (order as any).orderId > 0) return (order as any).orderId;
        if (typeof order.id === 'string') {
          const match = (order.id as string).match(/^notif_(\d+)_/);
          if (match && match[1]) return parseInt(match[1], 10);
          const parsed = parseInt(order.id, 10);
          if (!isNaN(parsed) && parsed > 0) return parsed;
        }
        return 0;
      })();

      if (!targetOrderId || targetOrderId <= 0) {
        Alert.alert('Invalid Order', 'Cannot settle order: Invalid order ID.');
        return;
      }

      const remarkParts: string[] = [];
      if (paymentMode === 'SPLIT') {
        remarkParts.push(`Split: Cash ₹${numSplitCash.toFixed(2)} + ${splitDigitalMode} ₹${numSplitDigital.toFixed(2)}`);
      }
      if (paymentMode === 'DUE') {
        remarkParts.push('Payment Due / Credit Account');
      }
      if (showB2bFields && cleanGstin) {
        remarkParts.push(`B2B GSTIN: ${cleanGstin}`);
      }
      if (remarks.trim()) {
        remarkParts.push(remarks.trim());
      }

      const requestPayload: SettleOrderRequest = {
        orderId: targetOrderId,
        paymentMode,
        discountAmount: calculations.discountVal > 0 ? calculations.discountVal : 0,
        tenderedAmount:
          paymentMode === 'CASH' && calculations.tenderedVal > 0
            ? calculations.tenderedVal
            : paymentMode === 'SPLIT'
            ? numSplitCash
            : undefined,
        changeAmount: paymentMode === 'CASH' && calculations.changeToReturn > 0 ? calculations.changeToReturn : undefined,
        billingMode: 'POST_PAID',
        remarks: remarkParts.length > 0 ? remarkParts.join(' | ') : undefined,
        orderStatus: 'Settled',
      };

      const result = await orderDataSource.settleOrder(targetOrderId, requestPayload);

      if (result.success || result.isAlreadySettled) {
        apiCacheManager.invalidateOrderRelatedCaches();
        WalletEvents.emit();
        OrderEvents.emit({
          restaurantId: restaurantId || order.restaurantId || 0,
          type: 'ORDER_SETTLED',
          orderId: targetOrderId,
          amount: result.totalAmount || calculations.netTotal,
          isNewOrder: false,
          isSettled: true,
        });

        // Auto-print thermal receipt if requested and printer connected
        if (autoPrint && connectedDevice) {
          try {
            const itemsList = order.items && order.items.length > 0
              ? order.items
              : [{ itemId: 0, itemName: 'Settled Order Total', quantity: 1, unitPrice: calculations.netTotal, totalPrice: calculations.netTotal }];

            const effectiveAddress = (() => {
              const addr = order.address?.trim() || '';
              const city = order.city?.trim() || '';
              const state = order.state?.trim() || '';

              const parts: string[] = [];
              if (addr) parts.push(addr);
              if (city && !addr.toLowerCase().includes(city.toLowerCase())) parts.push(city);
              if (state && !addr.toLowerCase().includes(state.toLowerCase())) parts.push(state);

              return parts.join(', ');
            })();

            const receiptData: ReceiptData = {
              orderId: String(order.orderNumber || order.id),
              orderNumber: String(order.invoiceNumber || order.orderNumber || order.id),
              pickupToken: order.pickupToken,
              restaurantName: order.restaurantName || restaurantName || 'Menza Bistro',
              address: effectiveAddress || undefined,
              contactPhone: order.contactNumber || order.contactPhone || undefined,
              logoUrl: order.logoUrl || undefined,
              gstNumber: calculations.hasGst ? calculations.effectiveGstNum : undefined,
              customerName: order.customerName || 'Walk-in Customer',
              customerPhone: order.mobileNumber || undefined,
              source: order.source || order.tableName || undefined,
              tableName: order.source || order.tableName || undefined,
              orderType: order.orderTypeName || 'Dine-In',
              orderTypeId: order.orderTypeId,
              isEcoSection95: isPlatformBilled,
              billedByPlatform: isPlatformBilled,
              billedBy: isPlatformBilled
                ? order.platformLegalName || PLATFORM_BILLING_INFO.legalName
                : order.restaurantName || restaurantName || 'Menza Bistro',
              platformLegalName: order.platformLegalName || PLATFORM_BILLING_INFO.legalName,
              platformGstin: order.platformGstin || order.ecoGstNumber || PLATFORM_BILLING_INFO.gstin,
              platformAddress: order.platformAddress || PLATFORM_BILLING_INFO.address,
              platformStateCode: order.platformStateCode || PLATFORM_BILLING_INFO.stateCode,
              platformStateName: order.platformStateName || PLATFORM_BILLING_INFO.stateName,
              foodInvoiceNumber: order.foodInvoiceNumber || order.invoiceNumber,
              platformInvoiceNumber: order.platformInvoiceNumber,
              deliveryFee: order.deliveryFee,
              deliveryGstAmount: order.deliveryGstAmount,
              platformFee: order.platformFee,
              platformFeeGstAmount: order.platformFeeGstAmount,
              items: itemsList.map((it) => ({
                itemName: it.itemName,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                totalPrice: it.totalPrice || it.quantity * it.unitPrice,
                cookingInstruction: it.cookingInstruction,
                hsnCode: it.hsnCode,
              })),
              subtotal: calculations.baseSubtotal,
              discountAmount: calculations.discountVal > 0 ? calculations.discountVal : undefined,
              cgstAmount: calculations.hasGst ? calculations.cgst : undefined,
              sgstAmount: calculations.hasGst ? calculations.sgst : undefined,
              cgstPercentage: calculations.hasGst ? calculations.cgstRate : undefined,
              sgstPercentage: calculations.hasGst ? calculations.sgstRate : undefined,
              taxAmount: calculations.totalTax,
              grandTotal: calculations.netTotal,
              paymentMode,
              upiId: resolvedUpiId || undefined,
              upiPayeeName: storeGst?.upiPayeeName || order.restaurantName || restaurantName || 'Menza Bistro',
              showUpiQr: !isUpiQrSuppressed && storeGst?.printUpiQrOnReceipts !== false,
              date: new Date(),
            };

            await printReceipt(receiptData);
          } catch (err: any) {
            console.warn('Auto print receipt error:', err?.message);
          }
        }

        Alert.alert(
          'Order Settled! 💵',
          `Order #${order.orderNumber || order.id} has been settled successfully for ₹${calculations.netTotal.toLocaleString('en-IN')}.`,
          [{ text: 'OK', onPress: () => onSettlementSuccess(result) }]
        );
      } else {
        Alert.alert('Settlement Failed', result.message || 'Unable to settle order at this time.');
      }
    } catch (err: any) {
      Alert.alert('Settlement Error', getSanitizedErrorMessage(err, 'Failed to settle order. Please try again.'));
    } finally {
      setSettling(false);
    }
  };

  if (!order) return null;

  return (
    <Modal visible={visible} animationType="fade" transparent={true} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.modalOverlay,
          keyboardHeight > 0 && Platform.OS === 'android' && {
            justifyContent: 'center',
            paddingBottom: Math.min(keyboardHeight, 280),
          },
        ]}
      >
        <View style={styles.modalContent}>
          {/* 1. Header */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View style={styles.headerIconCircle}>
                  <Receipt size={18} color="#DE8626" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    Settle Order #{order.orderNumber || order.id}
                  </Text>
                  <Text style={styles.headerSubtitle} numberOfLines={1}>
                    {order.tableName ? `Table ${order.tableName}` : order.orderTypeName || 'Counter'} • {order.customerName || 'Walk-in Guest'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.75}>
                <X size={18} color="#8C7A6B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={scrollViewRef}
              style={[styles.scrollBody, { maxHeight: dynamicScrollMaxHeight }]}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={true}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
            {/* 2. Items Preview */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeaderRow}>
                <Utensils size={13} color="#DE8626" />
                <Text style={styles.sectionLabel}>ORDER BREAKDOWN</Text>
              </View>

              <View style={styles.itemsCard}>
                {order.items && order.items.length > 0 ? (
                  order.items.map((it, idx) => (
                    <View key={`settle-item-${idx}`} style={styles.itemRow}>
                      <Text style={styles.itemQty}>{it.quantity}×</Text>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {it.itemName}
                      </Text>
                      <Text style={styles.itemTotal}>
                        ₹{(it.totalPrice || it.quantity * it.unitPrice).toFixed(2)}
                      </Text>
                    </View>
                  ))
                ) : (
                  <View style={styles.itemRow}>
                    <Text style={styles.itemName}>Order Balance</Text>
                    <Text style={styles.itemTotal}>₹{(order.totalAmount && order.totalAmount > 0 ? order.totalAmount : calculations.baseSubtotal).toFixed(2)}</Text>
                  </View>
                )}
              </View>
            </View>

            {/* 3. Discount Input Card */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeaderRow}>
                <Percent size={13} color="#DE8626" />
                <Text style={styles.sectionLabel}>CASHIER DISCOUNT (OPTIONAL)</Text>
              </View>
              <View style={styles.discountInputBox}>
                <Text style={styles.currencyPrefix}>₹</Text>
                <TextInput
                  style={styles.discountInput}
                  placeholder="0.00 (Flat discount in rupees)"
                  placeholderTextColor="#9CA3AF"
                  keyboardType="numeric"
                  value={discountText}
                  onChangeText={setDiscountText}
                />
                {discountText.length > 0 && (
                  <TouchableOpacity onPress={() => setDiscountText('')} style={styles.clearBtn}>
                    <X size={14} color="#8C7A6B" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* 4. Tax & Grand Total Summary Box */}
            <View style={styles.totalsCard}>
              <View style={styles.totalRow}>
                <Text style={styles.totalRowLabel}>Subtotal</Text>
                <Text style={styles.totalRowVal}>₹{calculations.baseSubtotal.toFixed(2)}</Text>
              </View>

              {calculations.discountVal > 0 && (
                <View style={styles.totalRow}>
                  <Text style={[styles.totalRowLabel, { color: '#17845A' }]}>Cashier Discount</Text>
                  <Text style={[styles.totalRowVal, { color: '#17845A', fontWeight: '700' }]}>
                    - ₹{calculations.discountVal.toFixed(2)}
                  </Text>
                </View>
              )}

              {calculations.hasGst && (
                <>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalRowLabel}>CGST @ {calculations.cgstRate}%</Text>
                    <Text style={styles.totalRowVal}>₹{calculations.cgst.toFixed(2)}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalRowLabel}>SGST @ {calculations.sgstRate}%</Text>
                    <Text style={styles.totalRowVal}>₹{calculations.sgst.toFixed(2)}</Text>
                  </View>
                </>
              )}

              {calculations.advancePaid > 0 && (
                <>
                  <View style={styles.totalRow}>
                    <Text style={[styles.totalRowLabel, { color: '#059669', fontWeight: '700' }]}>Advance Paid (Online/UPI)</Text>
                    <Text style={[styles.totalRowVal, { color: '#059669', fontWeight: '700' }]}>-₹{calculations.advancePaid.toFixed(2)}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={[styles.totalRowLabel, { color: '#B45309', fontWeight: '800' }]}>BALANCE CASH DUE</Text>
                    <Text style={[styles.totalRowVal, { color: '#B45309', fontWeight: '800', fontSize: 14 }]}>₹{calculations.balanceDue.toFixed(2)}</Text>
                  </View>
                </>
              )}

              <View style={styles.grandDivider} />

              <View style={styles.grandRow}>
                <Text style={styles.grandLabel}>{calculations.advancePaid > 0 ? 'BALANCE PAYABLE' : 'NET PAYABLE'}</Text>
                <Text style={styles.grandValue}>₹{(calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
              </View>
            </View>

            {/* 5. Payment Mode Switcher */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeaderRow}>
                <CreditCard size={13} color="#DE8626" />
                <Text style={styles.sectionLabel}>PAYMENT MODE</Text>
              </View>

              <View style={styles.paymentModesGrid}>
                {[
                  { key: 'CASH', label: 'Cash', icon: IndianRupee },
                  { key: 'UPI', label: 'UPI / QR', icon: Smartphone },
                  { key: 'CARD', label: 'Card / POS', icon: CreditCard },
                  { key: 'SPLIT', label: 'Split', icon: Split },
                  { key: 'DUE', label: 'Due', icon: Clock },
                  { key: 'ONLINE', label: 'Online', icon: Globe },
                ].map((mode) => {
                  const isSelected = paymentMode === mode.key;
                  const IconComponent = mode.icon;
                  return (
                    <TouchableOpacity
                      key={`mode-${mode.key}`}
                      style={[styles.modeCard, isSelected && styles.modeCardSelected]}
                      onPress={() => {
                        setPaymentMode(mode.key);
                        if (mode.key === 'SPLIT') {
                          setSplitCash(String(Math.floor(targetPayable / 2)));
                          setSplitDigital(String(Math.ceil(targetPayable / 2)));
                        }
                      }}
                      activeOpacity={0.8}
                    >
                      <IconComponent size={16} color={isSelected ? '#FFFFFF' : '#8C7A6B'} />
                      <Text style={[styles.modeCardText, isSelected && styles.modeCardTextSelected]}>
                        {mode.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 5b. Split Payment Inputs (Cash + Digital) */}
            {paymentMode === 'SPLIT' && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <Split size={13} color="#DE8626" />
                  <Text style={styles.sectionLabel}>SPLIT PAYMENT BREAKDOWN</Text>
                </View>
                <View style={styles.cashCalculatorBox}>
                  <View style={styles.tenderedInputRow}>
                    <Text style={styles.tenderedLabel}>Cash Portion:</Text>
                    <View style={styles.tenderedInputWrap}>
                      <Text style={styles.currencyPrefix}>₹</Text>
                      <TextInput
                        style={styles.tenderedInput}
                        placeholder="0"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="numeric"
                        value={splitCash}
                        onChangeText={(txt) => {
                          setSplitCash(txt);
                          const c = parseFloat(txt) || 0;
                          const rem = Math.max(0, targetPayable - c);
                          setSplitDigital(rem > 0 ? rem.toFixed(2).replace(/\.00$/, '') : '0');
                        }}
                      />
                    </View>
                  </View>
                  <View style={[styles.tenderedInputRow, { marginTop: 8 }]}>
                    <Text style={styles.tenderedLabel}>{splitDigitalMode} Portion:</Text>
                    <View style={styles.tenderedInputWrap}>
                      <Text style={styles.currencyPrefix}>₹</Text>
                      <TextInput
                        style={styles.tenderedInput}
                        placeholder="0"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="numeric"
                        value={splitDigital}
                        onChangeText={setSplitDigital}
                      />
                    </View>
                  </View>
                  <View style={[styles.quickPillsRow, { marginTop: 8 }]}>
                    {(['UPI', 'CARD'] as const).map((dm) => (
                      <TouchableOpacity
                        key={`split-dm-${dm}`}
                        style={[
                          styles.quickPill,
                          splitDigitalMode === dm && { backgroundColor: '#DE8626', borderColor: '#DE8626' },
                        ]}
                        onPress={() => setSplitDigitalMode(dm)}
                      >
                        <Text
                          style={[
                            styles.quickPillText,
                            splitDigitalMode === dm && { color: '#FFFFFF' },
                          ]}
                        >
                          Digital: {dm}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.changeReturnRow}>
                    <Text style={styles.changeReturnLabel}>Split Sum:</Text>
                    <Text
                      style={[
                        styles.changeReturnValue,
                        { color: isSplitBalanced ? '#17845A' : '#DC2626' },
                      ]}
                    >
                      ₹{splitTotal.toFixed(2)} / ₹{targetPayable.toFixed(2)}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* 5c. Live Dynamic UPI QR (Dine-In / Counter only) */}
            {canShowUpiQr && (
              <View style={styles.sectionContainer}>
                <TouchableOpacity
                  style={styles.autoPrintToggleRow}
                  onPress={() => setShowUpiQr((v) => !v)}
                  activeOpacity={0.8}
                >
                  <QrCode size={15} color="#DE8626" />
                  <Text style={styles.autoPrintText}>
                    {showUpiQr ? 'Hide' : 'Show'} Dynamic UPI QR (₹{upiPayable.toFixed(2)})
                  </Text>
                </TouchableOpacity>
                {showUpiQr && Boolean(upiQrUri) && (
                  <View style={styles.qrPreviewBox}>
                    <Image source={{ uri: upiQrUri }} style={styles.qrPreviewImage} resizeMode="contain" />
                    <Text style={styles.qrPreviewCaption}>Scan to pay ₹{upiPayable.toFixed(2)} • {resolvedUpiId}</Text>
                  </View>
                )}
              </View>
            )}

            {/* 5d. Optional B2B Corporate GSTIN */}
            <View style={styles.sectionContainer}>
              <TouchableOpacity
                style={styles.autoPrintToggleRow}
                onPress={() => setShowB2bFields((v) => !v)}
                activeOpacity={0.8}
              >
                <Building2 size={15} color="#DE8626" />
                <Text style={styles.autoPrintText}>
                  {showB2bFields ? 'Hide' : 'Add'} B2B Customer GSTIN (Optional)
                </Text>
              </TouchableOpacity>
              {showB2bFields && (
                <TextInput
                  style={[styles.remarksInput, { marginTop: 8 }]}
                  placeholder="15-character Customer GSTIN (e.g. 23AABCU9603R1ZM)"
                  placeholderTextColor="#9CA3AF"
                  autoCapitalize="characters"
                  maxLength={15}
                  value={customerGstin}
                  onChangeText={(txt) => setCustomerGstin(txt.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
                />
              )}
            </View>

            {/* 6. Cash Calculator (Visible only when CASH is selected) */}
            {paymentMode === 'CASH' && (
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <Calculator size={13} color="#DE8626" />
                  <Text style={styles.sectionLabel}>CASH TENDERED & CHANGE</Text>
                </View>

                <View style={styles.cashCalculatorBox}>
                  <View style={styles.tenderedInputRow}>
                    <Text style={styles.tenderedLabel}>Tendered Cash:</Text>
                    <View style={styles.tenderedInputWrap}>
                      <Text style={styles.currencyPrefix}>₹</Text>
                      <TextInput
                        style={styles.tenderedInput}
                        placeholder={(calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal).toFixed(0)}
                        placeholderTextColor="#9CA3AF"
                        keyboardType="numeric"
                        value={tenderedText}
                        onChangeText={setTenderedText}
                        onFocus={() => {
                          setTimeout(() => {
                            scrollViewRef.current?.scrollToEnd({ animated: true });
                          }, 150);
                        }}
                      />
                    </View>
                  </View>

                  {/* Quick Shortcut Pills */}
                  <View style={styles.quickPillsRow}>
                    <TouchableOpacity
                      style={styles.quickPill}
                      onPress={() => handleQuickTender(calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal)}
                    >
                      <Text style={styles.quickPillText}>Exact ₹{(calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal).toFixed(0)}</Text>
                    </TouchableOpacity>
                    {[100, 500, 2000].map((amt) => {
                      const targetAmt = calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal;
                      const roundedTarget = Math.ceil(targetAmt / amt) * amt;
                      if (roundedTarget <= targetAmt && amt < targetAmt) return null;
                      return (
                        <TouchableOpacity
                          key={`pill-${amt}`}
                          style={styles.quickPill}
                          onPress={() => handleQuickTender(roundedTarget || amt)}
                        >
                          <Text style={styles.quickPillText}>₹{roundedTarget || amt}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Change to return banner */}
                  <View style={styles.changeReturnRow}>
                    <Text style={styles.changeReturnLabel}>Change to Return:</Text>
                    <Text style={[styles.changeReturnValue, calculations.changeToReturn > 0 && { color: '#17845A' }]}>
                      ₹{calculations.changeToReturn.toFixed(2)}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* 7. Settlement Remarks */}
            <View style={styles.sectionContainer}>
              <Text style={styles.sectionLabel}>REMARKS / NOTES</Text>
              <TextInput
                style={styles.remarksInput}
                placeholder="Optional settlement remarks..."
                placeholderTextColor="#9CA3AF"
                value={remarks}
                onChangeText={setRemarks}
                onFocus={() => {
                  setTimeout(() => {
                    scrollViewRef.current?.scrollToEnd({ animated: true });
                  }, 150);
                }}
              />
            </View>

            {/* 8. Auto Print Toggle */}
            <TouchableOpacity
              style={styles.autoPrintToggleRow}
              onPress={() => setAutoPrint(!autoPrint)}
              activeOpacity={0.8}
            >
              <View style={[styles.checkboxBox, autoPrint && styles.checkboxBoxActive]}>
                {autoPrint && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
              </View>
              <Printer size={15} color="#DE8626" />
              <Text style={styles.autoPrintText}>Print Tax Invoice Receipt on Settle</Text>
            </TouchableOpacity>
          </ScrollView>

          {/* 9. Bottom Action Button */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={settling}
              activeOpacity={0.8}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.confirmBtn, settling && styles.confirmBtnDisabled]}
              onPress={handleConfirmSettlement}
              disabled={settling}
              activeOpacity={0.85}
            >
              {settling ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Check size={16} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={styles.confirmBtnText} numberOfLines={1}>
                    Confirm & Settle ₹{(calculations.advancePaid > 0 ? calculations.balanceDue : calculations.netTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3EFEA',
    backgroundColor: '#FFFFFF',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  headerIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFF0DE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontFamily: Typography.fontFamily.semiBold,
    fontWeight: '700',
    color: '#2D2319',
  },
  headerSubtitle: {
    fontSize: 12,
    fontFamily: Typography.fontFamily.regular,
    color: '#8C7A6B',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F7F5F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollBody: {
    maxHeight: Math.min(SCREEN_HEIGHT * 0.65, 520),
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
  },
  sectionContainer: {
    marginBottom: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: Typography.fontFamily.semiBold,
    fontWeight: '700',
    color: '#8C7A6B',
    letterSpacing: 0.5,
  },
  itemsCard: {
    backgroundColor: '#FAF7F2',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  itemQty: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DE8626',
    width: 24,
  },
  itemName: {
    flex: 1,
    fontSize: 13,
    color: '#2D2319',
  },
  itemTotal: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2D2319',
  },
  discountInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF7F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    paddingHorizontal: 12,
    height: 44,
  },
  currencyPrefix: {
    fontSize: 15,
    fontWeight: '700',
    color: '#DE8626',
    marginRight: 6,
  },
  discountInput: {
    flex: 1,
    fontSize: 14,
    color: '#2D2319',
  },
  clearBtn: {
    padding: 4,
  },
  totalsCard: {
    backgroundColor: '#FFF8F0',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE4C8',
    marginBottom: 16,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
  },
  totalRowLabel: {
    fontSize: 12,
    color: '#8C7A6B',
  },
  totalRowVal: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2D2319',
  },
  grandDivider: {
    height: 1,
    backgroundColor: '#F5D7B5',
    marginVertical: 8,
  },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  grandLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2D2319',
  },
  grandValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#DE8626',
  },
  paymentModesGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  modeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  modeCardSelected: {
    backgroundColor: '#DE8626',
    borderColor: '#DE8626',
  },
  modeCardText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8C7A6B',
  },
  modeCardTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cashCalculatorBox: {
    backgroundColor: '#FAF7F2',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EFEAE2',
  },
  tenderedInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  tenderedLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2D2319',
  },
  tenderedInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 8,
    height: 36,
    width: 120,
  },
  tenderedInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#2D2319',
  },
  quickPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  quickPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  quickPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
  },
  changeReturnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  changeReturnLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2D2319',
  },
  changeReturnValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#2D2319',
  },
  remarksInput: {
    backgroundColor: '#FAF7F2',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    paddingHorizontal: 12,
    height: 40,
    fontSize: 13,
    color: '#2D2319',
    marginTop: 4,
  },
  autoPrintToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 12,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxBoxActive: {
    backgroundColor: '#DE8626',
    borderColor: '#DE8626',
  },
  autoPrintText: {
    fontSize: 13,
    color: '#2D2319',
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#F3EFEA',
    backgroundColor: '#FFFFFF',
    flexShrink: 0,
  },
  cancelBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#F3EFEA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#8C7A6B',
  },
  confirmBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#17845A',
  },
  confirmBtnDisabled: {
    opacity: 0.7,
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  qrPreviewBox: {
    marginTop: 8,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F5D7B5',
    padding: 12,
  },
  qrPreviewImage: {
    width: 170,
    height: 170,
  },
  qrPreviewCaption: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: '600',
    color: '#6B5B4E',
  },
});
