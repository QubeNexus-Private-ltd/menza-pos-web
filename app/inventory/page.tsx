'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Sparkles,
  Upload,
  Camera,
  FileText,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Plus,
  RefreshCw,
  Search,
  ArrowUpRight,
  TrendingUp,
  Package,
  Calendar,
  IndianRupee,
  ShieldCheck,
  Trash2,
  Edit2,
  Clock,
  Boxes,
  ChefHat,
  Activity,
  Flame,
  UtensilsCrossed,
  Sliders,
  Check,
  X,
  Layers,
  ArrowDownRight,
  TrendingDown,
  ReceiptIndianRupee as Receipt,
  Scale,
  Percent,
  Eye,
  Filter,
  Info,
  Download,
  ArrowUpDown,
  SlidersHorizontal,
  PackageCheck,
  Copy,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Crown,
  Lock,
  Loader2,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { InventoryTableSkeleton, DirectoryGridSkeleton } from '@/components/common/Skeleton';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { useSubscriptionStore } from '@/stores/useSubscriptionStore';
import {
  WebInventoryService,
  ScannedInvoiceResult,
  ScannedInvoiceItem,
  RawIngredient,
  WasteLogItem,
  MenuItemRecipe,
  RecipeIngredientItem,
  StockMovementItem,
  StockLedgerStats,
  StockForecastResponse,
  DishMarginAlert,
} from '@/services/inventoryService';

type TabType = 'scanner' | 'ingredients' | 'recipes' | 'intelligence' | 'movements' | 'waste' | 'history';

interface SampleInvoicePreset {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  badgeColor: string;
  url: string;
  filename: string;
}

const SAMPLE_INVOICES: SampleInvoicePreset[] = [
  {
    id: 'mandi',
    title: 'सब्जी मंडी कच्चा पर्चा',
    subtitle: 'Handwritten Hindi Mandi Slip (Tomato, Onion, Chilli, Garlic)',
    type: 'Handwritten Mandi',
    badgeColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    url: '/dummy-invoices/handwritten_mandi_parcha.jpg',
    filename: 'handwritten_mandi_parcha.jpg',
  },
  {
    id: 'dairy',
    title: 'श्री गणेश डेयरी पर्ची',
    subtitle: 'Handwritten Dairy Slip (Paneer, Butter, Cream, Dahi)',
    type: 'Handwritten Dairy',
    badgeColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    url: '/dummy-invoices/handwritten_dairy_slip.jpg',
    filename: 'handwritten_dairy_slip.jpg',
  },
  {
    id: 'poultry',
    title: 'Al-Noor Poultry & Meat',
    subtitle: 'Printed Bill (Boneless Chicken, Curry Cut, Egg Crates)',
    type: 'Poultry / Meat',
    badgeColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    url: '/dummy-invoices/poultry_meat_invoice.jpg',
    filename: 'poultry_meat_invoice.jpg',
  },
  {
    id: 'bilingual',
    title: 'Amul Wholesale Dairy Tax Bill',
    subtitle: 'Bilingual Printed Tax Invoice with itemized GST',
    type: 'Bilingual Invoice',
    badgeColor: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    url: '/dummy-invoices/dairy_bilingual_invoice.jpg',
    filename: 'dairy_bilingual_invoice.jpg',
  },
];

const RECIPE_BOM_UNITS = ['Kg', 'g', 'L', 'ml', 'Pcs', 'Box'];

const normalizeUnitName = (u?: string): string => {
  if (!u) return 'Kg';
  const clean = u.trim();
  const lower = clean.toLowerCase();
  if (lower === 'kg' || lower === 'kgs' || lower === 'kilogram' || lower === 'kilograms') return 'Kg';
  if (lower === 'g' || lower === 'gm' || lower === 'gms' || lower === 'gram' || lower === 'grams') return 'g';
  if (lower === 'l' || lower === 'ltr' || lower === 'ltrs' || lower === 'liter' || lower === 'litre' || lower === 'liters' || lower === 'litres') return 'L';
  if (lower === 'ml' || lower === 'milliliter' || lower === 'millilitre') return 'ml';
  if (lower === 'pcs' || lower === 'pc' || lower === 'piece' || lower === 'pieces') return 'Pcs';
  if (lower === 'box' || lower === 'boxes' || lower === 'crate') return 'Box';
  if (lower === 'bag' || lower === 'bags') return 'Bag';
  if (lower === 'can' || lower === 'cans') return 'Can';
  if (lower === 'tin' || lower === 'tins') return 'Tin';
  return clean;
};

const convertRecipeQtyToIngredientUnit = (
  qty: number,
  recipeUnit?: string,
  ingredientUnit?: string
): number => {
  const r = normalizeUnitName(recipeUnit).toLowerCase();
  const i = normalizeUnitName(ingredientUnit || recipeUnit).toLowerCase();
  if (!qty || r === i) return qty;
  if (r === 'g' && i === 'kg') return qty / 1000;
  if (r === 'kg' && i === 'g') return qty * 1000;
  if (r === 'ml' && i === 'l') return qty / 1000;
  if (r === 'l' && i === 'ml') return qty * 1000;
  if (r === 'pcs' && i === 'dozen') return qty / 12;
  if (r === 'dozen' && i === 'pcs') return qty * 12;
  return qty;
};

const computeRecipeLineCost = (
  qty: number,
  recipeUnit: string | undefined,
  ingredientUnit: string | undefined,
  costPerIngredientUnit: number,
  wastageBufferPercent: number
): number => {
  const convertedQty = convertRecipeQtyToIngredientUnit(qty, recipeUnit, ingredientUnit);
  const effectiveQty = convertedQty * (1 + Math.max(0, wastageBufferPercent) / 100);
  return Math.round(effectiveQty * costPerIngredientUnit * 100) / 100;
};

export default function InventoryPage() {
  const { user, activeRestaurant, restaurants } = useAuthStore();
  const restId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);
  const { hasLoaded: isSubLoaded, isFeatureAllowed, openRenewalModal, subscription } = useSubscriptionStore();
  const isSuperAdmin = Boolean(
    (user as any)?.isSuperAdmin ||
    user?.roles?.some((r: any) =>
      typeof r === 'string' && r.toLowerCase().includes('superadmin')
    )
  );
  const isInventoryAllowed = isFeatureAllowed('inventory');

  const [activeTab, setActiveTab] = useState<TabType>('scanner');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (
      tabParam === 'scanner' ||
      tabParam === 'ingredients' ||
      tabParam === 'recipes' ||
      tabParam === 'intelligence' ||
      tabParam === 'movements' ||
      tabParam === 'waste' ||
      tabParam === 'history'
    ) {
      setActiveTab(tabParam);
    } else if (tabParam === 'stock') {
      setActiveTab('ingredients');
    }
  }, []);
  const [loading, setLoading] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Scanner States
  const [scannedBill, setScannedBill] = useState<ScannedInvoiceResult | null>(null);
  const [editableItems, setEditableItems] = useState<ScannedInvoiceItem[]>([]);
  const [vendorName, setVendorName] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>('');
  const [confirmSuccess, setConfirmSuccess] = useState<string | null>(null);
  const [confirmMarginAlerts, setConfirmMarginAlerts] = useState<DishMarginAlert[]>([]);
  const [previewImageZoom, setPreviewImageZoom] = useState<boolean>(false);

  // Ingredients States
  const [ingredients, setIngredients] = useState<RawIngredient[]>([]);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [ingredientPage, setIngredientPage] = useState<number>(1);
  const [ingredientPageSize, setIngredientPageSize] = useState<number>(25);
  const [ingredientTotalCount, setIngredientTotalCount] = useState<number>(0);
  const [ingredientTotalPages, setIngredientTotalPages] = useState<number>(1);
  const [ingredientLowStockCount, setIngredientLowStockCount] = useState<number>(0);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newIngredientName, setNewIngredientName] = useState<string>('');
  const [newUnit, setNewUnit] = useState<string>('Kg');
  const [newStock, setNewStock] = useState<string>('0');
  const [newMinLevel, setNewMinLevel] = useState<string>('5');
  const [newCost, setNewCost] = useState<string>('0');

  // Recipes / BOM States
  const [recipes, setRecipes] = useState<MenuItemRecipe[]>([]);
  const [recipeSearchTerm, setRecipeSearchTerm] = useState<string>('');
  const [recipeStatusFilter, setRecipeStatusFilter] = useState<'all' | 'configured' | 'unconfigured' | 'lowMargin'>('all');
  const [recipePage, setRecipePage] = useState<number>(1);
  const [recipePageSize, setRecipePageSize] = useState<number>(12);
  const [recipeTotalCount, setRecipeTotalCount] = useState<number>(0);
  const [recipeTotalPages, setRecipeTotalPages] = useState<number>(1);
  const [recipeConfiguredCount, setRecipeConfiguredCount] = useState<number>(0);
  const [showRecipeModal, setShowRecipeModal] = useState<boolean>(false);
  const [selectedRecipeDish, setSelectedRecipeDish] = useState<MenuItemRecipe | null>(null);
  const [recipeDraftIngredients, setRecipeDraftIngredients] = useState<RecipeIngredientItem[]>([]);
  const [simulatingDishId, setSimulatingDishId] = useState<number | null>(null);
  const [recipeActionFeedback, setRecipeActionFeedback] = useState<string | null>(null);
  const [suggestingBom, setSuggestingBom] = useState<boolean>(false);
  const [bomSuggestionNote, setBomSuggestionNote] = useState<string | null>(null);

  // Phase 2 AI Intelligence States (Demand Forecast & Margin Watch)
  const [forecastData, setForecastData] = useState<StockForecastResponse | null>(null);
  const [forecastLookbackDays, setForecastLookbackDays] = useState<number>(14);
  const [forecastLoading, setForecastLoading] = useState<boolean>(false);
  const [lowMarginAlerts, setLowMarginAlerts] = useState<DishMarginAlert[]>([]);

  // Movements Ledger States
  const [movementLogs, setMovementLogs] = useState<StockMovementItem[]>([]);
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('All');
  const [movementIngredientFilter, setMovementIngredientFilter] = useState<number>(0);
  const [movementSearchTerm, setMovementSearchTerm] = useState<string>('');
  const [movementSortOrder, setMovementSortOrder] = useState<'desc' | 'asc'>('desc');
  const [movementLoading, setMovementLoading] = useState<boolean>(false);
  const [ledgerDensity, setLedgerDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [ledgerPage, setLedgerPage] = useState<number>(1);
  const [ledgerPageSize, setLedgerPageSize] = useState<number>(25);
  const [ledgerTotalCount, setLedgerTotalCount] = useState<number>(0);
  const [ledgerTotalPages, setLedgerTotalPages] = useState<number>(1);
  const [ledgerStats, setLedgerStats] = useState<StockLedgerStats>({
    totalPurchasedValue: 0,
    purchaseCount: 0,
    totalCookedValue: 0,
    cookedCount: 0,
    totalWasteValue: 0,
    wasteCount: 0,
    adjustmentCount: 0,
    totalCount: 0,
    netValueDelta: 0,
  });
  const [copiedRefId, setCopiedRefId] = useState<string | null>(null);
  const movementSearchInputRef = useRef<HTMLInputElement>(null);

  const handleCopyRef = (refId?: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!refId) return;
    navigator.clipboard.writeText(refId);
    setCopiedRefId(refId);
    setTimeout(() => {
      setCopiedRefId((prev) => (prev === refId ? null : prev));
    }, 1800);
  };

  // Spoilage / Waste States
  const [showWasteModal, setShowWasteModal] = useState<boolean>(false);
  const [wasteIngredientId, setWasteIngredientId] = useState<number>(0);
  const [wasteQty, setWasteQty] = useState<string>('');
  const [wasteReason, setWasteReason] = useState<string>('Spoilage');
  const [wasteNotes, setWasteNotes] = useState<string>('');
  const [wasteLogs, setWasteLogs] = useState<WasteLogItem[]>([]);
  const [wasteSearchTerm, setWasteSearchTerm] = useState<string>('');
  const [wastePage, setWastePage] = useState<number>(1);
  const [wastePageSize, setWastePageSize] = useState<number>(20);
  const [wasteTotalCount, setWasteTotalCount] = useState<number>(0);
  const [wasteTotalPages, setWasteTotalPages] = useState<number>(1);
  const [wasteTotalLoss, setWasteTotalLoss] = useState<number>(0);

  // Past Invoices
  const [historyInvoices, setHistoryInvoices] = useState<ScannedInvoiceResult[]>([]);
  const [historySearchTerm, setHistorySearchTerm] = useState<string>('');
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [historyPageSize, setHistoryPageSize] = useState<number>(15);
  const [historyTotalCount, setHistoryTotalCount] = useState<number>(0);
  const [historyTotalPages, setHistoryTotalPages] = useState<number>(1);
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<number | null>(null);
  const [viewReceiptModalUrl, setViewReceiptModalUrl] = useState<string | null>(null);

  const [ingredientsLoading, setIngredientsLoading] = useState<boolean>(false);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [wasteLoading, setWasteLoading] = useState<boolean>(false);
  const [recipesLoading, setRecipesLoading] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadMovements = useCallback(
    async (
      overrides?:
        | number
        | {
            page?: number;
            pageSize?: number;
            ingredientId?: number;
            movementType?: string;
            searchTerm?: string;
          }
    ) => {
      if (restId <= 0) return;
      try {
        setMovementLoading(true);
        const isNum = typeof overrides === 'number';
        const opts = isNum ? { ingredientId: overrides, page: 1 } : overrides || {};

        const page = opts.page !== undefined ? opts.page : ledgerPage;
        const pageSize = opts.pageSize !== undefined ? opts.pageSize : ledgerPageSize;
        const ingredientId = opts.ingredientId !== undefined ? opts.ingredientId : movementIngredientFilter;
        const movementType = opts.movementType !== undefined ? opts.movementType : movementTypeFilter;
        const searchTerm = opts.searchTerm !== undefined ? opts.searchTerm : movementSearchTerm;

        const result = await WebInventoryService.getPagedStockMovements(restId, {
          page: pageSize === 0 ? 1 : page,
          pageSize: pageSize === 0 ? 1000 : pageSize,
          ingredientId,
          movementType,
          searchTerm,
        });

        setMovementLogs(result.items || []);
        setLedgerTotalCount(result.totalCount || 0);
        setLedgerTotalPages(result.totalPages || 1);
        if (result.stats) {
          setLedgerStats(result.stats);
        }
      } catch (err) {
        console.error('Failed to load stock movements:', err);
      } finally {
        setMovementLoading(false);
      }
    },
    [restId, ledgerPage, ledgerPageSize, movementIngredientFilter, movementTypeFilter, movementSearchTerm]
  );

  // Reset ledger page to 1 whenever any filter or search term changes
  useEffect(() => {
    setLedgerPage(1);
  }, [movementTypeFilter, movementIngredientFilter, movementSearchTerm]);

  // Unified debounced movement ledger loader
  useEffect(() => {
    if (restId > 0 && isInventoryAllowed && activeTab === 'movements') {
      const timer = setTimeout(() => {
        loadMovements();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [restId, isInventoryAllowed, activeTab, ledgerPage, ledgerPageSize, movementIngredientFilter, movementTypeFilter, movementSearchTerm]);

  const loadIngredients = useCallback(async (targetPage?: number) => {
    if (restId <= 0) return;
    try {
      setIngredientsLoading(true);
      const pageToLoad = typeof targetPage === 'number' ? targetPage : ingredientPage;
      const effectiveSize = ingredientPageSize === 0 ? 1000 : ingredientPageSize;
      const data = await WebInventoryService.getPagedIngredients(restId, {
        page: pageToLoad,
        pageSize: effectiveSize,
        searchTerm: searchTerm.trim() || undefined,
      });
      setIngredients(data.items || []);
      setIngredientTotalCount(data.totalCount || 0);
      setIngredientTotalPages(data.totalPages || 1);
      if (typeof data.lowStockCount === 'number') {
        setIngredientLowStockCount(data.lowStockCount);
      }
    } catch (err) {
      console.error('Failed to load ingredients:', err);
    } finally {
      setIngredientsLoading(false);
    }
  }, [restId, ingredientPage, ingredientPageSize, searchTerm]);

  const loadHistory = useCallback(async (targetPage?: number) => {
    if (restId <= 0) return;
    try {
      setHistoryLoading(true);
      const pageToLoad = typeof targetPage === 'number' ? targetPage : historyPage;
      const effectiveSize = historyPageSize === 0 ? 1000 : historyPageSize;
      const data = await WebInventoryService.getPagedInvoices(restId, {
        page: pageToLoad,
        pageSize: effectiveSize,
        searchTerm: historySearchTerm.trim() || undefined,
      });
      setHistoryInvoices(data.items || []);
      setHistoryTotalCount(data.totalCount || 0);
      setHistoryTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error('Failed to load invoice history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [restId, historyPage, historyPageSize, historySearchTerm]);

  const loadWasteLogs = useCallback(async (targetPage?: number) => {
    if (restId <= 0) return;
    try {
      setWasteLoading(true);
      const pageToLoad = typeof targetPage === 'number' ? targetPage : wastePage;
      const effectiveSize = wastePageSize === 0 ? 1000 : wastePageSize;
      const data = await WebInventoryService.getPagedWasteLogs(restId, {
        page: pageToLoad,
        pageSize: effectiveSize,
        searchTerm: wasteSearchTerm.trim() || undefined,
      });
      setWasteLogs(data.items || []);
      setWasteTotalCount(data.totalCount || 0);
      setWasteTotalPages(data.totalPages || 1);
      if (typeof data.totalEstimatedLoss === 'number') {
        setWasteTotalLoss(data.totalEstimatedLoss);
      }
    } catch (err) {
      console.error('Failed to load waste logs:', err);
    } finally {
      setWasteLoading(false);
    }
  }, [restId, wastePage, wastePageSize, wasteSearchTerm]);

  const loadRecipes = useCallback(async (targetPage?: number) => {
    if (restId <= 0) return;
    try {
      setRecipesLoading(true);
      const pageToLoad = typeof targetPage === 'number' ? targetPage : recipePage;
      const effectiveSize = recipePageSize === 0 ? 1000 : recipePageSize;
      const data = await WebInventoryService.getPagedRecipes(restId, {
        page: pageToLoad,
        pageSize: effectiveSize,
        searchTerm: recipeSearchTerm.trim() || undefined,
      });
      setRecipes(data.items || []);
      setRecipeTotalCount(data.totalCount || 0);
      setRecipeTotalPages(data.totalPages || 1);
      if (typeof data.configuredCount === 'number') {
        setRecipeConfiguredCount(data.configuredCount);
      }
    } catch (err) {
      console.error('Failed to load recipes:', err);
    } finally {
      setRecipesLoading(false);
    }
  }, [restId, recipePage, recipePageSize, recipeSearchTerm]);

  const loadIntelligence = useCallback(
    async (lookback?: number) => {
      if (restId <= 0) return;
      const days = typeof lookback === 'number' ? lookback : forecastLookbackDays;
      try {
        setForecastLoading(true);
        const [forecastRes, marginRes] = await Promise.all([
          WebInventoryService.getDemandForecast(restId, days),
          WebInventoryService.getLowMarginAlerts(restId, 55),
        ]);
        setForecastData(forecastRes);
        setLowMarginAlerts(marginRes || []);
      } catch (err) {
        console.error('Failed to load AI inventory intelligence:', err);
      } finally {
        setForecastLoading(false);
      }
    },
    [restId, forecastLookbackDays]
  );

  // Load initial reference datasets
  useEffect(() => {
    if (restId > 0 && isInventoryAllowed) {
      loadIngredients(1);
      loadHistory(1);
      loadWasteLogs(1);
      loadRecipes(1);
      loadIntelligence(14);
    }
  }, [restId, isInventoryAllowed, loadIngredients, loadHistory, loadWasteLogs, loadRecipes, loadIntelligence]);

  useEffect(() => {
    if (restId > 0 && isInventoryAllowed && activeTab === 'intelligence') {
      loadIntelligence(forecastLookbackDays);
    }
  }, [restId, isInventoryAllowed, activeTab, forecastLookbackDays, loadIntelligence]);

  // Debounced module loaders on page, size or search change
  useEffect(() => {
    if (restId > 0 && isInventoryAllowed && activeTab === 'ingredients') {
      const timer = setTimeout(() => {
        loadIngredients();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [restId, isInventoryAllowed, activeTab, ingredientPage, ingredientPageSize, searchTerm, loadIngredients]);

  useEffect(() => {
    if (restId > 0 && isInventoryAllowed && activeTab === 'recipes') {
      const timer = setTimeout(() => {
        loadRecipes();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [restId, isInventoryAllowed, activeTab, recipePage, recipePageSize, recipeSearchTerm, loadRecipes]);

  useEffect(() => {
    if (restId > 0 && isInventoryAllowed && activeTab === 'waste') {
      const timer = setTimeout(() => {
        loadWasteLogs();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [restId, isInventoryAllowed, activeTab, wastePage, wastePageSize, wasteSearchTerm, loadWasteLogs]);

  useEffect(() => {
    if (restId > 0 && isInventoryAllowed && activeTab === 'history') {
      const timer = setTimeout(() => {
        loadHistory();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [restId, isInventoryAllowed, activeTab, historyPage, historyPageSize, historySearchTerm, loadHistory]);

  // Global keyboard shortcut '/' to focus search & 'Escape' to clear
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement;
      const isInput = activeEl && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName);

      if (isInput) {
        if (e.key === 'Escape' && activeTab === 'movements') {
          activeEl.blur();
          setMovementSearchTerm('');
        }
        return;
      }

      if (activeTab === 'movements') {
        if (e.key === '/') {
          e.preventDefault();
          movementSearchInputRef.current?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab]);


  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || restId <= 0) return;

    setScanning(true);
    setScanError(null);
    setConfirmSuccess(null);

    try {
      const result = await WebInventoryService.scanInvoice(restId, file);
      setScannedBill(result);
      setVendorName(result.vendorName || '');
      setInvoiceNumber(result.invoiceNumber || '');
      setInvoiceDate(result.invoiceDate ? result.invoiceDate.substring(0, 10) : new Date().toISOString().substring(0, 10));
      setEditableItems(result.items || []);
    } catch (err: any) {
      console.error('Scan error:', err);
      setScanError(err.response?.data?.message || err.message || 'Failed to extract invoice data. Please try again.');
    } finally {
      setScanning(false);
    }
  };

  const handleSampleInvoiceClick = async (preset: SampleInvoicePreset) => {
    if (restId <= 0) return;
    setScanning(true);
    setScanError(null);
    setConfirmSuccess(null);

    try {
      const response = await fetch(preset.url);
      const blob = await response.blob();
      const file = new File([blob], preset.filename, { type: blob.type || 'image/jpeg' });

      const result = await WebInventoryService.scanInvoice(restId, file);
      setScannedBill(result);
      setVendorName(result.vendorName || '');
      setInvoiceNumber(result.invoiceNumber || '');
      setInvoiceDate(result.invoiceDate ? result.invoiceDate.substring(0, 10) : new Date().toISOString().substring(0, 10));
      setEditableItems(result.items || []);
    } catch (err: any) {
      console.error('Sample invoice scan error:', err);
      setScanError(err.response?.data?.message || err.message || 'Failed to scan sample slip.');
    } finally {
      setScanning(false);
    }
  };

  const handleReviewDraftInvoice = (inv: ScannedInvoiceResult) => {
    setScannedBill(inv);
    setVendorName(inv.vendorName || 'Mandi / Local Supplier');
    setInvoiceNumber(inv.invoiceNumber || (inv.invoiceLogId ? `Slip #${inv.invoiceLogId}` : ''));
    setInvoiceDate(inv.invoiceDate ? inv.invoiceDate.substring(0, 10) : new Date().toISOString().substring(0, 10));
    setEditableItems(inv.items ? inv.items.map((i) => ({ ...i })) : []);
    setActiveTab('scanner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleItemChange = (index: number, field: keyof ScannedInvoiceItem, value: any) => {
    const updated = [...editableItems];
    updated[index] = { ...updated[index], [field]: value };

    if (field === 'quantity' || field === 'ratePerUnit') {
      const qty = field === 'quantity' ? Number(value) : updated[index].quantity;
      const rate = field === 'ratePerUnit' ? Number(value) : updated[index].ratePerUnit;
      updated[index].lineTotal = Math.round(qty * rate * 100) / 100;
    }

    setEditableItems(updated);
  };

  const handleAddNewItemRow = () => {
    setEditableItems((prev) => [
      ...prev,
      {
        rawScannedText: 'New Ingredient',
        matchedIngredientName: 'New Ingredient',
        quantity: 1,
        unitName: 'Kg',
        ratePerUnit: 0,
        lineTotal: 0,
        isNewIngredient: true,
      },
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    setEditableItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleConfirmInvoice = async () => {
    if (!scannedBill || restId <= 0) return;
    if (editableItems.length === 0) {
      alert('Please add at least one line item to approve into inventory.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        invoiceLogId: scannedBill.invoiceLogId,
        vendorName,
        invoiceNumber,
        invoiceDate: invoiceDate ? new Date(invoiceDate).toISOString() : undefined,
        totalAmount: totalCalculatedBill,
        items: editableItems.map((item) => ({
          matchedIngredientId: item.matchedIngredientId,
          ingredientName: item.rawScannedText || 'Ingredient',
          quantity: item.quantity,
          unitName: item.unitName,
          ratePerUnit: item.ratePerUnit,
          lineTotal: item.lineTotal,
        })),
      };

      const res = await WebInventoryService.confirmInvoice(restId, payload);
      setConfirmSuccess(res.message || 'Invoice confirmed and raw materials stock updated!');
      setConfirmMarginAlerts(res.marginAlerts || []);
      setScannedBill(null);
      await loadIngredients();
      await loadHistory();
      await loadMovements();
      await loadIntelligence();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to confirm invoice.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIngredientName.trim() || restId <= 0) return;

    try {
      await WebInventoryService.saveIngredient(restId, {
        ingredientName: newIngredientName.trim(),
        unitName: newUnit,
        currentStock: parseFloat(newStock) || 0,
        minimumReorderLevel: parseFloat(newMinLevel) || 5,
        lastPurchaseCostPerUnit: parseFloat(newCost) || 0,
      });

      setShowAddModal(false);
      setNewIngredientName('');
      setNewStock('0');
      setNewCost('0');
      await loadIngredients();
      await loadMovements();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to save ingredient.');
    }
  };

  const handleLogWasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(wasteQty);
    if (!wasteIngredientId || isNaN(qty) || qty <= 0) {
      alert('Please select an ingredient and enter a positive quantity.');
      return;
    }

    try {
      await WebInventoryService.logWaste(restId, {
        ingredientId: wasteIngredientId,
        quantityWasted: qty,
        reason: wasteReason,
        notes: wasteNotes.trim() || undefined,
      });

      setShowWasteModal(false);
      setWasteQty('');
      setWasteNotes('');
      await loadIngredients();
      await loadWasteLogs();
      await loadMovements();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to record wastage.');
    }
  };

  // Recipe Modal Handlers
  const openRecipeConfig = (dish: MenuItemRecipe) => {
    setSelectedRecipeDish(dish);
    setRecipeDraftIngredients(
      dish.ingredients
        ? dish.ingredients.map((i) => {
            const matchedIng = ingredients.find((ing) => ing.id === i.ingredientId);
            const ingUnit = normalizeUnitName(i.ingredientUnit || matchedIng?.unitName || i.unitName);
            const recipeUnit = normalizeUnitName(i.unitName);
            const costPerUnit = i.costPerUnit || matchedIng?.lastPurchaseCostPerUnit || 0;
            const wastage = Number(i.wastageBufferPercent) || 0;
            return {
              ...i,
              unitName: recipeUnit,
              ingredientUnit: ingUnit,
              costPerUnit,
              lineCost: computeRecipeLineCost(Number(i.quantityRequired) || 0, recipeUnit, ingUnit, costPerUnit, wastage),
            };
          })
        : []
    );
    setRecipeActionFeedback(null);
    setBomSuggestionNote(null);
    setShowRecipeModal(true);
  };

  const handleAiSuggestRecipe = async (targetDish?: MenuItemRecipe) => {
    const dish = targetDish || selectedRecipeDish;
    if (!dish || restId <= 0) return;

    if (targetDish) {
      setSelectedRecipeDish(targetDish);
      setRecipeDraftIngredients([]);
      setShowRecipeModal(true);
    }

    setSuggestingBom(true);
    setBomSuggestionNote(null);
    setRecipeActionFeedback(null);
    try {
      const res = await WebInventoryService.suggestRecipeBom(restId, dish.menuItemId);
      if (res.ingredients && res.ingredients.length > 0) {
        setRecipeDraftIngredients(
          res.ingredients.map((item) => {
            const matchedIng = ingredients.find((ing) => ing.id === item.ingredientId);
            const ingUnit = normalizeUnitName(matchedIng?.unitName || item.unitName);
            const recipeUnit = normalizeUnitName(item.unitName);
            const costPerUnit = item.costPerUnit || matchedIng?.lastPurchaseCostPerUnit || 0;
            const wastage = Number(item.wastageBufferPercent) || 0;
            return {
              ingredientId: item.ingredientId,
              ingredientName: item.ingredientName,
              quantityRequired: item.quantityRequired,
              unitName: recipeUnit,
              ingredientUnit: ingUnit,
              costPerUnit,
              lineCost: computeRecipeLineCost(item.quantityRequired, recipeUnit, ingUnit, costPerUnit, wastage),
              wastageBufferPercent: wastage,
              notes: item.notes,
            };
          })
        );
      }
      setBomSuggestionNote(
        `${res.isAiFallback ? 'Starter Heuristic: ' : 'AI Suggested: '}${res.reasoningSummary}`
      );
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to generate AI recipe suggestion.');
    } finally {
      setSuggestingBom(false);
    }
  };

  const handleAddIngredientRow = () => {
    const firstIng = ingredients.length > 0 ? ingredients[0] : null;
    const ingUnit = normalizeUnitName(firstIng?.unitName || 'Kg');
    const costPerUnit = firstIng ? firstIng.lastPurchaseCostPerUnit : 0;
    const defaultQty = ingUnit === 'Kg' ? 100 : ingUnit === 'L' ? 100 : 1;
    const defaultUnit = ingUnit === 'Kg' ? 'g' : ingUnit === 'L' ? 'ml' : ingUnit;
    setRecipeDraftIngredients([
      ...recipeDraftIngredients,
      {
        ingredientId: firstIng ? firstIng.id : 0,
        ingredientName: firstIng ? firstIng.ingredientName : '',
        quantityRequired: defaultQty,
        unitName: defaultUnit,
        ingredientUnit: ingUnit,
        costPerUnit,
        lineCost: computeRecipeLineCost(defaultQty, defaultUnit, ingUnit, costPerUnit, 0),
        wastageBufferPercent: 0,
      },
    ]);
  };

  const handleDraftIngredientChange = (index: number, field: keyof RecipeIngredientItem, value: any) => {
    const updated = [...recipeDraftIngredients];
    if (field === 'ingredientId') {
      const ingId = Number(value);
      const ing = ingredients.find((i) => i.id === ingId);
      const ingUnit = normalizeUnitName(ing ? ing.unitName : 'Kg');
      updated[index] = {
        ...updated[index],
        ingredientId: ingId,
        ingredientName: ing ? ing.ingredientName : '',
        unitName: ingUnit === 'Kg' ? 'g' : ingUnit === 'L' ? 'ml' : ingUnit,
        ingredientUnit: ingUnit,
        costPerUnit: ing ? ing.lastPurchaseCostPerUnit : 0,
      };
    } else if (field === 'unitName') {
      updated[index] = { ...updated[index], unitName: normalizeUnitName(value) };
    } else {
      updated[index] = { ...updated[index], [field]: value };
    }

    // Recalculate unit-converted line cost preview
    const matchedIng = ingredients.find((i) => i.id === updated[index].ingredientId);
    const ingUnit = normalizeUnitName(updated[index].ingredientUnit || matchedIng?.unitName || updated[index].unitName);
    const qty = Number(updated[index].quantityRequired) || 0;
    const cost = Number(updated[index].costPerUnit) || 0;
    const buffer = Number(updated[index].wastageBufferPercent) || 0;
    updated[index].ingredientUnit = ingUnit;
    updated[index].lineCost = computeRecipeLineCost(qty, updated[index].unitName, ingUnit, cost, buffer);

    setRecipeDraftIngredients(updated);
  };

  const handleRemoveDraftIngredient = (index: number) => {
    const updated = recipeDraftIngredients.filter((_, i) => i !== index);
    setRecipeDraftIngredients(updated);
  };

  const handleSaveRecipeSubmit = async () => {
    if (!selectedRecipeDish || restId <= 0) return;

    try {
      const payload = {
        menuItemId: selectedRecipeDish.menuItemId,
        ingredients: recipeDraftIngredients
          .filter((i) => i.ingredientId > 0 && i.quantityRequired > 0)
          .map((i) => ({
            ingredientId: i.ingredientId,
            quantityRequired: Number(i.quantityRequired),
            unitName: i.unitName,
            wastageBufferPercent: Number(i.wastageBufferPercent) || 0,
            notes: i.notes,
          })),
      };

      const res = await WebInventoryService.saveRecipe(restId, payload);
      setRecipeActionFeedback(res.message || 'Recipe saved successfully!');
      setTimeout(() => setShowRecipeModal(false), 800);
      await loadRecipes();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to save recipe.');
    }
  };

  const handleSimulateCook = async (dish: MenuItemRecipe) => {
    if (dish.ingredientsCount === 0) {
      alert(`Please configure the recipe for "${dish.menuItemName}" first before preparing.`);
      return;
    }

    setSimulatingDishId(dish.menuItemId);
    try {
      const res = await WebInventoryService.deductDish(restId, {
        menuItemId: dish.menuItemId,
        quantity: 1,
        referenceId: `SIM-${Date.now().toString().slice(-6)}`,
      });

      alert(`✅ Cooked 1 Portion of "${dish.menuItemName}"!\n constituent raw ingredients were deducted from stock and written to the movement log.`);
      await loadIngredients();
      await loadMovements();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to simulate cooking.');
    } finally {
      setSimulatingDishId(null);
    }
  };

  // Filtered Lists & Memoized Calculations
  const filteredIngredients = useMemo(() => {
    if (!searchTerm.trim()) return ingredients;
    const term = searchTerm.trim().toLowerCase();
    return ingredients.filter(
      (i) =>
        (i.ingredientName && i.ingredientName.toLowerCase().includes(term)) ||
        (i.sku && i.sku.toLowerCase().includes(term)) ||
        (i.unitName && i.unitName.toLowerCase().includes(term))
    );
  }, [ingredients, searchTerm]);

  const lowStockCount = useMemo(() => {
    return ingredients.filter((i) => i.currentStock <= i.minimumReorderLevel).length;
  }, [ingredients]);

  const totalCalculatedBill = useMemo(() => {
    return editableItems.reduce((acc, curr) => acc + (curr.lineTotal || 0), 0);
  }, [editableItems]);

  const totalStockHoldingValue = useMemo(() => {
    return ingredients.reduce((acc, curr) => acc + (curr.currentStock * curr.lastPurchaseCostPerUnit || 0), 0);
  }, [ingredients]);

  const totalWasteLoss = useMemo(() => {
    return wasteLogs.reduce((acc, curr) => acc + (curr.totalEstimatedLoss || 0), 0);
  }, [wasteLogs]);

  const filteredWasteLogs = useMemo(() => {
    if (!wasteSearchTerm.trim()) return wasteLogs;
    const term = wasteSearchTerm.trim().toLowerCase();
    return wasteLogs.filter(
      (w) =>
        (w.ingredientName && w.ingredientName.toLowerCase().includes(term)) ||
        (w.reason && w.reason.toLowerCase().includes(term)) ||
        (w.notes && w.notes.toLowerCase().includes(term))
    );
  }, [wasteLogs, wasteSearchTerm]);

  const filteredRecipes = useMemo(() => {
    if (!recipeSearchTerm.trim()) return recipes;
    const term = recipeSearchTerm.trim().toLowerCase();
    return recipes.filter(
      (r) =>
        (r.menuItemName && r.menuItemName.toLowerCase().includes(term)) ||
        (r.categoryName && r.categoryName.toLowerCase().includes(term)) ||
        r.ingredients?.some(
          (ing) => ing.ingredientName && ing.ingredientName.toLowerCase().includes(term)
        )
    );
  }, [recipes, recipeSearchTerm]);

  const filteredHistoryInvoices = useMemo(() => {
    if (!historySearchTerm.trim()) return historyInvoices;
    const term = historySearchTerm.trim().toLowerCase();
    return historyInvoices.filter(
      (inv) =>
        (inv.invoiceNumber && inv.invoiceNumber.toLowerCase().includes(term)) ||
        (inv.vendorName && inv.vendorName.toLowerCase().includes(term)) ||
        inv.items?.some(
          (item) =>
            (item.rawScannedText && item.rawScannedText.toLowerCase().includes(term)) ||
            (item.matchedIngredientName && item.matchedIngredientName.toLowerCase().includes(term))
        )
    );
  }, [historyInvoices, historySearchTerm]);

  const draftRecipeTotalCost = useMemo(() => {
    const total = recipeDraftIngredients.reduce((acc, curr) => {
      const matchedIng = ingredients.find((i) => i.id === curr.ingredientId);
      const ingUnit = normalizeUnitName(curr.ingredientUnit || matchedIng?.unitName || curr.unitName);
      const qty = Number(curr.quantityRequired) || 0;
      const cost = Number(curr.costPerUnit) || matchedIng?.lastPurchaseCostPerUnit || 0;
      const buffer = Number(curr.wastageBufferPercent) || 0;
      return acc + computeRecipeLineCost(qty, curr.unitName, ingUnit, cost, buffer);
    }, 0);
    return Math.round(total * 100) / 100;
  }, [recipeDraftIngredients, ingredients]);

  const draftGrossMargin = useMemo(() => {
    if (!selectedRecipeDish || selectedRecipeDish.price <= 0) return 0;
    const cost = draftRecipeTotalCost;
    return Math.round(((selectedRecipeDish.price - cost) / selectedRecipeDish.price) * 1000) / 10;
  }, [selectedRecipeDish, draftRecipeTotalCost]);

  const paginatedMovements = useMemo(() => {
    if (movementSortOrder === 'asc') {
      return [...movementLogs].reverse();
    }
    return movementLogs;
  }, [movementLogs, movementSortOrder]);

  // Paged Slices & Totals for All Modules (Backed by Server-Side Paging)
  const totalIngredientPages = ingredientTotalPages;
  const pagedIngredients = ingredients;

  const totalRecipePages = recipeTotalPages;
  const pagedRecipes = recipes;

  const totalWastePages = wasteTotalPages;
  const pagedWasteLogs = wasteLogs;

  const totalHistoryPages = historyTotalPages;
  const pagedHistoryInvoices = historyInvoices;

  const handleExportLedgerCsv = async () => {
    try {
      setMovementLoading(true);
      // Fetch up to 1,000 movements matching current filters for full report export
      const exportData = await WebInventoryService.getPagedStockMovements(restId, {
        page: 1,
        pageSize: 1000,
        ingredientId: movementIngredientFilter,
        movementType: movementTypeFilter,
        searchTerm: movementSearchTerm,
      });
      const itemsToExport = exportData.items && exportData.items.length > 0 ? exportData.items : movementLogs;
      if (itemsToExport.length === 0) return;

      const headers = [
        'ID',
        'Date & Time',
        'Movement Type',
        'Raw Ingredient',
        'Quantity Flow',
        'Unit',
        'Balance After',
        'Unit Cost (INR)',
        'Total Value (INR)',
        'Reference ID',
        'Notes & Reason',
      ];
      const rows = itemsToExport.map((m) => {
        const sign = m.quantity >= 0 ? '+' : '';
        const totalVal = Math.round(Math.abs(m.quantity) * (m.costPerUnitAtMovement || 0) * 100) / 100;
        const dateFormatted = m.createdDateUtc ? new Date(m.createdDateUtc).toLocaleString('en-IN') : '';
        return [
          m.id,
          `"${dateFormatted}"`,
          `"${m.movementType}"`,
          `"${m.ingredientName.replace(/"/g, '""')}"`,
          `"${sign}${m.quantity}"`,
          `"${m.unitName}"`,
          m.balanceAfterMovement,
          m.costPerUnitAtMovement || 0,
          totalVal,
          `"${(m.referenceId || '').replace(/"/g, '""')}"`,
          `"${(m.notes || '').replace(/"/g, '""')}"`,
        ].join(',');
      });

      const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `menza-stock-ledger-${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed to export CSV:', err);
    } finally {
      setMovementLoading(false);
    }
  };

  if (!isSubLoaded) {
    return (
      <AuthGuard>
        <AppShell>
          <div className="flex h-[60vh] items-center justify-center">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-[#DE8626]" />
              <p className="text-xs text-[#667085] dark:text-[#94A3B8] font-medium">Verifying subscription entitlements...</p>
            </div>
          </div>
        </AppShell>
      </AuthGuard>
    );
  }

  if (!isInventoryAllowed) {
    return (
      <AuthGuard>
        <AppShell>
          <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-8">
            {/* Upgrade Paywall Hero */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FFEBD6]/60 via-white to-[#EDF9F0]/50 dark:from-[#E87916]/15 dark:via-[#161B22] dark:to-emerald-950/20 border border-[#E87916]/30 p-8 sm:p-12 text-center shadow-card">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFEBD6] dark:bg-[#E87916]/20 border border-[#E87916]/25 text-[#E87916] font-bold text-xs uppercase tracking-wider mb-6">
                <Crown className="w-4 h-4 text-[#E87916]" />
                Subscription Plan Addon Required
              </div>

              <h1 className="text-3xl sm:text-4xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tracking-tight">
                Unlock AI Inventory & Smart Stock Management
              </h1>
              <p className="mt-4 text-base text-[#64748B] dark:text-[#94A3B8] max-w-2xl mx-auto leading-relaxed">
                Automate your entire kitchen supply chain with AI bill parsing, recipe costing (BOM), real-time KOT stock depletion, and automated waste auditing.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                <button
                  onClick={() => openRenewalModal(undefined, 'explore')}
                  className="flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white font-bold text-sm shadow-md shadow-[#E87916]/20 hover:opacity-95 active:scale-95 transition-all"
                >
                  <Sparkles className="w-4 h-4" />
                  Upgrade Subscription Plan
                </button>
                <button
                  onClick={() => openRenewalModal(undefined, 'renew')}
                  className="flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white dark:bg-[#161B22] text-[#172033] dark:text-[#F8FAFC] border border-[#E8E5DF] dark:border-[#26323E] font-semibold text-sm hover:bg-[#F8F7F4] dark:hover:bg-[#1D242E] active:scale-95 transition-all shadow-2xs"
                >
                  View Active Plan Details
                </button>
              </div>

              {subscription && (
                <p className="mt-4 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Current Active Plan: <span className="font-semibold text-[#172033] dark:text-[#F8FAFC]">{subscription.planName || 'Standard'}</span> ({subscription.daysRemaining} days remaining)
                </p>
              )}
            </div>

            {/* Feature Highlights Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-6 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card space-y-3">
                <div className="w-12 h-12 rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] flex items-center justify-center">
                  <Camera className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">Multimodal Vision AI Scanner</h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  Digitizes handwritten Hindi mandi parchis, dairy challans, and printed GST tax invoices in seconds. No manual typing needed.
                </p>
              </div>

              <div className="p-6 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card space-y-3">
                <div className="w-12 h-12 rounded-xl bg-[#EDF9F0] dark:bg-emerald-950/30 text-[#087A50] flex items-center justify-center">
                  <ChefHat className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">Dish Recipes & Live Food Costing</h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  Map raw materials to dishes, compute real-time recipe food cost %, protect margins, and automatically deduct stock when KOT orders are placed.
                </p>
              </div>

              <div className="p-6 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card space-y-3">
                <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
                  <Activity className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">360° Stock Ledger & Loss Auditing</h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  Full audit trail of every purchase, consumption, waste, and manual adjustment. Reorder notifications when ingredients run low.
                </p>
              </div>
            </div>
          </div>
        </AppShell>
      </AuthGuard>
    );
  }

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-3 sm:p-6 lg:p-8 max-w-[1760px] mx-auto space-y-6">
          {/* Top Hero Banner */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FFEBD6]/55 via-white to-[#EDF9F0]/45 dark:from-[#E87916]/15 dark:via-[#161B22] dark:to-emerald-950/15 border border-[#E8E5DF] dark:border-[#26323E] p-6 sm:p-8 shadow-card">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI-Powered Inventory & BOM
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EDF9F0] text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400 border border-[#CBEAD4] dark:border-emerald-800/40">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Auto-Depletion Active on KOT Orders
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] border border-[#E8E5DF] dark:border-[#26323E]">
                    Outlet: {activeRestaurant?.restaurantName || (restaurants.length > 0 ? restaurants[0].restaurantName : 'Active Restaurant')} (#{restId})
                  </span>
                </div>
                <h1 className="text-3xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                  Smart Kitchen Inventory Hub
                </h1>
                <p className="text-sm text-[#64748B] dark:text-[#94A3B8] max-w-2xl leading-relaxed">
                  Extract handwritten mandi slips & vendor bills with multimodal Vision AI, track real-time dish recipe costs (BOM), and monitor full 360° kitchen stock movements.
                </p>
              </div>

              {/* Fast Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => {
                    setActiveTab('scanner');
                    fileInputRef.current?.click();
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:opacity-95 active:scale-95 text-white font-bold text-sm shadow-md shadow-[#E87916]/20 transition-all"
                >
                  <Camera className="w-4 h-4" />
                  Scan Paper Bill
                </button>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#161B22] hover:bg-[#F8F7F4] dark:hover:bg-[#1D242E] text-[#172033] dark:text-[#F8FAFC] border border-[#E8E5DF] dark:border-[#26323E] font-semibold text-sm shadow-2xs transition-all"
                >
                  <Plus className="w-4 h-4 text-[#E87916]" />
                  Add Ingredient
                </button>
              </div>
            </div>
          </div>

          {/* KPI Analytics Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Stock Holding Value
                </span>
                <span className="p-2 rounded-xl bg-[#EDF9F0] text-[#087A50]">
                  <IndianRupee className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold mt-2 text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                ₹{totalStockHoldingValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </p>
              <span className="text-[11px] text-[#64748B] mt-1 block font-medium tabular-nums">
                {ingredients.length} raw ingredients tracked
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Reorder Alert
                </span>
                <span className={`p-2 rounded-xl ${lowStockCount > 0 ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#F8F7F4] text-[#94A3B8] dark:bg-[#11151B]'}`}>
                  <AlertTriangle className="w-4 h-4" />
                </span>
              </div>
              <p className={`text-2xl font-extrabold mt-2 tabular-nums ${lowStockCount > 0 ? 'text-[#DC2626]' : 'text-[#172033] dark:text-[#F8FAFC]'}`}>
                {lowStockCount} Items
              </p>
              <span className="text-[11px] text-[#64748B] mt-1 block font-medium">
                {lowStockCount > 0 ? 'Requires immediate restock' : 'All stock levels optimal'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Recipe Yield Coverage
                </span>
                <span className="p-2 rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916]">
                  <ChefHat className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold mt-2 text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                {recipes.filter((r) => r.ingredientsCount > 0).length} / {recipes.length} Dishes
              </p>
              <span className="text-[11px] text-[#64748B] mt-1 block font-medium">
                Live cost & KOT auto-deduction
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Kitchen Loss / Waste
                </span>
                <span className="p-2 rounded-xl bg-[#FEF2F2] text-[#DC2626]">
                  <Trash2 className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-extrabold mt-2 text-[#DC2626] tabular-nums">
                ₹{totalWasteLoss.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </p>
              <span className="text-[11px] text-[#64748B] mt-1 block font-medium tabular-nums">
                {wasteLogs.length} recorded incidents
              </span>
            </div>
          </div>

          {/* Segmented Navigation Bar */}
          <div className="overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-2xs w-max min-w-full sm:min-w-0">
              <button
                onClick={() => setActiveTab('scanner')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'scanner'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Camera className={`w-4 h-4 ${activeTab === 'scanner' ? 'text-white' : 'text-[#E87916]'}`} />
                AI Bill Scanner
                {scannedBill && (
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                )}
              </button>

              <button
                onClick={() => setActiveTab('ingredients')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'ingredients'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Boxes className={`w-4 h-4 ${activeTab === 'ingredients' ? 'text-white' : 'text-[#087A50]'}`} />
                Raw Materials ({ingredients.length})
                {lowStockCount > 0 && (
                  <span className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold ${activeTab === 'ingredients' ? 'bg-white text-[#E87916]' : 'bg-[#DC2626] text-white'}`}>
                    {lowStockCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('recipes')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'recipes'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <ChefHat className={`w-4 h-4 ${activeTab === 'recipes' ? 'text-white' : 'text-[#E87916]'}`} />
                Dish Recipes & BOM
              </button>

              <button
                onClick={() => setActiveTab('intelligence')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'intelligence'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Sparkles className={`w-4 h-4 ${activeTab === 'intelligence' ? 'text-white' : 'text-violet-600'}`} />
                AI Forecast & Margins
                {forecastData && (forecastData.outOfStockCount + forecastData.criticalCount) > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] rounded-full font-bold ${
                      activeTab === 'intelligence' ? 'bg-white text-[#E87916]' : 'bg-[#DC2626] text-white'
                    }`}
                  >
                    {forecastData.outOfStockCount + forecastData.criticalCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('movements')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'movements'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Activity className={`w-4 h-4 ${activeTab === 'movements' ? 'text-white' : 'text-blue-600'}`} />
                Stock Movement Ledger
              </button>

              <button
                onClick={() => setActiveTab('waste')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'waste'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Trash2 className={`w-4 h-4 ${activeTab === 'waste' ? 'text-white' : 'text-[#DC2626]'}`} />
                Waste Tracking ({wasteLogs.length})
              </button>

              <button
                onClick={() => setActiveTab('history')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                  activeTab === 'history'
                    ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <Receipt className={`w-4 h-4 ${activeTab === 'history' ? 'text-white' : 'text-[#64748B]'}`} />
                Invoice Archive ({historyInvoices.length})
              </button>
            </div>
          </div>

          {/* TAB 1: AI SCANNER HUB */}
          {activeTab === 'scanner' && (
            <div className="space-y-6">
              {confirmSuccess && (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-between shadow-sm">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-500" />
                      <p className="text-sm font-semibold">{confirmSuccess}</p>
                    </div>
                    <button
                      onClick={() => {
                        setConfirmSuccess(null);
                        setConfirmMarginAlerts([]);
                      }}
                      className="text-xs font-bold uppercase tracking-wider hover:underline"
                    >
                      Dismiss
                    </button>
                  </div>

                  {confirmMarginAlerts.length > 0 && (
                    <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-amber-800 dark:text-amber-300">
                        <TrendingDown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        Margin Erosion Alerts Triggered by This Bill ({confirmMarginAlerts.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {confirmMarginAlerts.map((alert) => (
                          <div
                            key={alert.menuItemId}
                            className="p-3 rounded-xl bg-white/80 dark:bg-neutral-900/60 border border-amber-200 dark:border-amber-800/60 text-xs flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-bold text-neutral-900 dark:text-white">{alert.menuItemName}</p>
                              <p className="text-[11px] text-neutral-500">
                                {alert.triggerIngredientName} (+{alert.costIncreasePercent}%) · Cost ₹{alert.previousRecipeCost} → ₹{alert.newRecipeCost}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-500/10 text-rose-600 dark:text-rose-400 whitespace-nowrap">
                              Margin {alert.previousMarginPercent}% → {alert.newMarginPercent}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {scanError && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 flex items-center gap-3 shadow-sm">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-500" />
                  <p className="text-sm font-semibold">{scanError}</p>
                </div>
              )}

              {!scannedBill ? (
                <div className="space-y-6">
                  {/* Upload Dropzone */}
                  <div className="rounded-3xl border-2 border-dashed border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-8 sm:p-12 text-center shadow-card transition-all hover:border-[#E87916]">
                    <div className="mx-auto w-16 h-16 rounded-2xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] flex items-center justify-center mb-4">
                      <Camera className="w-8 h-8" />
                    </div>
                    <h3 className="text-xl font-bold text-[#172033] dark:text-[#F8FAFC]">
                      Scan Vendor Invoice or Handwritten Slip
                    </h3>
                    <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1 max-w-lg mx-auto">
                      Supports phone snapshots, scanned PDFs, Mandi slips (कच्चा पर्चा), dairy receipts, and printed invoices in Hindi or English.
                    </p>

                    <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={scanning}
                        className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:opacity-95 text-white font-bold text-sm shadow-md shadow-[#E87916]/20 transition-all disabled:opacity-50"
                      >
                        {scanning ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            Analyzing Slip with Gemini Multimodal AI...
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4" />
                            Upload Bill / Slip (JPEG, PNG, PDF)
                          </>
                        )}
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </div>
                  </div>

                  {/* Sample Test Cards ("Try a Sample") */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <h4 className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC] flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-[#E87916]" />
                          One-Click Sample Invoices to Test
                        </h4>
                        <p className="text-xs text-[#64748B]">
                          Click any realistic dummy invoice to test extraction accuracy immediately:
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {SAMPLE_INVOICES.map((sample) => (
                        <div
                          key={sample.id}
                          className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-card flex flex-col justify-between hover:border-[#E87916]/50 transition-all space-y-3"
                        >
                          <div>
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${sample.badgeColor} mb-2`}>
                              {sample.type}
                            </span>
                            <h5 className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC]">
                              {sample.title}
                            </h5>
                            <p className="text-xs text-[#64748B] mt-1 line-clamp-2">
                              {sample.subtitle}
                            </p>
                          </div>

                          <button
                            onClick={() => handleSampleInvoiceClick(sample)}
                            disabled={scanning}
                            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F7F4] hover:bg-[#FFEBD6] dark:bg-[#11151B] dark:hover:bg-[#E87916]/20 text-[#172033] dark:text-[#F8FAFC] border border-[#E8E5DF] dark:border-[#26323E] transition-all disabled:opacity-50"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#E87916]" />
                            Test Scan This Slip
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Split-Screen Reviewer (Left: Document Preview / Right: Extracted Reconciliation) */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left Column: Scanned Document Preview (4 Cols) */}
                  <div className="lg:col-span-4 rounded-3xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 p-5 shadow-sm space-y-4 lg:sticky lg:top-20">
                    <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-700/60">
                      <span className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                        Scanned Bill Document
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          scannedBill.isFallback
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : scannedBill.confidenceScore < 0.7
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {scannedBill.isFallback || scannedBill.confidenceScore < 0.7 ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        {scannedBill.isFallback
                          ? 'Fallback Draft'
                          : `${Math.round(scannedBill.confidenceScore * 100)}% Confidence`}
                      </span>
                    </div>

                    {scannedBill.scannedImageUrl ? (
                      <div className="relative rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-900/5 aspect-[3/4] flex items-center justify-center">
                        <img
                          src={scannedBill.scannedImageUrl}
                          alt="Scanned invoice"
                          className="w-full h-full object-contain cursor-zoom-in"
                          onClick={() => setPreviewImageZoom(!previewImageZoom)}
                        />
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40 p-6 text-center text-xs text-neutral-500">
                        <FileText className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
                        Document processed via live stream.
                      </div>
                    )}

                    <div className="space-y-3 pt-2">
                      <div>
                        <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                          Vendor / Mandi Supplier
                        </label>
                        <input
                          type="text"
                          value={vendorName}
                          onChange={(e) => setVendorName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-xs font-semibold"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                            Invoice #
                          </label>
                          <input
                            type="text"
                            value={invoiceNumber}
                            onChange={(e) => setInvoiceNumber(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-xs font-semibold"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                            Invoice Date
                          </label>
                          <input
                            type="date"
                            value={invoiceDate}
                            onChange={(e) => setInvoiceDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-xs font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Extracted Items Table & Stock Update (8 Cols) */}
                  <div className="lg:col-span-8 rounded-3xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 p-5 sm:p-6 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-700">
                      <div>
                        <h3 className="font-bold text-lg text-neutral-900 dark:text-white">
                          Verified Extracted Items ({editableItems.length})
                        </h3>
                        <p className="text-xs text-neutral-500">
                          Confirm matches with existing inventory ingredients before adding to stock.
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleAddNewItemRow}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Missing Item
                        </button>
                        <button
                          onClick={() => setScannedBill(null)}
                          className="px-4 py-2 rounded-xl text-xs font-semibold border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100"
                        >
                          Discard
                        </button>
                        <button
                          onClick={handleConfirmInvoice}
                          disabled={loading || editableItems.length === 0}
                          className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs shadow-sm transition-all disabled:opacity-50"
                        >
                          {loading ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              Updating Stock...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve & Update Inventory
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* AI Guardrails & Alerts */}
                    {(scannedBill.isFallback ||
                      scannedBill.isDuplicateWarning ||
                      (scannedBill.warnings && scannedBill.warnings.length > 0)) && (
                      <div className="space-y-2">
                        {scannedBill.isFallback && (
                          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-300 dark:border-rose-700/70 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                            <div>
                              <p className="font-bold">Sample Draft Loaded — AI OCR Unavailable</p>
                              <p className="text-[11px] opacity-90">
                                {scannedBill.fallbackReason ||
                                  'AI extraction fell back to draft data. Verify vendor, quantities, and rates before approving.'}
                              </p>
                            </div>
                          </div>
                        )}
                        {scannedBill.isDuplicateWarning && (
                          <div className="flex items-start gap-2.5 rounded-2xl border border-orange-300 dark:border-orange-700/70 bg-orange-50 dark:bg-orange-950/30 p-3 text-xs text-orange-800 dark:text-orange-200">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-orange-600 dark:text-orange-400" />
                            <p className="font-bold">
                              Duplicate Bill Detected — Verify before confirming to avoid double stock entry.
                            </p>
                          </div>
                        )}
                        {scannedBill.warnings &&
                          scannedBill.warnings.filter((w) => w !== scannedBill.fallbackReason).length > 0 && (
                            <div className="rounded-2xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                              <div className="flex items-center gap-1.5 font-bold">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                Validation Alerts ({scannedBill.warnings.filter((w) => w !== scannedBill.fallbackReason).length})
                              </div>
                              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                                {scannedBill.warnings
                                  .filter((w) => w !== scannedBill.fallbackReason)
                                  .map((warning, wIdx) => (
                                    <li key={wIdx}>{warning}</li>
                                  ))}
                              </ul>
                            </div>
                          )}
                      </div>
                    )}

                    {/* Items Table */}
                    <div className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-700">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-neutral-50 dark:bg-neutral-900/50 uppercase tracking-wider text-neutral-500 font-bold border-b border-neutral-200 dark:border-neutral-700">
                          <tr>
                            <th className="p-3">Scanned Text / Item</th>
                            <th className="p-3">Matched Ingredient</th>
                            <th className="p-3">Quantity & Unit</th>
                            <th className="p-3">Rate (₹)</th>
                            <th className="p-3">Line Total (₹)</th>
                            <th className="p-3">Rate Variance</th>
                            <th className="p-3 text-center w-14">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                          {editableItems.map((item, idx) => (
                            <tr key={idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-700/30">
                              <td className="p-3">
                                {item.isNewIngredient || !item.matchedIngredientId ? (
                                  <input
                                    type="text"
                                    value={item.rawScannedText}
                                    onChange={(e) => handleItemChange(idx, 'rawScannedText', e.target.value)}
                                    placeholder="Ingredient name"
                                    className="w-full min-w-[130px] px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20 text-neutral-900 dark:text-white font-bold text-xs focus:ring-1 focus:ring-amber-500"
                                  />
                                ) : (
                                  <span className="font-bold text-neutral-900 dark:text-white">
                                    {item.rawScannedText}
                                  </span>
                                )}
                              </td>
                              <td className="p-3">
                                <select
                                  value={item.matchedIngredientId || ''}
                                  onChange={(e) => {
                                    const val = e.target.value ? Number(e.target.value) : undefined;
                                    const matched = ingredients.find((ing) => ing.id === val);
                                    handleItemChange(idx, 'matchedIngredientId', val);
                                    if (matched) {
                                      handleItemChange(idx, 'matchedIngredientName', matched.ingredientName);
                                      handleItemChange(idx, 'unitName', matched.unitName);
                                    }
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-medium"
                                >
                                  <option value="">+ Add as New Ingredient</option>
                                  {ingredients.map((ing) => (
                                    <option key={ing.id} value={ing.id}>
                                      {ing.ingredientName} ({ing.unitName})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={item.quantity}
                                    onChange={(e) => handleItemChange(idx, 'quantity', parseFloat(e.target.value) || 0)}
                                    className="w-16 px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-bold"
                                  />
                                  {item.isNewIngredient && !item.matchedIngredientId ? (
                                    <select
                                      value={item.unitName || 'Kg'}
                                      onChange={(e) => handleItemChange(idx, 'unitName', e.target.value)}
                                      className="px-1.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold"
                                    >
                                      {['Kg', 'Gm', 'Ltr', 'Ml', 'Pcs', 'Box', 'Bag', 'Can', 'Tin'].map((u) => (
                                        <option key={u} value={u}>{u}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="text-neutral-500 font-semibold">{item.unitName}</span>
                                  )}
                                </div>
                                {item.unitConversionNote && (
                                  <p className="mt-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                                    {item.unitConversionNote}
                                  </p>
                                )}
                              </td>
                              <td className="p-3">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.ratePerUnit}
                                  onChange={(e) => handleItemChange(idx, 'ratePerUnit', parseFloat(e.target.value) || 0)}
                                  className="w-20 px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 font-bold"
                                />
                              </td>
                              <td className="p-3 font-bold text-neutral-900 dark:text-white">
                                ₹{item.lineTotal.toFixed(2)}
                              </td>
                              <td className="p-3">
                                {item.priceDifferencePercent !== undefined && item.priceDifferencePercent !== 0 ? (
                                  <span
                                    className={`inline-flex items-center gap-0.5 font-bold ${
                                      item.priceDifferencePercent > 0
                                        ? 'text-red-500'
                                        : 'text-emerald-500'
                                    }`}
                                  >
                                    {item.priceDifferencePercent > 0 ? (
                                      <ArrowUpRight className="w-3 h-3" />
                                    ) : (
                                      <ArrowDownRight className="w-3 h-3" />
                                    )}
                                    {Math.abs(item.priceDifferencePercent)}%
                                  </span>
                                ) : (
                                  <span className="text-neutral-400">Baseline</span>
                                )}
                              </td>
                              <td className="p-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItemRow(idx)}
                                  className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                                  title="Remove line item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-neutral-50 dark:bg-neutral-900/50 font-bold border-t border-neutral-200 dark:border-neutral-700">
                          <tr>
                            <td colSpan={4} className="p-3 text-right">
                              Total Calculated Amount:
                            </td>
                            <td colSpan={3} className="p-3 text-sm text-amber-600 dark:text-amber-400 font-black">
                              ₹{totalCalculatedBill.toFixed(2)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Add Missing Line Item Button */}
                    <button
                      type="button"
                      onClick={handleAddNewItemRow}
                      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl border-2 border-dashed border-amber-300 dark:border-amber-700/60 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/20 font-bold text-xs transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Add Missing Line Item (Manual Entry)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: RAW INGREDIENTS MASTER */}
          {activeTab === 'ingredients' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setIngredientPage(1);
                    }}
                    placeholder="Search raw ingredients, chicken, paneer, tomatoes..."
                    className="w-full pl-9 pr-9 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs sm:text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  {searchTerm && (
                    <button
                      onClick={() => {
                        setSearchTerm('');
                        setIngredientPage(1);
                      }}
                      className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                      title="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={ingredientPageSize}
                    onChange={(e) => {
                      setIngredientPageSize(Number(e.target.value));
                      setIngredientPage(1);
                    }}
                    className="px-2.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    title="Ingredients per page"
                  >
                    <option value={15}>15 / page</option>
                    <option value={25}>25 / page</option>
                    <option value={50}>50 / page</option>
                    <option value={0}>All</option>
                  </select>
                  <button
                    onClick={() => setShowAddModal(true)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    Add Ingredient
                  </button>
                  <button
                    onClick={() => {
                      if (ingredients.length > 0) {
                        setWasteIngredientId(ingredients[0].id);
                        setShowWasteModal(true);
                      }
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 font-bold text-xs shadow-sm"
                  >
                    <Trash2 className="w-4 h-4" />
                    Log Waste
                  </button>
                </div>
              </div>

              {/* Ingredients Table */}
              <div className="overflow-x-auto rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/50 uppercase tracking-wider text-neutral-500 font-bold border-b border-neutral-200 dark:border-neutral-700">
                    <tr>
                      <th className="p-3.5">Raw Material</th>
                      <th className="p-3.5">Stock Level</th>
                      <th className="p-3.5">Stock Health Bar</th>
                      <th className="p-3.5">Reorder Level</th>
                      <th className="p-3.5">Unit Purchase Cost (₹)</th>
                      <th className="p-3.5">Total Valuation (₹)</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                    {ingredientsLoading ? (
                      <tr>
                        <td colSpan={7} className="p-0">
                          <InventoryTableSkeleton rows={6} />
                        </td>
                      </tr>
                    ) : ingredients.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-neutral-500 font-medium">
                          {searchTerm ? `No raw ingredients match "${searchTerm}".` : 'No raw materials added yet.'}
                        </td>
                      </tr>
                    ) : (
                      pagedIngredients.map((item) => {
                      const isLow = item.currentStock <= item.minimumReorderLevel;
                      const ratio = item.minimumReorderLevel > 0 
                        ? Math.min(100, Math.round((item.currentStock / (item.minimumReorderLevel * 2)) * 100))
                        : 100;

                      return (
                        <tr key={item.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-700/30">
                          <td className="p-3.5 font-bold text-neutral-900 dark:text-white">
                            {item.ingredientName}
                          </td>
                          <td className="p-3.5 font-extrabold text-neutral-900 dark:text-white">
                            {item.currentStock} {item.unitName}
                          </td>
                          <td className="p-3.5 w-44">
                            <div className="space-y-1">
                              <div className="w-full bg-neutral-100 dark:bg-neutral-700 h-2 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    isLow ? 'bg-rose-500' : ratio < 70 ? 'bg-amber-500' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${Math.max(8, ratio)}%` }}
                                />
                              </div>
                              <span className="text-[10px] text-neutral-400 font-semibold block">
                                {isLow ? 'Low Stock Warning' : `${ratio}% safety buffer`}
                              </span>
                            </div>
                          </td>
                          <td className="p-3.5 text-neutral-500">
                            {item.minimumReorderLevel} {item.unitName}
                          </td>
                          <td className="p-3.5 text-neutral-700 dark:text-neutral-300 font-medium">
                            ₹{item.lastPurchaseCostPerUnit} / {item.unitName}
                          </td>
                          <td className="p-3.5 font-bold text-neutral-900 dark:text-white">
                            ₹{(item.currentStock * item.lastPurchaseCostPerUnit).toFixed(2)}
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              onClick={() => {
                                setWasteIngredientId(item.id);
                                setShowWasteModal(true);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 border border-rose-200 dark:border-rose-800"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Waste
                            </button>
                          </td>
                        </tr>
                      );
                    }))}
                  </tbody>
                </table>
              </div>

              {/* Ingredients Pagination Footer */}
              {ingredientTotalCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                  <div className="text-neutral-500 dark:text-neutral-400 font-medium tabular-nums">
                    {ingredientPageSize === 0 ? (
                      <span>Showing all <strong>{ingredientTotalCount}</strong> ingredients</span>
                    ) : (
                      <span>
                        Showing{' '}
                        <strong>{(ingredientPage - 1) * ingredientPageSize + 1}</strong> –{' '}
                        <strong>{Math.min(ingredientPage * ingredientPageSize, ingredientTotalCount)}</strong> of{' '}
                        <strong>{ingredientTotalCount}</strong> ingredients
                      </span>
                    )}
                  </div>

                  {ingredientPageSize > 0 && totalIngredientPages > 1 && (
                    <div className="flex items-center gap-2 self-center sm:self-auto">
                      <button
                        onClick={() => setIngredientPage((p) => Math.max(1, p - 1))}
                        disabled={ingredientPage === 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      <span className="px-3 py-1 rounded-xl bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-mono font-bold text-xs tabular-nums">
                        {ingredientPage} / {totalIngredientPages}
                      </span>

                      <button
                        onClick={() => setIngredientPage((p) => Math.min(totalIngredientPages, p + 1))}
                        disabled={ingredientPage === totalIngredientPages}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DISH RECIPES & BOM */}
          {activeTab === 'recipes' && (() => {
            const totalDishesCount = recipeTotalCount > 0 ? recipeTotalCount : recipes.length;
            const configuredTotal = recipeConfiguredCount > 0 ? recipeConfiguredCount : recipes.filter((r) => r.ingredientsCount > 0).length;
            const coveragePercent = totalDishesCount > 0 ? Math.min(100, Math.round((configuredTotal / totalDishesCount) * 100)) : 0;

            const displayedRecipes = pagedRecipes.filter((dish) => {
              if (recipeStatusFilter === 'configured') return dish.ingredientsCount > 0;
              if (recipeStatusFilter === 'unconfigured') return dish.ingredientsCount === 0;
              if (recipeStatusFilter === 'lowMargin') return dish.ingredientsCount > 0 && dish.grossProfitMarginPercent < 55;
              return true;
            });

            return (
              <div className="space-y-5">
                {/* Studio Coverage & Filter Strip */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] shadow-xs space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2.5 rounded-2xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] shrink-0">
                        <ChefHat className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base sm:text-lg font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                          Dish Recipes & Bill of Materials
                        </h2>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                          Link portion weights and wastage buffers for real-time food costing & automatic KOT stock depletion.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-[260px]">
                      <div className="flex-1 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[#64748B] dark:text-[#94A3B8]">BOM Menu Coverage</span>
                          <span className="text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                            {configuredTotal} / {totalDishesCount} ({coveragePercent}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#F2EFEA] dark:bg-[#11151B] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#FF7E0F] to-[#087A50] transition-all duration-500"
                            style={{ width: `${coveragePercent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Search + Status Pills + Page Size */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-[#F0EDE8] dark:border-[#26323E]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All Dishes' },
                          { id: 'configured', label: 'Linked BOM' },
                          { id: 'unconfigured', label: 'Needs BOM' },
                          { id: 'lowMargin', label: 'Margin < 55%' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRecipeStatusFilter(tab.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                            recipeStatusFilter === tab.id
                              ? 'bg-[#172033] text-white dark:bg-[#F8FAFC] dark:text-[#172033] shadow-2xs'
                              : 'bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] dark:text-[#94A3B8] hover:text-[#172033] dark:hover:text-white border border-[#E8E5DF] dark:border-[#26323E]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 flex-1 md:max-w-md justify-end">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={recipeSearchTerm}
                          onChange={(e) => {
                            setRecipeSearchTerm(e.target.value);
                            setRecipePage(1);
                          }}
                          placeholder="Search dish, category, or ingredient..."
                          className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-xs text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#E87916]"
                        />
                        {recipeSearchTerm && (
                          <button
                            onClick={() => {
                              setRecipeSearchTerm('');
                              setRecipePage(1);
                            }}
                            className="absolute right-2.5 top-2 text-[#94A3B8] hover:text-[#172033] dark:hover:text-white"
                            title="Clear search"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <select
                        value={recipePageSize}
                        onChange={(e) => {
                          setRecipePageSize(Number(e.target.value));
                          setRecipePage(1);
                        }}
                        className="px-2.5 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-xs font-bold text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#E87916]"
                        title="Dishes per page"
                      >
                        <option value={9}>9 / page</option>
                        <option value={12}>12 / page</option>
                        <option value={24}>24 / page</option>
                        <option value={0}>All</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Recipe Cards Grid */}
                {recipesLoading ? (
                  <DirectoryGridSkeleton count={6} />
                ) : displayedRecipes.length === 0 ? (
                  <div className="p-10 text-center rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] font-medium space-y-2">
                    <ChefHat className="w-8 h-8 mx-auto text-[#94A3B8]" />
                    <p className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                      {recipeSearchTerm
                        ? `No recipes match "${recipeSearchTerm}".`
                        : recipeStatusFilter !== 'all'
                        ? 'No dishes on this page match the selected filter.'
                        : 'No menu dishes found.'}
                    </p>
                    {recipeStatusFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setRecipeStatusFilter('all')}
                        className="text-xs font-bold text-[#E87916] hover:underline"
                      >
                        Show all dishes
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {displayedRecipes.map((dish) => {
                      const isConfigured = dish.ingredientsCount > 0;
                      const margin = dish.grossProfitMarginPercent || 0;
                      const foodCostShare = dish.price > 0 ? Math.min(100, Math.round((dish.totalRecipeCost / dish.price) * 100)) : 0;
                      const marginTone =
                        margin >= 65
                          ? { text: 'text-[#087A50] dark:text-emerald-400', bar: 'bg-[#087A50]', pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20' }
                          : margin >= 45
                          ? { text: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-500', pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20' }
                          : { text: 'text-[#DC2626] dark:text-rose-400', bar: 'bg-[#DC2626]', pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20' };

                      return (
                        <div
                          key={dish.menuItemId}
                          className={`group rounded-3xl bg-white dark:bg-[#161B22] border transition-all duration-200 flex flex-col justify-between overflow-hidden shadow-2xs hover:shadow-md ${
                            isConfigured
                              ? 'border-[#E8E5DF] dark:border-[#26323E] hover:border-[#E87916]/60'
                              : 'border-dashed border-[#D6D1C8] dark:border-[#303B4A] hover:border-violet-400'
                          }`}
                        >
                          {/* Top Accent & Header */}
                          <div className="p-5 pb-4 space-y-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                  {dish.categoryName && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] dark:text-[#94A3B8] border border-[#E8E5DF] dark:border-[#26323E]">
                                      {dish.categoryName}
                                    </span>
                                  )}
                                  {isConfigured ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-[#087A50] dark:text-emerald-400 border border-emerald-500/20">
                                      <Check className="w-3 h-3" />
                                      {dish.ingredientsCount} Linked
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                                      Needs BOM
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-extrabold text-base text-[#172033] dark:text-[#F8FAFC] leading-snug truncate" title={dish.menuItemName}>
                                  {dish.menuItemName}
                                </h3>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] block">
                                  Menu Price
                                </span>
                                <span className="font-black text-lg text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                                  ₹{dish.price}
                                </span>
                              </div>
                            </div>

                            {/* Food Cost vs Gross Margin Visual Meter */}
                            <div className="p-3 rounded-2xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#EFECE6] dark:border-[#222B36] space-y-2">
                              <div className="flex items-center justify-between text-xs tabular-nums">
                                <div>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                                    Food Cost / Plate
                                  </span>
                                  <span className="font-black text-sm text-[#172033] dark:text-[#F8FAFC]">
                                    {isConfigured ? `₹${dish.totalRecipeCost.toFixed(2)}` : '—'}
                                    {isConfigured && dish.price > 0 && (
                                      <span className="ml-1 text-[10px] font-semibold text-[#64748B]">
                                        ({foodCostShare}%)
                                      </span>
                                    )}
                                  </span>
                                </div>

                                <div className="text-right">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                                    Gross Margin
                                  </span>
                                  {isConfigured ? (
                                    <span className={`font-black text-sm ${marginTone.text}`}>
                                      {margin}%
                                    </span>
                                  ) : (
                                    <span className="text-xs font-semibold text-[#94A3B8]">Not calculated</span>
                                  )}
                                </div>
                              </div>

                              <div className="h-1.5 rounded-full bg-[#E8E5DF] dark:bg-[#1E2630] overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${isConfigured ? marginTone.bar : 'bg-transparent'}`}
                                  style={{ width: `${isConfigured ? Math.max(6, Math.min(100, margin)) : 0}%` }}
                                />
                              </div>
                            </div>

                            {/* Ingredients Preview Chips */}
                            {isConfigured && dish.ingredients && dish.ingredients.length > 0 ? (
                              <div className="space-y-1.5">
                                <span className="font-bold text-[#94A3B8] uppercase tracking-wider text-[10px] block">
                                  Recipe Components
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {dish.ingredients.slice(0, 4).map((ing, i) => (
                                    <span
                                      key={i}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] text-[#172033] dark:text-[#E2E8F0] text-[11px] font-semibold tabular-nums"
                                    >
                                      <span className="truncate max-w-[110px]">{ing.ingredientName}</span>
                                      <span className="text-[#E87916] font-bold">
                                        {ing.quantityRequired} {normalizeUnitName(ing.unitName)}
                                      </span>
                                    </span>
                                  ))}
                                  {dish.ingredients.length > 4 && (
                                    <span className="px-2 py-1 rounded-lg bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] text-[11px] font-bold self-center">
                                      +{dish.ingredients.length - 4} more
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="p-3 rounded-2xl border border-dashed border-[#E2DDD4] dark:border-[#2B3644] text-center text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                                Add raw materials or click <strong>AI Suggest</strong> to auto-build portion weights.
                              </div>
                            )}
                          </div>

                          {/* Footer Actions */}
                          <div className="px-5 py-3.5 bg-[#FAF9F6] dark:bg-[#12161D] border-t border-[#EFECE6] dark:border-[#222B36] flex items-center gap-2">
                            <button
                              onClick={() => openRecipeConfig(dish)}
                              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#1C232E] hover:bg-[#172033] hover:text-white dark:hover:bg-[#E87916] text-[#172033] dark:text-white border border-[#E8E5DF] dark:border-[#2A3644] transition-all shadow-2xs"
                            >
                              <Sliders className="w-3.5 h-3.5" />
                              {isConfigured ? 'Edit BOM' : 'Configure BOM'}
                            </button>

                            {!isConfigured ? (
                              <button
                                type="button"
                                onClick={() => handleAiSuggestRecipe(dish)}
                                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-700 text-white shadow-2xs transition-all"
                                title="Auto-suggest starter ingredients & portion weights with AI"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                AI Suggest
                              </button>
                            ) : (
                              <button
                                onClick={() => handleSimulateCook(dish)}
                                disabled={simulatingDishId === dish.menuItemId}
                                title="Simulate cooking 1 plate to immediately deduct constituent raw materials"
                                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#FFF4E8] hover:bg-[#FFEBD6] dark:bg-amber-500/10 dark:hover:bg-amber-500/20 text-[#C95E00] dark:text-amber-400 border border-[#FCD9B6] dark:border-amber-500/20 transition-all disabled:opacity-40"
                              >
                                {simulatingDishId === dish.menuItemId ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Flame className="w-3.5 h-3.5 text-[#E87916]" />
                                )}
                                Cook 1
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

              {/* Recipes Pagination Footer */}
              {recipeTotalCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                  <div className="text-neutral-500 dark:text-neutral-400 font-medium tabular-nums">
                    {recipePageSize === 0 ? (
                      <span>Showing all <strong>{recipeTotalCount}</strong> dishes</span>
                    ) : (
                      <span>
                        Showing{' '}
                        <strong>{(recipePage - 1) * recipePageSize + 1}</strong> –{' '}
                        <strong>{Math.min(recipePage * recipePageSize, recipeTotalCount)}</strong> of{' '}
                        <strong>{recipeTotalCount}</strong> dishes
                      </span>
                    )}
                  </div>

                  {recipePageSize > 0 && totalRecipePages > 1 && (
                    <div className="flex items-center gap-2 self-center sm:self-auto">
                      <button
                        onClick={() => setRecipePage((p) => Math.max(1, p - 1))}
                        disabled={recipePage === 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      <span className="px-3 py-1 rounded-xl bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-mono font-bold text-xs tabular-nums">
                        {recipePage} / {totalRecipePages}
                      </span>

                      <button
                        onClick={() => setRecipePage((p) => Math.min(totalRecipePages, p + 1))}
                        disabled={recipePage === totalRecipePages}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
              </div>
            );
          })()}

          {/* TAB 4: STOCK MOVEMENT LEDGER (360° AUDIT TRAIL) */}
          {activeTab === 'movements' && (
            <div className="space-y-6">
              {/* Header Title & Quick Export Actions */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-3xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
                <div>
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                      <Activity className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-neutral-900 dark:text-white tracking-tight">
                        Stock Movement & Velocity Ledger
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium flex items-center gap-1.5 flex-wrap">
                        <span>Real-time 360° audit timeline across purchases, KOT orders, and loss.</span>
                        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-neutral-400 dark:text-neutral-500">
                          Press <kbd className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-700 font-mono text-[10px] text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">/</kbd> to search
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Density Toggle (Compact vs Comfortable) */}
                  <button
                    onClick={() => setLedgerDensity((prev) => (prev === 'comfortable' ? 'compact' : 'comfortable'))}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/50 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-xs font-bold text-neutral-700 dark:text-neutral-200 transition-all shadow-sm"
                    title={`Switch to ${ledgerDensity === 'comfortable' ? 'Compact' : 'Comfortable'} row density`}
                  >
                    {ledgerDensity === 'comfortable' ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5 text-neutral-500" />
                        <span className="hidden sm:inline">Compact</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5 text-neutral-500" />
                        <span className="hidden sm:inline">Comfortable</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => setMovementSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/50 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-xs font-bold text-neutral-700 dark:text-neutral-200 transition-all shadow-sm"
                    title="Toggle Date Sort Order"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-neutral-500" />
                    <span>{movementSortOrder === 'desc' ? 'Newest' : 'Oldest'}</span>
                  </button>

                  <button
                    onClick={handleExportLedgerCsv}
                    disabled={ledgerTotalCount === 0 || movementLoading}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-sm shadow-emerald-500/20"
                    title="Export Ledger to CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV ({ledgerTotalCount > 1000 ? 'Top 1,000' : ledgerTotalCount})</span>
                  </button>

                  <button
                    onClick={() => loadMovements()}
                    className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 transition-all"
                    title="Refresh Movement Ledger"
                  >
                    <RefreshCw className={`w-4 h-4 ${movementLoading ? 'animate-spin text-blue-500' : ''}`} />
                  </button>
                </div>
              </div>

              {/* 4 VELOCITY KPI SUMMARY CARDS (WITH SHIMMER SKELETONS) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {movementLoading ? (
                  // KPI Shimmer Skeletons
                  [...Array(4)].map((_, i) => (
                    <div
                      key={i}
                      className="rounded-3xl p-5 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 animate-pulse space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="h-3 w-24 bg-neutral-200 dark:bg-neutral-700 rounded-md" />
                        <div className="w-8 h-8 rounded-2xl bg-neutral-200 dark:bg-neutral-700" />
                      </div>
                      <div className="h-7 w-32 bg-neutral-200 dark:bg-neutral-700 rounded-lg" />
                      <div className="mt-2 flex justify-between">
                        <div className="h-3 w-20 bg-neutral-200 dark:bg-neutral-700 rounded-md" />
                        <div className="h-3 w-12 bg-neutral-200 dark:bg-neutral-700 rounded-md" />
                      </div>
                    </div>
                  ))
                ) : (
                  <>
                    {/* 1. Purchases / Restock */}
                    <div
                      onClick={() => setMovementTypeFilter(movementTypeFilter === 'Purchase' ? 'All' : 'Purchase')}
                      className={`cursor-pointer group relative overflow-hidden rounded-3xl p-5 border transition-all ${
                        movementTypeFilter === 'Purchase'
                          ? 'bg-emerald-500/15 border-emerald-500 ring-2 ring-emerald-500/20 shadow-lg shadow-emerald-500/10'
                          : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 hover:border-emerald-500/50 hover:shadow-md'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                          Inward Purchases
                        </span>
                        <div className="p-2 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 group-hover:scale-110 transition-transform">
                          <PackageCheck className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums">
                        +₹{ledgerStats.totalPurchasedValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                        <span>{ledgerStats.purchaseCount} Inward Bill Batches</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          Stock +
                        </span>
                      </div>
                    </div>

                    {/* 2. Kitchen KOT Depletion */}
                    <div
                      onClick={() => setMovementTypeFilter(movementTypeFilter === 'Sale_KOT' ? 'All' : 'Sale_KOT')}
                      className={`cursor-pointer group relative overflow-hidden rounded-3xl p-5 border transition-all ${
                        movementTypeFilter === 'Sale_KOT'
                          ? 'bg-blue-500/15 border-blue-500 ring-2 ring-blue-500/20 shadow-lg shadow-blue-500/10'
                          : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 hover:border-blue-500/50 hover:shadow-md'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          Cooked in Orders (KOT)
                        </span>
                        <div className="p-2 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 group-hover:scale-110 transition-transform">
                          <ChefHat className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-blue-600 dark:text-blue-400 tracking-tight tabular-nums">
                        -₹{ledgerStats.totalCookedValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                        <span>{ledgerStats.cookedCount} Recipe Depletions</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          Order Use
                        </span>
                      </div>
                    </div>

                    {/* 3. Kitchen Spoilage & Loss */}
                    <div
                      onClick={() => setMovementTypeFilter(movementTypeFilter === 'Waste' ? 'All' : 'Waste')}
                      className={`cursor-pointer group relative overflow-hidden rounded-3xl p-5 border transition-all ${
                        movementTypeFilter === 'Waste'
                          ? 'bg-rose-500/15 border-rose-500 ring-2 ring-rose-500/20 shadow-lg shadow-rose-500/10'
                          : 'bg-white dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700 hover:border-rose-500/50 hover:shadow-md'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                          Kitchen Loss & Spoilage
                        </span>
                        <div className="p-2 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 group-hover:scale-110 transition-transform">
                          <Trash2 className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="text-2xl font-black text-rose-600 dark:text-rose-400 tracking-tight tabular-nums">
                        -₹{ledgerStats.totalWasteValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                        <span>{ledgerStats.wasteCount} Waste Incidents</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400">
                          Loss -
                        </span>
                      </div>
                    </div>

                    {/* 4. Net Velocity Balance */}
                    <div
                      onClick={() => setMovementTypeFilter('All')}
                      className="cursor-pointer group relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-neutral-900 via-neutral-900 to-neutral-800 text-white dark:from-neutral-800 dark:via-neutral-800 dark:to-neutral-900 border border-neutral-700 shadow-md hover:shadow-lg transition-all"
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[11px] font-black uppercase tracking-wider text-neutral-400">
                          Net Material Velocity
                        </span>
                        <div className="p-2 rounded-2xl bg-white/10 text-white border border-white/10 group-hover:scale-110 transition-transform">
                          <Scale className="w-4 h-4" />
                        </div>
                      </div>
                      <div
                        className={`text-2xl font-black tracking-tight tabular-nums ${
                          ledgerStats.netValueDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {ledgerStats.netValueDelta >= 0 ? '+' : ''}₹
                        {ledgerStats.netValueDelta.toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-neutral-400 font-medium">
                        <span>{ledgerStats.totalCount} Total Timeline Events</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/10 text-white">
                          Balance Flow
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* FILTER BAR & SEARCH CONTROLS */}
              <div className="space-y-3 p-4 sm:p-5 rounded-3xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 shadow-sm">
                {/* Movement Type Filter Chips */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 mr-1 flex items-center gap-1">
                    <Filter className="w-3.5 h-3.5" /> Channel:
                  </span>

                  <button
                    onClick={() => setMovementTypeFilter('All')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      movementTypeFilter === 'All'
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-sm'
                        : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'
                    }`}
                  >
                    <span>All Movements</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                        movementTypeFilter === 'All'
                          ? 'bg-white/20 text-white dark:bg-neutral-900/20 dark:text-neutral-900 font-black'
                          : 'bg-neutral-200 dark:bg-neutral-600 text-neutral-700 dark:text-neutral-200'
                      }`}
                    >
                      {ledgerStats.totalCount}
                    </span>
                  </button>

                  <button
                    onClick={() => setMovementTypeFilter('Sale_KOT')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      movementTypeFilter === 'Sale_KOT'
                        ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                        : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20'
                    }`}
                  >
                    <ChefHat className="w-3.5 h-3.5" />
                    <span>Cooked in Orders</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-blue-500/20 font-black">
                      {ledgerStats.cookedCount}
                    </span>
                  </button>

                  <button
                    onClick={() => setMovementTypeFilter('Purchase')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      movementTypeFilter === 'Purchase'
                        ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/25'
                        : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                    }`}
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>Inward Vendor Bills</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-emerald-500/20 font-black">
                      {ledgerStats.purchaseCount}
                    </span>
                  </button>

                  <button
                    onClick={() => setMovementTypeFilter('Waste')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      movementTypeFilter === 'Waste'
                        ? 'bg-rose-600 text-white shadow-sm shadow-rose-500/25'
                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Spoilage / Waste</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-rose-500/20 font-black">
                      {ledgerStats.wasteCount}
                    </span>
                  </button>

                  <button
                    onClick={() => setMovementTypeFilter('Adjustment')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      movementTypeFilter === 'Adjustment'
                        ? 'bg-purple-600 text-white shadow-sm shadow-purple-500/25'
                        : 'bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Audit Adjustments</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums bg-purple-500/20 font-black">
                      {ledgerStats.adjustmentCount}
                    </span>
                  </button>
                </div>

                {/* Search & Ingredient Scope Row & Page Size */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-700/60">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                    <input
                      ref={movementSearchInputRef}
                      type="text"
                      value={movementSearchTerm}
                      onChange={(e) => setMovementSearchTerm(e.target.value)}
                      placeholder="Search by ingredient, invoice #, KOT #, notes..."
                      className="w-full pl-9 pr-10 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-xs sm:text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {movementSearchTerm ? (
                      <button
                        onClick={() => setMovementSearchTerm('')}
                        className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                        title="Clear Search (Esc)"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <div className="absolute right-2.5 top-2.5 pointer-events-none">
                        <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-neutral-400 bg-neutral-200 dark:bg-neutral-800 rounded border border-neutral-300 dark:border-neutral-700">
                          /
                        </kbd>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Raw Material Dropdown */}
                    <div className="relative">
                      <select
                        value={movementIngredientFilter}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setMovementIngredientFilter(val);
                          setLedgerPage(1);
                        }}
                        className="pl-3 pr-8 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-800 dark:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value={0}>All Raw Materials ({ingredients.length})</option>
                        {ingredients.map((ing) => (
                          <option key={ing.id} value={ing.id}>
                            {ing.ingredientName} ({ing.currentStock} {ing.unitName})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Page Size Selector */}
                    <select
                      value={ledgerPageSize}
                      onChange={(e) => {
                        setLedgerPageSize(Number(e.target.value));
                        setLedgerPage(1);
                      }}
                      className="px-2.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      title="Items per page"
                    >
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                      <option value={100}>100 / page</option>
                      <option value={0}>All items</option>
                    </select>

                    {movementIngredientFilter > 0 && (
                      <button
                        onClick={() => {
                          setMovementIngredientFilter(0);
                          setLedgerPage(1);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-[11px] font-bold text-neutral-700 dark:text-neutral-200 transition-all"
                        title="Clear Ingredient Filter"
                      >
                        <X className="w-3.5 h-3.5 text-neutral-500" />
                        Clear Scope
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* ACTIVE FILTER BADGE NOTIFICATION */}
              {movementIngredientFilter > 0 && (
                <div className="flex items-center justify-between p-3 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-700 dark:text-blue-300">
                  <div className="flex items-center gap-2 font-medium">
                    <Info className="w-4 h-4 text-blue-500 shrink-0" />
                    <span>
                      Viewing dedicated audit trail for{' '}
                      <strong>
                        {ingredients.find((i) => i.id === movementIngredientFilter)?.ingredientName || 'selected ingredient'}
                      </strong>
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      setMovementIngredientFilter(0);
                      setLedgerPage(1);
                    }}
                    className="font-bold underline hover:no-underline"
                  >
                    View All Materials
                  </button>
                </div>
              )}

              {/* ZERO-CLS SHIMMER LOADING SKELETON */}
              {movementLoading ? (
                <div className="space-y-3">
                  {/* Desktop skeleton */}
                  <div className="hidden lg:block rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-6 space-y-4 animate-pulse">
                    <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-full" />
                    {[...Array(6)].map((_, i) => (
                      <div key={i} className="h-8 bg-neutral-100 dark:bg-neutral-700/50 rounded w-full" />
                    ))}
                  </div>

                  {/* Mobile skeleton */}
                  <div className="block lg:hidden space-y-3">
                    {[...Array(4)].map((_, i) => (
                      <div
                        key={i}
                        className="rounded-2xl p-4 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 animate-pulse space-y-3"
                      >
                        <div className="flex justify-between items-center">
                          <div className="h-4 w-28 bg-neutral-200 dark:bg-neutral-700 rounded-md" />
                          <div className="h-4 w-20 bg-neutral-200 dark:bg-neutral-700 rounded-md" />
                        </div>
                        <div className="h-6 w-44 bg-neutral-200 dark:bg-neutral-700 rounded-lg" />
                        <div className="h-10 bg-neutral-100 dark:bg-neutral-700/40 rounded-xl" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : paginatedMovements.length === 0 ? (
                /* EMPTY STATE */
                <div className="p-12 text-center rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm">
                  <div className="flex flex-col items-center justify-center gap-3 max-w-sm mx-auto">
                    <div className="p-3.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-400">
                      <Layers className="w-8 h-8" />
                    </div>
                    <h4 className="text-sm font-bold text-neutral-800 dark:text-neutral-200">
                      No stock movement records found
                    </h4>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center">
                      No inventory transactions match your selected filter or search keyword.
                    </p>
                    {(movementTypeFilter !== 'All' || movementSearchTerm || movementIngredientFilter > 0) && (
                      <button
                        onClick={() => {
                          setMovementTypeFilter('All');
                          setMovementSearchTerm('');
                          setMovementIngredientFilter(0);
                          setLedgerPage(1);
                        }}
                        className="mt-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-all shadow-sm"
                      >
                        Reset All Filters
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* VIEW A: DESKTOP DATA-GRID (HIDDEN < LG) */}
                  <div className="hidden lg:block overflow-x-auto rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 backdrop-blur-md bg-neutral-50/95 dark:bg-neutral-900/90 uppercase tracking-wider text-neutral-500 font-bold border-b border-neutral-200 dark:border-neutral-700 text-[11px]">
                        <tr>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Date & Time</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Channel / Type</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Raw Material</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Flow Delta</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Stock After</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Unit Rate</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Line Value (₹)</th>
                          <th className={ledgerDensity === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}>Audit Reference & Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                        {paginatedMovements.map((log) => {
                          const isOutflow = log.quantity < 0;
                          const lineTotal = Math.round(Math.abs(log.quantity) * (log.costPerUnitAtMovement || 0) * 100) / 100;
                          const isCopied = copiedRefId === log.referenceId;
                          return (
                            <tr
                              key={log.id}
                              className={`hover:bg-neutral-50/70 dark:hover:bg-neutral-700/30 transition-colors group ${
                                ledgerDensity === 'compact' ? 'text-[11px]' : 'text-xs'
                              }`}
                            >
                              {/* 1. Date & Time */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} text-neutral-600 dark:text-neutral-400 font-medium whitespace-nowrap`}>
                                <div className="flex flex-col">
                                  <span className="font-bold text-neutral-900 dark:text-white tabular-nums">
                                    {log.createdDateUtc
                                      ? new Date(log.createdDateUtc).toLocaleDateString('en-IN', {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric',
                                        })
                                      : '—'}
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-neutral-400">
                                    {log.createdDateUtc
                                      ? new Date(log.createdDateUtc).toLocaleTimeString('en-IN', {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })
                                      : ''}
                                  </span>
                                </div>
                              </td>

                              {/* 2. Channel / Movement Type */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} whitespace-nowrap`}>
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                    log.movementType === 'Purchase'
                                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                                      : log.movementType === 'Sale_KOT'
                                      ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20'
                                      : log.movementType === 'Waste'
                                      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20'
                                      : 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20'
                                  }`}
                                >
                                  {log.movementType === 'Sale_KOT' ? (
                                    <>
                                      <ChefHat className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                      <span>Kitchen KOT</span>
                                    </>
                                  ) : log.movementType === 'Purchase' ? (
                                    <>
                                      <PackageCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                      <span>Inward Bill</span>
                                    </>
                                  ) : log.movementType === 'Waste' ? (
                                    <>
                                      <Trash2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                      <span>Spoilage / Loss</span>
                                    </>
                                  ) : (
                                    <>
                                      <SlidersHorizontal className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                                      <span>{log.movementType}</span>
                                    </>
                                  )}
                                </span>
                              </td>

                              {/* 3. Raw Material (with 1-click filter isolate) */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'}`}>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-neutral-900 dark:text-white">
                                    {log.ingredientName}
                                  </span>
                                  {movementIngredientFilter !== log.ingredientId && (
                                    <button
                                      onClick={() => {
                                        setMovementIngredientFilter(log.ingredientId);
                                        setLedgerPage(1);
                                      }}
                                      className="opacity-0 group-hover:opacity-100 p-1 rounded-md bg-neutral-100 dark:bg-neutral-700 text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 transition-opacity"
                                      title={`Isolate ${log.ingredientName} audit trail`}
                                    >
                                      <Filter className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </td>

                              {/* 4. Quantity Flow Delta */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} whitespace-nowrap`}>
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl font-mono font-black tabular-nums ${
                                    !isOutflow
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                      : log.movementType === 'Sale_KOT'
                                      ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                                  }`}
                                >
                                  {!isOutflow && '+'}
                                  {log.quantity} {log.unitName}
                                </span>
                              </td>

                              {/* 5. Balance After */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} whitespace-nowrap font-bold text-neutral-900 dark:text-white`}>
                                <span className="px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-700/60 font-mono tabular-nums text-xs">
                                  {log.balanceAfterMovement} {log.unitName}
                                </span>
                              </td>

                              {/* 6. Unit Cost */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} whitespace-nowrap text-neutral-600 dark:text-neutral-300 font-medium tabular-nums font-mono`}>
                                {log.costPerUnitAtMovement > 0 ? `₹${log.costPerUnitAtMovement}/${log.unitName}` : '—'}
                              </td>

                              {/* 7. Line Value (Financial Impact) */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} whitespace-nowrap font-black font-mono tabular-nums`}>
                                {lineTotal > 0 ? (
                                  <span
                                    className={
                                      !isOutflow
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : log.movementType === 'Sale_KOT'
                                        ? 'text-blue-600 dark:text-blue-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }
                                  >
                                    {!isOutflow ? '+' : '-'}₹
                                    {lineTotal.toLocaleString('en-IN', {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                ) : (
                                  <span className="text-neutral-400 font-mono">—</span>
                                )}
                              </td>

                              {/* 8. Audit Reference & Notes */}
                              <td className={`${ledgerDensity === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5'} max-w-xs`}>
                                <div className="flex flex-col gap-1">
                                  {log.referenceId && (
                                    <div className="flex items-center gap-1 self-start">
                                      <button
                                        onClick={(e) => handleCopyRef(log.referenceId, e)}
                                        className="group/ref inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-700/80 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-[10px] font-mono font-bold text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600 transition-colors"
                                        title="Click to copy reference ID"
                                      >
                                        <span>{log.referenceId}</span>
                                        {isCopied ? (
                                          <Check className="w-3 h-3 text-emerald-500" />
                                        ) : (
                                          <Copy className="w-2.5 h-2.5 text-neutral-400 group-hover/ref:text-neutral-700 dark:group-hover/ref:text-neutral-200" />
                                        )}
                                      </button>
                                      {isCopied && (
                                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold animate-fade-in">
                                          Copied!
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  <span className="text-neutral-600 dark:text-neutral-300 text-xs truncate" title={log.notes || ''}>
                                    {log.notes || '—'}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* VIEW B: MOBILE & TABLET CARD TIMELINE (BLOCK < LG) */}
                  <div className="block lg:hidden space-y-3">
                    {paginatedMovements.map((log) => {
                      const isOutflow = log.quantity < 0;
                      const lineTotal = Math.round(Math.abs(log.quantity) * (log.costPerUnitAtMovement || 0) * 100) / 100;
                      const isCopied = copiedRefId === log.referenceId;
                      return (
                        <div
                          key={log.id}
                          className="rounded-2xl p-4 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700/80 shadow-xs space-y-3 transition-all hover:border-neutral-300 dark:hover:border-neutral-600"
                        >
                          {/* Card Header Row */}
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                log.movementType === 'Purchase'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                                  : log.movementType === 'Sale_KOT'
                                  ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20'
                                  : log.movementType === 'Waste'
                                  ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20'
                                  : 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20'
                              }`}
                            >
                              {log.movementType === 'Sale_KOT' ? (
                                <>
                                  <ChefHat className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                  <span>Kitchen KOT</span>
                                </>
                              ) : log.movementType === 'Purchase' ? (
                                <>
                                  <PackageCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                  <span>Inward Bill</span>
                                </>
                              ) : log.movementType === 'Waste' ? (
                                <>
                                  <Trash2 className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                  <span>Waste / Loss</span>
                                </>
                              ) : (
                                <>
                                  <SlidersHorizontal className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                                  <span>{log.movementType}</span>
                                </>
                              )}
                            </span>

                            <div className="text-[11px] font-mono tabular-nums text-neutral-400 flex items-center gap-1">
                              <span>
                                {log.createdDateUtc
                                  ? new Date(log.createdDateUtc).toLocaleDateString('en-IN', {
                                      day: '2-digit',
                                      month: 'short',
                                    })
                                  : '—'}
                              </span>
                              <span>•</span>
                              <span>
                                {log.createdDateUtc
                                  ? new Date(log.createdDateUtc).toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : ''}
                              </span>
                            </div>
                          </div>

                          {/* Material & Quantity Delta Row */}
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h4 className="font-bold text-neutral-900 dark:text-white text-sm truncate">
                                {log.ingredientName}
                              </h4>
                              {movementIngredientFilter !== log.ingredientId && (
                                <button
                                  onClick={() => {
                                    setMovementIngredientFilter(log.ingredientId);
                                    setLedgerPage(1);
                                  }}
                                  className="p-1 rounded-md bg-neutral-100 dark:bg-neutral-700 text-neutral-500 hover:text-blue-500"
                                  title="Filter this item"
                                >
                                  <Filter className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-mono font-black tabular-nums text-xs shrink-0 ${
                                !isOutflow
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                  : log.movementType === 'Sale_KOT'
                                  ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                              }`}
                            >
                              {!isOutflow && '+'}
                              {log.quantity} {log.unitName}
                            </span>
                          </div>

                          {/* Financials Strip */}
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-100 dark:border-neutral-700/50 text-xs font-mono tabular-nums">
                            <div className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400">
                              <span className="text-neutral-400">Stock After:</span>
                              <span className="font-bold text-neutral-800 dark:text-neutral-200">
                                {log.balanceAfterMovement} {log.unitName}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {log.costPerUnitAtMovement > 0 && (
                                <span className="text-neutral-400 text-[11px]">
                                  @ ₹{log.costPerUnitAtMovement}/{log.unitName}
                                </span>
                              )}
                              {lineTotal > 0 && (
                                <span
                                  className={`font-black ${
                                    !isOutflow
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : log.movementType === 'Sale_KOT'
                                      ? 'text-blue-600 dark:text-blue-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {!isOutflow ? '+' : '-'}₹
                                  {lineTotal.toLocaleString('en-IN', {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Reference ID & Notes Footer */}
                          {(log.referenceId || log.notes) && (
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-100 dark:border-neutral-700/50 text-xs">
                              {log.referenceId && (
                                <button
                                  onClick={(e) => handleCopyRef(log.referenceId, e)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-700/70 hover:bg-neutral-200 dark:hover:bg-neutral-600 text-[10px] font-mono font-bold text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600 transition-colors"
                                  title="Copy reference ID"
                                >
                                  <span>{log.referenceId}</span>
                                  {isCopied ? (
                                    <Check className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-2.5 h-2.5 text-neutral-400" />
                                  )}
                                </button>
                              )}
                              {log.notes && (
                                <span className="text-neutral-500 dark:text-neutral-400 text-[11px] truncate flex-1 text-right" title={log.notes}>
                                  {log.notes}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* PAGINATION CONTROLS FOOTER */}
                  {ledgerTotalCount > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                      <div className="text-neutral-500 dark:text-neutral-400 font-medium tabular-nums">
                        {ledgerPageSize === 0 ? (
                          <span>Showing all <strong>{ledgerTotalCount.toLocaleString()}</strong> transactions</span>
                        ) : (
                          <span>
                            Showing{' '}
                            <strong>{(ledgerPage - 1) * ledgerPageSize + 1}</strong> –{' '}
                            <strong>{Math.min(ledgerPage * ledgerPageSize, ledgerTotalCount)}</strong> of{' '}
                            <strong>{ledgerTotalCount.toLocaleString()}</strong> transactions
                          </span>
                        )}
                      </div>

                      {ledgerPageSize > 0 && ledgerTotalPages > 1 && (
                        <div className="flex items-center gap-2 self-center sm:self-auto">
                          <button
                            onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                            disabled={ledgerPage === 1}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Previous</span>
                          </button>

                          <span className="px-3 py-1 rounded-xl bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-mono font-bold text-xs tabular-nums">
                            {ledgerPage} / {ledgerTotalPages}
                          </span>

                          <button
                            onClick={() => setLedgerPage((p) => Math.min(ledgerTotalPages, p + 1))}
                            disabled={ledgerPage === ledgerTotalPages}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 5: SPOILAGE & WASTE LOGS */}
          {activeTab === 'waste' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={wasteSearchTerm}
                    onChange={(e) => {
                      setWasteSearchTerm(e.target.value);
                      setWastePage(1);
                    }}
                    placeholder="Search waste logs by ingredient, reason, or notes..."
                    className="w-full pl-9 pr-9 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs sm:text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  {wasteSearchTerm && (
                    <button
                      onClick={() => {
                        setWasteSearchTerm('');
                        setWastePage(1);
                      }}
                      className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                      title="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <select
                    value={wastePageSize}
                    onChange={(e) => {
                      setWastePageSize(Number(e.target.value));
                      setWastePage(1);
                    }}
                    className="px-2.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    title="Waste records per page"
                  >
                    <option value={15}>15 / page</option>
                    <option value={25}>25 / page</option>
                    <option value={50}>50 / page</option>
                    <option value={0}>All</option>
                  </select>

                  <button
                    onClick={() => {
                      if (ingredients.length > 0) {
                        setWasteIngredientId(ingredients[0].id);
                        setShowWasteModal(true);
                      }
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    Record Kitchen Loss
                  </button>
                </div>
              </div>

              {/* Waste Table */}
              <div className="overflow-x-auto rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/50 uppercase tracking-wider text-neutral-500 font-bold border-b border-neutral-200 dark:border-neutral-700">
                    <tr>
                      <th className="p-3.5">Logged Date</th>
                      <th className="p-3.5">Ingredient Name</th>
                      <th className="p-3.5">Quantity Wasted</th>
                      <th className="p-3.5">Unit Cost (₹)</th>
                      <th className="p-3.5">Financial Loss (₹)</th>
                      <th className="p-3.5">Reason</th>
                      <th className="p-3.5">Staff Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                    {wasteLoading ? (
                      <tr>
                        <td colSpan={7} className="p-0">
                          <InventoryTableSkeleton rows={6} />
                        </td>
                      </tr>
                    ) : wasteLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-neutral-500 font-medium">
                          No spoilage or waste records found. Use the &quot;Record Kitchen Loss&quot; button to track waste.
                        </td>
                      </tr>
                    ) : (
                      pagedWasteLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-700/30">
                          <td className="p-3.5 text-neutral-500 font-mono text-[11px]">
                            {log.loggedAtUtc
                              ? new Date(log.loggedAtUtc).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                          </td>
                          <td className="p-3.5 font-bold text-neutral-900 dark:text-white">
                            {log.ingredientName}
                          </td>
                          <td className="p-3.5 font-black text-sm text-rose-600 dark:text-rose-400">
                            -{log.quantityWasted} {log.unitName}
                          </td>
                          <td className="p-3.5 text-neutral-600 dark:text-neutral-400 font-medium">
                            ₹{log.costPerUnit} / {log.unitName}
                          </td>
                          <td className="p-3.5 font-black text-sm text-rose-600 dark:text-rose-400">
                            ₹{log.totalEstimatedLoss?.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                log.reason?.toLowerCase().includes('burn')
                                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                  : log.reason?.toLowerCase().includes('drop')
                                  ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20'
                                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                              }`}
                            >
                              {log.reason || 'Spoilage'}
                            </span>
                          </td>
                          <td className="p-3.5 text-neutral-600 dark:text-neutral-300 max-w-xs truncate">
                            {log.notes || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Waste Pagination Footer */}
              {wasteTotalCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                  <div className="text-neutral-500 dark:text-neutral-400 font-medium tabular-nums">
                    {wastePageSize === 0 ? (
                      <span>Showing all <strong>{wasteTotalCount}</strong> waste logs</span>
                    ) : (
                      <span>
                        Showing{' '}
                        <strong>{(wastePage - 1) * wastePageSize + 1}</strong> –{' '}
                        <strong>{Math.min(wastePage * wastePageSize, wasteTotalCount)}</strong> of{' '}
                        <strong>{wasteTotalCount}</strong> waste logs
                      </span>
                    )}
                  </div>

                  {wastePageSize > 0 && totalWastePages > 1 && (
                    <div className="flex items-center gap-2 self-center sm:self-auto">
                      <button
                        onClick={() => setWastePage((p) => Math.max(1, p - 1))}
                        disabled={wastePage === 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      <span className="px-3 py-1 rounded-xl bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-mono font-bold text-xs tabular-nums">
                        {wastePage} / {totalWastePages}
                      </span>

                      <button
                        onClick={() => setWastePage((p) => Math.min(totalWastePages, p + 1))}
                        disabled={wastePage === totalWastePages}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: INVOICES ARCHIVE */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-700">
                <div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Receipt className="w-5 h-5 text-amber-500" />
                    Scanned Invoice Archive
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Historical paper receipts, mandi parchis (कच्चा पर्चा) & dairy bills
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => loadHistory()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 transition-colors"
                    title="Refresh invoice records"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-500" />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={historySearchTerm}
                    onChange={(e) => {
                      setHistorySearchTerm(e.target.value);
                      setHistoryPage(1);
                    }}
                    placeholder="Search invoices by vendor, invoice #, ingredient..."
                    className="w-full pl-9 pr-9 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs sm:text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  {historySearchTerm && (
                    <button
                      onClick={() => {
                        setHistorySearchTerm('');
                        setHistoryPage(1);
                      }}
                      className="absolute right-2.5 top-2.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <select
                    value={historyPageSize}
                    onChange={(e) => {
                      setHistoryPageSize(Number(e.target.value));
                      setHistoryPage(1);
                    }}
                    className="px-2.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    title="Invoices per page"
                  >
                    <option value={10}>10 / page</option>
                    <option value={20}>20 / page</option>
                    <option value={50}>50 / page</option>
                    <option value={0}>All</option>
                  </select>

                  <div className="text-xs font-semibold text-neutral-500">
                    {historyTotalCount > 0 ? historyTotalCount : historyInvoices.length} invoices archived
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/50 uppercase tracking-wider text-neutral-500 font-bold border-b border-neutral-200 dark:border-neutral-700">
                    <tr>
                      <th className="p-3.5 w-10"></th>
                      <th className="p-3.5">Invoice #</th>
                      <th className="p-3.5">Vendor / Mandi Supplier</th>
                      <th className="p-3.5">Invoice Date</th>
                      <th className="p-3.5">Total Amount (₹)</th>
                      <th className="p-3.5">Items</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">AI Confidence</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                    {historyLoading ? (
                      <tr>
                        <td colSpan={9} className="p-0">
                          <InventoryTableSkeleton rows={6} />
                        </td>
                      </tr>
                    ) : historyInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-8 text-center text-neutral-500 font-medium">
                          {historySearchTerm ? 'No archived invoices match your search.' : 'No past scanned invoices found. Scan a bill to populate archive.'}
                        </td>
                      </tr>
                    ) : (
                      pagedHistoryInvoices.map((inv) => {
                        const isExpanded = expandedInvoiceId === inv.invoiceLogId;
                        const isDraft = inv.status?.toLowerCase() === 'draft';
                        return (
                          <React.Fragment key={inv.invoiceLogId}>
                            <tr
                              onClick={() => setExpandedInvoiceId(isExpanded ? null : inv.invoiceLogId)}
                              className={`cursor-pointer transition-colors ${
                                isExpanded
                                  ? 'bg-amber-500/5 dark:bg-amber-500/10'
                                  : 'hover:bg-neutral-50/50 dark:hover:bg-neutral-700/30'
                              } ${isDraft ? 'border-l-4 border-l-amber-500' : ''}`}
                            >
                              <td className="p-3.5 text-neutral-400">
                                {isExpanded ? (
                                  <ChevronUp className="w-4 h-4 text-amber-500" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </td>
                              <td className="p-3.5 font-bold text-neutral-900 dark:text-white font-mono">
                                {inv.invoiceNumber || `Slip #${inv.invoiceLogId}`}
                              </td>
                              <td className="p-3.5 font-bold text-neutral-800 dark:text-neutral-200">
                                {inv.vendorName || 'Mandi / Local Supplier'}
                              </td>
                              <td className="p-3.5 text-neutral-500">
                                {inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : '—'}
                              </td>
                              <td className="p-3.5 font-black text-sm text-neutral-900 dark:text-white">
                                ₹{inv.totalAmount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="p-3.5 text-neutral-600 dark:text-neutral-300 font-semibold">
                                {inv.items?.length || 0} line items
                              </td>
                              <td className="p-3.5">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                    isDraft
                                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  }`}
                                >
                                  {isDraft ? 'DRAFT' : 'CONFIRMED'}
                                </span>
                              </td>
                              <td className="p-3.5 text-neutral-500 font-semibold">
                                {Math.round((inv.confidenceScore || 0) * 100)}%
                              </td>
                              <td className="p-3.5 text-right space-x-2" onClick={(e) => e.stopPropagation()}>
                                {isDraft && (
                                  <button
                                    onClick={() => handleReviewDraftInvoice(inv)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm transition-all"
                                    title="Review & Approve Draft Invoice into Inventory Stock"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Review & Approve
                                  </button>
                                )}
                                {inv.scannedImageUrl && (
                                  <button
                                    onClick={() => setViewReceiptModalUrl(inv.scannedImageUrl || null)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors"
                                    title="View original scanned receipt image"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-neutral-500" />
                                    Slip
                                  </button>
                                )}
                                <button
                                  onClick={() => setExpandedInvoiceId(isExpanded ? null : inv.invoiceLogId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors"
                                >
                                  {isExpanded ? 'Hide' : 'Details'}
                                </button>
                              </td>
                            </tr>

                            {/* Expanded Row: Extracted Line Items Detail */}
                            {isExpanded && (
                              <tr className="bg-neutral-50/70 dark:bg-neutral-900/60">
                                <td colSpan={9} className="p-4 sm:p-6">
                                  <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-4 space-y-4 shadow-sm">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-100 dark:border-neutral-700">
                                      <div className="flex items-center gap-2">
                                        <FileText className="w-4 h-4 text-amber-500" />
                                        <h4 className="font-bold text-xs uppercase tracking-wider text-neutral-700 dark:text-neutral-200">
                                          Extracted Line Items Detail ({inv.items?.length || 0})
                                        </h4>
                                      </div>
                                      <div className="flex items-center gap-3">
                                        {inv.scannedImageUrl && (
                                          <button
                                            onClick={() => setViewReceiptModalUrl(inv.scannedImageUrl || null)}
                                            className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 hover:underline font-semibold"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                            View Original Paper Bill Image
                                          </button>
                                        )}
                                        {isDraft && (
                                          <button
                                            onClick={() => handleReviewDraftInvoice(inv)}
                                            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm"
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            Review & Inward to Stock
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {Array.isArray(inv.items) && inv.items.length > 0 ? (
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs">
                                          <thead>
                                            <tr className="border-b border-neutral-100 dark:border-neutral-700 text-[11px] font-bold text-neutral-400 uppercase">
                                              <th className="py-2 pr-3">#</th>
                                              <th className="py-2 px-3">Raw Scanned Slip Item</th>
                                              <th className="py-2 px-3">Matched Raw Material</th>
                                              <th className="py-2 px-3">Quantity</th>
                                              <th className="py-2 px-3">Rate / Unit (₹)</th>
                                              <th className="py-2 pl-3 text-right">Line Total (₹)</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/50">
                                            {inv.items.map((it, idx) => (
                                              <tr key={it.id || idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-700/20">
                                                <td className="py-2.5 pr-3 text-neutral-400 font-mono text-[11px]">
                                                  {idx + 1}
                                                </td>
                                                <td className="py-2.5 px-3 font-semibold text-neutral-900 dark:text-white">
                                                  {it.rawScannedText || it.matchedIngredientName || 'Item'}
                                                </td>
                                                <td className="py-2.5 px-3">
                                                  {it.matchedIngredientName ? (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                                      <Check className="w-3 h-3" />
                                                      {it.matchedIngredientName}
                                                    </span>
                                                  ) : (
                                                    <span className="text-neutral-400 italic text-[11px]">Unmatched</span>
                                                  )}
                                                </td>
                                                <td className="py-2.5 px-3 font-black text-neutral-800 dark:text-neutral-200">
                                                  {it.quantity} {it.unitName}
                                                </td>
                                                <td className="py-2.5 px-3 text-neutral-600 dark:text-neutral-400 font-medium">
                                                  ₹{it.ratePerUnit?.toFixed(2)} / {it.unitName}
                                                </td>
                                                <td className="py-2.5 pl-3 text-right font-black text-neutral-900 dark:text-white">
                                                  ₹{it.lineTotal?.toFixed(2)}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                          <tfoot>
                                            <tr className="border-t border-neutral-200 dark:border-neutral-700 font-black text-xs">
                                              <td colSpan={5} className="pt-3 text-right uppercase text-neutral-500">
                                                Total Intake Amount:
                                              </td>
                                              <td className="pt-3 pl-3 text-right text-base text-neutral-900 dark:text-white">
                                                ₹{inv.totalAmount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                              </td>
                                            </tr>
                                          </tfoot>
                                        </table>
                                      </div>
                                    ) : (
                                      <p className="text-xs text-neutral-500 italic py-2">
                                        No item details available for this invoice record.
                                      </p>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Invoices Archive Pagination Footer */}
              {historyTotalCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
                  <div className="text-neutral-500 dark:text-neutral-400 font-medium tabular-nums">
                    {historyPageSize === 0 ? (
                      <span>Showing all <strong>{historyTotalCount}</strong> invoices</span>
                    ) : (
                      <span>
                        Showing{' '}
                        <strong>{(historyPage - 1) * historyPageSize + 1}</strong> –{' '}
                        <strong>{Math.min(historyPage * historyPageSize, historyTotalCount)}</strong> of{' '}
                        <strong>{historyTotalCount}</strong> invoices
                      </span>
                    )}
                  </div>

                  {historyPageSize > 0 && totalHistoryPages > 1 && (
                    <div className="flex items-center gap-2 self-center sm:self-auto">
                      <button
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        disabled={historyPage === 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>

                      <span className="px-3 py-1 rounded-xl bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-mono font-bold text-xs tabular-nums">
                        {historyPage} / {totalHistoryPages}
                      </span>

                      <button
                        onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                        disabled={historyPage === totalHistoryPages}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB: PHASE 2 AI FORECAST & MARGIN INTELLIGENCE */}
          {activeTab === 'intelligence' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-violet-600" />
                    Burn-Rate Demand Forecast & Margin Intelligence
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Calculates rolling KOT + waste burn rate per ingredient to estimate Days Remaining and 7-day reorder quantities.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={forecastLookbackDays}
                    onChange={(e) => setForecastLookbackDays(Number(e.target.value))}
                    className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-bold"
                  >
                    <option value={7}>Last 7 Days Burn</option>
                    <option value={14}>Last 14 Days Burn</option>
                    <option value={30}>Last 30 Days Burn</option>
                  </select>
                  <button
                    onClick={() => loadIntelligence(forecastLookbackDays)}
                    disabled={forecastLoading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-bold hover:opacity-90 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${forecastLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {/* Forecast Summary KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Out of Stock</span>
                  <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">{forecastData?.outOfStockCount ?? 0}</p>
                  <span className="text-[11px] text-[#64748B]">Zero usable stock on shelf</span>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Critical (≤ 2 Days)</span>
                  <p className="text-2xl font-black text-orange-600 mt-1 tabular-nums">{forecastData?.criticalCount ?? 0}</p>
                  <span className="text-[11px] text-[#64748B]">Reorder immediately</span>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Warning (≤ 5 Days)</span>
                  <p className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{forecastData?.warningCount ?? 0}</p>
                  <span className="text-[11px] text-[#64748B]">Plan vendor dispatch soon</span>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Est. Reorder Budget</span>
                  <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">
                    ₹{(forecastData?.estimatedTotalReorderBudget ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </p>
                  <span className="text-[11px] text-[#64748B]">7-day urgent restock estimate</span>
                </div>
              </div>

              {/* Days-Left Forecast Table */}
              <div className="overflow-x-auto rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/50 uppercase tracking-wider text-neutral-500 font-bold border-b border-neutral-200 dark:border-neutral-700">
                    <tr>
                      <th className="p-3.5">Raw Ingredient</th>
                      <th className="p-3.5">On Hand</th>
                      <th className="p-3.5">Avg Daily Burn</th>
                      <th className="p-3.5">Est. Days Left</th>
                      <th className="p-3.5">Suggested 7d Order</th>
                      <th className="p-3.5">Preferred Vendor</th>
                      <th className="p-3.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                    {forecastLoading && !forecastData ? (
                      <tr>
                        <td colSpan={7} className="p-0">
                          <InventoryTableSkeleton rows={6} />
                        </td>
                      </tr>
                    ) : !forecastData || forecastData.items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-neutral-500 font-medium">
                          No ingredients or consumption movements recorded yet.
                        </td>
                      </tr>
                    ) : (
                      forecastData.items.map((item) => {
                        const badgeClass =
                          item.urgency === 'OutOfStock'
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            : item.urgency === 'Critical'
                              ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20'
                              : item.urgency === 'Warning'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                                : item.urgency === 'Healthy'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                  : 'bg-neutral-500/10 text-neutral-500 border-neutral-500/20';
                        return (
                          <tr key={item.ingredientId} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-700/30">
                            <td className="p-3.5 font-bold text-neutral-900 dark:text-white">
                              {item.ingredientName}
                              <span className="block text-[10px] font-medium text-neutral-400">
                                Sale: {item.saleOutflowPeriod} {item.unitName} · Waste: {item.wasteOutflowPeriod} {item.unitName}
                              </span>
                            </td>
                            <td className="p-3.5 font-semibold tabular-nums">
                              {item.currentStock} {item.unitName}
                            </td>
                            <td className="p-3.5 tabular-nums text-neutral-600 dark:text-neutral-300">
                              {item.avgDailyUsage > 0 ? `${item.avgDailyUsage} ${item.unitName}/day` : '—'}
                            </td>
                            <td className="p-3.5 font-black tabular-nums">
                              {item.estimatedDaysRemaining != null ? `${item.estimatedDaysRemaining} days` : '—'}
                            </td>
                            <td className="p-3.5 font-bold tabular-nums">
                              {item.suggestedReorderQty > 0 ? (
                                <span>
                                  {item.suggestedReorderQty} {item.unitName}
                                  <span className="block text-[10px] font-medium text-neutral-400">
                                    ~₹{item.estimatedReorderCost.toLocaleString('en-IN')}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-neutral-400">Sufficient</span>
                              )}
                            </td>
                            <td className="p-3.5 text-neutral-600 dark:text-neutral-300">
                              {item.preferredVendorName || 'Any local vendor'}
                            </td>
                            <td className="p-3.5">
                              <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeClass}`}>
                                {item.urgency}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Low-Margin Dish Watch Section */}
              <div className="rounded-3xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-5 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
                      <TrendingDown className="w-4 h-4 text-rose-500" />
                      Margin Watch — Dishes Below 55% Gross Margin ({lowMarginAlerts.length})
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Review high food-cost dishes or adjust recipe portions & selling prices.
                    </p>
                  </div>
                </div>

                {lowMarginAlerts.length === 0 ? (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold py-2">
                    All configured recipes currently meet the 55%+ gross margin target.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {lowMarginAlerts.map((alert) => {
                      const matchedDish = recipes.find((r) => r.menuItemId === alert.menuItemId);
                      return (
                        <div
                          key={alert.menuItemId}
                          className="p-4 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/20 flex flex-col justify-between gap-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-extrabold text-neutral-900 dark:text-white">{alert.menuItemName}</p>
                              <p className="text-[11px] text-neutral-500">
                                Primary cost driver: <strong>{alert.triggerIngredientName}</strong>
                              </p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                                alert.severity === 'High'
                                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {alert.newMarginPercent}% Margin
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-amber-200/60 dark:border-amber-800/40">
                            <span className="tabular-nums text-neutral-600 dark:text-neutral-300">
                              Cost ₹{alert.newRecipeCost} / Sell ₹{alert.sellingPrice}
                            </span>
                            {matchedDish && (
                              <button
                                onClick={() => openRecipeConfig(matchedDish)}
                                className="font-bold text-[#E87916] hover:underline"
                              >
                                Tune Recipe →
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MODAL 1: ADD RAW INGREDIENT */}
          {showAddModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-white dark:bg-[#161B22] rounded-3xl p-6 max-w-md w-full shadow-2xl border border-[#E8E5DF] dark:border-[#26323E] space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E8E5DF] dark:border-[#26323E]">
                  <h3 className="text-lg font-bold text-[#172033] dark:text-[#F8FAFC]">
                    Add New Raw Material
                  </h3>
                  <button onClick={() => setShowAddModal(false)} className="text-[#64748B] hover:text-[#172033]">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleCreateIngredient} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-[#64748B] block mb-1">
                      Ingredient Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newIngredientName}
                      onChange={(e) => setNewIngredientName(e.target.value)}
                      placeholder="e.g. Kasuri Methi, Desi Ghee, Garam Masala"
                      className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-semibold outline-none focus:border-[#E87916]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1">
                        Tracking Unit
                      </label>
                      <select
                        value={newUnit}
                        onChange={(e) => setNewUnit(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-bold outline-none focus:border-[#E87916]"
                      >
                        <option value="Kg">Kilogram (Kg)</option>
                        <option value="g">Gram (g)</option>
                        <option value="L">Litre (L)</option>
                        <option value="ml">Millilitre (ml)</option>
                        <option value="Pcs">Pieces (Pcs)</option>
                        <option value="Box">Box / Crate</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1">
                        Initial Stock
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-bold outline-none focus:border-[#E87916]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1">
                        Min Reorder Level
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={newMinLevel}
                        onChange={(e) => setNewMinLevel(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-semibold outline-none focus:border-[#E87916]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1">
                        Cost / Unit (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={newCost}
                        onChange={(e) => setNewCost(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-semibold outline-none focus:border-[#E87916]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold border border-[#E8E5DF] dark:border-[#26323E] text-[#64748B]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:opacity-95 text-white font-bold text-xs shadow-sm"
                    >
                      Save Raw Ingredient
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL 2: LOG SPOILAGE / WASTE */}
          {showWasteModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-white dark:bg-[#161B22] rounded-3xl p-6 max-w-md w-full shadow-2xl border border-[#E8E5DF] dark:border-[#26323E] space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#E8E5DF] dark:border-[#26323E]">
                  <div className="flex items-center gap-2 text-[#DC2626]">
                    <Trash2 className="w-5 h-5" />
                    <h3 className="text-lg font-bold text-[#172033] dark:text-[#F8FAFC]">
                      Record Spoilage / Kitchen Loss
                    </h3>
                  </div>
                  <button onClick={() => setShowWasteModal(false)} className="text-[#64748B] hover:text-[#172033]">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleLogWasteSubmit} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-[#64748B] block mb-1">
                      Raw Ingredient
                    </label>
                    <select
                      value={wasteIngredientId}
                      onChange={(e) => setWasteIngredientId(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-bold outline-none focus:border-[#E87916]"
                    >
                      {ingredients.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.ingredientName} (Stock: {ing.currentStock} {ing.unitName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1">
                        Quantity Wasted
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={wasteQty}
                        onChange={(e) => setWasteQty(e.target.value)}
                        placeholder="e.g. 2.5"
                        className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-sm font-black text-[#DC2626] outline-none focus:border-[#E87916]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-[#64748B] block mb-1">
                        Reason
                      </label>
                      <select
                        value={wasteReason}
                        onChange={(e) => setWasteReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-sm font-semibold outline-none focus:border-[#E87916]"
                      >
                        <option value="Spoilage">Spoilage / Expired</option>
                        <option value="Burned">Burned / Overcooked</option>
                        <option value="Dropped">Dropped / Spilled</option>
                        <option value="TrimLoss">Trimming / Prep Loss</option>
                        <option value="CustomerRejected">Customer Rejected</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#64748B] block mb-1">
                      Kitchen Staff Notes
                    </label>
                    <textarea
                      value={wasteNotes}
                      onChange={(e) => setWasteNotes(e.target.value)}
                      placeholder="e.g. Tomato crate got wet in storage, milk curdled"
                      rows={2}
                      className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#172033] dark:text-[#F8FAFC] text-xs font-medium outline-none focus:border-[#E87916]"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                    <button
                      type="button"
                      onClick={() => setShowWasteModal(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold border border-[#E8E5DF] dark:border-[#26323E] text-[#64748B]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-[#DC2626] hover:bg-rose-700 text-white font-bold text-xs shadow-sm"
                    >
                      Deduct & Log Loss
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL 3: RECIPE / BOM CONFIGURATOR */}
          {showRecipeModal && selectedRecipeDish && (() => {
            const sellingPrice = selectedRecipeDish.price || 0;
            const profitPerPlate = Math.max(0, sellingPrice - draftRecipeTotalCost);
            const foodCostPercent = sellingPrice > 0 ? Math.min(100, Math.round((draftRecipeTotalCost / sellingPrice) * 1000) / 10) : 0;
            const marginTier =
              draftGrossMargin >= 65
                ? { label: 'Healthy Margin', badge: 'bg-emerald-500/10 text-[#087A50] dark:text-emerald-400 border-emerald-500/20', bar: 'bg-[#087A50]', text: 'text-[#087A50] dark:text-emerald-400' }
                : draftGrossMargin >= 45
                ? { label: 'Moderate Margin', badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20', bar: 'bg-amber-500', text: 'text-[#E87916]' }
                : { label: 'Low Margin Alert', badge: 'bg-rose-500/10 text-[#DC2626] dark:text-rose-400 border-rose-500/20', bar: 'bg-[#DC2626]', text: 'text-[#DC2626] dark:text-rose-400' };

            return (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
                <div className="bg-white dark:bg-[#161B22] rounded-3xl max-w-4xl w-full shadow-2xl border border-[#E8E5DF] dark:border-[#26323E] max-h-[92vh] flex flex-col overflow-hidden">
                  {/* Modal Top Header + KPI Cost Strip */}
                  <div className="p-5 sm:p-6 pb-4 bg-[#FAF9F6] dark:bg-[#11151B] border-b border-[#E8E5DF] dark:border-[#26323E] space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#C95E00] dark:text-[#FF9E44]">
                            <ChefHat className="w-3 h-3" />
                            Recipe & Bill of Materials (BOM)
                          </span>
                          {selectedRecipeDish.categoryName && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] text-[#64748B] dark:text-[#94A3B8]">
                              {selectedRecipeDish.categoryName}
                            </span>
                          )}
                        </div>
                        <h2 className="text-xl sm:text-2xl font-black text-[#172033] dark:text-[#F8FAFC] tracking-tight">
                          {selectedRecipeDish.menuItemName}
                        </h2>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-start">
                        <button
                          type="button"
                          onClick={() => handleAiSuggestRecipe()}
                          disabled={suggestingBom}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-700 text-white shadow-sm transition-all disabled:opacity-50"
                        >
                          <Sparkles className={`w-3.5 h-3.5 ${suggestingBom ? 'animate-spin' : ''}`} />
                          {suggestingBom
                            ? 'Generating BOM...'
                            : recipeDraftIngredients.length > 0
                            ? 'Regenerate AI BOM'
                            : 'AI Suggest Recipe'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRecipeModal(false)}
                          className="p-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] hover:text-[#172033] dark:hover:text-white transition-colors"
                          aria-label="Close modal"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* 4-Metric Cost Engineering Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          Selling Price
                        </span>
                        <span className="text-lg font-black text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                          ₹{sellingPrice.toFixed(2)}
                        </span>
                      </div>

                      <div className="p-3 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          Food Cost / Plate
                        </span>
                        <div className="flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-lg font-black text-[#172033] dark:text-[#F8FAFC]">
                            ₹{draftRecipeTotalCost.toFixed(2)}
                          </span>
                          <span className="text-[11px] font-bold text-[#64748B]">
                            ({foodCostPercent}%)
                          </span>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E]">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                          Profit / Plate
                        </span>
                        <span className="text-lg font-black text-[#087A50] dark:text-emerald-400 tabular-nums">
                          ₹{profitPerPlate.toFixed(2)}
                        </span>
                      </div>

                      <div className="p-3 rounded-2xl bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                            Margin
                          </span>
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border ${marginTier.badge}`}>
                            {marginTier.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`text-lg font-black tabular-nums ${marginTier.text}`}>
                            {draftGrossMargin}%
                          </span>
                          <div className="flex-1 h-1.5 rounded-full bg-[#EFECE6] dark:bg-[#222B36] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${marginTier.bar}`}
                              style={{ width: `${Math.max(4, Math.min(100, draftGrossMargin))}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Body Alerts + BOM Table */}
                  <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-3">
                    {bomSuggestionNote && (
                      <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-violet-500/20 text-violet-900 dark:text-violet-200 text-xs font-semibold flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 flex-shrink-0 text-violet-600 dark:text-violet-400" />
                          <span>{bomSuggestionNote}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBomSuggestionNote(null)}
                          className="text-[#64748B] hover:text-[#172033] dark:hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {recipeActionFeedback && (
                      <div className="p-3.5 rounded-2xl bg-[#EDF9F0] border border-[#CBEAD4] text-[#087A50] text-xs font-bold flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                        {recipeActionFeedback}
                      </div>
                    )}

                    {recipeDraftIngredients.length === 0 ? (
                      <div className="p-10 text-center rounded-3xl border-2 border-dashed border-[#E8E5DF] dark:border-[#26323E] bg-[#FAF9F6] dark:bg-[#11151B]">
                        <ChefHat className="w-11 h-11 text-[#94A3B8] mx-auto mb-2.5" />
                        <p className="text-sm font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                          No raw ingredients linked to {selectedRecipeDish.menuItemName} yet
                        </p>
                        <p className="text-xs text-[#64748B] mt-1 max-w-md mx-auto">
                          Add ingredient weights below or let AI generate a starter Bill of Materials from your inventory catalog.
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleAiSuggestRecipe()}
                            disabled={suggestingBom}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-700 text-white shadow-sm disabled:opacity-50"
                          >
                            <Sparkles className={`w-4 h-4 ${suggestingBom ? 'animate-spin' : ''}`} />
                            {suggestingBom ? 'Generating...' : 'AI Suggest Starter BOM'}
                          </button>
                          <button
                            type="button"
                            onClick={handleAddIngredientRow}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-sm"
                          >
                            <Plus className="w-4 h-4" />
                            Add First Ingredient
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {/* Desktop Table Column Labels */}
                        <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
                          <div className="col-span-4">Raw Ingredient</div>
                          <div className="col-span-3">Portion Qty & Unit</div>
                          <div className="col-span-2">Catalog Rate</div>
                          <div className="col-span-1 text-center">Waste %</div>
                          <div className="col-span-2 text-right">Plate Cost</div>
                        </div>

                        {recipeDraftIngredients.map((row, idx) => {
                          const matchedIng = ingredients.find((i) => i.id === row.ingredientId);
                          const stockUnit = normalizeUnitName(row.ingredientUnit || matchedIng?.unitName || row.unitName || 'Kg');
                          const recipeUnit = normalizeUnitName(row.unitName || stockUnit);
                          const stockRate = row.costPerUnit || matchedIng?.lastPurchaseCostPerUnit || 0;
                          const qtyNum = Number(row.quantityRequired) || 0;
                          const bufferNum = Number(row.wastageBufferPercent) || 0;
                          const convertedQty = convertRecipeQtyToIngredientUnit(qtyNum, recipeUnit, stockUnit);
                          const computedLineCost = computeRecipeLineCost(qtyNum, recipeUnit, stockUnit, stockRate, bufferNum);
                          const costSharePercent = draftRecipeTotalCost > 0 ? Math.round((computedLineCost / draftRecipeTotalCost) * 100) : 0;

                          return (
                            <div
                              key={idx}
                              className="p-3.5 sm:p-4 rounded-2xl bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] hover:border-[#E87916]/40 transition-colors space-y-2.5 text-xs"
                            >
                              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                                {/* Raw Ingredient Selector */}
                                <div className="md:col-span-4">
                                  <label className="md:hidden text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1">
                                    Raw Ingredient
                                  </label>
                                  <select
                                    value={row.ingredientId}
                                    onChange={(e) => handleDraftIngredientChange(idx, 'ingredientId', e.target.value)}
                                    className="w-full px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] font-bold text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#E87916]"
                                  >
                                    {ingredients.map((ing) => (
                                      <option key={ing.id} value={ing.id}>
                                        {ing.ingredientName} (Stock: {ing.currentStock} {normalizeUnitName(ing.unitName)})
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* Portion Quantity + Unit Combined Control */}
                                <div className="md:col-span-3">
                                  <label className="md:hidden text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1">
                                    Portion Qty & Unit
                                  </label>
                                  <div className="flex items-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] overflow-hidden focus-within:ring-2 focus-within:ring-[#E87916]">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={row.quantityRequired}
                                      onChange={(e) => handleDraftIngredientChange(idx, 'quantityRequired', e.target.value)}
                                      className="w-full px-3 py-2 bg-transparent font-black text-[#172033] dark:text-[#F8FAFC] tabular-nums focus:outline-none"
                                    />
                                    <select
                                      value={recipeUnit}
                                      onChange={(e) => handleDraftIngredientChange(idx, 'unitName', e.target.value)}
                                      className="px-2.5 py-2 bg-[#FAF9F6] dark:bg-[#1C232E] border-l border-[#E8E5DF] dark:border-[#26323E] font-bold text-[#172033] dark:text-[#F8FAFC] focus:outline-none"
                                    >
                                      {RECIPE_BOM_UNITS.map((u) => (
                                        <option key={u} value={u}>{u}</option>
                                      ))}
                                    </select>
                                  </div>
                                  {recipeUnit.toLowerCase() !== stockUnit.toLowerCase() && qtyNum > 0 && (
                                    <span className="mt-1 inline-block text-[10px] font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                                      = {Number(convertedQty.toFixed(4))} {stockUnit} deducted
                                    </span>
                                  )}
                                </div>

                                {/* Catalog Stock Rate */}
                                <div className="md:col-span-2">
                                  <label className="md:hidden text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1">
                                    Catalog Rate
                                  </label>
                                  <div className="px-3 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white/70 dark:bg-[#161B22]/70 font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                                    ₹{stockRate.toFixed(2)}/{stockUnit}
                                  </div>
                                </div>

                                {/* Waste / Trim Buffer % */}
                                <div className="md:col-span-1">
                                  <label className="md:hidden text-[10px] font-bold text-[#64748B] uppercase tracking-wider block mb-1">
                                    Waste Buffer %
                                  </label>
                                  <input
                                    type="number"
                                    step="1"
                                    min="0"
                                    max="50"
                                    value={row.wastageBufferPercent || 0}
                                    onChange={(e) => handleDraftIngredientChange(idx, 'wastageBufferPercent', e.target.value)}
                                    title="Prep / trimming waste buffer %"
                                    className="w-full px-2 py-2 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-center font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E87916]"
                                  />
                                </div>

                                {/* Line Cost + Share Bar + Remove */}
                                <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-3">
                                  <div className="md:text-right">
                                    <span className="font-black text-sm text-[#172033] dark:text-[#F8FAFC] tabular-nums block">
                                      ₹{computedLineCost.toFixed(2)}
                                    </span>
                                    <span className="text-[10px] font-semibold text-[#64748B] tabular-nums">
                                      {costSharePercent}% of plate
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDraftIngredient(idx)}
                                    className="p-2 rounded-xl text-[#DC2626] bg-white dark:bg-[#161B22] border border-[#E8E5DF] dark:border-[#26323E] hover:bg-[#FEF2F2] dark:hover:bg-rose-900/20 transition-colors"
                                    title="Remove ingredient"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Prep Note Input */}
                              <div className="flex items-center gap-2 pt-2 border-t border-[#ECE9E2] dark:border-[#222B36]">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] shrink-0">
                                  Prep Note:
                                </span>
                                <input
                                  type="text"
                                  value={row.notes || ''}
                                  onChange={(e) => handleDraftIngredientChange(idx, 'notes', e.target.value)}
                                  placeholder="e.g. Finely diced, marinate 15 mins, garnish at pass..."
                                  className="flex-1 px-2.5 py-1 rounded-lg border border-transparent focus:border-[#E8E5DF] dark:focus:border-[#26323E] bg-transparent focus:bg-white dark:focus:bg-[#161B22] text-[11px] text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none"
                                />
                              </div>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          onClick={handleAddIngredientRow}
                          className="w-full py-3 rounded-2xl border-2 border-dashed border-[#DFDAD0] dark:border-[#2B3644] text-[#64748B] dark:text-[#94A3B8] text-xs font-bold hover:border-[#E87916] hover:text-[#E87916] hover:bg-[#FFF9F3] dark:hover:bg-[#E87916]/5 transition-all flex items-center justify-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          Add Another Raw Ingredient
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Sticky Modal Footer */}
                  <div className="px-5 sm:px-6 py-4 bg-[#FAF9F6] dark:bg-[#11151B] border-t border-[#E8E5DF] dark:border-[#26323E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-[#64748B] font-medium flex flex-wrap items-center gap-2 tabular-nums">
                      <span>
                        <strong className="text-[#172033] dark:text-[#F8FAFC]">{recipeDraftIngredients.length}</strong> ingredient(s) mapped
                      </span>
                      {selectedRecipeDish.totalRecipeCost > 0 && (
                        <>
                          <span>•</span>
                          <span>
                            Saved cost: ₹{selectedRecipeDish.totalRecipeCost.toFixed(2)} → Live: <strong className="text-[#172033] dark:text-[#F8FAFC]">₹{draftRecipeTotalCost.toFixed(2)}</strong>
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 justify-end">
                      {recipeDraftIngredients.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setRecipeDraftIngredients([])}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#DC2626] hover:bg-[#FEF2F2] dark:hover:bg-rose-950/30 transition-colors"
                        >
                          Clear All
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowRecipeModal(false)}
                        className="px-4 py-2 rounded-xl text-xs font-bold border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] hover:text-[#172033] dark:hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveRecipeSubmit}
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:opacity-95 text-white font-black text-xs shadow-sm transition-all"
                      >
                        Save Recipe (BOM)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Scanned Receipt / Slip Image Modal Lightbox */}
          {viewReceiptModalUrl && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
              onClick={() => setViewReceiptModalUrl(null)}
            >
              <div
                className="relative max-w-3xl w-full max-h-[90vh] bg-white dark:bg-[#161B22] rounded-2xl overflow-hidden shadow-2xl flex flex-col border border-[#E8E5DF] dark:border-[#26323E]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between p-4 border-b border-[#E8E5DF] dark:border-[#26323E]">
                  <div className="flex items-center gap-2">
                    <Eye className="w-5 h-5 text-[#E87916]" />
                    <h3 className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC]">
                      Scanned Invoice / Mandi Slip View
                    </h3>
                  </div>
                  <button
                    onClick={() => setViewReceiptModalUrl(null)}
                    className="p-1.5 rounded-xl hover:bg-[#F8F7F4] dark:hover:bg-white/5 text-[#64748B] hover:text-[#172033] transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-[#F8F7F4] dark:bg-[#0E1217]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={viewReceiptModalUrl}
                    alt="Original scanned invoice slip"
                    className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-sm"
                  />
                </div>
                <div className="p-3 border-t border-[#E8E5DF] dark:border-[#26323E] flex justify-end">
                  <button
                    onClick={() => setViewReceiptModalUrl(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#172033] text-white dark:bg-white dark:text-[#172033] hover:opacity-90"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </AppShell>
    </AuthGuard>
  );
}
