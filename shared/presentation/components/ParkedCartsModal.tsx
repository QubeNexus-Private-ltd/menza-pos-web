import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { X, PauseCircle, Play, Trash2, ShoppingBag } from 'lucide-react-native';

export interface ParkedCartItem {
  itemId: number;
  itemName: string;
  price: number;
  quantity: number;
  imageUrl?: string;
  stationName?: string;
  stationCode?: string;
  cookingInstruction?: string;
}

export interface ParkedCart {
  id: string;
  parkedAt: Date;
  orderType: number;
  tableId?: number | null;
  tableNumber?: string | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryNotes?: string;
  customerLatitude?: number | null;
  customerLongitude?: number | null;
  discountText: string;
  items: ParkedCartItem[];
}

export interface ParkedCartsModalProps {
  visible: boolean;
  parkedCarts: ParkedCart[];
  onClose: () => void;
  onResume: (cart: ParkedCart) => void;
  onDiscard: (id: string) => void;
}

export const ParkedCartsModal: React.FC<ParkedCartsModalProps> = ({
  visible,
  parkedCarts,
  onClose,
  onResume,
  onDiscard,
}) => {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <PauseCircle size={18} color="#DE8626" />
              <Text style={styles.title}>Held Orders ({parkedCarts.length})</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={18} color="#4B5563" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {parkedCarts.length === 0 ? (
              <View style={styles.emptyBox}>
                <ShoppingBag size={30} color="#D1C7BC" />
                <Text style={styles.emptyText}>No held carts right now.</Text>
              </View>
            ) : (
              parkedCarts.map((pc) => {
                const count = pc.items.reduce((s, it) => s + it.quantity, 0);
                const subtotal = pc.items.reduce((s, it) => s + it.price * it.quantity, 0);
                const discount = Math.min(Math.max(0, parseFloat(pc.discountText) || 0), subtotal);
                const channel = pc.tableNumber
                  ? `Table ${pc.tableNumber}`
                  : pc.orderType === 3
                  ? 'Delivery'
                  : pc.orderType === 2
                  ? 'Takeaway'
                  : 'Counter';
                return (
                  <View key={pc.id} style={styles.card}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={styles.cardTitle}>
                        {pc.customerName?.trim() || 'Walk-in Guest'} • {channel}
                      </Text>
                      <Text style={styles.cardAmount}>₹{(subtotal - discount).toFixed(2)}</Text>
                    </View>
                    <Text style={styles.cardMeta}>
                      {count} item{count !== 1 ? 's' : ''} • Held at {pc.parkedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      {pc.customerPhone ? ` • ${pc.customerPhone}` : ''}
                    </Text>
                    <Text style={styles.cardItems} numberOfLines={2}>
                      {pc.items.map((it) => `${it.quantity}x ${it.itemName}`).join(', ')}
                    </Text>
                    <View style={styles.actionsRow}>
                      <TouchableOpacity style={styles.resumeBtn} onPress={() => onResume(pc)}>
                        <Play size={13} color="#FFFFFF" />
                        <Text style={styles.resumeText}>Resume</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.discardBtn} onPress={() => onDiscard(pc.id)}>
                        <Trash2 size={14} color="#DC2626" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(17,24,39,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FBF9F6',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFE6DC',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  title: { fontSize: 16, fontWeight: '800', color: '#1F1A17' },
  closeBtn: { padding: 6, borderRadius: 20, backgroundColor: '#F3EFEA' },
  body: { padding: 16, gap: 10 },
  emptyBox: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyText: { fontSize: 13, color: '#8C7A6B', fontWeight: '600' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFE6DC',
    padding: 14,
  },
  cardTitle: { fontSize: 13, fontWeight: '700', color: '#1F1A17', flex: 1, marginRight: 8 },
  cardAmount: { fontSize: 14, fontWeight: '800', color: '#DE8626' },
  cardMeta: { fontSize: 11, color: '#6B5B4E', marginTop: 3 },
  cardItems: { fontSize: 11, color: '#4B5563', marginTop: 6 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  resumeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#17845A',
    borderRadius: 8,
    paddingVertical: 9,
  },
  resumeText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  discardBtn: {
    padding: 9,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
});
