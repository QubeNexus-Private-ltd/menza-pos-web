'use client';

import React, { useState, useMemo } from 'react';
import {
  X,
  Utensils,
  Search,
  Users,
  Clock,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Flame,
  ReceiptIndianRupee as Receipt,
  Plus,
} from 'lucide-react';
import { TableMaster } from '@shared/domain/models/Table';

interface TablePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  tables: TableMaster[];
  currentSelectedTableId?: number | null;
  onSelectTable: (table: TableMaster) => void;
  onOpenFloorView?: () => void;
}

export function TablePickerModal({
  isOpen,
  onClose,
  tables,
  currentSelectedTableId,
  onSelectTable,
  onOpenFloorView,
}: TablePickerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'OCCUPIED' | 'AVAILABLE'>('ALL');
  const [selectedSection, setSelectedSection] = useState<string>('ALL');

  // Helper to determine if table is occupied
  const isTableOccupied = (t: TableMaster): boolean => {
    const st = String(t.status || '').trim().toUpperCase();
    return st === 'OCCUPIED' || st === 'BILLED' || Boolean(t.activeOrderId);
  };

  // Distinct Sections
  const sections = useMemo(() => {
    const sSet = new Set<string>();
    tables.forEach((t) => {
      if (t.sectionName && t.sectionName.trim()) {
        sSet.add(t.sectionName.trim());
      }
    });
    return Array.from(sSet);
  }, [tables]);

  // Counts
  const { occupiedCount, availableCount } = useMemo(() => {
    let occ = 0;
    let avail = 0;
    tables.forEach((t) => {
      if (isTableOccupied(t)) occ++;
      else avail++;
    });
    return { occupiedCount: occ, availableCount: avail };
  }, [tables]);

  // Filtered tables
  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      // 1. Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const numMatch = String(t.tableNumber || '').toLowerCase().includes(q);
        const nameMatch = String(t.tableName || '').toLowerCase().includes(q);
        const secMatch = String(t.sectionName || '').toLowerCase().includes(q);
        if (!numMatch && !nameMatch && !secMatch) return false;
      }

      // 2. Status filter
      const occupied = isTableOccupied(t);
      if (filterMode === 'OCCUPIED' && !occupied) return false;
      if (filterMode === 'AVAILABLE' && occupied) return false;

      // 3. Section filter
      if (selectedSection !== 'ALL') {
        if ((t.sectionName || '').trim() !== selectedSection) return false;
      }

      return true;
    });
  }, [tables, searchQuery, filterMode, selectedSection]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 glass-panel p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-4xl rounded-3xl border border-[#E8E2D9] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-white shadow-xs">
                <Utensils className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                  <span>Dine-In Table Selector</span>
                  <span className="text-[11px] font-bold text-[#B45309] bg-[#FFEBD6] px-2 py-0.5 rounded-lg border border-[#E87916]/25">
                    Add Dishes / Seat Guests
                  </span>
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Select an active table to stage add-on dishes (KOT), or choose an available table for a fresh order.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {onOpenFloorView && (
                <button
                  type="button"
                  onClick={onOpenFloorView}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] text-xs font-bold text-[#64748B] hover:text-[#E87916] hover:border-[#E87916] transition-colors"
                  title="View full floor layout"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Floor View</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-2 text-[#64748B] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#E87916]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search table number or section..."
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] pl-9 pr-8 py-2 text-xs font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172033]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Status Filter Chips */}
            <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto pb-1 sm:pb-0">
              <button
                type="button"
                onClick={() => setFilterMode('ALL')}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  filterMode === 'ALL'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] hover:border-[#E87916]'
                }`}
              >
                All ({tables.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('OCCUPIED')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  filterMode === 'OCCUPIED'
                    ? 'bg-[#E87916] text-white shadow-xs'
                    : 'border border-[#E87916]/30 bg-[#FFEBD6] text-[#B45309] dark:text-amber-400 hover:border-[#E87916]'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>Running Orders ({occupiedCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('AVAILABLE')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  filterMode === 'AVAILABLE'
                    ? 'bg-[#087A50] text-white shadow-xs'
                    : 'border border-[#CBEAD4] bg-[#EDF9F0] text-[#087A50] dark:text-emerald-400 hover:border-[#087A50]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Available ({availableCount})</span>
              </button>
            </div>
          </div>

          {/* Section filter chips if multiple */}
          {sections.length > 1 && (
            <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto text-[11px] font-semibold text-[#64748B]">
              <span className="shrink-0 text-[10px] uppercase font-bold text-[#64748B]">Section:</span>
              <button
                type="button"
                onClick={() => setSelectedSection('ALL')}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  selectedSection === 'ALL'
                    ? 'bg-black/10 dark:bg-white/10 text-[#172033] dark:text-white font-bold'
                    : 'hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                All Sections
              </button>
              {sections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSelectedSection(sec)}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    selectedSection === sec
                      ? 'bg-black/10 dark:bg-white/10 text-[#172033] dark:text-white font-bold'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tables Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {filteredTables.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#64748B] space-y-2">
              <Utensils className="h-10 w-10 mx-auto opacity-30 text-[#E87916]" />
              <p className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC]">No tables found</p>
              <p className="text-[11px] opacity-75">
                {searchQuery
                  ? `No table matching "${searchQuery}" in this filter.`
                  : 'No tables configured for this restaurant.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
              {filteredTables.map((t) => {
                const occupied = isTableOccupied(t);
                const isSelected = currentSelectedTableId === t.id;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTable(t)}
                    className={`group relative text-left rounded-2xl p-3.5 sm:p-4 border transition-all duration-150 flex flex-col justify-between pos-tap ${
                      isSelected
                        ? 'ring-2 ring-[#E87916] border-[#E87916] bg-[#FFEBD6]/45 shadow-card-hover'
                        : occupied
                        ? 'border-[#E87916]/40 bg-[#FFEBD6]/30 dark:bg-[#E87916]/10 hover:border-[#E87916] hover:shadow-card-hover'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-card hover:border-[#087A50] hover:bg-[#EDF9F0]/50 hover:shadow-card-hover'
                    }`}
                  >
                    {/* Top Row: Table Number & Status Pill */}
                    <div className="flex items-start justify-between gap-1 mb-2">
                      <div>
                        <span className="text-xs font-bold text-[#64748B] uppercase block">
                          {t.sectionName || 'Table'}
                        </span>
                        <h4 className="text-base sm:text-lg font-black text-[#172033] dark:text-[#F8FAFC] group-hover:text-[#E87916] transition-colors">
                          T-{t.tableNumber}
                        </h4>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        {occupied ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FFEBD6] border border-[#E87916]/30 px-1.5 py-0.5 text-[10px] font-black text-[#B45309] dark:text-amber-300">
                            <Flame className="h-3 w-3 text-[#E87916] animate-pulse" />
                            <span>Active KOT</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#EDF9F0] border border-[#CBEAD4] px-1.5 py-0.5 text-[10px] font-bold text-[#087A50] dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3 text-[#087A50]" />
                            <span>Available</span>
                          </span>
                        )}

                        {isSelected && (
                          <span className="text-[9px] font-extrabold uppercase bg-[#E87916] text-white px-1.5 py-0.2 rounded-md">
                            Selected
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle Info: Capacity & Active Order Info */}
                    <div className="space-y-1 my-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.seatingCapacity || t.capacity || 4} Guests</span>
                      </div>

                      {occupied && (
                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#E87916]/20 font-bold text-[#E87916] tabular-nums">
                          <span className="truncate">
                            {t.activeOrderId ? `Order #${t.activeOrderId}` : 'Running Tab'}
                          </span>
                          {t.activeOrderAmount !== undefined && t.activeOrderAmount > 0 && (
                            <span className="font-black">₹{t.activeOrderAmount}</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Trigger */}
                    <div className="mt-3 pt-2 border-t border-[#E8E5DF] dark:border-[#26323E] flex items-center justify-between text-xs font-bold">
                      {occupied ? (
                        <span className="text-[#E87916] group-hover:underline flex items-center gap-1 text-[11px]">
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Dishes (Round KOT)</span>
                        </span>
                      ) : (
                        <span className="text-[#087A50] dark:text-emerald-400 group-hover:underline flex items-center gap-1 text-[11px]">
                          <Utensils className="h-3.5 w-3.5" />
                          <span>Seat & Order</span>
                        </span>
                      )}
                      <ArrowRight className="h-3.5 w-3.5 text-[#64748B] group-hover:text-[#E87916] group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 sm:p-4 border-t border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-[#64748B] dark:text-[#94A3B8]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#E87916]" />
            <span>Orange = Occupied / Running KOT Order</span>
            <span className="inline-block h-2 w-2 rounded-full bg-[#16A34A] ml-2" />
            <span>Green = Available for New Seating</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-4 py-2 font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
