import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react-native';

export type FloatingToastType = 'success' | 'danger' | 'warning' | 'info';

export interface FloatingToastConfig {
  visible: boolean;
  type?: FloatingToastType;
  title: string;
  message?: string;
}

interface FloatingToastProps extends FloatingToastConfig {
  onDismiss: () => void;
}

const ACCENT_COLORS: Record<FloatingToastType, { border: string; bg: string; iconBg: string; title: string; msg: string; icon: string }> = {
  success: {
    border: '#10B981',
    bg: '#ECFDF5',
    iconBg: '#D1FAE5',
    title: '#065F46',
    msg: '#047857',
    icon: '#059669',
  },
  danger: {
    border: '#EF4444',
    bg: '#FEF2F2',
    iconBg: '#FEE2E2',
    title: '#991B1B',
    msg: '#B91C1C',
    icon: '#DC2626',
  },
  warning: {
    border: '#F59E0B',
    bg: '#FFFBEB',
    iconBg: '#FEF3C7',
    title: '#92400E',
    msg: '#B45309',
    icon: '#D97706',
  },
  info: {
    border: '#3B82F6',
    bg: '#EFF6FF',
    iconBg: '#DBEAFE',
    title: '#1E40AF',
    msg: '#1D4ED8',
    icon: '#2563EB',
  },
};

function ToastGlyph({ type, color }: { type: FloatingToastType; color: string }) {
  switch (type) {
    case 'danger':
      return <AlertCircle size={18} color={color} />;
    case 'warning':
      return <AlertTriangle size={18} color={color} />;
    case 'info':
      return <Info size={18} color={color} />;
    case 'success':
    default:
      return <CheckCircle2 size={18} color={color} />;
  }
}

/**
 * Non-blocking animated top toaster pill for mobile/tablet POS screens.
 */
export const FloatingToast: React.FC<FloatingToastProps> = ({
  visible,
  type = 'success',
  title,
  message,
  onDismiss,
}) => {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(-24)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      translateY.setValue(-24);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          friction: 8,
          tension: 90,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, title, message, type, translateY, opacity]);

  if (!visible) return null;

  const palette = ACCENT_COLORS[type] || ACCENT_COLORS.success;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top, 12) + 8,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
          },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: palette.iconBg }]}>
          <ToastGlyph type={type} color={palette.icon} />
        </View>
        <View style={styles.textCol}>
          <Text style={[styles.title, { color: palette.title }]} numberOfLines={1}>
            {title}
          </Text>
          {!!message && (
            <Text style={[styles.message, { color: palette.msg }]} numberOfLines={3}>
              {message}
            </Text>
          )}
        </View>
        <TouchableOpacity
          onPress={onDismiss}
          style={styles.closeBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.7}
        >
          <X size={15} color={palette.msg} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 20,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 10,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13,
    fontWeight: '800',
  },
  message: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  closeBtn: {
    padding: 4,
  },
});
