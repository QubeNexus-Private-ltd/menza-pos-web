'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  UtensilsCrossed,
  Search,
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  Layers,
  SlidersHorizontal,
  Clock,
  Flame,
  PackageCheck,
  PackageX,
  Boxes,
  Tag,
  FolderPlus,
  Upload,
  LayoutGrid,
  List,
  Sparkles,
  ChefHat,
  FolderOpen,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  IndianRupee,
  Store,
  AlertCircle,
} from 'lucide-react';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { DishImage } from '@/components/common/DishImage';
import { MenuGridSkeleton } from '@/components/common/Skeleton';
import { parseDietaryIsVeg } from '@/utils/dietary';
import { ManageVariantsModal } from '@/components/menu/ManageVariantsModal';
import { SearchableCategorySelect } from '@/components/menu/SearchableCategorySelect';
import { WebImageUploadService } from '@/services/imageUploadService';
import { WebMenuService } from '@/services/menuService';
import { WebKitchenService, KitchenStationDTO } from '@/services/kitchenService';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { CatalogRemoteDataSource } from '@shared/data/datasources/CatalogRemoteDataSource';
import { MasterDataRemoteDataSource } from '@shared/data/datasources/MasterDataRemoteDataSource';
import { MenuItem } from '@shared/domain/models/Item';
import { Category } from '@shared/domain/models/Category';
import { UnitMaster } from '@shared/domain/models/MasterData';
import { usePosCatalogStore } from '@/stores/usePosCatalogStore';
import { SuperAdminRemoteDataSource } from '@shared/data/datasources/SuperAdminRemoteDataSource';
import { SuperAdminRepositoryImpl } from '@shared/data/repositories/SuperAdminRepositoryImpl';
import { SalesService } from '@/services/salesService';
import { extractUserRoles } from '@shared/core/auth/rolePermissions';
import { isSuperAdminUser, isSalesPersonUser } from '@/lib/auth/permissions';
import { SearchableStoreSelect, StoreOption } from '@/components/common/SearchableStoreSelect';

const superAdminRepo = new SuperAdminRepositoryImpl(new SuperAdminRemoteDataSource());

const catalogDataSource = new CatalogRemoteDataSource();
const masterDataSource = new MasterDataRemoteDataSource();

interface ItemVariantItem {
  id: number;
  name: string;
  price: number;
}

interface ItemModifierItem {
  id: number;
  groupName: string;
  modifierName: string;
  price: number;
}

interface ExtendedMenuItem extends MenuItem {
  variants?: ItemVariantItem[];
  modifiers?: ItemModifierItem[];
  preparationTimeMinutes?: number;
  isSpicy?: boolean;
}

function MenuCatalogContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawUrlRestId = searchParams.get('restaurantId') || searchParams.get('restId');

  const { user, activeRestaurant, restaurants, setActiveRestaurant } = useAuthStore();

  const extractedRoles = extractUserRoles(user, activeRestaurant);
  const isSuperAdmin =
    extractedRoles.some((r) => r.includes('superadmin') || r.includes('super_admin')) ||
    user?.roles?.some((r) =>
      typeof r === 'string' &&
      ['SUPERADMIN', 'SUPER_ADMIN', 'SUPERADMINONLY'].includes(r.toUpperCase().replace(/[^A-Z]/g, ''))
    ) ||
    (typeof user?.roles?.[0] === 'string' && user.roles[0].toLowerCase().includes('superadmin'));

  const isSalesPerson =
    isSalesPersonUser(user?.roles) ||
    extractedRoles.some((r) => r.includes('sales') || r.includes('partner'));

  // Stores available for selection in the Store Switcher dropdown
  const [availableStores, setAvailableStores] = useState<StoreOption[]>([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [selectedRestId, setSelectedRestId] = useState<number>(() => {
    if (rawUrlRestId && Number(rawUrlRestId) > 0) return Number(rawUrlRestId);
    return activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);
  });
  const [accessWarning, setAccessWarning] = useState<string | null>(null);

  const effectiveRestId = useMemo(() => {
    if (selectedRestId > 0) return selectedRestId;
    return activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);
  }, [selectedRestId, activeRestaurant, restaurants]);

  // Alias currentRestId to effectiveRestId so all existing code works with zero regressions
  const currentRestId = effectiveRestId;

  // Sync selectedRestId when active restaurant changes from the AppShell header
  useEffect(() => {
    if (activeRestaurant?.restaurantId && activeRestaurant.restaurantId !== selectedRestId) {
      setSelectedRestId(activeRestaurant.restaurantId);
    }
  }, [activeRestaurant?.restaurantId]);

  // Clean slate and show skeleton immediately on store change
  useEffect(() => {
    setCategories([]);
    setItems([]);
    setStations([]);
    setSelectedCategory(null);
    setCurrentPage(1);
    setLoading(true);
  }, [currentRestId]);


  // Sync effectiveRestId to global active rest id so apiClient includes X-Restaurant-Id header
  useEffect(() => {
    if (effectiveRestId > 0) {
      (globalThis as any).__MENZA_ACTIVE_REST_ID__ = effectiveRestId;
    }
  }, [effectiveRestId]);

  // Load available stores based on user role (SuperAdmin: all stores, SalesManager: onboarded stores only)
  useEffect(() => {
    let isCancelled = false;

    const fetchStores = async () => {
      setAccessWarning(null);

      if (isSuperAdmin) {
        setLoadingStores(true);
        try {
          const res = await superAdminRepo.getAllRestaurants(undefined, undefined, undefined, undefined, 1, 300);
          if (!isCancelled && res?.items) {
            const list: StoreOption[] = res.items.map((s) => ({
              id: s.restaurantId,
              name: s.restaurantName,
              city: s.city,
              address: s.address,
              isActive: s.isActive,
            }));
            setAvailableStores(list);

            if (rawUrlRestId && Number(rawUrlRestId) > 0) {
              const targetId = Number(rawUrlRestId);
              setSelectedRestId(targetId);
            } else if (list.length > 0 && selectedRestId <= 0) {
              setSelectedRestId(list[0].id);
            }
          }
        } catch (err) {
          console.warn('Failed to load stores for SuperAdmin:', err);
        } finally {
          if (!isCancelled) setLoadingStores(false);
        }
      } else if (isSalesPerson) {
        setLoadingStores(true);
        try {
          const salesPersonId = (user as any)?.salesPersonId || (user as any)?.id || (user as any)?.userId || 0;
          const acquired = await SalesService.getMyRestaurants(salesPersonId);
          if (!isCancelled) {
            const list: StoreOption[] = acquired.map((s) => ({
              id: s.restaurantId,
              name: s.restaurantName,
              city: s.city,
              address: s.state,
              isActive: s.isActive,
            }));
            setAvailableStores(list);

            if (rawUrlRestId && Number(rawUrlRestId) > 0) {
              const targetId = Number(rawUrlRestId);
              const isAllowed = list.some((s) => s.id === targetId);
              if (isAllowed) {
                setSelectedRestId(targetId);
              } else {
                setAccessWarning(`Access restricted: Restaurant #${targetId} was not onboarded by your partner account. Showing your onboarded outlet instead.`);
                if (list.length > 0) {
                  setSelectedRestId(list[0].id);
                }
              }
            } else if (list.length > 0 && selectedRestId <= 0) {
              setSelectedRestId(list[0].id);
            }
          }
        } catch (err) {
          console.warn('Failed to load onboarded stores for SalesManager:', err);
        } finally {
          if (!isCancelled) setLoadingStores(false);
        }
      } else if (restaurants && restaurants.length > 1) {
        const list: StoreOption[] = restaurants.map((s) => ({
          id: s.restaurantId,
          name: s.restaurantName,
          city: s.city,
          address: s.address,
          isActive: s.isActive,
        }));
        setAvailableStores(list);
      }
    };

    fetchStores();
    return () => {
      isCancelled = true;
    };
  }, [isSuperAdmin, isSalesPerson, rawUrlRestId, (user as any)?.salesPersonId, (user as any)?.id, (user as any)?.userId]);

  const handleStoreChange = (newRestId: number) => {
    setSelectedRestId(newRestId);
    setAccessWarning(null);
    (globalThis as any).__MENZA_ACTIVE_REST_ID__ = newRestId;
    const matched = restaurants.find((r) => r.restaurantId === newRestId);
    if (matched) {
      setActiveRestaurant(matched);
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('restaurantId', String(newRestId));
      window.history.replaceState(null, '', url.toString());
    }
  };

  const currentStoreName = useMemo(() => {
    const found = availableStores.find((s) => s.id === effectiveRestId);
    if (found) return found.name;
    if (activeRestaurant?.restaurantId === effectiveRestId) return activeRestaurant.restaurantName;
    return `Outlet #${effectiveRestId}`;
  }, [availableStores, effectiveRestId, activeRestaurant]);

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<ExtendedMenuItem[]>([]);
  const [stations, setStations] = useState<KitchenStationDTO[]>([]);
  const [units, setUnits] = useState<UnitMaster[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & View State
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [stockFilter, setStockFilter] = useState<'all' | 'instock' | 'outofstock'>('all');
  const [vegFilter, setVegFilter] = useState<'ALL' | 'VEG' | 'NON_VEG'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number | 'all'>('all');

  const [togglingItemId, setTogglingItemId] = useState<number | null>(null);

  // Manage Portions & Addons Modal
  const [managingVariantsItem, setManagingVariantsItem] = useState<MenuItem | null>(null);

  // Add / Edit Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ExtendedMenuItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemQuantity, setItemQuantity] = useState('1');
  const [itemPrepTime, setItemPrepTime] = useState('15');
  const [itemCategoryId, setItemCategoryId] = useState<number>(0);
  const [itemStationId, setItemStationId] = useState<number | undefined>(undefined);
  const [itemUnitId, setItemUnitId] = useState<number | undefined>(undefined);
  const [itemPortionDisplay, setItemPortionDisplay] = useState('');
  const [itemIsVeg, setItemIsVeg] = useState(true);
  const [itemIsSpicy, setItemIsSpicy] = useState(false);
  const [itemCode, setItemCode] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Add / Edit Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [catStationId, setCatStationId] = useState<number | undefined>(undefined);
  const [catImageUrl, setCatImageUrl] = useState('');
  const [isUploadingCatImage, setIsUploadingCatImage] = useState(false);
  const [savingCat, setSavingCat] = useState(false);
  const [catSuggestions, setCatSuggestions] = useState<Category[]>([]);
  const [isLoadingCatSuggestions, setIsLoadingCatSuggestions] = useState(false);
  const [showCatSuggestions, setShowCatSuggestions] = useState(false);
  const [autofilledFromDb, setAutofilledFromDb] = useState<string | null>(null);

  // Add Unit Modal
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitDesc, setNewUnitDesc] = useState('');
  const [savingUnit, setSavingUnit] = useState(false);

  // Load Data
  const loadData = useCallback(async () => {
    if (!currentRestId) return;
    try {
      setLoading(true);
      const [catsRes, itemsRes, stationsRes, unitsRes] = await Promise.allSettled([
        catalogDataSource.getCategories(currentRestId, false),
        catalogDataSource.getMenuItems(currentRestId),
        WebKitchenService.getStations(currentRestId),
        masterDataSource.getUnits(),
      ]);

      let safeCats: Category[] = [];
      if (catsRes.status === 'fulfilled' && Array.isArray(catsRes.value)) {
        safeCats = catsRes.value;
        setCategories(safeCats);
        if (safeCats.length > 0 && !itemCategoryId) {
          setItemCategoryId(safeCats[0].id);
        }
      }

      if (stationsRes.status === 'fulfilled' && Array.isArray(stationsRes.value)) {
        setStations(stationsRes.value);
      }

      if (unitsRes.status === 'fulfilled' && Array.isArray(unitsRes.value)) {
        setUnits(unitsRes.value);
        if (unitsRes.value.length > 0 && !itemUnitId) {
          setItemUnitId(unitsRes.value[0].id);
        }
      }

      if (itemsRes.status === 'fulfilled' && Array.isArray(itemsRes.value)) {
        const enhanced: ExtendedMenuItem[] = itemsRes.value.map((it: any) => {
          const catId = Number(it.categoryId || it.CategoryId || 0);
          const catObj = safeCats.find((c) => Number(c.id) === catId);
          return {
            ...it,
            id: Number(it.id || it.Id || 0),
            itemName: it.itemName || it.ItemName || '',
            description: it.description || it.Description || it.itemDescription || it.ItemDescription || '',
            categoryId: catId,
            categoryName: catObj?.categoryName || it.categoryName || '',
            price: Number(it.price ?? it.Price ?? 0),
            quantity: Number(it.quantity ?? it.Quantity ?? 1),
            portionDisplay: it.portionDisplay || it.PortionDisplay || (it.unitName ? `${it.quantity && it.quantity > 0 ? it.quantity : 1} ${it.unitName}` : undefined),
            unitId: it.unitId ? Number(it.unitId) : undefined,
            unitName: it.unitName || '',
            isVeg: parseDietaryIsVeg(it),
            isSpicy: Boolean(it.isSpicy),
            isAvailable: it.isAvailable !== undefined ? Boolean(it.isAvailable) : (it.isActive !== undefined ? Boolean(it.isActive) : true),
            preparationTimeMinutes: Number(it.preparationTimeMinutes || it.PreparationTimeMinutes || 15),
          };
        });
        setItems(enhanced);
      }
    } catch (err) {
      console.warn('Failed to load menu catalog', err);
    } finally {
      setLoading(false);
    }
  }, [currentRestId, itemCategoryId, itemUnitId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Reset page to 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, stockFilter, searchQuery, itemsPerPage]);

  // Toggle item availability
  const handleToggleStatus = async (item: MenuItem) => {
    try {
      setTogglingItemId(item.id);
      const newStatus = !(item.isAvailable ?? true);
      await catalogDataSource.updateItemStatus(item.id, newStatus);
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, isAvailable: newStatus } : it))
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to update item status');
    } finally {
      setTogglingItemId(null);
    }
  };

  // Open Edit Dish Modal
  const handleOpenEdit = (item: ExtendedMenuItem) => {
    setEditingItem(item);
    setItemName(item.itemName);
    setItemDesc(item.description || '');
    setItemPrice(String(item.price));
    setItemQuantity(String(item.quantity || 1));
    setItemPrepTime(String(item.preparationTimeMinutes || 15));
    setItemCategoryId(item.categoryId || categories[0]?.id || 0);
    setItemStationId(item.kitchenStationId);
    setItemUnitId(item.unitId || units[0]?.id);
    setItemPortionDisplay(item.portionDisplay || '');
    setItemIsVeg(Boolean(item.isVeg));
    setItemIsSpicy(Boolean(item.isSpicy));
    setItemCode((item as any).itemCode || '');
    setItemImageUrl(item.imageUrl || '');
    setItemModalOpen(true);
  };

  // Open Create Dish Modal
  const handleOpenCreate = () => {
    setEditingItem(null);
    setItemName('');
    setItemDesc('');
    setItemPrice('');
    setItemQuantity('1');
    setItemPrepTime('15');
    setItemCategoryId(selectedCategory || (categories.length > 0 ? categories[0].id : 0));
    setItemStationId(undefined);
    setItemUnitId(units.length > 0 ? units[0].id : 1);
    setItemPortionDisplay('');
    setItemIsVeg(true);
    setItemIsSpicy(false);
    setItemCode('');
    setItemImageUrl('');
    setItemModalOpen(true);
  };

  // Upload Dish Image File
  const handleDishImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingImage(true);
      const url = await WebImageUploadService.uploadImage(file);
      setItemImageUrl(url);
    } catch (err: any) {
      alert(err?.message || 'Image upload failed. Please try a valid JPG/PNG image.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Upload Category Image File
  const handleCatImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsUploadingCatImage(true);
      const url = await WebImageUploadService.uploadImage(file);
      setCatImageUrl(url);
    } catch (err: any) {
      alert(err?.message || 'Category image upload failed. Please try a valid image.');
    } finally {
      setIsUploadingCatImage(false);
    }
  };

  // Save Item (Create or Update)
  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !itemPrice || !itemCategoryId) {
      alert('Please fill in all required fields (Dish Name, Base Price, and Category).');
      return;
    }

    try {
      setSavingItem(true);
      const payload = {
        restaurantId: currentRestId,
        categoryId: itemCategoryId,
        itemName: itemName.trim(),
        itemDescription: itemDesc.trim(),
        price: parseFloat(itemPrice) || 0,
        quantity: parseFloat(itemQuantity) || 1,
        unitId: itemUnitId,
        portionDisplay: itemPortionDisplay.trim() || undefined,
        kitchenStationId: itemStationId || undefined,
        isVeg: itemIsVeg,
        isSpicy: itemIsSpicy,
        preparationTimeMinutes: parseInt(itemPrepTime) || 15,
        imageUrl: itemImageUrl.trim(),
      };

      if (editingItem) {
        await catalogDataSource.updateMenuItem(editingItem.id, payload);
      } else {
        await catalogDataSource.createMenuItem(payload);
      }

      await loadData();
      usePosCatalogStore.getState().invalidateCatalog();
      setItemModalOpen(false);
    } catch (err: any) {
      alert(err?.message || 'Failed to save menu item');
    } finally {
      setSavingItem(false);
    }
  };

  // Delete Item
  const handleDeleteItem = async (item: MenuItem) => {
    if (!window.confirm(`Are you sure you want to delete "${item.itemName}"? This action cannot be undone.`)) return;
    try {
      const success = await WebMenuService.deleteMenuItem(item.id, currentRestId);
      if (success) {
        await loadData();
        usePosCatalogStore.getState().invalidateCatalog();
      } else {
        alert('Failed to delete menu item.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error deleting menu item.');
    }
  };

  // Open Create Category Modal
  const handleOpenCreateCategory = (initialName?: string | React.MouseEvent) => {
    setEditingCategory(null);
    setNewCatName(typeof initialName === 'string' ? initialName : '');
    setNewCatDesc('');
    setCatStationId(undefined);
    setCatImageUrl('');
    setAutofilledFromDb(null);
    setShowCatSuggestions(false);
    setCatModalOpen(true);
  };

  // Open Edit Category Modal
  const handleOpenEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setNewCatName(cat.categoryName);
    setNewCatDesc(cat.description || '');
    setCatStationId(cat.kitchenStationId);
    setCatImageUrl(cat.imageUrl || '');
    setAutofilledFromDb(null);
    setShowCatSuggestions(false);
    setCatModalOpen(true);
  };

  // Select Autofill Category Suggestion from DB
  const handleSelectCatSuggestion = (cat: Category) => {
    setNewCatName(cat.categoryName);
    if (cat.description) setNewCatDesc(cat.description);
    if (cat.imageUrl) setCatImageUrl(cat.imageUrl);
    if (cat.kitchenStationId) setCatStationId(cat.kitchenStationId);
    setAutofilledFromDb(cat.categoryName);
    setShowCatSuggestions(false);
  };

  // Fetch DB Category Suggestions when typing in Create Category modal
  useEffect(() => {
    if (!catModalOpen || editingCategory) {
      setCatSuggestions([]);
      setShowCatSuggestions(false);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      try {
        setIsLoadingCatSuggestions(true);
        const res = await catalogDataSource.getCategorySuggestions(newCatName.trim());
        if (active) {
          setCatSuggestions(res);
        }
      } catch (err) {
        console.warn('Could not fetch category suggestions:', err);
      } finally {
        if (active) {
          setIsLoadingCatSuggestions(false);
        }
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [newCatName, catModalOpen, editingCategory]);

  // Save Category (Create or Update)
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) {
      alert('Please enter category name.');
      return;
    }

    if (editingCategory) {
      const existing = categories.find(
        (c) =>
          c.id !== editingCategory.id &&
          (c.categoryName || '').trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) {
        alert(`Another category with the name "${existing.categoryName}" already exists.`);
        return;
      }
    }

    try {
      setSavingCat(true);
      if (editingCategory) {
        await catalogDataSource.updateCategory(
          editingCategory.id,
          trimmed,
          newCatDesc.trim(),
          currentRestId,
          catImageUrl.trim(),
          catStationId
        );
      } else {
        const res = await catalogDataSource.createCategory(
          trimmed,
          newCatDesc.trim(),
          currentRestId,
          catImageUrl.trim(),
          catStationId
        );
        if (!res.success && res.message && !res.message.toLowerCase().includes('already exists')) {
          alert(res.message);
          return;
        }
      }
      const updatedCats = await catalogDataSource.getCategories(currentRestId, false);
      if (Array.isArray(updatedCats)) {
        setCategories(updatedCats);
        const match = updatedCats.find((c) => (c.categoryName || '').toLowerCase() === trimmed.toLowerCase());
        if (match) {
          setItemCategoryId(match.id);
        }
      }
      usePosCatalogStore.getState().invalidateCatalog();
      setCatModalOpen(false);
      setEditingCategory(null);
      setAutofilledFromDb(null);
      setShowCatSuggestions(false);
    } catch (err: any) {
      alert(err?.message || 'Failed to save category');
    } finally {
      setSavingCat(false);
    }
  };

  // Delete Category
  const handleDeleteCategory = async (cat: Category) => {
    if (!window.confirm(`Are you sure you want to delete category "${cat.categoryName}"? Dishes in this category may be affected.`)) return;
    try {
      const success = await catalogDataSource.deleteCategory(cat.id, currentRestId);
      if (success) {
        if (selectedCategory === cat.id) setSelectedCategory(null);
        await loadData();
        usePosCatalogStore.getState().invalidateCatalog();
      } else {
        alert('Failed to delete category.');
      }
    } catch (err: any) {
      alert(err?.message || 'Error deleting category.');
    }
  };

  // Create Unit Modal Submission
  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newUnitName.trim();
    if (!trimmedName) {
      alert('Please enter a Unit Name (e.g. Plate, Portion, Bowl, Slice).');
      return;
    }

    try {
      setSavingUnit(true);
      const res = await masterDataSource.createUnit(trimmedName, newUnitDesc.trim());
      if (res.success) {
        const optimisticUnit: UnitMaster = {
          id: Date.now(),
          unitName: trimmedName,
          shortName: trimmedName,
        };
        setUnits((prev) => [...prev.filter((u) => u.unitName.toLowerCase() !== trimmedName.toLowerCase()), optimisticUnit]);
        setItemUnitId(optimisticUnit.id);
        setNewUnitName('');
        setNewUnitDesc('');
        setUnitModalOpen(false);

        // authoritative refresh
        const refreshed = await masterDataSource.getUnits();
        if (Array.isArray(refreshed) && refreshed.length > 0) {
          setUnits(refreshed);
          const found = refreshed.find((u) => u.unitName.toLowerCase() === trimmedName.toLowerCase());
          if (found) setItemUnitId(found.id);
        }
      } else {
        alert(res.message || 'Could not create unit');
      }
    } catch (err: any) {
      alert(err?.message || 'Error creating unit');
    } finally {
      setSavingUnit(false);
    }
  };

  // Operational Counts
  const inStockCount = useMemo(() => items.filter((x) => x.isAvailable !== false).length, [items]);
  const outOfStockCount = useMemo(() => items.length - inStockCount, [items, inStockCount]);
  const vegCount = useMemo(() => items.filter((x) => parseDietaryIsVeg(x)).length, [items]);
  const nonVegCount = useMemo(() => items.length - vegCount, [items, vegCount]);

  // Only categories that have items for this restaurant, deduplicated by name
  const visibleCategories = useMemo(() => {
    if (!items || items.length === 0) return [];
    const populatedCatIds = new Set(items.map((i) => Number(i.categoryId)));
    const seen = new Set<string>();
    return categories.filter((cat) => {
      const norm = (cat.categoryName || '').trim().toLowerCase();
      if (!populatedCatIds.has(Number(cat.id)) || seen.has(norm)) return false;
      seen.add(norm);
      return true;
    });
  }, [categories, items]);

  // Filtered items logic (matching Menza's search across 5 fields)
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Category Filter (matches by id or category name to handle legacy duplicates)
      if (selectedCategory !== null) {
        const selCat = categories.find((c) => c.id === selectedCategory);
        if (selCat) {
          const selName = (selCat.categoryName || '').trim().toLowerCase();
          const itemCatName = (item.categoryName || '').trim().toLowerCase();
          if (Number(item.categoryId) !== Number(selectedCategory) && itemCatName !== selName) {
            return false;
          }
        } else if (Number(item.categoryId) !== Number(selectedCategory)) {
          return false;
        }
      }

      // Stock Filter (3-way)
      if (stockFilter === 'instock' && item.isAvailable === false) return false;
      if (stockFilter === 'outofstock' && item.isAvailable !== false) return false;

      // Dietary Veg Filter (Uses parseDietaryIsVeg for robust type normalization)
      if (vegFilter === 'VEG' && !parseDietaryIsVeg(item)) return false;
      if (vegFilter === 'NON_VEG' && parseDietaryIsVeg(item)) return false;

      // Real-time Text Search (matches name, description, unit, category, code, price)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = item.itemName.toLowerCase().includes(q);
        const matchesDesc = Boolean(item.description && item.description.toLowerCase().includes(q));
        const matchesCat = Boolean(item.categoryName && item.categoryName.toLowerCase().includes(q));
        const matchesUnit = Boolean(item.unitName && item.unitName.toLowerCase().includes(q));
        const matchesCode = Boolean((item as any).itemCode && String((item as any).itemCode).toLowerCase().includes(q));
        const matchesPrice = Boolean(item.price && String(item.price).includes(q));

        if (!matchesName && !matchesDesc && !matchesCat && !matchesUnit && !matchesCode && !matchesPrice) {
          return false;
        }
      }

      return true;
    });
  }, [items, selectedCategory, stockFilter, vegFilter, searchQuery]);

  // Pagination Computations
  const totalItems = filteredItems.length;
  const isAll = itemsPerPage === 'all';
  const effectiveItemsPerPage = isAll ? Math.max(1, totalItems) : Number(itemsPerPage);
  const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalItems / effectiveItemsPerPage));
  const startIndex = isAll ? 0 : (currentPage - 1) * effectiveItemsPerPage;
  const endIndex = isAll ? totalItems : Math.min(startIndex + effectiveItemsPerPage, totalItems);
  const paginatedItems = isAll ? filteredItems : filteredItems.slice(startIndex, endIndex);

  // Selected Unit Name helper for live portion preview
  const currentUnitName = useMemo(() => {
    return units.find((u) => u.id === itemUnitId)?.unitName || '';
  }, [units, itemUnitId]);

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-3 sm:p-6 lg:p-8 space-y-6 max-w-[1760px] mx-auto">
          {/* Outlet Switcher Banner for SuperAdmin, SalesManager, Multi-Outlet Owners */}
          {(isSuperAdmin || isSalesPerson || availableStores.length > 1) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#E87916]/30 bg-gradient-to-r from-[#FFEBD6]/60 via-[#FFFFFF] to-[#FFEBD6]/30 dark:from-[#2A1E11] dark:via-[#161B22] dark:to-transparent p-3.5 sm:p-4 shadow-card">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/20 text-[#E87916] flex items-center justify-center shrink-0">
                  <Store className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#E87916]">
                      {isSuperAdmin
                        ? 'SuperAdmin Platform Scope (All Outlets)'
                        : isSalesPerson
                        ? 'Partner Scope (Onboarded Outlets Only)'
                        : 'Switch Outlet'}
                    </span>
                    {loadingStores && (
                      <span className="text-[10px] text-[#64748B] animate-pulse">Loading outlets...</span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                    {isSuperAdmin
                      ? 'Managing full catalog across all restaurants'
                      : isSalesPerson
                      ? 'Managing menu catalog for your onboarded outlet'
                      : 'Managing menu for active outlet'}
                  </p>
                </div>
              </div>

              <div className="w-full sm:w-auto sm:min-w-[300px]">
                <SearchableStoreSelect
                  stores={availableStores}
                  value={effectiveRestId}
                  onChange={handleStoreChange}
                  disabled={loadingStores || availableStores.length === 0}
                  placeholder="Type words to search outlet..."
                  scopeLabel={
                    isSuperAdmin
                      ? 'Platform Outlet'
                      : isSalesPerson
                      ? 'Onboarded Outlet'
                      : 'Switch Outlet'
                  }
                  className="w-full"
                />
              </div>
            </div>
          )}

          {/* Access Warning (if non-onboarded restaurant attempted by SalesManager) */}
          {accessWarning && (
            <div className="rounded-2xl border border-[#E87916]/35 bg-[#FFEBD6]/60 p-3.5 flex items-start gap-3 text-xs text-[#9A3412] dark:text-amber-300 font-bold shadow-2xs">
              <AlertCircle className="h-5 w-5 text-[#E87916] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-black">Access Notification</p>
                <p className="font-medium text-[#9A3412]/90 dark:text-amber-400">{accessWarning}</p>
              </div>
            </div>
          )}

          {/* Empty State for SalesManager with 0 onboarded stores */}
          {isSalesPerson && availableStores.length === 0 && !loadingStores && (
            <div className="rounded-2xl border border-dashed border-[#E87916]/40 bg-[#FFEBD6]/30 p-8 text-center space-y-3">
              <Store className="h-10 w-10 text-[#E87916] mx-auto opacity-70" />
              <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                No Onboarded Outlets Yet
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto">
                As a Sales Partner / Manager, you can create and manage menu catalogs for restaurants that you onboard. Onboard your first restaurant to get started.
              </p>
              <button
                type="button"
                onClick={() => router.push('/superadmin/onboard')}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#087A50] to-[#063D30] px-4 py-2 text-xs font-black text-white shadow-md hover:opacity-95 transition-opacity"
              >
                <Plus className="h-4 w-4" />
                <span>Onboard New Restaurant</span>
              </button>
            </div>
          )}

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-gradient-to-tr from-[#E87916] to-[#FF9F43] flex items-center justify-center text-white shadow-md shadow-[#E87916]/20">
                  <UtensilsCrossed className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
                    Menu & Catalog
                  </h1>
                  <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                    {currentStoreName} • {items.length} Dishes
                  </p>
                </div>
              </div>
            </div>

            {/* Top Quick Actions */}
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              {/* View Mode Switcher */}
              <div className="flex items-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-1 text-xs shadow-2xs">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Dish Cards View"
                  className={`p-1.5 rounded-lg transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Spreadsheet Table View"
                  className={`p-1.5 rounded-lg transition-colors ${
                    viewMode === 'table'
                      ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>

              {/* Add Unit Button */}
              <button
                type="button"
                onClick={() => setUnitModalOpen(true)}
                className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/40 shadow-2xs transition-colors"
              >
                <Tag className="h-3.5 w-3.5 text-[#E87916]" />
                <span>+ Unit</span>
              </button>

              {/* Add Category Button */}
              <button
                type="button"
                onClick={handleOpenCreateCategory}
                className="flex items-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916]/40 shadow-2xs transition-colors"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[#E87916]" />
                <span>+ Category</span>
              </button>

              {/* Add Dish Button */}
              <button
                type="button"
                onClick={handleOpenCreate}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-4 py-2 text-xs font-extrabold text-white shadow-md shadow-[#E87916]/25 hover:opacity-95 transition-opacity"
              >
                <Plus className="h-4 w-4 stroke-[2.8]" />
                <span>+ Dish</span>
              </button>
            </div>
          </div>

          {/* Operational Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 shadow-card">
              <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider block">
                Total Items
              </span>
              <p className="mt-1 text-2xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tabular-nums">{items.length}</p>
            </div>

            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 shadow-card">
              <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider block">
                Categories
              </span>
              <p className="mt-1 text-2xl font-extrabold text-[#E87916] tabular-nums">{visibleCategories.length}</p>
            </div>

            <div className="rounded-2xl border border-[#CBEAD4] dark:border-emerald-800/40 bg-[#EDF9F0]/60 dark:bg-emerald-950/20 p-4 shadow-card">
              <span className="text-[11px] font-bold text-[#087A50] dark:text-emerald-400 uppercase tracking-wider block">
                In Stock
              </span>
              <p className="mt-1 text-2xl font-extrabold text-[#087A50] dark:text-emerald-400 tabular-nums">{inStockCount}</p>
            </div>

            <div className="rounded-2xl border border-[#FECACA] dark:border-rose-900/40 bg-[#FEF2F2]/60 dark:bg-rose-950/20 p-4 shadow-card">
              <span className="text-[11px] font-bold text-[#DC2626] uppercase tracking-wider block">
                Out of Stock
              </span>
              <p className="mt-1 text-2xl font-extrabold text-[#DC2626] tabular-nums">{outOfStockCount}</p>
            </div>
          </div>

          {/* Search & Stock Filter Compact Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FFFFFF] dark:bg-[#161B22] p-3.5 shadow-card">
            {/* Search Field */}
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#E87916]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dish, category, portion, or price..."
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-10 pr-9 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172033]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Quick 3-way Stock Switcher */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-1 text-xs shrink-0">
                <span className="hidden sm:inline-flex items-center gap-1 px-1.5 text-[10px] font-bold text-[#64748B] uppercase tracking-wider">
                  <Boxes className="h-3.5 w-3.5 text-[#64748B]" />
                  Stock:
                </span>
                <button
                  type="button"
                  onClick={() => setStockFilter('all')}
                  className={`rounded-lg px-2.5 py-1 font-bold transition-all ${
                    stockFilter === 'all'
                      ? 'bg-[#172033] dark:bg-white text-white dark:text-[#172033] shadow-xs'
                      : 'text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  All ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('instock')}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold transition-all ${
                    stockFilter === 'instock'
                      ? 'bg-[#087A50] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#087A50]'
                  }`}
                >
                  <PackageCheck className="h-3.5 w-3.5" />
                  <span>In Stock ({inStockCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStockFilter('outofstock')}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold transition-all ${
                    stockFilter === 'outofstock'
                      ? 'bg-[#DC2626] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#DC2626]'
                  }`}
                >
                  <PackageX className="h-3.5 w-3.5" />
                  <span>Out of Stock ({outOfStockCount})</span>
                </button>
              </div>

              {/* Veg / Non-Veg Dietary Filter */}
              <div className="flex items-center gap-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-1 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setVegFilter('ALL')}
                  className={`rounded-lg px-2.5 py-1 font-bold transition-all ${
                    vegFilter === 'ALL'
                      ? 'bg-[#172033] dark:bg-white text-white dark:text-[#172033] shadow-xs'
                      : 'text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setVegFilter('VEG')}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold transition-all ${
                    vegFilter === 'VEG'
                      ? 'bg-[#087A50] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#087A50]'
                  }`}
                >
                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border border-[#087A50] bg-white dark:bg-[#11151B]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#087A50]" />
                  </span>
                  <span>Veg ({vegCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVegFilter('NON_VEG')}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold transition-all ${
                    vegFilter === 'NON_VEG'
                      ? 'bg-[#DC2626] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#DC2626]'
                  }`}
                >
                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border border-[#DC2626] bg-white dark:bg-[#11151B]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                  </span>
                  <span>Non-Veg ({nonVegCount})</span>
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Category Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {/* All Categories Chip */}
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className={`shrink-0 flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                selectedCategory === null
                  ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs shadow-[#E87916]/20'
                  : 'border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] dark:text-[#94A3B8] hover:border-[#E87916]'
              }`}
            >
              <span>All Dishes</span>
              <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold tabular-nums ${
                selectedCategory === null ? 'bg-white/20 text-white' : 'bg-[#F8F7F4] dark:bg-white/10 text-[#64748B]'
              }`}>
                {items.length}
              </span>
            </button>

            {/* Dynamic Categories */}
            {visibleCategories.map((cat) => {
              const count = items.filter((i) => 
                Number(i.categoryId) === Number(cat.id) || 
                (i.categoryName && i.categoryName.trim().toLowerCase() === (cat.categoryName || '').trim().toLowerCase())
              ).length;
              const isSelected = selectedCategory === cat.id;
              return (
                <div
                  key={`cat-${cat.id}`}
                  className={`group shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                    isSelected
                      ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs shadow-[#E87916]/20'
                      : 'border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] text-[#64748B] dark:text-[#94A3B8] hover:border-[#E87916]'
                  }`}
                >
                  <button type="button" onClick={() => setSelectedCategory(cat.id)} className="flex items-center gap-1.5">
                    <span>{cat.categoryName}</span>
                    <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold tabular-nums ${
                      isSelected ? 'bg-white/25 text-white' : 'bg-[#F8F7F4] dark:bg-white/10 text-[#64748B]'
                    }`}>
                      {count}
                    </span>
                  </button>

                  <div className="flex items-center gap-0.5 ml-1 border-l border-current/20 pl-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEditCategory(cat);
                      }}
                      title="Edit Category"
                      className="rounded p-1 opacity-70 hover:opacity-100 transition-opacity"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Quick Add Category Pill */}
            <button
              type="button"
              onClick={handleOpenCreateCategory}
              className="shrink-0 flex items-center gap-1 rounded-xl border border-dashed border-[#E87916] px-3 py-2 text-xs font-bold text-[#E87916] hover:bg-[#FFEBD6]/40 transition-colors"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>+ Category</span>
            </button>

            {/* Quick Add Unit Pill */}
            <button
              type="button"
              onClick={() => setUnitModalOpen(true)}
              className="shrink-0 flex items-center gap-1 rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#26323E] px-3 py-2 text-xs font-bold text-[#64748B] dark:text-[#94A3B8] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
            >
              <Tag className="h-3.5 w-3.5" />
              <span>+ Unit</span>
            </button>
          </div>

          {/* Main Menu Display Area */}
          {loading ? (
            <div className="space-y-4">
              <MenuGridSkeleton count={8} />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] py-20 px-4 text-center shadow-card">
              <div className="mx-auto h-16 w-16 rounded-full bg-[#FFEBD6] dark:bg-[#E87916]/15 flex items-center justify-center text-[#E87916] mb-3">
                <UtensilsCrossed className="h-8 w-8" />
              </div>
              <h3 className="text-base font-bold text-[#172033] dark:text-[#F8FAFC]">No Menu Items Found</h3>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] max-w-sm mx-auto">
                {searchQuery || selectedCategory || stockFilter !== 'all' || vegFilter !== 'ALL'
                  ? 'Try adjusting your search query, stock filter, or active category.'
                  : 'Start setting up your restaurant menu by adding your first dish.'}
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                {searchQuery || selectedCategory || stockFilter !== 'all' || vegFilter !== 'ALL' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory(null);
                      setStockFilter('all');
                      setVegFilter('ALL');
                    }}
                    className="rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] px-4 py-2 text-xs font-bold text-[#E87916] hover:opacity-90"
                  >
                    Reset All Filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] px-5 py-2.5 text-xs font-black text-white shadow-md shadow-[#E87916]/20 hover:opacity-95"
                  >
                    <Plus className="h-4 w-4 stroke-[2.8]" />
                    <span>Add First Dish</span>
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            /* ===================== GRID CARDS VIEW (Menza Standard) ===================== */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5 gap-4">
              {paginatedItems.map((item) => {
                const cat = categories.find((c) => c.id === item.categoryId);
                const routedStation = stations.find((s) => s.id === item.kitchenStationId)
                  || (item.kitchenStationName ? { stationName: item.kitchenStationName } : null)
                  || stations.find((s) => s.id === cat?.kitchenStationId)
                  || (cat?.kitchenStationName ? { stationName: cat.kitchenStationName } : null);

                return (
                  <div
                    key={`card-${item.id}`}
                    className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-4 shadow-card hover:shadow-card-hover hover:border-[#E87916]/40 transition-all flex flex-col justify-between gap-3"
                  >
                    {/* Top Row: Thumbnail + Details + Controls */}
                    <div className="flex items-start gap-3">
                      {/* Thumbnail with Veg Indicator Badge */}
                      <div className="relative h-16 w-16 shrink-0 rounded-xl overflow-hidden border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] shadow-2xs">
                        <DishImage
                          src={item.imageUrl}
                          alt={item.itemName}
                          isVeg={item.isVeg}
                          showDietBadge={true}
                          fallbackIconSize={20}
                        />
                      </div>

                      {/* Main Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC] break-words">
                            {item.itemName}
                          </h4>
                          {item.isSpicy && (
                            <span className="inline-flex items-center text-[#DC2626]" title="Spicy Dish">
                              <Flame className="h-3.5 w-3.5 fill-red-500 text-red-500" />
                            </span>
                          )}
                        </div>

                        {/* Meta Tags Row */}
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          {item.categoryName && (
                            <span className="rounded-md bg-[#F8F7F4] dark:bg-white/5 border border-[#E8E5DF] dark:border-[#26323E] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                              {item.categoryName}
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1 rounded-md bg-[#F8F7F4] dark:bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                            <Clock className="h-2.5 w-2.5" />
                            <span>{item.preparationTimeMinutes || 15}m</span>
                          </span>

                          {item.unitName && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#F8F7F4] dark:bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                              <PackageCheck className="h-2.5 w-2.5" />
                              <span>{item.unitName}</span>
                            </span>
                          )}

                          {routedStation && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#FFEBD6] dark:bg-[#E87916]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E87916] border border-[#E87916]/25">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#E87916]" />
                              {routedStation.stationName}
                            </span>
                          )}
                        </div>

                        {/* Description */}
                        {item.description && (
                          <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8] line-clamp-1">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {/* Right Quick Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5 hover:text-[#E87916] transition-colors"
                          title="Edit Dish"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#FEF2F2] dark:hover:bg-rose-950/40 hover:text-[#DC2626] transition-colors"
                          title="Delete Dish"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Bottom Row: Price, Portions CTA, and Stock Switch */}
                    <div className="pt-2.5 border-t border-[#E8E5DF] dark:border-[#26323E] flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-black text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                          ₹{item.price}
                        </span>
                        {Boolean(item.portionDisplay || item.unitName) && (
                          <span className="rounded-md bg-[#FFEBD6] dark:bg-[#E87916]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E87916]">
                            {item.portionDisplay || `${item.quantity && item.quantity > 0 ? item.quantity : 1} ${item.unitName}`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Portions & Addons CTA */}
                        <button
                          type="button"
                          onClick={() => setManagingVariantsItem(item)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-2.5 py-1 text-[11px] font-bold text-[#E87916] hover:opacity-90 transition-opacity"
                          title="Manage Portion Sizing & Add-on Modifiers"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Portions & Addons</span>
                        </button>

                        {/* In Stock Switch Button */}
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(item)}
                          disabled={togglingItemId === item.id}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black transition-all ${
                            item.isAvailable !== false
                              ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4] hover:opacity-90'
                              : 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] hover:opacity-90'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              item.isAvailable !== false ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
                            }`}
                          />
                          <span>{item.isAvailable !== false ? 'IN STOCK' : 'OUT'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ===================== TABLE VIEW ===================== */
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#FFFFFF] dark:bg-[#161B22] shadow-card overflow-hidden">
              {/* Mobile List Cards (< 768px) */}
              <div className="md:hidden divide-y divide-[#E8E5DF] dark:divide-[#26323E]">
                {paginatedItems.map((item) => {
                  const cat = categories.find((c) => c.id === item.categoryId);
                  const catName = cat?.categoryName || 'General';
                  return (
                    <div key={`mobile-table-${item.id}`} className="p-3.5 space-y-2.5">
                      <div className="flex items-start gap-3">
                        <div className="h-12 w-12 shrink-0 rounded-xl overflow-hidden border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B]">
                          <DishImage
                            src={item.imageUrl}
                            alt={item.itemName}
                            isVeg={item.isVeg}
                            showDietBadge
                            fallbackIconSize={18}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC] break-words">
                              {item.itemName}
                            </p>
                            <p className="font-extrabold text-sm text-[#172033] dark:text-[#F8FAFC] tabular-nums shrink-0">
                              ₹{item.price}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                            <span className="rounded-md bg-[#F8F7F4] dark:bg-white/5 border border-[#E8E5DF] dark:border-[#26323E] px-1.5 py-0.5 font-medium">
                              {catName}
                            </span>
                            <span className="inline-flex items-center gap-0.5 tabular-nums">
                              <Clock className="h-2.5 w-2.5" />
                              {item.preparationTimeMinutes || 15}m
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(item)}
                          disabled={togglingItemId === item.id}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            item.isAvailable !== false
                              ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4]'
                              : 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${item.isAvailable !== false ? 'bg-[#16A34A]' : 'bg-[#DC2626]'}`} />
                          <span>{item.isAvailable !== false ? 'Available' : 'Out of Stock'}</span>
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setManagingVariantsItem(item)}
                            className="flex items-center gap-1 rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#E87916]"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>Variants</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-1.5 text-[#64748B]"
                            title="Edit Dish"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item)}
                            className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-1.5 text-[#64748B]"
                            title="Delete Dish"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] dark:text-[#94A3B8]">
                    <tr>
                      <th className="py-3.5 px-4 font-semibold">Dish</th>
                      <th className="py-3.5 px-4 font-semibold">Category</th>
                      <th className="py-3.5 px-4 font-semibold">Price & Portion</th>
                      <th className="py-3.5 px-4 font-semibold text-center">Status</th>
                      <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8E5DF] dark:divide-[#26323E]">
                    {paginatedItems.map((item) => {
                      const cat = categories.find((c) => c.id === item.categoryId);
                      const catName = cat?.categoryName || 'General';
                      const routedStation = stations.find((s) => s.id === item.kitchenStationId)
                        || (item.kitchenStationName ? { stationName: item.kitchenStationName } : null)
                        || stations.find((s) => s.id === cat?.kitchenStationId)
                        || (cat?.kitchenStationName ? { stationName: cat.kitchenStationName } : null);

                      return (
                        <tr key={`table-${item.id}`} className="hover:bg-[#F8F7F4]/70 dark:hover:bg-white/5 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="h-12 w-12 shrink-0 rounded-xl overflow-hidden border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] shadow-2xs">
                                <DishImage
                                  src={item.imageUrl}
                                  alt={item.itemName}
                                  isVeg={item.isVeg}
                                  showDietBadge
                                  fallbackIconSize={18}
                                />
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="font-bold text-sm text-[#172033] dark:text-[#F8FAFC]">{item.itemName}</p>
                                  {item.isSpicy && (
                                    <span title="Spicy Dish">
                                      <Flame className="h-3 w-3 fill-red-500 text-red-500" />
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-0.5 rounded bg-[#F8F7F4] dark:bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-[#64748B] tabular-nums">
                                    <Clock className="h-2.5 w-2.5" />
                                    {item.preparationTimeMinutes || 15}m
                                  </span>
                                </div>
                                {item.description ? (
                                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] line-clamp-1 max-w-xs">{item.description}</p>
                                ) : (item as any).itemCode ? (
                                  <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">Code: {(item as any).itemCode}</p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[#64748B] dark:text-[#94A3B8]">
                            <div className="flex flex-col gap-1 items-start">
                              <span className="rounded-lg bg-[#F8F7F4] dark:bg-white/5 border border-[#E8E5DF] dark:border-[#26323E] px-2 py-1 text-[11px] font-medium">
                                {catName}
                              </span>
                              {routedStation && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#FFEBD6] dark:bg-[#E87916]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#E87916] border border-[#E87916]/25">
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#E87916]" />
                                  {routedStation.stationName}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-extrabold text-sm text-[#172033] dark:text-[#F8FAFC] tabular-nums">₹{item.price}</p>
                            {Boolean(item.portionDisplay || item.unitName) && (
                              <p className="text-[10px] font-semibold text-[#E87916]">
                                {item.portionDisplay || `${item.quantity && item.quantity > 0 ? item.quantity : 1} ${item.unitName}`}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(item)}
                              disabled={togglingItemId === item.id}
                              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition-all ${
                                item.isAvailable !== false
                                  ? 'bg-[#EDF9F0] text-[#087A50] border border-[#CBEAD4]'
                                  : 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  item.isAvailable !== false ? 'bg-[#16A34A]' : 'bg-[#DC2626]'
                                }`}
                              />
                              <span>{item.isAvailable !== false ? 'Available' : 'Out of Stock'}</span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setManagingVariantsItem(item)}
                                className="flex items-center gap-1.5 rounded-xl border border-[#E87916]/30 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-2.5 py-1.5 text-xs font-bold text-[#E87916] hover:opacity-90 transition-opacity"
                                title="Portions, Variants & Addons"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Portions & Addons</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-2 text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] transition-colors"
                                title="Edit Dish"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item)}
                                className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] p-2 text-[#64748B] hover:border-[#DC2626] hover:text-[#DC2626] transition-colors"
                                title="Delete Dish"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Modern Pagination Toolbar */}
          {totalItems > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-3.5 shadow-card text-xs">
              <span className="text-[#64748B] dark:text-[#94A3B8] font-medium tabular-nums">
                Showing{' '}
                <strong className="text-[#E87916] font-bold">
                  {isAll ? totalItems : `${startIndex + 1}–${endIndex}`}
                </strong>{' '}
                of <strong className="text-[#172033] dark:text-[#F8FAFC] font-bold">{totalItems}</strong> dishes
              </span>

              <div className="flex items-center gap-3 flex-wrap">
                {/* Rows Per Page Selector */}
                <div className="flex items-center gap-2">
                  <span className="text-[#64748B] dark:text-[#94A3B8] font-medium text-xs">Rows:</span>
                  <div className="flex items-center bg-[#F8F7F4] dark:bg-[#11151B] p-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] gap-1">
                    {([10, 25, 50, 'all'] as const).map((size) => (
                      <button
                        key={`ps-${size}`}
                        type="button"
                        onClick={() => setItemsPerPage(size)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                          itemsPerPage === size
                            ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                            : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#E87916]'
                        }`}
                      >
                        {size === 'all' ? 'All' : size}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Page Controls */}
                {!isAll && totalPages > 1 && (
                  <div className="flex items-center gap-1.5 tabular-nums">
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] disabled:opacity-40 transition-colors"
                      title="Previous page"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <div className="h-8 px-3 inline-flex items-center justify-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-xs font-semibold">
                      <span className="text-[#E87916] font-bold">{currentPage}</span>
                      <span className="text-[#64748B] dark:text-[#94A3B8] mx-1 font-normal">/</span>
                      <span className="text-[#172033] dark:text-[#F8FAFC] font-bold">{totalPages}</span>
                    </div>
                    <button
                      type="button"
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] hover:border-[#E87916] hover:text-[#E87916] disabled:opacity-40 transition-colors"
                      title="Next page"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ===================== MODALS ===================== */}

        {/* 1. ADD / EDIT MENU ITEM MODAL */}
        {itemModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 md:p-6 overflow-y-auto">
            <div className="relative w-full max-w-2xl max-h-[92vh] flex flex-col rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl overflow-hidden my-auto">
              {/* Sticky Modal Header */}
              <div className="sticky top-0 z-20 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-md px-5 sm:px-6 py-4 border-b border-[#E8E5DF] dark:border-[#26323E] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] flex items-center justify-center">
                    <ChefHat className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                      {editingItem ? 'Edit Dish Details' : 'Add New Dish'}
                    </h3>
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                      {editingItem ? `Update details for "${editingItem.itemName}"` : 'Configure dish pricing, portion sizing, and preparation lines'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="h-8 w-8 rounded-full bg-[#F8F7F4] dark:bg-[#11151B] border border-[#E8E5DF] dark:border-[#26323E] text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <form onSubmit={handleSaveItem} className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4 text-xs">
                {/* DISH NAME */}
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                    Dish Name *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Butter Paneer Masala"
                    className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                  />
                </div>

                {/* DISH PHOTO */}
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                    Dish Photo (Optional)
                  </label>
                  {itemImageUrl ? (
                    <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] overflow-hidden">
                      <div className="relative h-36 w-full bg-black/5 dark:bg-white/5">
                        <img
                          src={itemImageUrl}
                          alt={itemName || 'Dish preview'}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 rounded-lg text-[10px] font-bold text-white">
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                          <span>Photo Attached</span>
                        </div>
                      </div>
                      <div className="p-3 flex items-center justify-between gap-2 bg-white dark:bg-[#161B22] border-t border-[#E8E5DF] dark:border-[#26323E]">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 px-3 py-1.5 text-xs font-bold text-[#E87916] hover:opacity-90 transition-opacity">
                          <Camera className="h-3.5 w-3.5" />
                          <span>{isUploadingImage ? 'Uploading...' : 'Change Photo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isUploadingImage}
                            onChange={handleDishImageUpload}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setItemImageUrl('')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#FEF2F2] px-3 py-1.5 text-xs font-bold text-[#DC2626] hover:opacity-90 transition-opacity"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="cursor-pointer block rounded-2xl border-2 border-dashed border-[#E87916]/40 hover:border-[#E87916] bg-[#F8F7F4] dark:bg-[#11151B] p-4 text-center transition-all group">
                        <div className="h-10 w-10 rounded-full bg-[#FFEBD6] dark:bg-[#E87916]/15 text-[#E87916] flex items-center justify-center mx-auto mb-2 group-hover:scale-110 transition-transform">
                          <Camera className="h-5 w-5" />
                        </div>
                        <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                          {isUploadingImage ? 'Uploading Image...' : 'Upload Dish Photo'}
                        </p>
                        <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                          Tap to capture or choose from library / files
                        </p>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingImage}
                          onChange={handleDishImageUpload}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={itemImageUrl}
                        onChange={(e) => setItemImageUrl(e.target.value)}
                        placeholder="Or enter direct image URL (https://...)"
                        className="w-full h-9 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                      />
                    </div>
                  )}
                </div>

                {/* CATEGORY SELECTOR */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                      Category *
                    </label>
                    <button
                      type="button"
                      onClick={handleOpenCreateCategory}
                      className="text-[11px] font-bold text-[#E87916] hover:underline"
                    >
                      + New Category
                    </button>
                  </div>
                  <SearchableCategorySelect
                    categories={categories}
                    value={itemCategoryId}
                    onChange={(catId) => setItemCategoryId(catId)}
                    onAddNewCategory={handleOpenCreateCategory}
                  />
                </div>

                {/* BASE PRICE, PORTION QTY & PREP TIME */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                      Base Price (₹) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#64748B]">₹</span>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.5"
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        placeholder="e.g. 280"
                        className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-8 pr-3 font-bold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                      Portion Qty
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={itemQuantity}
                      onChange={(e) => setItemQuantity(e.target.value)}
                      placeholder="e.g. 1"
                      className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                      Prep (Min)
                    </label>
                    <div className="relative">
                      <Clock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
                      <input
                        type="number"
                        min="1"
                        value={itemPrepTime}
                        onChange={(e) => setItemPrepTime(e.target.value)}
                        placeholder="e.g. 15"
                        className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-9 pr-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {/* SERVING UNIT & PORTION DISPLAY */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                        Serving Unit
                      </label>
                      <button
                        type="button"
                        onClick={() => setUnitModalOpen(true)}
                        className="text-[11px] font-bold text-[#E87916] hover:underline"
                      >
                        + New Unit
                      </button>
                    </div>
                    <select
                      value={itemUnitId ?? ''}
                      onChange={(e) => setItemUnitId(e.target.value ? Number(e.target.value) : undefined)}
                      className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                    >
                      {units.map((u) => (
                        <option key={`opt-u-${u.id}`} value={u.id}>
                          {u.unitName} {u.shortName ? `(${u.shortName})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                        Portion Display (Optional)
                      </label>
                      {currentUnitName && (
                        <span className="text-[10px] text-[#64748B]">
                          Auto: {itemQuantity || 1} {currentUnitName}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={itemPortionDisplay}
                      onChange={(e) => setItemPortionDisplay(e.target.value)}
                      placeholder={currentUnitName ? `e.g. ${itemQuantity || 1} ${currentUnitName} / Half` : 'e.g. 1 Plate / 2 Pcs'}
                      className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                    />
                  </div>
                </div>

                {/* DESCRIPTION */}
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={itemDesc}
                    onChange={(e) => setItemDesc(e.target.value)}
                    placeholder="Ingredients, taste notes, allergens, or preparation details"
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors resize-none"
                  />
                </div>

                {/* PREPARATION KITCHEN STATION ROUTING */}
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                    Preparation Kitchen Station
                  </label>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setItemStationId(undefined)}
                      className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                        !itemStationId
                          ? 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                          : 'border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] hover:border-[#E87916]'
                      }`}
                    >
                      Inherit from Category (Main Kitchen)
                    </button>
                    {stations.map((st) => {
                      const isSelected = itemStationId === st.id;
                      const stationColor = st.colorHex || (st as any).badgeColor;
                      return (
                        <button
                          key={`chip-st-${st.id}`}
                          type="button"
                          onClick={() => setItemStationId(st.id)}
                          style={isSelected && stationColor ? { backgroundColor: stationColor, borderColor: stationColor } : undefined}
                          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                            isSelected
                              ? (stationColor ? 'text-white shadow-xs' : 'bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs')
                              : 'border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B] hover:border-[#E87916]'
                          }`}
                        >
                          {st.stationName} ({st.stationCode})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* DIETARY & SPICY SWITCH CARDS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Vegetarian Switch Card */}
                  <div
                    onClick={() => setItemIsVeg(!itemIsVeg)}
                    className={`cursor-pointer rounded-2xl border p-3 flex items-center justify-between transition-all select-none ${
                      itemIsVeg
                        ? 'border-[#CBEAD4] bg-[#EDF9F0]'
                        : 'border-[#FECACA] bg-[#FEF2F2]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`h-4 w-4 rounded-md border-2 flex items-center justify-center ${
                        itemIsVeg ? 'border-[#087A50]' : 'border-[#DC2626]'
                      }`}>
                        <div className={`h-2 w-2 rounded-full ${itemIsVeg ? 'bg-[#087A50]' : 'bg-[#DC2626]'}`} />
                      </div>
                      <div>
                        <p className={`font-bold text-xs ${itemIsVeg ? 'text-[#087A50] dark:text-emerald-400' : 'text-[#DC2626] dark:text-red-400'}`}>
                          {itemIsVeg ? 'Vegetarian 🟩' : 'Non-Vegetarian 🟥'}
                        </p>
                        <span className="text-[10px] text-[#64748B]">
                          {itemIsVeg ? 'Pure veg dietary dish' : 'Contains meat / egg / seafood'}
                        </span>
                      </div>
                    </div>
                    <div className={`relative h-6 w-11 rounded-full transition-colors ${
                      itemIsVeg ? 'bg-[#087A50]' : 'bg-[#DC2626]'
                    }`}>
                      <div className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                        itemIsVeg ? 'left-5' : 'left-0.5'
                      }`} />
                    </div>
                  </div>

                  {/* Spicy Dish Switch Card */}
                  <div
                    onClick={() => setItemIsSpicy(!itemIsSpicy)}
                    className={`cursor-pointer rounded-2xl border p-3 flex items-center justify-between transition-all select-none ${
                      itemIsSpicy
                        ? 'border-[#FECACA] bg-[#FEF2F2]'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`h-8 w-8 rounded-xl flex items-center justify-center ${
                        itemIsSpicy ? 'bg-red-500/15 text-[#DC2626]' : 'bg-black/5 dark:bg-white/5 text-[#64748B]'
                      }`}>
                        <Flame className={`h-4 w-4 ${itemIsSpicy ? 'fill-red-500 text-red-500' : 'text-[#64748B]'}`} />
                      </div>
                      <div>
                        <p className={`font-bold text-xs ${itemIsSpicy ? 'text-[#DC2626] dark:text-red-400' : 'text-[#172033] dark:text-[#F8FAFC]'}`}>
                          {itemIsSpicy ? 'Spicy Dish 🌶️' : 'Mild / Normal'}
                        </p>
                        <span className="text-[10px] text-[#64748B]">
                          {itemIsSpicy ? 'Marked with chili flame icon' : 'Regular spice level'}
                        </span>
                      </div>
                    </div>
                    <div className={`relative h-6 w-11 rounded-full transition-colors ${
                      itemIsSpicy ? 'bg-[#DC2626]' : 'bg-gray-300 dark:bg-gray-600'
                    }`}>
                      <div className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                        itemIsSpicy ? 'left-5' : 'left-0.5'
                      }`} />
                    </div>
                  </div>
                </div>

                {/* ITEM CODE */}
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1.5">
                    Item Code / Short ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={itemCode}
                    onChange={(e) => setItemCode(e.target.value)}
                    placeholder="e.g. BPM-01"
                    className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors"
                  />
                </div>
              </form>

              {/* Sticky Modal Footer */}
              <div className="sticky bottom-0 z-20 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-md px-5 sm:px-6 py-4 border-t border-[#E8E5DF] dark:border-[#26323E] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] font-bold text-xs text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveItem}
                  disabled={savingItem}
                  className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] font-black text-xs text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity"
                >
                  {savingItem ? (
                    <span>Saving...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{editingItem ? 'UPDATE DISH' : 'SAVE DISH'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2. ADD / EDIT CATEGORY MODAL */}
        {catModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
            <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl p-6 my-auto">
              <div className="flex items-center justify-between mb-4 border-b border-[#E8E5DF] dark:border-[#26323E] pb-3">
                <div className="flex items-center gap-2.5">
                  <FolderOpen className="h-5 w-5 text-[#E87916]" />
                  <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                    {editingCategory ? 'Edit Category' : 'Create Menu Category'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCatModalOpen(false);
                    setEditingCategory(null);
                  }}
                  className="rounded-lg p-1 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
                {/* Searchable Autofill Category Name */}
                <div className="relative">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider">
                      Category Name *
                    </label>
                    {!editingCategory && (
                      <span className="text-[10px] text-[#E87916] font-semibold flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        Searchable DB Autofill
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      required
                      autoFocus
                      data-cat-name-input="true"
                      value={newCatName}
                      disabled={savingCat}
                      onFocus={() => {
                        if (!editingCategory) setShowCatSuggestions(true);
                      }}
                      onChange={(e) => {
                        setNewCatName(e.target.value);
                        setAutofilledFromDb(null);
                        if (!editingCategory) setShowCatSuggestions(true);
                      }}
                      placeholder="Type category (e.g. Starters, Main Course, Beverages)..."
                      className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-3 pr-9 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] transition-colors disabled:opacity-50"
                    />

                    {/* Right-hand loading spinner or search icon */}
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none">
                      {isLoadingCatSuggestions ? (
                        <div className="h-4 w-4 border-2 border-[#E87916]/30 border-t-[#E87916] rounded-full animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5 text-[#64748B]" />
                      )}
                    </div>
                  </div>

                  {/* Autofill Confirmation Chip */}
                  {autofilledFromDb && (
                    <div className="mt-1.5 flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#EDF9F0] border border-[#CBEAD4] text-[11px] font-bold text-[#087A50] dark:text-emerald-400">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#087A50] shrink-0" />
                        <span>Autofilled from DB: <strong>{autofilledFromDb}</strong></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAutofilledFromDb(null)}
                        className="text-[10px] text-[#087A50] dark:text-emerald-300 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  {/* Floating Suggestions Dropdown */}
                  {showCatSuggestions && !editingCategory && (
                    <div
                      className="absolute top-full left-0 right-0 mt-1 z-30 max-h-52 overflow-y-auto rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-xl p-1.5 space-y-1 animate-in fade-in zoom-in-95 duration-150"
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      {isLoadingCatSuggestions && catSuggestions.length === 0 ? (
                        <div className="py-4 text-center flex items-center justify-center gap-2 text-xs text-[#64748B]">
                          <div className="h-3.5 w-3.5 border-2 border-[#E87916]/30 border-t-[#E87916] rounded-full animate-spin" />
                          <span>Searching database categories...</span>
                        </div>
                      ) : catSuggestions.length > 0 ? (
                        <>
                          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center justify-between border-b border-[#E8E5DF] dark:border-[#26323E] mb-1">
                            <span>Categories in Database ({catSuggestions.length})</span>
                            <span className="text-[#E87916]">Click to Autofill</span>
                          </div>
                          {catSuggestions.map((cat) => (
                            <button
                              key={`sug-${cat.id}-${cat.categoryName}`}
                              type="button"
                              onClick={() => handleSelectCatSuggestion(cat)}
                              className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors flex items-center justify-between group"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-xs text-[#172033] dark:text-[#F8FAFC] group-hover:text-[#E87916]">
                                    {cat.categoryName}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-[#FFEBD6] text-[#E87916]">
                                    In DB
                                  </span>
                                </div>
                                {cat.description && (
                                  <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
                                    {cat.description}
                                  </p>
                                )}
                              </div>
                              <span className="text-[10px] font-bold text-[#E87916] opacity-0 group-hover:opacity-100 transition-opacity ml-2 shrink-0">
                                Autofill ↵
                              </span>
                            </button>
                          ))}
                        </>
                      ) : newCatName.trim() ? (
                        <div className="py-3 px-2 text-center space-y-1">
                          <p className="text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC]">
                            &ldquo;{newCatName.trim()}&rdquo; is not present in database
                          </p>
                          <p className="text-[10px] text-[#64748B]">
                            Fill details below & click <span className="font-bold text-[#E87916]">Create Category</span> to create it in DB.
                          </p>
                        </div>
                      ) : (
                        <div className="py-2 px-2 text-center text-[11px] text-[#64748B]">
                          Start typing to search existing categories in database
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    disabled={savingCat}
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="e.g. Freshly prepared appetizers & snacks"
                    className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1">
                    Assigned Kitchen Station (Optional)
                  </label>
                  <select
                    disabled={savingCat}
                    value={catStationId ?? ''}
                    onChange={(e) => setCatStationId(e.target.value ? Number(e.target.value) : undefined)}
                    className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] disabled:opacity-50"
                  >
                    <option value="">Default (Main Kitchen)</option>
                    {stations.map((st) => (
                      <option key={`c-st-${st.id}`} value={st.id}>
                        {st.stationName} ({st.stationCode})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Banner Image */}
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1">
                    Category Banner Image (Optional)
                  </label>
                  <div className="flex items-center gap-2 mb-2">
                    <label className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#E87916] bg-[#FFEBD6]/40 px-3 py-2 font-bold text-[#E87916] hover:opacity-90 transition-opacity ${savingCat ? 'opacity-50 pointer-events-none' : ''}`}>
                      <Camera className="h-3.5 w-3.5" />
                      <span>{isUploadingCatImage ? 'Uploading...' : 'Upload Banner'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploadingCatImage || savingCat}
                        onChange={handleCatImageUpload}
                        className="hidden"
                      />
                    </label>
                    {catImageUrl && (
                      <button
                        type="button"
                        disabled={savingCat}
                        onClick={() => setCatImageUrl('')}
                        className="inline-flex items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-2 font-bold text-[#DC2626] hover:opacity-90 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    disabled={savingCat}
                    value={catImageUrl}
                    onChange={(e) => setCatImageUrl(e.target.value)}
                    placeholder="Or enter banner image URL..."
                    className="w-full h-9 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916] disabled:opacity-50"
                  />
                </div>

                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={savingCat}
                    onClick={() => {
                      setCatModalOpen(false);
                      setEditingCategory(null);
                      setAutofilledFromDb(null);
                      setShowCatSuggestions(false);
                    }}
                    className="flex-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] py-2.5 font-bold text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-white/5 transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCat}
                    className="flex-1 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] py-2.5 font-bold text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity"
                  >
                    {savingCat ? (
                      <>
                        <div className="h-3.5 w-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{editingCategory ? 'Updating in DB...' : 'Creating in DB...'}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{editingCategory ? 'Save Changes' : 'Create Category'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 3. CREATE SERVING UNIT MODAL */}
        {unitModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4">
            <div className="w-full max-w-sm rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] shadow-2xl p-6 my-auto">
              <div className="flex items-center justify-between mb-4 border-b border-[#E8E5DF] dark:border-[#26323E] pb-3">
                <div className="flex items-center gap-2">
                  <Tag className="h-5 w-5 text-[#E87916]" />
                  <h3 className="text-base font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                    Create Serving Unit
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setUnitModalOpen(false)}
                  className="rounded-lg p-1 text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreateUnit} className="space-y-4 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1">
                    Unit Name *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    placeholder="e.g. Slice, Portion, Pitcher, Bowl, Scoop"
                    className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] uppercase tracking-wider mb-1">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={newUnitDesc}
                    onChange={(e) => setNewUnitDesc(e.target.value)}
                    placeholder="e.g. Standard single portion unit measure"
                    className="w-full h-10 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 font-medium text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>

                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setUnitModalOpen(false)}
                    className="flex-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] py-2.5 font-bold text-[#64748B]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingUnit}
                    className="flex-1 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] py-2.5 font-bold text-white shadow-md shadow-[#E87916]/20 hover:opacity-95 disabled:opacity-50"
                  >
                    {savingUnit ? 'Creating...' : 'Create Unit'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 4. MANAGE PORTIONS & ADD-ONS MODAL */}
        {managingVariantsItem && (
          <ManageVariantsModal
            isOpen={Boolean(managingVariantsItem)}
            item={managingVariantsItem}
            onClose={() => setManagingVariantsItem(null)}
            onUpdated={loadData}
          />
        )}
      </AppShell>
    </AuthGuard>
  );
}

export default function MenuCatalogPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#F8F7F4] dark:bg-[#0E1217]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#E87916]" />
        </div>
      }
    >
      <MenuCatalogContent />
    </Suspense>
  );
}
