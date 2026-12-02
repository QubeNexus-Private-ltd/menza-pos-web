import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import * as Location from 'expo-location';
import { Check, LocateFixed, MapPin, Navigation, RotateCw, Search, X } from 'lucide-react-native';
import {
  isValidCoordinates,
  parseNominatimReverseResponse,
  ResolvedMapAddress,
} from '../../domain/utils/locationUtils';

export type { ResolvedMapAddress };

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

export interface MapLocationPickerModalProps {
  visible: boolean;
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

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };

export const MapLocationPickerModal: React.FC<MapLocationPickerModalProps> = ({
  visible,
  onClose,
  initialLatitude,
  initialLongitude,
  addressHint,
  title,
  onConfirm,
}) => {
  const webViewRef = useRef<WebView | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reverseDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const webViewReadyRef = useRef(false);
  const pendingPinRef = useRef<{ lat: number; lng: number; zoom: number } | null>(null);

  const hasInitial = isValidCoordinates(initialLatitude, initialLongitude);
  const [selectedLat, setSelectedLat] = useState<number>(
    hasInitial ? Number(initialLatitude) : DEFAULT_CENTER.lat
  );
  const [selectedLng, setSelectedLng] = useState<number>(
    hasInitial ? Number(initialLongitude) : DEFAULT_CENTER.lng
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([]);
  const [locatingGps, setLocatingGps] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resolvedAddress, setResolvedAddress] = useState<ResolvedMapAddress | null>(null);
  const [reverseLoading, setReverseLoading] = useState(false);
  const [webViewReady, setWebViewReady] = useState(false);
  const [webViewError, setWebViewError] = useState(false);
  const [reloadSeed, setReloadSeed] = useState(0);

  const injectPinIntoWebView = (lat: number, lng: number, zoom = 16) => {
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.__setMenzaPin) { window.__setMenzaPin(${lat}, ${lng}, ${zoom}); } true;`
      );
    }
  };

  const syncWebViewPin = (lat: number, lng: number, zoom = 16) => {
    const rLat = Number(lat.toFixed(6));
    const rLng = Number(lng.toFixed(6));
    setSelectedLat(rLat);
    setSelectedLng(rLng);
    if (webViewReadyRef.current && webViewRef.current) {
      pendingPinRef.current = null;
      injectPinIntoWebView(rLat, rLng, zoom);
    } else {
      // Queue pin update until Leaflet inside the WebView finishes initializing
      pendingPinRef.current = { lat: rLat, lng: rLng, zoom };
    }
  };

  const runGeocodeSearch = async (query: string, autoCenterFirst = false) => {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      setSearchResults([]);
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setStatusMessage(null);
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(trimmed)}`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'MenzaPOSAdminApp/1.0',
          },
          signal: controller.signal,
        }
      );
      if (!response.ok) throw new Error('Search unavailable');
      const items: NominatimResult[] = await response.json();
      const list = Array.isArray(items) ? items : [];
      setSearchResults(list);

      if (autoCenterFirst && list.length > 0) {
        const firstLat = Number(list[0].lat);
        const firstLng = Number(list[0].lon);
        if (Number.isFinite(firstLat) && Number.isFinite(firstLng)) {
          syncWebViewPin(firstLat, firstLng, 16);
          setSearchResults([]);
          setStatusMessage(`Centered near ${list[0].display_name.split(',').slice(0, 2).join(', ')}`);
        }
      } else if (list.length === 0) {
        setStatusMessage('No matching places found. Try area name, city, or drag pin on map.');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!autoCenterFirst) {
        setStatusMessage('Search unavailable right now. Pan/zoom map and tap to drop pin.');
      }
    } finally {
      if (abortRef.current === controller) {
        setSearching(false);
      }
    }
  };

  const handleSearchInputChange = (value: string) => {
    setSearchQuery(value);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      if (abortRef.current) abortRef.current.abort();
      setSearchResults([]);
      setSearching(false);
      setStatusMessage(null);
      return;
    }
    debounceRef.current = setTimeout(() => {
      runGeocodeSearch(trimmed, false);
    }, 300);
  };

  useEffect(() => {
    if (!visible) {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortRef.current) abortRef.current.abort();
      webViewReadyRef.current = false;
      pendingPinRef.current = null;
      return;
    }

    const valid = isValidCoordinates(initialLatitude, initialLongitude);
    const startLat = valid ? Number(initialLatitude) : DEFAULT_CENTER.lat;
    const startLng = valid ? Number(initialLongitude) : DEFAULT_CENTER.lng;
    setSelectedLat(Number(startLat.toFixed(6)));
    setSelectedLng(Number(startLng.toFixed(6)));
    setSearchQuery(addressHint?.trim() || '');
    setSearchResults([]);
    setStatusMessage(null);
    setResolvedAddress(null);
    webViewReadyRef.current = false;
    pendingPinRef.current = null;
    setWebViewReady(false);
    setWebViewError(false);

    if (!valid && addressHint?.trim()) {
      runGeocodeSearch(addressHint.trim(), true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || !isValidCoordinates(selectedLat, selectedLng)) {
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
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
            selectedLat
          )}&lon=${encodeURIComponent(selectedLng)}`,
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'MenzaPOSAdminApp/1.0',
            },
            signal: controller.signal,
          }
        );
        if (!res.ok) throw new Error('Reverse lookup unavailable');
        const json = await res.json();
        const parsed = parseNominatimReverseResponse(json);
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
  }, [visible, selectedLat, selectedLng]);

  const handleDetectMyGps = async () => {
    try {
      setLocatingGps(true);
      setStatusMessage(null);
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setStatusMessage('Location permission denied. Search a place or tap anywhere on the map.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      syncWebViewPin(pos.coords.latitude, pos.coords.longitude, 17);
      setStatusMessage('Pin moved to your current GPS location.');
    } catch (err: any) {
      setStatusMessage(err?.message || 'Unable to detect GPS. Tap map directly to place pin.');
    } finally {
      setLocatingGps(false);
    }
  };

  const initialHtml = useMemo(() => {
    const valid = isValidCoordinates(initialLatitude, initialLongitude);
    const lat = valid ? Number(initialLatitude) : DEFAULT_CENTER.lat;
    const lng = valid ? Number(initialLongitude) : DEFAULT_CENTER.lng;
    const zoom = valid ? 16 : 12;

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #E5E7EB; }
    .menza-pin {
      width: 34px; height: 34px;
      border-radius: 50% 50% 50% 0;
      background: #DE8626;
      border: 3px solid #FFFFFF;
      box-shadow: 0 6px 14px rgba(0,0,0,0.35);
      transform: rotate(-45deg);
      display: flex; align-items: center; justify-content: center;
    }
    .menza-pin-dot {
      width: 10px; height: 10px;
      border-radius: 50%;
      background: #FFFFFF;
      transform: rotate(45deg);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function() {
      function postMsg(obj) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(obj));
        }
      }

      if (typeof L === 'undefined') {
        postMsg({ type: 'MAP_ERROR' });
        return;
      }

      var map = L.map('map', { zoomControl: true }).setView([${lat}, ${lng}], ${zoom});
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);

      var pinIcon = L.divIcon({
        className: 'menza-map-pin-icon',
        html: '<div class="menza-pin"><div class="menza-pin-dot"></div></div>',
        iconSize: [34, 34],
        iconAnchor: [17, 34]
      });

      var marker = L.marker([${lat}, ${lng}], { draggable: true, icon: pinIcon }).addTo(map);

      function postCoords(newLat, newLng) {
        postMsg({
          type: 'COORDS',
          latitude: Number(Number(newLat).toFixed(6)),
          longitude: Number(Number(newLng).toFixed(6))
        });
      }

      marker.on('dragend', function() {
        var pos = marker.getLatLng();
        postCoords(pos.lat, pos.lng);
      });

      map.on('click', function(e) {
        marker.setLatLng(e.latlng);
        postCoords(e.latlng.lat, e.latlng.lng);
      });

      window.__setMenzaPin = function(newLat, newLng, newZoom) {
        marker.setLatLng([newLat, newLng]);
        map.setView([newLat, newLng], newZoom || map.getZoom());
      };

      postMsg({ type: 'MAP_READY' });
      setTimeout(function() { map.invalidateSize(); }, 200);
    })();
  </script>
</body>
</html>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reloadSeed]);

  const flushPendingPin = () => {
    webViewReadyRef.current = true;
    setWebViewReady(true);
    setWebViewError(false);
    if (pendingPinRef.current) {
      const { lat, lng, zoom } = pendingPinRef.current;
      pendingPinRef.current = null;
      injectPinIntoWebView(lat, lng, zoom);
    }
  };

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      if (payload?.type === 'MAP_READY') {
        flushPendingPin();
        return;
      }
      if (payload?.type === 'MAP_ERROR') {
        webViewReadyRef.current = false;
        setWebViewError(true);
        setWebViewReady(true);
        return;
      }
      if (payload?.type === 'COORDS' && isValidCoordinates(payload.latitude, payload.longitude)) {
        setSelectedLat(Number(Number(payload.latitude).toFixed(6)));
        setSelectedLng(Number(Number(payload.longitude).toFixed(6)));
      }
    } catch {}
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.headerIconBox}>
              <MapPin size={18} color="#DE8626" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>{title || 'Pick Restaurant on Map'}</Text>
              <Text style={styles.headerSub} numberOfLines={1}>
                Type area name or tap/drag pin anywhere on map
              </Text>
            </View>
          </View>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.75}>
            <X size={18} color="#57534E" />
          </TouchableOpacity>
        </View>

        {/* Search + GPS Bar */}
        <View style={styles.searchSection}>
          <View style={styles.searchRow}>
            <View style={styles.searchInputWrap}>
              <Search size={15} color="#78716C" />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={handleSearchInputChange}
                onSubmitEditing={() => {
                  if (debounceRef.current) clearTimeout(debounceRef.current);
                  runGeocodeSearch(searchQuery, false);
                }}
                placeholder="Type street, area, city, or PIN..."
                placeholderTextColor="#9CA3AF"
                returnKeyType="search"
              />
              {searching && <ActivityIndicator size="small" color="#DE8626" />}
            </View>
            <TouchableOpacity
              style={styles.gpsBtn}
              onPress={handleDetectMyGps}
              disabled={locatingGps}
              activeOpacity={0.85}
            >
              {locatingGps ? (
                <ActivityIndicator size="small" color="#DE8626" />
              ) : (
                <>
                  <LocateFixed size={14} color="#DE8626" />
                  <Text style={styles.gpsBtnText}>My GPS</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {searchResults.length > 0 && (
            <ScrollView style={styles.resultsList} keyboardShouldPersistTaps="handled">
              {searchResults.map((item) => (
                <TouchableOpacity
                  key={item.place_id}
                  style={styles.resultRow}
                  onPress={() => {
                    syncWebViewPin(Number(item.lat), Number(item.lon), 17);
                    setSearchResults([]);
                    setStatusMessage(`Pinned: ${item.display_name.split(',').slice(0, 3).join(', ')}`);
                  }}
                >
                  <Navigation size={13} color="#DE8626" />
                  <Text style={styles.resultText} numberOfLines={2}>
                    {item.display_name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
        </View>

        {/* Interactive Leaflet Map */}
        <View style={styles.mapContainer}>
          <WebView
            key={`map_${reloadSeed}`}
            ref={webViewRef}
            originWhitelist={['*']}
            source={{ html: initialHtml }}
            onMessage={handleWebViewMessage}
            onLoadEnd={() => {
              if (!webViewError && !webViewReadyRef.current) {
                flushPendingPin();
              }
            }}
            onError={() => {
              webViewReadyRef.current = false;
              setWebViewError(true);
              setWebViewReady(true);
            }}
            javaScriptEnabled
            domStorageEnabled
            style={styles.webView}
          />
          {!webViewReady && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#DE8626" />
              <Text style={styles.loadingText}>Loading interactive map...</Text>
            </View>
          )}
          {webViewError && (
            <View style={styles.loadingOverlay}>
              <Text style={styles.errorTitle}>Interactive map failed to load</Text>
              <Text style={styles.loadingText}>
                Check your internet connection or tap Retry, or use My GPS / Search above.
              </Text>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => {
                  webViewReadyRef.current = false;
                  setWebViewError(false);
                  setWebViewReady(false);
                  setReloadSeed((prev) => prev + 1);
                }}
                activeOpacity={0.85}
              >
                <RotateCw size={14} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Retry Map</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Footer Coordinates + Resolved Address + Confirm */}
        <View style={[styles.footer, Platform.OS === 'ios' && { paddingBottom: 16 }]}>
          {(reverseLoading || resolvedAddress?.displayName) ? (
            <View style={styles.resolvedBar}>
              {reverseLoading ? (
                <ActivityIndicator size="small" color="#DE8626" />
              ) : (
                <Navigation size={13} color="#DE8626" />
              )}
              <Text style={styles.resolvedBarText} numberOfLines={1}>
                {reverseLoading
                  ? 'Resolving address for pin location...'
                  : resolvedAddress?.displayName}
              </Text>
            </View>
          ) : null}

          <View style={styles.coordsRow}>
            <View style={styles.coordBadge}>
              <Text style={styles.coordLabel}>LAT</Text>
              <Text style={styles.coordValue}>{selectedLat.toFixed(6)}</Text>
            </View>
            <View style={styles.coordBadge}>
              <Text style={styles.coordLabel}>LNG</Text>
              <Text style={styles.coordValue}>{selectedLng.toFixed(6)}</Text>
            </View>
          </View>

          <View style={styles.footerButtons}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.8}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={() => {
                onConfirm({
                  latitude: selectedLat,
                  longitude: selectedLng,
                  resolvedAddress: resolvedAddress ?? undefined,
                });
                onClose();
              }}
              activeOpacity={0.85}
            >
              <Check size={16} color="#FFFFFF" />
              <Text style={styles.confirmBtnText}>Use These Coordinates</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAF7F2',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E7E1DA',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFF7ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1F2937',
  },
  headerSub: {
    fontSize: 11.5,
    color: '#78716C',
    marginTop: 1,
  },
  closeBtn: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
  },
  searchSection: {
    padding: 12,
    backgroundColor: '#FAF7F2',
    borderBottomWidth: 1,
    borderBottomColor: '#E7E1DA',
    gap: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E1DA',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#1F2937',
    paddingVertical: 0,
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#DE8626',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  gpsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C2410C',
  },
  resultsList: {
    maxHeight: 150,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E7E1DA',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3EFEA',
  },
  resultText: {
    flex: 1,
    fontSize: 12.5,
    color: '#1F2937',
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#D96B14',
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#E5E7EB',
  },
  webView: {
    flex: 1,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(250, 247, 242, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78716C',
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1F2937',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#DE8626',
  },
  retryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  footer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E7E1DA',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  resolvedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E7E1DA',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  resolvedBarText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#4B5563',
  },
  coordBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E7E1DA',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  coordLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#78716C',
  },
  coordValue: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1F2937',
  },
  footerButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E7E1DA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#78716C',
  },
  confirmBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#DE8626',
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
