import React, { useCallback, useEffect, useState } from 'react';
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
import {
  X,
  RefreshCw,
  Printer,
  Database,
  Wifi,
  WifiOff,
  ReceiptIndianRupee,
} from 'lucide-react-native';
import {
  getShiftSummary,
  getShiftRegisterOrders,
  getPendingOfflineOrders,
  ShiftTotals,
  ShiftRegisterEntry,
} from '../../core/offline/posDatabase';
import { useNetworkStore } from '../../core/offline/useNetworkStore';
import { syncPendingOfflineOrders } from '../../core/offline/offlineSyncWorker';
import { usePrinterStore } from '../state/usePrinterStore';

export interface OfflineShiftRegisterModalProps {
  visible: boolean;
  restaurantId: number;
  onClose: () => void;
}

const EMPTY_TOTALS: ShiftTotals = {
  totalOrders: 0,
  totalSales: 0,
  cashSales: 0,
  upiSales: 0,
  cardSales: 0,
  unpaidTotal: 0,
};

export const OfflineShiftRegisterModal: React.FC<OfflineShiftRegisterModalProps> = ({
  visible,
  restaurantId,
  onClose,
}) => {
  const isOnline = useNetworkStore((s) => s.isOnline);
  const printReceipt = usePrinterStore((s) => s.printReceipt);
  const isPrinting = usePrinterStore((s) => s.isPrinting);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [totals, setTotals] = useState<ShiftTotals>(EMPTY_TOTALS);
  const [entries, setEntries] = useState<ShiftRegisterEntry[]>([]);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const loadData = useCallback(async () => {
    if (!restaurantId) return;
    setLoading(true);
    try {
      const [sum, list, pending] = await Promise.all([
        getShiftSummary(restaurantId),
        getShiftRegisterOrders(restaurantId),
        getPendingOfflineOrders(restaurantId),
      ]);
      setTotals(sum);
      setEntries(list);
      setPendingIds(new Set(pending.map((p) => p.offline_id)));
    } catch (err: any) {
      console.warn('OfflineShiftRegister load error:', err?.message);
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    if (visible) {
      loadData();
    }
  }, [visible, loadData]);

  const handleManualSync = async () => {
    if (!isOnline) {
      Alert.alert('Offline', 'Connect to the internet before syncing pending offline orders.');
      return;
    }
    setSyncing(true);
    try {
      const res = await syncPendingOfflineOrders(restaurantId);
      await loadData();
      Alert.alert(
        'Sync Complete',
        `Synced: ${res.synced || 0} • Failed: ${res.failed || 0} • Remaining: ${res.remaining || 0}`
      );
    } catch (err: any) {
      Alert.alert('Sync Error', err?.message || 'Could not sync offline orders.');
    } finally {
      setSyncing(false);
    }
  };

  const handleReprint = async (entry: ShiftRegisterEntry) => {
    try {
      const parsed = JSON.parse(entry.receipt_payload);
      await printReceipt({ ...parsed, isDuplicate: true });
    } catch (err: any) {
      Alert.alert('Reprint Failed', err?.message || 'Could not reprint offline receipt.');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Database size={18} color="#DE8626" />
            <Text style={styles.title}>Offline Shift Register (24h)</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <X size={20} color="#4B5563" />
          </TouchableOpacity>
        </View>

        <View style={styles.statusBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {isOnline ? <Wifi size={14} color="#17845A" /> : <WifiOff size={14} color="#DC2626" />}
            <Text style={{ fontSize: 12, fontWeight: '700', color: isOnline ? '#17845A' : '#DC2626' }}>
              {isOnline ? 'Online' : 'Offline Mode'} • {pendingIds.size} Pending Sync
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.syncBtn, (!isOnline || syncing) && { opacity: 0.55 }]}
            onPress={handleManualSync}
            disabled={!isOnline || syncing}
          >
            {syncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <RefreshCw size={13} color="#FFFFFF" />
                <Text style={styles.syncText}>Sync Now</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.totalsGrid}>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>ORDERS</Text>
            <Text style={styles.kpiValue}>{totals.totalOrders}</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>TOTAL</Text>
            <Text style={[styles.kpiValue, { color: '#DE8626' }]}>₹{totals.totalSales.toFixed(0)}</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>CASH</Text>
            <Text style={styles.kpiValue}>₹{totals.cashSales.toFixed(0)}</Text>
          </View>
          <View style={styles.kpiBox}>
            <Text style={styles.kpiLabel}>UPI / CARD</Text>
            <Text style={styles.kpiValue}>₹{(totals.upiSales + totals.cardSales).toFixed(0)}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.list}>
          {loading ? (
            <ActivityIndicator size="small" color="#DE8626" style={{ marginTop: 24 }} />
          ) : entries.length === 0 ? (
            <View style={styles.emptyBox}>
              <ReceiptIndianRupee size={28} color="#D1C7BC" />
              <Text style={styles.emptyText}>No offline bills recorded in the last 24 hours.</Text>
            </View>
          ) : (
            entries.map((entry) => {
              const isPending = pendingIds.has(entry.offline_id);
              return (
                <View key={`${entry.offline_id}-${entry.id || ''}`} style={styles.entryCard}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.entryTitle}>{entry.order_number}</Text>
                      <View style={[styles.badge, isPending ? styles.badgePending : styles.badgeSynced]}>
                        <Text style={[styles.badgeText, isPending ? { color: '#B45309' } : { color: '#15803D' }]}>
                          {isPending ? 'PENDING SYNC' : 'SYNCED'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.entryMeta}>
                      {entry.customer_name}
                      {entry.table_number ? ` • Table ${entry.table_number}` : ''} • {entry.payment_mode}
                    </Text>
                    <Text style={styles.entryTime}>
                      {new Date(entry.created_at_utc).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Text style={styles.entryAmt}>₹{Number(entry.total_amount || 0).toFixed(2)}</Text>
                    <TouchableOpacity
                      style={styles.reprintBtn}
                      onPress={() => handleReprint(entry)}
                      disabled={isPrinting}
                    >
                      <Printer size={13} color="#DE8626" />
                      <Text style={styles.reprintText}>Reprint</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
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
  title: { fontSize: 16, fontWeight: '800', color: '#1F1A17' },
  closeBtn: { padding: 6, borderRadius: 20, backgroundColor: '#F3EFEA' },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFE6DC',
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DE8626',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  syncText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  totalsGrid: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
  },
  kpiBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EFE6DC',
    padding: 10,
    alignItems: 'center',
  },
  kpiLabel: { fontSize: 9, fontWeight: '800', color: '#8C7A6B' },
  kpiValue: { fontSize: 14, fontWeight: '800', color: '#1F1A17', marginTop: 2 },
  list: { padding: 12, gap: 8 },
  emptyBox: { alignItems: 'center', paddingVertical: 40, gap: 8 },
  emptyText: { fontSize: 12, color: '#8C7A6B', fontWeight: '600', textAlign: 'center' },
  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFE6DC',
    padding: 12,
  },
  entryTitle: { fontSize: 13, fontWeight: '800', color: '#1F1A17' },
  entryMeta: { fontSize: 11, color: '#5A4E44', marginTop: 2 },
  entryTime: { fontSize: 10, color: '#9CA3AF', marginTop: 2 },
  entryAmt: { fontSize: 14, fontWeight: '800', color: '#1F1A17' },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  badgePending: { backgroundColor: '#FEF3C7' },
  badgeSynced: { backgroundColor: '#DCFCE7' },
  badgeText: { fontSize: 9, fontWeight: '800' },
  reprintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F5D7B5',
    backgroundColor: '#FFF7ED',
  },
  reprintText: { fontSize: 11, fontWeight: '700', color: '#DE8626' },
});
