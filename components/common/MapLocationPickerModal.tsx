'use client';

import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Search,
  LocateFixed,
  X,
  Check,
  Loader2,
  Navigation,
} from 'lucide-react';
import {
  isValidCoordinates,
  searchOsmPlaces,
  ResolvedMapAddress,
} from '@shared/domain/utils/locationUtils';
import {
  buildPinInnerHtml,
  CARTO_VOYAGER_TILE_OPTIONS,
  CARTO_VOYAGER_TILE_URL,
  createGooglePinElement,
  DEFAULT_MAP_CENTER,
  extractLatLng,
  GOOGLE_MAPS_CONFIG,
  GoogleMapsBundle,
  GPS_POSITION_OPTIONS,
  loadGoogleMaps,
  PlaceSuggestionItem,
  resolveGooglePlaceSuggestion,
  reverseGeocodeLocation,
  searchPlacesGoogle,
} from '@/lib/googleMaps';

export type { ResolvedMapAddress };

interface UnifiedSearchResult {
  id: string;
  displayName: string;
  shortLabel: string;
  lat?: number;
  lng?: number;
  googleItem?: PlaceSuggestionItem;
}

export interface MapLocationPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialLatitude?: number | null;
  initialLongitude?: number | null;
  addressHint?: string;
  title?: string;
  onConfirm: (coords: {
    latitude: number;
    longitude: number;
    resolvedAddress?: ResolvedMapAddress;
  }) => void;
}

export const MapLocationPickerModal: React.FC<MapLocationPickerModalProps> = ({
  isOpen,
  onClose,
  initialLatitude,
  initialLongitude,
  addressHint,
  title,
  onConfirm,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const reverseDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const sessionTokenRef = useRef<any>(null);

  // Google Maps refs
  const googleBundleRef = useRef<GoogleMapsBundle | null>(null);
  const googleMapRef = useRef<any>(null);
  const googleMarkerRef = useRef<any>(null);
  const googleIsAdvancedRef = useRef(false);

  // Leaflet fallback refs
  const leafletMapRef = useRef<any>(null);
  const leafletMarkerRef = useRef<any>(null);

  const hasInitial = isValidCoordinates(initialLatitude, initialLongitude);
  const [selectedLat, setSelectedLat] = useState<number>(
    hasInitial ? Number(initialLatitude) : DEFAULT_MAP_CENTER.lat
  );
  const [selectedLng, setSelectedLng] = useState<number>(
    hasInitial ? Number(initialLongitude) : DEFAULT_MAP_CENTER.lng
  );
  const [engineReady, setEngineReady] = useState<'loading' | 'google' | 'leaflet'>('loading');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<UnifiedSearchResult[]>([]);
  const [locatingGps, setLocatingGps] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resolvedAddress, setResolvedAddress] = useState<ResolvedMapAddress | null>(null);
  const [reverseLoading, setReverseLoading] = useState(false);

  const getOrCreateSessionToken = () => {
    if (sessionTokenRef.current) return sessionTokenRef.current;
    const TokenCtor = googleBundleRef.current?.places?.AutocompleteSessionToken;
    if (TokenCtor) {
      sessionTokenRef.current = new TokenCtor();
    }
    return sessionTokenRef.current;
  };

  const updateCoordinates = (lat: number, lng: number, panMap = false, zoom?: number) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    setSelectedLat(roundedLat);
    setSelectedLng(roundedLng);

    if (googleMapRef.current) {
      const nextPos = { lat: roundedLat, lng: roundedLng };
      if (googleMarkerRef.current) {
        if (googleIsAdvancedRef.current) {
          googleMarkerRef.current.position = nextPos;
        } else if (typeof googleMarkerRef.current.setPosition === 'function') {
          googleMarkerRef.current.setPosition(nextPos);
        }
      }
      if (panMap) {
        googleMapRef.current.panTo(nextPos);
        if (zoom && typeof googleMapRef.current.setZoom === 'function') {
          googleMapRef.current.setZoom(zoom);
        }
      }
      return;
    }

    if (leafletMarkerRef.current) {
      leafletMarkerRef.current.setLatLng([roundedLat, roundedLng]);
    }
    if (panMap && leafletMapRef.current) {
      leafletMapRef.current.setView(
        [roundedLat, roundedLng],
        zoom ?? leafletMapRef.current.getZoom()
      );
    }
  };

  const runGeocodeSearch = async (query: string, autoPickFirst = false) => {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      sessionTokenRef.current = null;
      setSearchResults([]);
      return;
    }

    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setStatusMessage(null);
    try {
      let items: UnifiedSearchResult[] = [];
      const bundle = googleBundleRef.current;
      if (bundle?.places || bundle?.geocoding) {
        const gItems = await searchPlacesGoogle(
          bundle.places || null,
          bundle.geocoding || null,
          trimmed,
          {
            sessionToken: getOrCreateSessionToken(),
            regionCodes: ['in'],
            locationBias: { lat: selectedLat, lng: selectedLng },
          }
        );
        items = gItems.map((it) => ({
          id: it.id,
          displayName: it.displayName,
          shortLabel: it.label || it.displayName.split(',')[0] || it.displayName,
          lat: it.lat,
          lng: it.lng,
          googleItem: it,
        }));
      }

      if (items.length === 0) {
        const osmItems = await searchOsmPlaces(trimmed, controller.signal);
        items = osmItems.map((it) => ({
          id: it.placeId,
          displayName: it.displayName,
          shortLabel: it.shortLabel,
          lat: it.latitude,
          lng: it.longitude,
        }));
      }

      if (controller.signal.aborted) return;
      setSearchResults(items);

      if (autoPickFirst && items.length > 0) {
        const picked = items[0];
        let coords: { lat: number; lng: number } | null =
          typeof picked.lat === 'number' && typeof picked.lng === 'number'
            ? { lat: picked.lat, lng: picked.lng }
            : null;
        if (!coords && picked.googleItem) {
          const resolved = await resolveGooglePlaceSuggestion(picked.googleItem);
          sessionTokenRef.current = null;
          if (resolved) coords = { lat: resolved.lat, lng: resolved.lng };
        }
        if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
          updateCoordinates(coords.lat, coords.lng, true, 16);
          setStatusMessage(`Centered near ${picked.shortLabel}`);
          setSearchResults([]);
        }
      } else if (items.length === 0) {
        setStatusMessage(
          'No matching places found. Try city, locality, or drag pin directly on map.'
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!autoPickFirst) {
        setStatusMessage(
          'Address lookup timed out — you can still pan/zoom and click anywhere on the map.'
        );
      }
    } finally {
      if (searchAbortRef.current === controller) {
        setSearching(false);
      }
    }
  };

  const handleSelectSearchResult = async (item: UnifiedSearchResult) => {
    let lat = item.lat;
    let lng = item.lng;
    if ((typeof lat !== 'number' || typeof lng !== 'number') && item.googleItem) {
      const resolved = await resolveGooglePlaceSuggestion(item.googleItem);
      sessionTokenRef.current = null;
      if (resolved) {
        lat = resolved.lat;
        lng = resolved.lng;
      }
    }
    if (typeof lat === 'number' && typeof lng === 'number') {
      updateCoordinates(lat, lng, true, 17);
      setSearchResults([]);
      setStatusMessage(`Pinned: ${item.shortLabel}`);
    }
  };

  const handleSearchInputChange = (value: string) => {
    setSearchQuery(value);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
      }
      sessionTokenRef.current = null;
      setSearchResults([]);
      setSearching(false);
      setStatusMessage(null);
      return;
    }
    searchDebounceRef.current = setTimeout(() => {
      void runGeocodeSearch(trimmed, false);
    }, 320);
  };

  useEffect(() => {
    if (!isOpen) return;

    const startHasValid = isValidCoordinates(initialLatitude, initialLongitude);
    const startLat = startHasValid ? Number(initialLatitude) : DEFAULT_MAP_CENTER.lat;
    const startLng = startHasValid ? Number(initialLongitude) : DEFAULT_MAP_CENTER.lng;
    setSelectedLat(Number(startLat.toFixed(6)));
    setSelectedLng(Number(startLng.toFixed(6)));
    setSearchQuery(addressHint?.trim() || '');
    setSearchResults([]);
    setStatusMessage(null);
    setResolvedAddress(null);
    setEngineReady('loading');
    sessionTokenRef.current = null;

    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let leafletTimer: ReturnType<typeof setTimeout> | null = null;

    const initLeafletFallback = async () => {
      if (disposed || !mapContainerRef.current) return;
      const L = (await import('leaflet')).default;
      if (disposed || !mapContainerRef.current) return;

      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }

      const map = L.map(mapContainerRef.current, {
        center: [startLat, startLng],
        zoom: startHasValid ? 16 : 12,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer(CARTO_VOYAGER_TILE_URL, CARTO_VOYAGER_TILE_OPTIONS).addTo(map);

      const pinIcon = L.divIcon({
        className: 'menza-custom-map-pin',
        html: `<div style="width:152px;height:62px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;pointer-events:none;">${buildPinInnerHtml(
          '#DE8626',
          'Outlet',
          144
        )}</div>`,
        iconSize: [152, 62],
        iconAnchor: [76, 62],
      });

      const marker = L.marker([startLat, startLng], {
        draggable: true,
        icon: pinIcon,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        updateCoordinates(pos.lat, pos.lng, false);
      });

      map.on('click', (e: any) => {
        updateCoordinates(e.latlng.lat, e.latlng.lng, false);
      });

      leafletMapRef.current = map;
      leafletMarkerRef.current = marker;

      leafletTimer = setTimeout(() => {
        if (!disposed && leafletMapRef.current) {
          leafletMapRef.current.invalidateSize();
        }
      }, 150);

      if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          leafletMapRef.current?.invalidateSize();
        });
        resizeObserver.observe(mapContainerRef.current);
      }

      setEngineReady('leaflet');

      if (!startHasValid && addressHint?.trim()) {
        void runGeocodeSearch(addressHint.trim(), true);
      }
    };

    const initMap = async () => {
      const bundle = await loadGoogleMaps();
      if (disposed || !mapContainerRef.current) return;

      if (bundle?.maps?.Map) {
        try {
          googleBundleRef.current = bundle;
          const initPos = { lat: startLat, lng: startLng };

          const map = new bundle.maps.Map(mapContainerRef.current, {
            center: initPos,
            zoom: startHasValid ? 16 : 12,
            mapId: GOOGLE_MAPS_CONFIG.mapId,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: false,
            clickableIcons: false,
            gestureHandling: 'greedy',
          });

          let marker: any = null;
          const AdvancedMarker = bundle.marker?.AdvancedMarkerElement;
          if (AdvancedMarker) {
            try {
              marker = new AdvancedMarker({
                map,
                position: initPos,
                gmpDraggable: true,
                content: createGooglePinElement('#DE8626', 'Outlet', 140),
                title: 'Outlet Location',
              });
              marker.addListener('dragend', () => {
                const pos = extractLatLng(marker.position);
                if (pos) updateCoordinates(pos.lat, pos.lng, false);
              });
              googleIsAdvancedRef.current = true;
            } catch {
              marker = null;
            }
          }

          if (!marker && (window as any).google?.maps?.Marker) {
            marker = new (window as any).google.maps.Marker({
              map,
              position: initPos,
              draggable: true,
              title: 'Outlet Location',
            });
            marker.addListener('dragend', () => {
              const pos = extractLatLng(marker.getPosition());
              if (pos) updateCoordinates(pos.lat, pos.lng, false);
            });
            googleIsAdvancedRef.current = false;
          }

          map.addListener('click', (e: any) => {
            const pos = extractLatLng(e?.latLng);
            if (!pos) return;
            updateCoordinates(pos.lat, pos.lng, false);
          });

          googleMapRef.current = map;
          googleMarkerRef.current = marker;
          setEngineReady('google');

          if (!startHasValid && addressHint?.trim()) {
            void runGeocodeSearch(addressHint.trim(), true);
          }
          return;
        } catch {
          googleBundleRef.current = null;
          googleMapRef.current = null;
        }
      }

      await initLeafletFallback();
    };

    void initMap();

    return () => {
      disposed = true;
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
        searchDebounceRef.current = null;
      }
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
        searchAbortRef.current = null;
      }
      if (leafletTimer) clearTimeout(leafletTimer);
      if (resizeObserver) resizeObserver.disconnect();

      if (googleMarkerRef.current) {
        if (googleIsAdvancedRef.current) {
          googleMarkerRef.current.map = null;
        } else if (typeof googleMarkerRef.current.setMap === 'function') {
          googleMarkerRef.current.setMap(null);
        }
        googleMarkerRef.current = null;
      }
      googleMapRef.current = null;

      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
      leafletMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isValidCoordinates(selectedLat, selectedLng)) {
      if (reverseDebounceRef.current) {
        clearTimeout(reverseDebounceRef.current);
        reverseDebounceRef.current = null;
      }
      if (reverseAbortRef.current) {
        reverseAbortRef.current.abort();
        reverseAbortRef.current = null;
      }
      setReverseLoading(false);
      return;
    }

    if (reverseDebounceRef.current) {
      clearTimeout(reverseDebounceRef.current);
    }

    reverseDebounceRef.current = setTimeout(async () => {
      if (reverseAbortRef.current) {
        reverseAbortRef.current.abort();
      }
      const controller = new AbortController();
      reverseAbortRef.current = controller;
      setReverseLoading(true);

      try {
        const parsed = await reverseGeocodeLocation(selectedLat, selectedLng, controller.signal);
        if (reverseAbortRef.current === controller) {
          setResolvedAddress(parsed);
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        if (reverseAbortRef.current === controller) {
          setResolvedAddress(null);
        }
      } finally {
        if (reverseAbortRef.current === controller) {
          setReverseLoading(false);
        }
      }
    }, 450);

    return () => {
      if (reverseDebounceRef.current) {
        clearTimeout(reverseDebounceRef.current);
        reverseDebounceRef.current = null;
      }
      if (reverseAbortRef.current) {
        reverseAbortRef.current.abort();
        reverseAbortRef.current = null;
      }
    };
  }, [isOpen, selectedLat, selectedLng]);

  const handleUseCurrentGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusMessage(
        'Browser GPS is unavailable here. Search an area or click directly on the map.'
      );
      return;
    }
    setLocatingGps(true);
    setStatusMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateCoordinates(pos.coords.latitude, pos.coords.longitude, true, 17);
        setLocatingGps(false);
        setStatusMessage('Moved pin to your current GPS position.');
      },
      (err) => {
        setLocatingGps(false);
        setStatusMessage(
          err?.message || 'GPS permission blocked. Use search or click directly on the map.'
        );
      },
      GPS_POSITION_OPTIONS
    );
  };

  if (!isOpen) return null;

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${selectedLat},${selectedLng}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-3xl rounded-3xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E7E1DA]/70 dark:border-[#2B3540]/70">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 flex items-center justify-center">
              <MapPin className="h-4.5 w-4.5 text-[#DE8626]" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1E2930] dark:text-[#F3F4F6]">
                {title || 'Pick Restaurant Location on Map'}
              </h3>
              <p className="text-[11px] text-[#667085] dark:text-[#94A3B8]">
                Search any landmark or click/drag the pin anywhere on the map (works even when away from outlet)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#667085] hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Quick Actions */}
        <div className="px-5 py-3 bg-[#FAF7F2] dark:bg-[#151A20] border-b border-[#E7E1DA]/60 dark:border-[#2B3540]/60 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#667085]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (searchDebounceRef.current) {
                      clearTimeout(searchDebounceRef.current);
                      searchDebounceRef.current = null;
                    }
                    void runGeocodeSearch(searchQuery, false);
                  }
                }}
                placeholder="Search street, area, landmark, or pincode..."
                className="w-full rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] pl-9 pr-3 py-2 text-xs text-[#1E2930] dark:text-[#F3F4F6] outline-hidden focus:border-[#DE8626]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (searchDebounceRef.current) {
                  clearTimeout(searchDebounceRef.current);
                  searchDebounceRef.current = null;
                }
                void runGeocodeSearch(searchQuery, false);
              }}
              disabled={searching || !searchQuery.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E2930] dark:bg-[#2B3540] px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              <span>Find Place</span>
            </button>
            <button
              type="button"
              onClick={handleUseCurrentGps}
              disabled={locatingGps}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DE8626] bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-[#DE8626] hover:bg-amber-500/20 disabled:opacity-50"
            >
              {locatingGps ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />}
              <span>My GPS</span>
            </button>
          </div>

          {searchResults.length > 0 && (
            <div className="max-h-36 overflow-y-auto rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-white dark:bg-[#1B2127] divide-y divide-[#E7E1DA]/50 dark:divide-[#2B3540]/50">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleSelectSearchResult(item)}
                  className="w-full text-left px-3 py-2 text-xs text-[#1E2930] dark:text-[#F3F4F6] hover:bg-amber-500/10 flex items-center gap-2"
                >
                  <Navigation className="h-3.5 w-3.5 shrink-0 text-[#DE8626]" />
                  <div className="min-w-0">
                    <div className="font-bold truncate">{item.shortLabel}</div>
                    <div className="text-[11px] text-[#667085] dark:text-[#94A3B8] truncate">
                      {item.displayName}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {statusMessage && (
            <p className="text-[11px] font-medium text-[#D96B14]">{statusMessage}</p>
          )}
        </div>

        {/* Interactive Map Canvas (Google Maps primary, CartoDB Voyager Leaflet fallback) */}
        <div className="relative w-full h-[340px] sm:h-[400px] bg-[#E5E7EB] dark:bg-[#11161C]">
          <div ref={mapContainerRef} className="w-full h-full z-0" />
          {engineReady === 'loading' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#FAF7F2]/80 dark:bg-[#11161C]/80 text-xs font-semibold text-[#667085]">
              <Loader2 className="h-4 w-4 animate-spin text-[#DE8626] mr-2" />
              Loading map...
            </div>
          )}
        </div>

        {/* Footer with Resolved Address Preview, Selected Coordinates & Confirm CTA */}
        <div className="px-5 py-4 border-t border-[#E7E1DA]/70 dark:border-[#2B3540]/70 bg-white dark:bg-[#1B2127] space-y-2.5">
          {(reverseLoading || resolvedAddress?.displayName) && (
            <div className="flex items-center gap-2 rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] px-3 py-2 text-xs text-[#475467] dark:text-[#CBD5E1]">
              {reverseLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#DE8626] shrink-0" />
              ) : (
                <Navigation className="h-3.5 w-3.5 text-[#DE8626] shrink-0" />
              )}
              <span className="truncate font-medium">
                {reverseLoading
                  ? 'Resolving address for pin location...'
                  : resolvedAddress?.displayName}
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] px-3 py-1.5 font-mono font-bold text-[#1E2930] dark:text-[#F3F4F6]">
                Lat: {selectedLat.toFixed(6)}
              </div>
              <div className="rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] bg-[#FAF7F2] dark:bg-[#151A20] px-3 py-1.5 font-mono font-bold text-[#1E2930] dark:text-[#F3F4F6]">
                Lng: {selectedLng.toFixed(6)}
              </div>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-bold text-[#DE8626] hover:underline px-1"
              >
                Open Maps ↗
              </a>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#E7E1DA] dark:border-[#2B3540] px-4 py-2 text-xs font-bold text-[#667085] hover:bg-black/5 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onConfirm({
                    latitude: selectedLat,
                    longitude: selectedLng,
                    resolvedAddress: resolvedAddress ?? undefined,
                  });
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#DE8626] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#C4721C] shadow-xs"
              >
                <Check className="h-4 w-4" />
                <span>Use These Coordinates</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
