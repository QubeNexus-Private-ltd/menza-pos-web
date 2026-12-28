import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { ShieldCheck, X } from 'lucide-react-native';
import { OrderMaster } from '../../domain/models/Order';
import { isDeliveryOrder, isSelfPickupOrder } from '../../domain/utils/deliveryHelpers';

export interface HandoverOtpModalProps {
  visible: boolean;
  order: OrderMaster | null;
  targetStatus: string;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (otp: string) => void | Promise<void>;
}

export const HandoverOtpModal: React.FC<HandoverOtpModalProps> = ({
  visible,
  order,
  targetStatus,
  isSubmitting = false,
  errorMessage,
  onClose,
  onConfirm,
}) => {
  const [otp, setOtp] = useState('');

  useEffect(() => {
    if (visible) {
      setOtp('');
    }
  }, [visible, order?.id]);

  if (!order) return null;

  const isDelivery = isDeliveryOrder(order);
  const isPickup = !isDelivery && isSelfPickupOrder(order);
  const channelLabel = isDelivery
    ? 'Delivery Handover'
    : isPickup
    ? 'Self-Pickup Handover'
    : 'Order Handover';

  const handleSubmit = () => {
    const clean = otp.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) return;
    onConfirm(clean);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={20} color="#DE8626" />
              <Text style={styles.title}>Verify Handover OTP</Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={isSubmitting}>
              <X size={20} color="#6B7280" />
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>
            {channelLabel} • Order #{order.orderNumber || order.id}
            {order.customerName ? ` • ${order.customerName}` : ''}
          </Text>
          <Text style={styles.helper}>
            Enter the 4-digit OTP shared by the customer before marking this order as {targetStatus}.
          </Text>

          <TextInput
            style={styles.input}
            value={otp}
            onChangeText={(txt) => setOtp(txt.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            maxLength={4}
            placeholder="0000"
            placeholderTextColor="#9CA3AF"
            autoFocus
            editable={!isSubmitting}
          />

          {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} disabled={isSubmitting}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.confirmBtn, (isSubmitting || otp.length !== 4) && styles.disabledBtn]}
              onPress={handleSubmit}
              disabled={isSubmitting || otp.length !== 4}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmText}>Verify & Mark {targetStatus}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '800', color: '#1F1A17' },
  subtitle: { fontSize: 12, fontWeight: '700', color: '#DE8626', marginTop: 8 },
  helper: { fontSize: 12, color: '#5A4E44', marginTop: 6, lineHeight: 18 },
  input: {
    marginTop: 14,
    backgroundColor: '#FAF7F2',
    borderWidth: 1.5,
    borderColor: '#DE8626',
    borderRadius: 12,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 14,
    textAlign: 'center',
    paddingVertical: 12,
    color: '#1F1A17',
  },
  error: { marginTop: 8, fontSize: 12, color: '#DC2626', fontWeight: '600', textAlign: 'center' },
  footer: { flexDirection: 'row', gap: 10, marginTop: 16 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F3EFEA',
    alignItems: 'center',
  },
  cancelText: { fontSize: 13, fontWeight: '700', color: '#5A4E44' },
  confirmBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#17845A',
    alignItems: 'center',
  },
  disabledBtn: { opacity: 0.55 },
  confirmText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
});
