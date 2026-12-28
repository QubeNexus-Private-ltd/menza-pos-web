import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { X, Plus, Minus, Check, Layers, MessageSquare } from 'lucide-react-native';
import { MenuItem } from '../../domain/models/Item';
import { CatalogRemoteDataSource } from '../../data/datasources/CatalogRemoteDataSource';

export interface ItemVariantOption {
  id: number;
  variantName: string;
  additionalPrice: number;
}

export interface ItemModifierOption {
  id: number;
  modifierName: string;
  extraPrice: number;
}

export interface ItemModifierGroupOption {
  id: number;
  groupName: string;
  isRequired?: boolean;
  modifiers: ItemModifierOption[];
}

export interface DishCustomizationResult {
  item: MenuItem;
  quantity: number;
  selectedVariant?: ItemVariantOption;
  selectedModifiers: ItemModifierOption[];
  cookingInstructions: string;
  unitPrice: number;
  displayName: string;
}

export interface DishCustomizationModalProps {
  visible: boolean;
  item: MenuItem | null;
  onClose: () => void;
  onConfirm: (result: DishCustomizationResult) => void;
}

const catalogDataSource = new CatalogRemoteDataSource();

export const DishCustomizationModal: React.FC<DishCustomizationModalProps> = ({
  visible,
  item,
  onClose,
  onConfirm,
}) => {
  const [loading, setLoading] = useState(false);
  const [variants, setVariants] = useState<ItemVariantOption[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ItemModifierGroupOption[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<ItemVariantOption | undefined>();
  const [selectedModifiers, setSelectedModifiers] = useState<ItemModifierOption[]>([]);
  const [cookingInstructions, setCookingInstructions] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (!visible || !item) return;
    setSelectedVariant(undefined);
    setSelectedModifiers([]);
    setCookingInstructions('');
    setQuantity(1);
    setLoading(true);

    Promise.allSettled([
      catalogDataSource.getItemVariants(item.id),
      catalogDataSource.getItemModifierGroups(item.id),
    ])
      .then(([vRes, gRes]) => {
        const rawVars = vRes.status === 'fulfilled' && Array.isArray(vRes.value) ? vRes.value : [];
        const mappedVars: ItemVariantOption[] = rawVars.map((v: any) => ({
          id: Number(v.id ?? v.Id ?? 0),
          variantName: String(v.variantName ?? v.VariantName ?? ''),
          additionalPrice: Number(v.additionalPrice ?? v.AdditionalPrice ?? 0),
        }));
        setVariants(mappedVars);
        if (mappedVars.length > 0) {
          setSelectedVariant(mappedVars[0]);
        }

        const rawGroups = gRes.status === 'fulfilled' && Array.isArray(gRes.value) ? gRes.value : [];
        const mappedGroups: ItemModifierGroupOption[] = rawGroups.map((g: any) => ({
          id: Number(g.id ?? g.Id ?? 0),
          groupName: String(g.groupName ?? g.GroupName ?? ''),
          isRequired: Boolean(g.isMinOneRequired ?? g.IsMinOneRequired ?? g.isRequired ?? false),
          modifiers: Array.isArray(g.modifiers ?? g.Modifiers)
            ? (g.modifiers ?? g.Modifiers).map((m: any) => ({
                id: Number(m.id ?? m.Id ?? 0),
                modifierName: String(m.modifierName ?? m.ModifierName ?? ''),
                extraPrice: Number(m.extraPrice ?? m.ExtraPrice ?? 0),
              }))
            : [],
        }));
        setModifierGroups(mappedGroups);
      })
      .finally(() => setLoading(false));
  }, [visible, item?.id]);

  const toggleModifier = (mod: ItemModifierOption) => {
    setSelectedModifiers((prev) =>
      prev.some((m) => m.id === mod.id)
        ? prev.filter((m) => m.id !== mod.id)
        : [...prev, mod]
    );
  };

  const unitPrice = useMemo(() => {
    if (!item) return 0;
    const base = Number(item.price || 0);
    const vAdd = selectedVariant ? Number(selectedVariant.additionalPrice || 0) : 0;
    const mAdd = selectedModifiers.reduce((sum, m) => sum + Number(m.extraPrice || 0), 0);
    return base + vAdd + mAdd;
  }, [item, selectedVariant, selectedModifiers]);

  const handleConfirm = () => {
    if (!item) return;
    const parts: string[] = [];
    if (selectedVariant?.variantName) parts.push(selectedVariant.variantName);
    if (selectedModifiers.length > 0) {
      parts.push(selectedModifiers.map((m) => m.modifierName).join(', '));
    }
    const displayName =
      parts.length > 0 ? `${item.itemName} (${parts.join(' • ')})` : item.itemName;

    onConfirm({
      item,
      quantity,
      selectedVariant,
      selectedModifiers,
      cookingInstructions: cookingInstructions.trim(),
      unitPrice,
      displayName,
    });
  };

  if (!item) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={2}>{item.itemName}</Text>
              <Text style={styles.basePrice}>Base Price: ₹{Number(item.price || 0).toFixed(2)}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={18} color="#4B5563" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 16 }}>
            {loading ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator size="small" color="#DE8626" />
                <Text style={styles.loaderText}>Loading variants & add-ons...</Text>
              </View>
            ) : (
              <>
                {variants.length > 0 && (
                  <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                      <Layers size={14} color="#DE8626" />
                      <Text style={styles.sectionLabel}>SIZE / VARIANT</Text>
                    </View>
                    {variants.map((v) => {
                      const active = selectedVariant?.id === v.id;
                      return (
                        <TouchableOpacity
                          key={`var-${v.id}`}
                          style={[styles.optionRow, active && styles.optionRowActive]}
                          onPress={() => setSelectedVariant(v)}
                        >
                          <Text style={[styles.optionName, active && styles.optionNameActive]}>
                            {v.variantName}
                          </Text>
                          <Text style={styles.optionPrice}>
                            {v.additionalPrice > 0 ? `+₹${v.additionalPrice.toFixed(2)}` : 'Included'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {modifierGroups.map((group) => (
                  <View key={`grp-${group.id}`} style={styles.section}>
                    <Text style={styles.sectionLabel}>{group.groupName.toUpperCase()}</Text>
                    {group.modifiers.map((mod) => {
                      const checked = selectedModifiers.some((m) => m.id === mod.id);
                      return (
                        <TouchableOpacity
                          key={`mod-${mod.id}`}
                          style={[styles.optionRow, checked && styles.optionRowActive]}
                          onPress={() => toggleModifier(mod)}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <View style={[styles.checkBox, checked && styles.checkBoxActive]}>
                              {checked && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                            </View>
                            <Text style={[styles.optionName, checked && styles.optionNameActive]}>
                              {mod.modifierName}
                            </Text>
                          </View>
                          <Text style={styles.optionPrice}>
                            {mod.extraPrice > 0 ? `+₹${mod.extraPrice.toFixed(2)}` : 'Free'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <MessageSquare size={14} color="#DE8626" />
                    <Text style={styles.sectionLabel}>COOKING INSTRUCTION / NOTE</Text>
                  </View>
                  <TextInput
                    style={styles.noteInput}
                    placeholder="e.g. Less spicy, no onion, extra crispy (Hindi or English)"
                    placeholderTextColor="#9CA3AF"
                    value={cookingInstructions}
                    onChangeText={setCookingInstructions}
                    maxLength={250}
                    multiline
                  />
                </View>
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.qtyBox}>
              <TouchableOpacity
                style={styles.qtyBtn}
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                <Minus size={16} color="#1F1A17" />
              </TouchableOpacity>
              <Text style={styles.qtyText}>{quantity}</Text>
              <TouchableOpacity
                style={styles.qtyBtn}
                onPress={() => setQuantity((q) => q + 1)}
              >
                <Plus size={16} color="#1F1A17" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.addBtn} onPress={handleConfirm}>
              <Text style={styles.addBtnText}>
                Add Item • ₹{(unitPrice * quantity).toFixed(2)}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(17,24,39,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EFE6DC',
  },
  title: { fontSize: 16, fontWeight: '800', color: '#1F1A17' },
  basePrice: { fontSize: 12, color: '#6B5B4E', marginTop: 2, fontWeight: '600' },
  closeBtn: { padding: 6, borderRadius: 20, backgroundColor: '#F3EFEA', marginLeft: 10 },
  scroll: { paddingHorizontal: 16, paddingTop: 12 },
  loaderBox: { alignItems: 'center', paddingVertical: 28, gap: 8 },
  loaderText: { fontSize: 12, color: '#6B5B4E' },
  section: { marginBottom: 14 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: '#DE8626', letterSpacing: 0.5, marginBottom: 6 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EFE6DC',
    backgroundColor: '#FAF7F2',
    marginBottom: 8,
  },
  optionRowActive: { borderColor: '#DE8626', backgroundColor: '#FFF7ED' },
  optionName: { fontSize: 13, fontWeight: '600', color: '#1F1A17' },
  optionNameActive: { color: '#C2410C', fontWeight: '700' },
  optionPrice: { fontSize: 12, fontWeight: '700', color: '#5A4E44' },
  checkBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#9CA3AF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxActive: { backgroundColor: '#DE8626', borderColor: '#DE8626' },
  noteInput: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD5',
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    color: '#1F1A17',
    minHeight: 56,
    textAlignVertical: 'top',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#EFE6DC',
  },
  qtyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3EFEA',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 8,
  },
  qtyBtn: { padding: 6 },
  qtyText: { fontSize: 15, fontWeight: '800', color: '#1F1A17', minWidth: 20, textAlign: 'center' },
  addBtn: {
    flex: 1,
    backgroundColor: '#DE8626',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  addBtnText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
});
