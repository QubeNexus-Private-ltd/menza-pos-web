'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Store,
  ArrowLeft,
  Save,
  CreditCard,
  Check,
  Clock,
  Percent,
  MapPin,
  Upload,
  Image as ImageIcon,
  Camera,
  Sparkles,
  Loader2,
  Globe,
  Search,
  X,
  ChevronDown,
  QrCode,
  ArrowRight,
  LocateFixed,
  Bike,
  Map as MapIcon,
  Calendar,
  Coffee,
  UtensilsCrossed,
} from 'lucide-react';
import { FssaiLicenseSection } from '@/components/settings/FssaiLicenseSection';
import { parseCoordinatesFromInput, isValidCoordinates, formatCoordInput } from '@shared/domain/utils/locationUtils';
import { MapLocationPickerModal } from '@/components/common/MapLocationPickerModal';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AppShell } from '@/components/layout/AppShell';
import { StorefrontQrModal } from '@/components/tables/StorefrontQrModal';
import { useAuthStore } from '@shared/presentation/state/useAuthStore';
import { useSubscriptionStore } from '@/stores/useSubscriptionStore';
import { RestaurantConfigRemoteDataSource } from '@shared/data/datasources/RestaurantConfigRemoteDataSource';
import { TableRemoteDataSource } from '@shared/data/datasources/TableRemoteDataSource';
import { MasterDataRemoteDataSource } from '@shared/data/datasources/MasterDataRemoteDataSource';
import { MasterDataRepositoryImpl } from '@shared/data/repositories/MasterDataRepositoryImpl';
import { StateMaster } from '@shared/domain/models/MasterData';
import { WebImageUploadService } from '@/services/imageUploadService';
import { RestaurantConfigSkeleton } from '@/components/common/Skeleton';
import { FloatingToast, useToast } from '@/components/common/FloatingToast';

const configDataSource = new RestaurantConfigRemoteDataSource();
const tableDataSource = new TableRemoteDataSource();
const masterDataRepository = new MasterDataRepositoryImpl(new MasterDataRemoteDataSource());

const FULL_STATE_MASTER_LIST: StateMaster[] = [
  { stateCode: 'AP', stateDesc: 'Andhra Pradesh' },
  { stateCode: 'AR', stateDesc: 'Arunachal Pradesh' },
  { stateCode: 'AS', stateDesc: 'Assam' },
  { stateCode: 'BR', stateDesc: 'Bihar' },
  { stateCode: 'CG', stateDesc: 'Chhattisgarh' },
  { stateCode: 'GA', stateDesc: 'Goa' },
  { stateCode: 'GJ', stateDesc: 'Gujarat' },
  { stateCode: 'HR', stateDesc: 'Haryana' },
  { stateCode: 'HP', stateDesc: 'Himachal Pradesh' },
  { stateCode: 'JH', stateDesc: 'Jharkhand' },
  { stateCode: 'KA', stateDesc: 'Karnataka' },
  { stateCode: 'KL', stateDesc: 'Kerala' },
  { stateCode: 'MP', stateDesc: 'Madhya Pradesh' },
  { stateCode: 'MH', stateDesc: 'Maharashtra' },
  { stateCode: 'MN', stateDesc: 'Manipur' },
  { stateCode: 'ML', stateDesc: 'Meghalaya' },
  { stateCode: 'MZ', stateDesc: 'Mizoram' },
  { stateCode: 'NL', stateDesc: 'Nagaland' },
  { stateCode: 'OD', stateDesc: 'Odisha' },
  { stateCode: 'PB', stateDesc: 'Punjab' },
  { stateCode: 'RJ', stateDesc: 'Rajasthan' },
  { stateCode: 'SK', stateDesc: 'Sikkim' },
  { stateCode: 'TN', stateDesc: 'Tamil Nadu' },
  { stateCode: 'TG', stateDesc: 'Telangana' },
  { stateCode: 'TR', stateDesc: 'Tripura' },
  { stateCode: 'UP', stateDesc: 'Uttar Pradesh' },
  { stateCode: 'UK', stateDesc: 'Uttarakhand' },
  { stateCode: 'WB', stateDesc: 'West Bengal' },
  { stateCode: 'DL', stateDesc: 'Delhi' },
];

const SAMPLE_BANNERS = [
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80',
];

const SAMPLE_LOGOS = [
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=200&q=80',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=200&q=80',
];

export default function RestaurantConfigPage() {
  const router = useRouter();
  const { user, activeRestaurant, restaurants } = useAuthStore();
  const currentRestId = activeRestaurant?.restaurantId || (restaurants.length > 0 ? restaurants[0].restaurantId : 0);
  const isSuperAdmin = Boolean(
    user?.roles?.some((r) =>
      typeof r === 'string' &&
      ['SUPERADMIN', 'SUPER_ADMIN', 'SUPERADMINONLY'].includes(r.toUpperCase().replace(/[^A-Z]/g, ''))
    )
  );
  const { isFeatureAllowed, openRenewalModal } = useSubscriptionStore();
  const isTableOrderAllowed = isSuperAdmin || isFeatureAllowed('tableConfiguration');


  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingImages, setSavingImages] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const { toast, showToast, dismissToast } = useToast(4200);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('KA');
  const [imageUrl, setImageUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [fssaiExpiryDate, setFssaiExpiryDate] = useState('');
  const [fssaiDocumentBlobName, setFssaiDocumentBlobName] = useState<string | null>(null);
  const [fssaiDocumentFileName, setFssaiDocumentFileName] = useState<string | null>(null);
  const [fssaiDocumentContentType, setFssaiDocumentContentType] = useState<string | null>(null);
  const [storeSlug, setStoreSlug] = useState('');
  const [cgstRate, setCgstRate] = useState('2.5');
  const [sgstRate, setSgstRate] = useState('2.5');
  const [isOpen, setIsOpen] = useState(true);
  const [dineInPaymentMode, setDineInPaymentMode] = useState<'PREPAID' | 'POSTPAID'>('PREPAID');

  // Business Profile, Operating Hours & Reservation Policy
  const [businessProfile, setBusinessProfile] = useState<'QSR_CAFE' | 'DINE_IN' | 'HYBRID'>('HYBRID');
  const [savingProfile, setSavingProfile] = useState(false);
  const [orderingMode, setOrderingMode] = useState<'SCHEDULE' | 'MANUAL'>('SCHEDULE');
  const [openingTime, setOpeningTime] = useState('10:00');
  const [closingTime, setClosingTime] = useState('23:00');
  const [lastOrderBufferMinutes, setLastOrderBufferMinutes] = useState('30');
  const [isAdvanceBookingEnabled, setIsAdvanceBookingEnabled] = useState(true);
  const [slotDurationMinutes, setSlotDurationMinutes] = useState('75');
  const [advanceBookingWindowDays, setAdvanceBookingWindowDays] = useState('14');
  const [requireAdvanceDeposit, setRequireAdvanceDeposit] = useState(false);
  const [depositAmountPerPerson, setDepositAmountPerPerson] = useState('100');

  // States & Modals
  const [states, setStates] = useState<StateMaster[]>(FULL_STATE_MASTER_LIST);
  const [stateModalVisible, setStateModalVisible] = useState(false);
  const [stateSearchQuery, setStateSearchQuery] = useState('');

  // Image Picker Modal
  const [imageModalVisible, setImageModalVisible] = useState(false);
  const [activeUploadTarget, setActiveUploadTarget] = useState<'imageUrl' | 'logoUrl'>('imageUrl');
  const [customImageUrlInput, setCustomImageUrlInput] = useState('');
  const [storeQrOpen, setStoreQrOpen] = useState(false);

  // Geo-Location, Discovery & Home Delivery Settings
  const [latitudeInput, setLatitudeInput] = useState('');
  const [longitudeInput, setLongitudeInput] = useState('');
  const [mapLinkInput, setMapLinkInput] = useState('');
  const [detectingGps, setDetectingGps] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'identity' | 'operations' | 'taxes' | 'location'>('identity');
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [deliveryDirty, setDeliveryDirty] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const requestedTab = new URLSearchParams(window.location.search).get('tab');
    if (
      requestedTab === 'identity' ||
      requestedTab === 'operations' ||
      requestedTab === 'taxes' ||
      requestedTab === 'location'
    ) {
      setActiveTab(requestedTab);
    }
  }, []);
  const [deliveryEnabled, setDeliveryEnabled] = useState(false);
  const [dietaryType, setDietaryType] = useState<'PURE_VEG' | 'NON_VEG' | 'BOTH'>('BOTH');
  const [cuisinesInput, setCuisinesInput] = useState('');
  const [avgPrepTimeInput, setAvgPrepTimeInput] = useState('25');
  const [deliveryRadiusInput, setDeliveryRadiusInput] = useState('5');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('30');
  const [freeDeliveryAboveInput, setFreeDeliveryAboveInput] = useState('');
  const [minDeliveryOrderInput, setMinDeliveryOrderInput] = useState('0');
  const [isPaymentRequiredForDelivery, setIsPaymentRequiredForDelivery] = useState(true);
  const [allowCashOnDelivery, setAllowCashOnDelivery] = useState(false);

  // Clean slate upon restaurant switch
  useEffect(() => {
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setCity('');
    setImageUrl('');
    setLogoUrl('');
    setGstNumber('');
    setLatitudeInput('');
    setLongitudeInput('');
    setMapLinkInput('');
    setDeliveryEnabled(false);
    setDietaryType('BOTH');
    setCuisinesInput('');
    setDeliveryDirty(false);
    setLoading(true);
  }, [currentRestId]);


  useEffect(() => {
    masterDataRepository
      .getStates()
      .then((list) => {
        if (list && list.length > 0) setStates(list);
      })
      .catch(() => setStates(FULL_STATE_MASTER_LIST));
  }, []);

  const filteredStates = useMemo(() => {
    if (!stateSearchQuery.trim()) return states;
    const q = stateSearchQuery.toLowerCase().trim();
    return states.filter(
      (st) =>
        st.stateCode.toLowerCase().includes(q) ||
        st.stateDesc.toLowerCase().includes(q)
    );
  }, [states, stateSearchQuery]);

  const getSelectedStateDisplay = (val?: string) => {
    if (!val) return 'Select State';
    const matched = states.find(
      (s) =>
        s.stateCode.toLowerCase() === val.toLowerCase() ||
        s.stateDesc.toLowerCase() === val.toLowerCase()
    );
    return matched ? `${matched.stateDesc} (${matched.stateCode})` : val;
  };

  const loadConfig = useCallback(async () => {
    if (!currentRestId) return;
    try {
      setLoading(true);
      const [cfg, op, delCfgRes, resCfgRes] = await Promise.allSettled([
        configDataSource.getConfig(currentRestId),
        configDataSource.getOperatingStatus(currentRestId),
        configDataSource.getDeliverySettings(currentRestId),
        tableDataSource.getReservationConfig(currentRestId),
      ]);

      if (delCfgRes.status === 'fulfilled' && delCfgRes.value) {
        const d = delCfgRes.value;
        setLatitudeInput(d.latitude != null ? formatCoordInput(Number(d.latitude)) : '');
        setLongitudeInput(d.longitude != null ? formatCoordInput(Number(d.longitude)) : '');
        setDeliveryEnabled(Boolean(d.isDeliveryEnabled));
        const dt = String(d.dietaryType || 'BOTH').toUpperCase();
        setDietaryType(dt === 'PURE_VEG' ? 'PURE_VEG' : dt === 'NON_VEG' ? 'NON_VEG' : 'BOTH');
        setCuisinesInput(d.cuisines || '');
        setAvgPrepTimeInput(String(d.avgPrepTimeMinutes || 25));
        setDeliveryRadiusInput(String(d.deliveryRadiusKm ?? 5));
        setDeliveryFeeInput(String(d.deliveryFee ?? 30));
        setFreeDeliveryAboveInput(d.freeDeliveryAbove != null ? String(d.freeDeliveryAbove) : '');
        setMinDeliveryOrderInput(String(d.minDeliveryOrderAmount ?? 0));
        setIsPaymentRequiredForDelivery(d.isPaymentRequiredForDelivery !== false);
        setAllowCashOnDelivery(Boolean(d.allowCashOnDelivery));
        setDeliveryDirty(false);
      }

      if (resCfgRes.status === 'fulfilled' && resCfgRes.value) {
        const r = resCfgRes.value;
        setIsAdvanceBookingEnabled(r.isAdvanceBookingEnabled);
        setSlotDurationMinutes(String(r.averageDiningDurationMinutes || 75));
        setAdvanceBookingWindowDays(String(r.advanceBookingWindowDays || 14));
        setRequireAdvanceDeposit(Boolean(r.requireAdvanceDeposit));
        setDepositAmountPerPerson(String(r.depositAmountPerPerson || 100));
      }

      if (cfg.status === 'fulfilled' && cfg.value) {
        const c = cfg.value;
        setName(c.restaurantName || activeRestaurant?.restaurantName || '');
        setPhone(c.contactNumber || '');
        setEmail(c.email || '');
        setAddress(c.address || activeRestaurant?.address || '');
        setCity(c.city || activeRestaurant?.city || '');
        const rawState = c.state || activeRestaurant?.state || 'KA';
        const matchedState = FULL_STATE_MASTER_LIST.find(
          (s) =>
            s.stateCode.toLowerCase() === rawState.toLowerCase() ||
            s.stateDesc.toLowerCase() === rawState.toLowerCase()
        );
        setState(matchedState ? matchedState.stateCode : rawState);
        setImageUrl(c.imageUrl || activeRestaurant?.imageUrl || '');
        setLogoUrl(c.logoUrl || activeRestaurant?.logoUrl || '');
        setGstNumber(c.gstNumber || '');
        setFssaiNumber(c.fssaiNumber || '');
        setFssaiExpiryDate(c.fssaiExpiryDate ? String(c.fssaiExpiryDate).slice(0, 10) : '');
        setFssaiDocumentBlobName(c.fssaiDocumentBlobName || null);
        setFssaiDocumentFileName(c.fssaiDocumentFileName || null);
        setFssaiDocumentContentType(c.fssaiDocumentContentType || null);
        setStoreSlug(c.storeSlug || '');
        setCgstRate(String(c.cgstPercentage ?? 2.5));
        setSgstRate(String(c.sgstPercentage ?? 2.5));
        setDineInPaymentMode(((c.dineInPaymentMode || 'PREPAID').toUpperCase() === 'POSTPAID' ? 'POSTPAID' : 'PREPAID'));
        if (c.businessProfile) {
          setBusinessProfile(c.businessProfile);
        }
        setOrderingMode(c.orderingMode === 'MANUAL' ? 'MANUAL' : 'SCHEDULE');
        setOpeningTime(c.openingTime || '10:00');
        setClosingTime(c.closingTime || '23:00');
        setLastOrderBufferMinutes(String(c.lastOrderBufferMinutes ?? 30));
      }
      if (op.status === 'fulfilled' && op.value) {
        setIsOpen(op.value.isOpen);
        if (op.value.businessProfile) {
          setBusinessProfile(op.value.businessProfile);
        }
        if (op.value.orderingMode) {
          setOrderingMode(op.value.orderingMode === 'MANUAL' ? 'MANUAL' : 'SCHEDULE');
        }
        if (op.value.openingTime) setOpeningTime(op.value.openingTime);
        if (op.value.closingTime) setClosingTime(op.value.closingTime);
        if (op.value.lastOrderBufferMinutes !== undefined) {
          setLastOrderBufferMinutes(String(op.value.lastOrderBufferMinutes));
        }
      }
    } catch (err) {
      console.warn('Failed to load restaurant config', err);
    } finally {
      setLoading(false);
    }
  }, [currentRestId, activeRestaurant]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Separate File Upload for Logo or Banner
  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logoUrl' | 'imageUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const label = target === 'logoUrl' ? 'Store Logo' : 'Store Banner';
    try {
      if (target === 'logoUrl') setUploadingLogo(true);
      else setUploadingBanner(true);
      showToast(`Uploading and saving ${label}...`, 'loading');

      const uploadedUrl = await WebImageUploadService.uploadImage(file);
      const nextLogo = target === 'logoUrl' ? uploadedUrl : logoUrl;
      const nextBanner = target === 'imageUrl' ? uploadedUrl : imageUrl;

      if (target === 'logoUrl') setLogoUrl(uploadedUrl);
      else setImageUrl(uploadedUrl);

      // Immediately persist the updated image to the backend
      if (currentRestId) {
        await configDataSource.updateImagesOnly(
          currentRestId,
          { logoUrl: nextLogo, imageUrl: nextBanner },
          {
            restaurantName: name.trim() || activeRestaurant?.restaurantName || 'Menza Restaurant',
            address: address.trim(),
            city: city.trim(),
            state: state.trim(),
            contactNumber: phone.trim(),
            email: email.trim(),
            gstNumber: gstNumber.trim(),
            cgstPercentage: parseFloat(cgstRate) || 2.5,
            sgstPercentage: parseFloat(sgstRate) || 2.5,
          }
        );
        showToast(`${label} uploaded and saved successfully!`, 'success', 'Media Saved');
      } else {
        showToast(`${label} uploaded.`, 'info');
      }
    } catch (err: any) {
      showToast(
        err?.message || 'Image upload failed. Please try a valid JPG or PNG file.',
        'danger',
        'Upload Failed'
      );
    } finally {
      if (target === 'logoUrl') setUploadingLogo(false);
      else setUploadingBanner(false);
      e.target.value = '';
    }
  };

  // Save Images Separately Button Handler
  const handleSaveImagesSeparately = async () => {
    if (!currentRestId) return;
    try {
      setSavingImages(true);
      showToast('Saving Store Logo and Banner...', 'loading');
      const ok = await configDataSource.updateImagesOnly(
        currentRestId,
        { imageUrl, logoUrl },
        {
          restaurantName: name.trim() || activeRestaurant?.restaurantName || 'Menza Restaurant',
          address: address.trim(),
          city: city.trim(),
          state: state.trim(),
          contactNumber: phone.trim(),
          email: email.trim(),
          gstNumber: gstNumber.trim(),
          cgstPercentage: parseFloat(cgstRate) || 2.5,
          sgstPercentage: parseFloat(sgstRate) || 2.5,
        }
      );
      if (ok) {
        showToast('Store Logo and Banner images saved successfully!', 'success', 'Images Saved');
      } else {
        showToast('Failed to update restaurant images. Please try again.', 'danger', 'Save Failed');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to update restaurant images', 'danger', 'Save Failed');
    } finally {
      setSavingImages(false);
    }
  };

  const handleOpenImagePicker = (target: 'imageUrl' | 'logoUrl') => {
    setActiveUploadTarget(target);
    setCustomImageUrlInput(target === 'imageUrl' ? imageUrl : logoUrl);
    setImageModalVisible(true);
  };

  const handleApplyImageSelection = async (selectedUrl: string) => {
    const cleanUrl = selectedUrl.trim();
    const label = activeUploadTarget === 'logoUrl' ? 'Store Logo' : 'Store Banner';
    const nextLogo = activeUploadTarget === 'logoUrl' ? cleanUrl : logoUrl;
    const nextBanner = activeUploadTarget === 'imageUrl' ? cleanUrl : imageUrl;

    if (activeUploadTarget === 'logoUrl') setLogoUrl(cleanUrl);
    else setImageUrl(cleanUrl);
    setImageModalVisible(false);

    if (currentRestId && cleanUrl) {
      setSavingImages(true);
      showToast(`Saving ${label}...`, 'loading');
      try {
        await configDataSource.updateImagesOnly(
          currentRestId,
          { logoUrl: nextLogo, imageUrl: nextBanner },
          {
            restaurantName: name.trim() || activeRestaurant?.restaurantName || 'Menza Restaurant',
            address: address.trim(),
            city: city.trim(),
            state: state.trim(),
            contactNumber: phone.trim(),
            email: email.trim(),
            gstNumber: gstNumber.trim(),
            cgstPercentage: parseFloat(cgstRate) || 2.5,
            sgstPercentage: parseFloat(sgstRate) || 2.5,
          }
        );
        showToast(`${label} updated and saved successfully!`, 'success', 'Media Saved');
      } catch (err: any) {
        showToast(err?.message || `Failed to save ${label.toLowerCase()}.`, 'danger', 'Save Failed');
      } finally {
        setSavingImages(false);
      }
    }
  };

  const handleSaveBusinessProfile = async (profile: 'QSR_CAFE' | 'DINE_IN' | 'HYBRID') => {
    if (!currentRestId) return;
    if ((profile === 'DINE_IN' || profile === 'HYBRID') && !isTableOrderAllowed) {
      showToast(
        'Table Ordering requires a plan with Floor Tables enabled. Upgrade your plan to unlock.',
        'warning',
        'Plan Upgrade Required'
      );
      openRenewalModal(undefined, 'explore');
      return;
    }
    try {
      setSavingProfile(true);
      setBusinessProfile(profile);
      await configDataSource.toggleOrdering(currentRestId, { businessProfile: profile });
      showToast(
        profile === 'QSR_CAFE'
          ? 'Quick Cafe / QSR Mode active. Token pickup enabled.'
          : profile === 'DINE_IN'
          ? 'Dine-In Restaurant Mode active. Table QR ordering enabled.'
          : 'Hybrid Mode active. Table Dine-In & Takeaway enabled.',
        'success',
        'Business Profile Saved'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update business profile.', 'danger', 'Update Failed');
    } finally {
      setSavingProfile(false);
    }
  };

  // Full Configuration Save
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentRestId) return;

    if (deliveryDirty && !validateAndBuildDeliveryPayload()) {
      return;
    }

    const parsedBuffer = parseInt(lastOrderBufferMinutes, 10) || 30;
    const sectionTitle =
      activeTab === 'taxes'
        ? 'GST & Taxes Saved'
        : activeTab === 'operations'
        ? 'Operations Saved'
        : 'Profile & Media Saved';

    try {
      setSaving(true);
      showToast('Saving restaurant settings...', 'loading');

      const [cfgOk] = await Promise.all([
        configDataSource.updateConfig(currentRestId, {
          restaurantName: name.trim(),
          contactNumber: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          city: city.trim(),
          state: state.trim(),
          imageUrl: imageUrl.trim(),
          logoUrl: logoUrl.trim(),
          gstNumber: gstNumber.trim(),
          fssaiNumber: fssaiNumber.trim(),
          fssaiExpiryDate: fssaiExpiryDate || null,
          ...(fssaiDocumentBlobName ? { fssaiDocumentBlobName } : {}),
          ...(fssaiDocumentFileName ? { fssaiDocumentFileName } : {}),
          ...(fssaiDocumentContentType ? { fssaiDocumentContentType } : {}),
          storeSlug: storeSlug.trim().toLowerCase(),
          cgstPercentage: parseFloat(cgstRate) || 0,
          sgstPercentage: parseFloat(sgstRate) || 0,
          dineInPaymentMode,
          orderingMode,
          openingTime: openingTime.trim(),
          closingTime: closingTime.trim(),
          lastOrderBufferMinutes: parsedBuffer,
        }),
        tableDataSource.updateReservationConfig(currentRestId, {
          isAdvanceBookingEnabled,
          averageDiningDurationMinutes: parseInt(slotDurationMinutes, 10) || 75,
          advanceBookingWindowDays: parseInt(advanceBookingWindowDays, 10) || 14,
          requireAdvanceDeposit,
          depositAmountPerPerson: parseInt(depositAmountPerPerson, 10) || 100,
        }).catch(() => false),
      ]);

      if (!cfgOk) {
        showToast('Failed to update restaurant configuration. Please verify the details.', 'danger', 'Save Failed');
        return;
      }

      // Apply operating hours and preserve the chosen ordering mode
      await configDataSource.updateOperatingHours(currentRestId, {
        orderingMode,
        openingTime: openingTime.trim(),
        closingTime: closingTime.trim(),
        lastOrderBufferMinutes: parsedBuffer,
      }).catch(() => null);

      if (orderingMode === 'MANUAL') {
        await configDataSource.toggleOrdering(currentRestId, {
          isAccepting: isOpen,
          mode: 'MANUAL',
        });
      } else {
        await configDataSource.toggleOrdering(currentRestId, {
          mode: 'SCHEDULE',
        });
      }

      let deliverySaved = false;
      if (deliveryDirty) {
        deliverySaved = await persistDeliverySettings(true);
        if (!deliverySaved) {
          return;
        }
      }

      const savedMsg =
        activeTab === 'taxes'
          ? 'GSTIN and tax rates updated successfully!'
          : activeTab === 'operations'
          ? 'Operating hours, shift status, reservation policy, and billing mode updated!'
          : 'Restaurant profile, address, and branding updated successfully!';
      showToast(
        deliverySaved ? `${savedMsg} Location & delivery settings saved too.` : savedMsg,
        'success',
        sectionTitle
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update restaurant configuration', 'danger', 'Save Failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDetectStoreGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast(
        'Browser geolocation is unavailable. Enter Latitude & Longitude manually or paste a Google Maps URL.',
        'warning',
        'GPS Unavailable'
      );
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitudeInput(formatCoordInput(pos.coords.latitude));
        setLongitudeInput(formatCoordInput(pos.coords.longitude));
        setDeliveryDirty(true);
        setDetectingGps(false);
        showToast(
          `GPS captured (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}). Click Save Location & Delivery Settings to publish.`,
          'info',
          'GPS Captured'
        );
      },
      (err) => {
        setDetectingGps(false);
        showToast(err?.message || 'Unable to detect browser GPS location.', 'danger', 'GPS Error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleExtractMapCoordinates = (rawText: string) => {
    setMapLinkInput(rawText);
    const parsed = parseCoordinatesFromInput(rawText);
    if (parsed) {
      setLatitudeInput(formatCoordInput(parsed.latitude));
      setLongitudeInput(formatCoordInput(parsed.longitude));
      setDeliveryDirty(true);
    }
  };

  const validateAndBuildDeliveryPayload = () => {
    const parsedLat = latitudeInput.trim() ? Number(latitudeInput.trim()) : undefined;
    const parsedLng = longitudeInput.trim() ? Number(longitudeInput.trim()) : undefined;

    if ((latitudeInput.trim() || longitudeInput.trim()) && !isValidCoordinates(parsedLat, parsedLng)) {
      showToast('Please enter valid non-zero Latitude (-90..90) and Longitude (-180..180).', 'warning', 'Invalid Coordinates');
      return null;
    }

    if (deliveryEnabled && !isValidCoordinates(parsedLat, parsedLng)) {
      showToast('Please capture GPS coordinates or enter Latitude & Longitude before enabling Home Delivery.', 'warning', 'GPS Required');
      return null;
    }

    const radiusKm = parseFloat(deliveryRadiusInput);
    if (!Number.isFinite(radiusKm) || radiusKm < 0.5 || radiusKm > 50) {
      showToast('Delivery radius must be between 0.5 km and 50 km.', 'warning', 'Invalid Radius');
      return null;
    }

    const fee = parseFloat(deliveryFeeInput || '0');
    const minOrder = parseFloat(minDeliveryOrderInput || '0');
    const freeAbove = freeDeliveryAboveInput.trim() ? parseFloat(freeDeliveryAboveInput.trim()) : null;
    const avgPrep = parseInt(avgPrepTimeInput, 10) || 25;

    if (fee < 0 || minOrder < 0 || (freeAbove !== null && freeAbove < 0)) {
      showToast('Delivery fee and minimum/free threshold amounts cannot be negative.', 'warning', 'Invalid Amount');
      return null;
    }

    if (avgPrep < 1 || avgPrep > 180) {
      showToast('Average preparation time must be between 1 and 180 minutes.', 'warning', 'Invalid Prep Time');
      return null;
    }

    return {
      radiusKm,
      fee,
      payload: {
        latitude: parsedLat ?? null,
        longitude: parsedLng ?? null,
        isDeliveryEnabled: deliveryEnabled,
        isPaymentRequiredForDelivery,
        allowCashOnDelivery,
        deliveryRadiusKm: radiusKm,
        deliveryFee: fee,
        freeDeliveryAbove: freeAbove,
        minDeliveryOrderAmount: minOrder,
        dietaryType,
        cuisines: cuisinesInput.trim() || null,
        avgPrepTimeMinutes: avgPrep,
      },
    };
  };

  const persistDeliverySettings = async (silent = false): Promise<boolean> => {
    const validated = validateAndBuildDeliveryPayload();
    if (!validated) return false;

    try {
      setSavingDelivery(true);
      if (!silent) {
        showToast('Saving location & delivery settings...', 'loading');
      }
      const updated = await configDataSource.updateDeliverySettings(currentRestId, validated.payload);

      if (updated) {
        setLatitudeInput(updated.latitude != null ? formatCoordInput(Number(updated.latitude)) : '');
        setLongitudeInput(updated.longitude != null ? formatCoordInput(Number(updated.longitude)) : '');
        setDeliveryEnabled(Boolean(updated.isDeliveryEnabled));
      }
      setDeliveryDirty(false);

      if (!silent) {
        showToast(
          deliveryEnabled
            ? `Home Delivery is LIVE (${validated.radiusKm} km radius, ₹${validated.fee} fee)!`
            : 'Store GPS coordinates & delivery discovery profile saved!',
          'success',
          'Location & Delivery Saved'
        );
      }
      return true;
    } catch (err: any) {
      showToast(err?.message || 'Failed to update delivery settings.', 'danger', 'Save Failed');
      return false;
    } finally {
      setSavingDelivery(false);
    }
  };

  const handleSaveDeliverySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistDeliverySettings(false);
  };

  return (
    <AuthGuard>
      <AppShell>
        <div className="p-3 sm:p-6 lg:p-8 space-y-6 max-w-6xl mx-auto">
          <FloatingToast toast={toast} onDismiss={dismissToast} />
          {/* Header */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => router.push('/settings')}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Settings</span>
            </button>

            <button
              type="button"
              onClick={() => setStoreQrOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-[#E87916]/35 bg-[#FFEBD6] dark:bg-[#E87916]/15 px-3.5 py-2 text-xs font-bold text-[#B45309] dark:text-[#FF9D42] hover:bg-[#E87916] hover:text-white shadow-xs transition-all"
              title="Generate, download or print Storefront / Profile QR Standee"
            >
              <QrCode className="h-4 w-4" />
              <span>Store Profile QR</span>
            </button>
          </div>

          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#172033] dark:text-[#F8FAFC]">
              Restaurant Settings &amp; Configuration
            </h1>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Choose a category below to manage your outlet profile, media, dining operations, taxes, or map &amp; home delivery.
            </p>
          </div>

          {/* Bifurcated Section Tabs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {([
              {
                key: 'identity' as const,
                label: 'Profile & Media',
                sub: 'Name, address, logo',
                icon: Store,
                badge: name.trim() ? 'Ready' : 'Setup',
                badgeTone: 'bg-[#F8F7F4] text-[#64748B] dark:bg-stone-800 dark:text-stone-300',
              },
              {
                key: 'operations' as const,
                label: 'Operations & QR',
                sub: 'Status & table billing',
                icon: Clock,
                badge: isOpen ? 'Open' : 'Paused',
                badgeTone: isOpen
                  ? 'bg-[#EDF9F0] text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'bg-[#FFEBD6] text-[#B45309] dark:bg-amber-950/40 dark:text-amber-400',
              },
              {
                key: 'taxes' as const,
                label: 'GST & Taxes',
                sub: 'GSTIN, CGST, SGST',
                icon: Percent,
                badge: `${((parseFloat(cgstRate) || 0) + (parseFloat(sgstRate) || 0)).toFixed(1)}% GST`,
                badgeTone: 'bg-blue-500/10 text-blue-700 dark:text-blue-400',
              },
              {
                key: 'location' as const,
                label: 'Location & Delivery',
                sub: 'Map pin, veg filter, fees',
                icon: Bike,
                badge: deliveryDirty
                  ? 'Unsaved'
                  : deliveryEnabled
                  ? 'Delivery Live'
                  : isValidCoordinates(
                      latitudeInput.trim() ? Number(latitudeInput.trim()) : null,
                      longitudeInput.trim() ? Number(longitudeInput.trim()) : null
                    )
                  ? 'GPS Set'
                  : 'Set GPS',
                badgeTone: deliveryDirty
                  ? 'bg-[#FFEBD6] text-[#B45309] dark:text-orange-300'
                  : deliveryEnabled
                  ? 'bg-[#EDF9F0] text-[#087A50] dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'bg-[#FFEBD6] text-[#E87916]',
              },
            ]).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all ${
                    isActive
                      ? 'border-[#E87916] bg-[#FFEBD6]/45 dark:bg-[#E87916]/15 shadow-card ring-1 ring-[#E87916]/30'
                      : 'border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] hover:border-[#E87916]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div
                      className={`h-8 w-8 rounded-xl flex items-center justify-center ${
                        isActive ? 'bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-white' : 'bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${tab.badgeTone}`}>
                      {tab.badge}
                    </span>
                  </div>
                  <div className="mt-2.5">
                    <p className={`text-xs font-extrabold ${isActive ? 'text-[#B45309] dark:text-[#FF9D42]' : 'text-[#172033] dark:text-[#F8FAFC]'}`}>
                      {tab.label}
                    </p>
                    <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                      {tab.sub}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {loading ? (
            <RestaurantConfigSkeleton />
          ) : (
            <>
              {/* 1. Store Brand Media (Separate Image Update Section) */}
              <div className={activeTab === 'identity' ? 'rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4' : 'hidden'}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                  <Camera className="h-4 w-4 text-[#E87916]" />
                  <span>Store Brand Images (Logo & Banner)</span>
                </h3>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Upload or change your restaurant logo and cover banner independently at any time
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveImagesSeparately}
                disabled={savingImages || uploadingLogo || uploadingBanner}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFEBD6] dark:bg-[#E87916]/15 border border-[#E87916]/25 px-3.5 py-2 text-xs font-bold text-[#B45309] dark:text-[#FF9D42] hover:bg-[#E87916] hover:text-white disabled:opacity-50 transition-all self-start sm:self-auto"
              >
                {savingImages ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{savingImages ? 'Updating Images...' : 'Save Images Only'}</span>
              </button>
            </div>

            {/* Hidden File Inputs */}
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileUpload(e, 'logoUrl')}
            />
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileUpload(e, 'imageUrl')}
            />

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              {/* Store Logo Card */}
              <div className="sm:col-span-5 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-4 flex flex-col justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="relative h-16 w-16 shrink-0 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] overflow-hidden flex items-center justify-center">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Store Logo"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Store className="h-7 w-7 text-[#E87916]" />
                    )}
                    {uploadingLogo && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                      Store Logo
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] line-clamp-2">
                      Displayed on digital menus, QR headers, and receipts
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50 transition-all"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenImagePicker('logoUrl')}
                    className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-[11px] font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors"
                  >
                    URL / Preset
                  </button>
                </div>
              </div>

              {/* Store Banner Card */}
              <div className="sm:col-span-7 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] p-4 flex flex-col justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="relative h-16 w-28 shrink-0 rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] overflow-hidden flex items-center justify-center">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt="Store Banner"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-7 w-7 text-[#64748B]" />
                    )}
                    {uploadingBanner && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                      Store Cover Banner
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] line-clamp-2">
                      Widescreen storefront cover shown to dine-in & online guests
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={uploadingBanner}
                    onClick={() => bannerInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50 transition-all"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingBanner ? 'Uploading...' : 'Upload Banner'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenImagePicker('imageUrl')}
                    className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-[11px] font-semibold text-[#64748B] hover:text-[#172033] dark:hover:text-[#F8FAFC] transition-colors"
                  >
                    URL / Preset
                  </button>
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className={activeTab === 'location' ? 'hidden' : 'space-y-6'}>
            <div className={activeTab === 'operations' ? 'space-y-6' : 'hidden'}>
            {/* Store Operational Status Card */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                Shift Operating Status
              </h3>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                    Accept Orders & Dining Service
                  </p>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    Toggle whether your store is currently open to receive counter orders and table billing
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(!isOpen)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    isOpen ? 'bg-[#16A34A]' : 'bg-gray-300 dark:bg-gray-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      isOpen ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Business Profile & Seating Model Card */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                  <Store className="h-4 w-4 text-[#E87916]" />
                  <span>Store Business Profile &amp; Seating Model</span>
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Define how customer ordering and seating operate for this outlet.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    key: 'QSR_CAFE' as const,
                    title: 'Quick Cafe / QSR',
                    badge: 'Token System',
                    desc: 'Counter takeout & token pickup. Floor tables hidden.',
                    icon: Coffee,
                    locked: false,
                  },
                  {
                    key: 'DINE_IN' as const,
                    title: 'Dine-In Restaurant',
                    badge: isTableOrderAllowed ? 'Tables Active' : 'Plan Upgrade',
                    desc: 'Full table seating, QR menus & running tabs.',
                    icon: UtensilsCrossed,
                    locked: !isTableOrderAllowed,
                  },
                  {
                    key: 'HYBRID' as const,
                    title: 'Hybrid Store',
                    badge: isTableOrderAllowed ? 'Tables + Tokens' : 'Plan Upgrade',
                    desc: 'Supports both Dine-In tables and Takeaway counters.',
                    icon: Store,
                    locked: !isTableOrderAllowed,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = businessProfile === opt.key && !opt.locked;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={savingProfile}
                      onClick={() => handleSaveBusinessProfile(opt.key)}
                      className={`text-left rounded-xl border p-3.5 transition-all ${
                        active
                          ? 'border-[#E87916] bg-[#FFEBD6]/45 dark:bg-[#E87916]/15 ring-1 ring-[#E87916]'
                          : 'border-[#E8E5DF] dark:border-[#26323E] hover:border-[#E87916]/50'
                      } ${opt.locked ? 'opacity-75' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <Icon className={`h-4 w-4 ${active ? 'text-[#E87916]' : 'text-[#64748B]'}`} />
                          <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                            {opt.title}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FFEBD6] text-[#B45309] dark:bg-amber-900/50 dark:text-amber-300">
                          {opt.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-snug">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Operating Hours & Schedule Card */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#E87916]" />
                  <span>Operating Hours &amp; Order Window</span>
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Control daily opening/closing times and last-order cutoff buffer before closing.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { key: 'SCHEDULE' as const, label: 'Auto Schedule (Daily Hours)' },
                  { key: 'MANUAL' as const, label: 'Manual Open / Close' },
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setOrderingMode(m.key)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                      orderingMode === m.key
                        ? 'border-transparent bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white shadow-xs'
                        : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    Opening Time (24h)
                  </label>
                  <input
                    type="time"
                    value={openingTime.length > 5 ? openingTime.slice(0, 5) : openingTime}
                    onChange={(e) => setOpeningTime(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    Closing Time (24h)
                  </label>
                  <input
                    type="time"
                    value={closingTime.length > 5 ? closingTime.slice(0, 5) : closingTime}
                    onChange={(e) => setClosingTime(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    Last Order Buffer (Mins)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="180"
                    value={lastOrderBufferMinutes}
                    onChange={(e) => setLastOrderBufferMinutes(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>
              </div>
            </div>

            {/* Advance Table Booking & Reservation Policy Card */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[#E87916]" />
                    <span>Advance Table Booking &amp; Reservation Policy</span>
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    Configure advance table reservations, dining slot duration, and booking deposit rules.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={isAdvanceBookingEnabled}
                  onChange={(e) => setIsAdvanceBookingEnabled(e.target.checked)}
                  className="h-5 w-5 accent-[#E87916] cursor-pointer shrink-0"
                />
              </div>

              {isAdvanceBookingEnabled && (
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                        Avg Dining Duration (Mins)
                      </label>
                      <input
                        type="number"
                        min="15"
                        max="300"
                        value={slotDurationMinutes}
                        onChange={(e) => setSlotDurationMinutes(e.target.value)}
                        className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                        Advance Booking Window (Days)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="90"
                        value={advanceBookingWindowDays}
                        onChange={(e) => setAdvanceBookingWindowDays(e.target.value)}
                        className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <label className="flex items-center justify-between rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 cursor-pointer">
                      <div>
                        <span className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">Require Advance Deposit</span>
                        <span className="block text-[10.5px] text-[#64748B]">Collect per-guest deposit on booking</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={requireAdvanceDeposit}
                        onChange={(e) => setRequireAdvanceDeposit(e.target.checked)}
                        className="h-4 w-4 accent-[#E87916]"
                      />
                    </label>

                    {requireAdvanceDeposit && (
                      <div>
                        <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                          Deposit Per Person (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={depositAmountPerPerson}
                          onChange={(e) => setDepositAmountPerPerson(e.target.value)}
                          className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Table QR Ordering & Billing Mode Card */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#E87916]" />
                  <span>Table QR Ordering & Billing Mode</span>
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Choose whether in-store table diners must pay upfront online before food prep or pay their consolidated bill at checkout.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* PREPAID OPTION (DEFAULT) */}
                <div
                  onClick={() => setDineInPaymentMode('PREPAID')}
                  className={`cursor-pointer rounded-xl border p-4 transition-all relative ${
                    dineInPaymentMode === 'PREPAID'
                      ? 'border-[#087A50] bg-[#EDF9F0]/60 dark:bg-emerald-950/20 ring-1 ring-[#087A50]'
                      : 'border-[#E8E5DF] dark:border-[#26323E] hover:border-[#087A50]/50'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-lg bg-[#EDF9F0] dark:bg-emerald-900/40 text-[#087A50] flex items-center justify-center font-bold shrink-0 mt-0.5">
                        ⚡
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                            Prepaid (Pay & Order)
                          </span>
                          <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#EDF9F0] border border-[#CBEAD4] text-[#087A50] dark:bg-emerald-900/60 dark:text-emerald-300">
                            Default / Recommended
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                          Customers pay online (UPI / Cards) upfront. Auto-fires to KDS. Eliminates unpaid bills and ghost orders 100%.
                        </p>
                      </div>
                    </div>
                    <div className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      dineInPaymentMode === 'PREPAID' ? 'border-[#087A50] bg-[#087A50]' : 'border-[#94A3B8]'
                    }`}>
                      {dineInPaymentMode === 'PREPAID' && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </div>
                  </div>
                </div>

                {/* POSTPAID OPTION */}
                <div
                  onClick={() => setDineInPaymentMode('POSTPAID')}
                  className={`cursor-pointer rounded-xl border p-4 transition-all relative ${
                    dineInPaymentMode === 'POSTPAID'
                      ? 'border-[#E87916] bg-[#FFEBD6]/45 dark:bg-[#E87916]/15 ring-1 ring-[#E87916]'
                      : 'border-[#E8E5DF] dark:border-[#26323E] hover:border-[#E87916]/50'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <div className="h-8 w-8 rounded-lg bg-[#FFEBD6] dark:bg-amber-900/40 text-[#E87916] flex items-center justify-center font-bold shrink-0 mt-0.5">
                        🍽️
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                            Postpaid (Pay Later)
                          </span>
                          <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#FFEBD6] border border-[#E87916]/25 text-[#B45309] dark:bg-amber-900/60 dark:text-amber-300">
                            Multi-Round KOT
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                          Diners order to a table tab. Cashier confirms & fires KOT. Multi-round KOT enabled. Settle consolidated bill at the counter.
                        </p>
                      </div>
                    </div>
                    <div className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                      dineInPaymentMode === 'POSTPAID' ? 'border-[#E87916] bg-[#E87916]' : 'border-[#94A3B8]'
                    }`}>
                      {dineInPaymentMode === 'POSTPAID' && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </div>
                  </div>
                </div>
              </div>

              {/* QR Code Quick Launch & Print Action Banner */}
              <div className="mt-4 rounded-xl border border-[#E87916]/25 bg-[#FFEBD6]/40 dark:bg-[#E87916]/10 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF7E0F] to-[#E86D00] text-white shadow-sm">
                    <QrCode className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">
                      Store Profile QR Standee & Dine-in Table QRs
                    </h4>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      Download permanent Store Profile QR for social media / counter standee, or generate table-specific QR stickers for diners.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setStoreQrOpen(true)}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-all"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Store Profile QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push('/tables')}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3.5 py-2 text-xs font-bold text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B] transition-colors"
                  >
                    <span>Manage Table QRs</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#E87916]" />
                  </button>
                </div>
              </div>
            </div>
            </div>

            <div className={activeTab === 'identity' ? 'space-y-6' : 'hidden'}>
            {/* Basic Store Info */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                Store Identity & Receipts
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    Restaurant Legal / Brand Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    Store Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                  Complete Street Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                />
              </div>

                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    Direct Storefront URL Slug (Optional)
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex-1 flex items-center rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] overflow-hidden focus-within:border-[#E87916]">
                      <span className="px-3 py-2.5 text-[11px] font-bold text-[#64748B] bg-[#EFECE6] dark:bg-[#1A2029] border-r border-[#E8E5DF] dark:border-[#26323E] select-none shrink-0">
                        menzaorder.co.in/
                      </span>
                      <input
                        type="text"
                        value={storeSlug}
                        onChange={(e) =>
                          setStoreSlug(
                            e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9-]+/g, '-')
                              .replace(/^-+|-+$/g, '')
                          )
                        }
                        placeholder="e.g. spice-villa"
                        className="w-full bg-transparent px-3 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none"
                      />
                    </div>
                    {storeSlug && (
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(`https://menzaorder.co.in/${storeSlug}`);
                            showToast('Direct storefront link copied!', 'success');
                          }
                        }}
                        className="rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] px-3 py-2 text-[11px] font-bold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] shrink-0"
                      >
                        Copy Store URL
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1">
                    Share this clean link on Google Business Profile, Instagram, WhatsApp, and printed parcel stickers.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">State *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setStateSearchQuery('');
                      setStateModalVisible(true);
                    }}
                    className="w-full flex items-center justify-between rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] hover:border-[#E87916] transition-colors"
                  >
                    <span className="truncate">{getSelectedStateDisplay(state)}</span>
                    <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
                  </button>
                </div>
              </div>
            </div>
            </div>

            <div className={activeTab === 'taxes' ? 'space-y-6' : 'hidden'}>
            {/* GST & Taxes Configuration */}
            <div className="rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-4">
              <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC]">
                GST & Tax Configuration
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    GSTIN Number
                  </label>
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    placeholder="e.g. 29AAAAA0000A1Z5"
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    CGST Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={cgstRate}
                    onChange={(e) => setCgstRate(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#64748B] uppercase mb-1">
                    SGST Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={sgstRate}
                    onChange={(e) => setSgstRate(e.target.value)}
                    className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-none focus:border-[#E87916]"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#E8E5DF] dark:border-[#26323E]">
                <FssaiLicenseSection
                  inputId="settings-fssai-doc-input"
                  restaurantId={currentRestId}
                  value={{
                    fssaiNumber,
                    fssaiExpiryDate,
                    fssaiDocumentBlobName: fssaiDocumentBlobName || '',
                    fssaiDocumentFileName: fssaiDocumentFileName || undefined,
                    fssaiDocumentContentType: fssaiDocumentContentType || undefined,
                  }}
                  onChange={(patch) => {
                    if (patch.fssaiNumber !== undefined) setFssaiNumber(patch.fssaiNumber);
                    if (patch.fssaiExpiryDate !== undefined) setFssaiExpiryDate(patch.fssaiExpiryDate);
                    if (patch.fssaiDocumentBlobName !== undefined) setFssaiDocumentBlobName(patch.fssaiDocumentBlobName || null);
                    if (patch.fssaiDocumentFileName !== undefined) setFssaiDocumentFileName(patch.fssaiDocumentFileName || null);
                    if (patch.fssaiDocumentContentType !== undefined) setFssaiDocumentContentType(patch.fssaiDocumentContentType || null);
                  }}
                />
              </div>
            </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || loading}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-6 py-3 text-xs font-bold text-white shadow-md shadow-[#E87916]/25 disabled:opacity-50 transition-all"
              >
                <Save className="h-4 w-4" />
                <span>
                  {saving
                    ? 'Saving...'
                    : activeTab === 'taxes'
                    ? 'Save Tax Configuration'
                    : activeTab === 'operations'
                    ? 'Save Operations Settings'
                    : 'Save Profile & Media'}
                </span>
              </button>
            </div>
          </form>

          {/* 3. Store GPS Location, Discovery & Home Delivery Configuration */}
          <form
            onSubmit={handleSaveDeliverySettings}
            className={activeTab === 'location' ? 'rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-5 shadow-card space-y-5' : 'hidden'}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E8E5DF] dark:border-[#26323E] pb-4">
              <div>
                <h3 className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-2">
                  <Bike className="h-4 w-4 text-[#E87916]" />
                  <span>Store GPS Location, Discovery &amp; Home Delivery</span>
                </h3>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Configure outlet latitude/longitude, Veg/Non-Veg filter, and live delivery controls (Owner, Manager, or Cashier)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setMapPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E87916]/35 bg-[#FFEBD6]/60 dark:bg-[#E87916]/15 px-3.5 py-2 text-xs font-bold text-[#B45309] dark:text-[#FF9D42] hover:bg-[#E87916] hover:text-white transition-all"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>Pick on Map</span>
                </button>
                <button
                  type="button"
                  onClick={handleDetectStoreGps}
                  disabled={detectingGps}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60 transition-all"
                >
                  {detectingGps ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />}
                  <span>{detectingGps ? 'Detecting GPS...' : 'Detect Store GPS'}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">
                Paste Google Maps URL or &ldquo;Lat, Lng&rdquo; (Zero Paid Map API)
              </label>
              <input
                type="text"
                value={mapLinkInput}
                onChange={(e) => handleExtractMapCoordinates(e.target.value)}
                placeholder="https://www.google.com/maps/place/.../@12.9716,77.5946,17z  or  12.9716, 77.5946"
                className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Latitude</label>
                <input
                  type="text"
                  value={latitudeInput}
                  onChange={(e) => {
                    setLatitudeInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  placeholder="12.971600"
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-mono text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Longitude</label>
                <input
                  type="text"
                  value={longitudeInput}
                  onChange={(e) => {
                    setLongitudeInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  placeholder="77.594600"
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs font-mono text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Dietary Filter</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { key: 'BOTH' as const, label: 'Both' },
                    { key: 'PURE_VEG' as const, label: 'Pure Veg' },
                    { key: 'NON_VEG' as const, label: 'Non-Veg' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setDietaryType(opt.key);
                        setDeliveryDirty(true);
                      }}
                      className={`rounded-xl border px-2 py-2.5 text-[11px] font-bold transition-colors ${
                        dietaryType === opt.key
                          ? 'border-transparent bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] text-white'
                          : 'border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] text-[#64748B]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Cuisines (Comma Separated)</label>
                <input
                  type="text"
                  value={cuisinesInput}
                  onChange={(e) => {
                    setCuisinesInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  placeholder="North Indian, Biryani, Chinese"
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Avg Prep Time (Mins)</label>
                <input
                  type="number"
                  min="1"
                  max="180"
                  value={avgPrepTimeInput}
                  onChange={(e) => {
                    setAvgPrepTimeInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
            </div>

            <div className="rounded-xl border border-[#E87916]/25 bg-[#FFEBD6]/40 dark:bg-[#E87916]/10 p-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">Enable Home Delivery</p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Customers within delivery radius can order delivery directly from your Menza storefront
                </p>
              </div>
              <input
                type="checkbox"
                checked={deliveryEnabled}
                onChange={(e) => {
                  if (e.target.checked) {
                    const lat = latitudeInput.trim() ? Number(latitudeInput.trim()) : undefined;
                    const lng = longitudeInput.trim() ? Number(longitudeInput.trim()) : undefined;
                    if (!isValidCoordinates(lat, lng)) {
                      showToast(
                        'Please detect Store GPS or pick a location on the Map before enabling Home Delivery.',
                        'warning',
                        'GPS Required'
                      );
                      return;
                    }
                  }
                  setDeliveryEnabled(e.target.checked);
                  setDeliveryDirty(true);
                }}
                className="h-5 w-5 accent-[#E87916] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Radius (km)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="50"
                  value={deliveryRadiusInput}
                  onChange={(e) => {
                    setDeliveryRadiusInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Delivery Fee (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={deliveryFeeInput}
                  onChange={(e) => {
                    setDeliveryFeeInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Free Above (₹)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="Optional"
                  value={freeDeliveryAboveInput}
                  onChange={(e) => {
                    setFreeDeliveryAboveInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">Min Order (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={minDeliveryOrderInput}
                  onChange={(e) => {
                    setMinDeliveryOrderInput(e.target.value);
                    setDeliveryDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 cursor-pointer">
                <div>
                  <span className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">Require Prepaid Payment</span>
                  <span className="block text-[10.5px] text-[#64748B]">Customers pay online during delivery checkout</span>
                </div>
                <input
                  type="checkbox"
                  checked={isPaymentRequiredForDelivery}
                  onChange={(e) => {
                    setIsPaymentRequiredForDelivery(e.target.checked);
                    setDeliveryDirty(true);
                  }}
                  className="h-4 w-4 accent-[#E87916]"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3.5 py-2.5 cursor-pointer">
                <div>
                  <span className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]">Allow Cash on Delivery (COD)</span>
                  <span className="block text-[10.5px] text-[#64748B]">Enable cash collection at customer doorstep</span>
                </div>
                <input
                  type="checkbox"
                  checked={allowCashOnDelivery}
                  onChange={(e) => {
                    setAllowCashOnDelivery(e.target.checked);
                    setDeliveryDirty(true);
                  }}
                  className="h-4 w-4 accent-[#E87916]"
                />
              </label>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingDelivery}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white disabled:opacity-60 shadow-sm transition-all"
              >
                {savingDelivery ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>{savingDelivery ? 'Saving...' : 'Save Location & Delivery Settings'}</span>
              </button>
            </div>
          </form>
            </>
          )}

          {/* Searchable State Selection Modal */}
          {stateModalVisible && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between border-b border-[#E8E5DF] dark:border-[#26323E] pb-3">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-[#E87916]" />
                    <h3 className="text-sm font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                      Select State
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStateModalVisible(false)}
                    className="rounded-xl p-1 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
                  <input
                    type="text"
                    autoFocus
                    placeholder="Search state by name or code..."
                    value={stateSearchQuery}
                    onChange={(e) => setStateSearchQuery(e.target.value)}
                    className="w-full rounded-2xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] pl-10 pr-4 py-2.5 text-xs font-semibold text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                  />
                </div>

                <div className="max-h-72 overflow-y-auto space-y-1.5 divide-y divide-[#E8E5DF]/50 dark:divide-[#26323E]/50">
                  {filteredStates.map((st) => {
                    const isSelected =
                      st.stateCode.toLowerCase() === (state || '').toLowerCase() ||
                      st.stateDesc.toLowerCase() === (state || '').toLowerCase();

                    return (
                      <button
                        key={st.stateCode}
                        type="button"
                        onClick={() => {
                          setState(st.stateCode);
                          setStateModalVisible(false);
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl text-xs transition-colors ${
                          isSelected
                            ? 'bg-[#FFEBD6] font-bold text-[#E87916]'
                            : 'text-[#172033] dark:text-[#F8FAFC] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <MapPin className={`h-4 w-4 ${isSelected ? 'text-[#E87916]' : 'text-[#64748B]'}`} />
                          <span>{st.stateDesc} ({st.stateCode})</span>
                        </div>
                        {isSelected && <Check className="h-4 w-4 text-[#E87916]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Image URL & Preset Modal */}
          {imageModalVisible && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
              <div className="w-full max-w-md rounded-3xl border border-[#E8E5DF] dark:border-[#26323E] bg-white dark:bg-[#161B22] p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between border-b border-[#E8E5DF] dark:border-[#26323E] pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#E87916]" />
                    <h3 className="text-sm font-extrabold text-[#172033] dark:text-[#F8FAFC]">
                      Update {activeUploadTarget === 'imageUrl' ? 'Store Banner' : 'Store Logo'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImageModalVisible(false)}
                    className="rounded-xl p-1 text-[#64748B] hover:bg-[#F8F7F4] dark:hover:bg-[#11151B]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#64748B] uppercase mb-1">
                    Direct Image URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      placeholder="https://example.com/image.jpg"
                      value={customImageUrlInput}
                      onChange={(e) => setCustomImageUrlInput(e.target.value)}
                      className="flex-1 rounded-xl border border-[#E8E5DF] dark:border-[#26323E] bg-[#F8F7F4] dark:bg-[#11151B] px-3 py-2 text-xs text-[#172033] dark:text-[#F8FAFC] outline-hidden focus:border-[#E87916]"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyImageSelection(customImageUrlInput)}
                      className="rounded-xl bg-gradient-to-r from-[#FF7E0F] to-[#E86D00] hover:from-[#F27408] hover:to-[#D66300] px-3.5 py-2 text-xs font-bold text-white transition-all"
                    >
                      Save & Apply
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <p className="text-[11px] font-bold text-[#64748B] uppercase mb-2">
                    Or Choose Sample Preset:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {(activeUploadTarget === 'imageUrl' ? SAMPLE_BANNERS : SAMPLE_LOGOS).map((url, idx) => (
                      <div
                        key={idx}
                        onClick={() => handleApplyImageSelection(url)}
                        className="group relative rounded-xl overflow-hidden border border-[#E8E5DF] dark:border-[#26323E] cursor-pointer hover:border-[#E87916] transition-all"
                      >
                        <img
                          src={url}
                          alt={`Preset ${idx + 1}`}
                          className="h-20 w-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="text-[10px] font-bold text-white bg-black/60 px-2 py-0.5 rounded">
                            Apply
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Storefront / Profile QR Standee Modal */}
          <StorefrontQrModal
            isOpen={storeQrOpen}
            onClose={() => setStoreQrOpen(false)}
            restaurantId={currentRestId}
            restaurantName={name.trim() || activeRestaurant?.restaurantName || 'Menza Restaurant'}
          />

          {/* Interactive Map Pin-Picker Modal */}
          <MapLocationPickerModal
            isOpen={mapPickerOpen}
            onClose={() => setMapPickerOpen(false)}
            initialLatitude={latitudeInput.trim() ? Number(latitudeInput.trim()) : null}
            initialLongitude={longitudeInput.trim() ? Number(longitudeInput.trim()) : null}
            addressHint={[address, city, state].filter(Boolean).join(', ')}
            onConfirm={({ latitude, longitude, resolvedAddress }) => {
              setLatitudeInput(formatCoordInput(latitude));
              setLongitudeInput(formatCoordInput(longitude));
              if (!address.trim() && resolvedAddress?.address) {
                setAddress(resolvedAddress.address);
              }
              if (!city.trim() && resolvedAddress?.city) {
                setCity(resolvedAddress.city);
              }
              setDeliveryDirty(true);
              showToast(
                `Pin selected (${latitude.toFixed(5)}, ${longitude.toFixed(5)}). Click Save Location & Delivery Settings to publish.`,
                'info',
                'Coordinates Applied'
              );
            }}
          />
        </div>
      </AppShell>
    </AuthGuard>
  );
}
