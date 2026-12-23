import {
  parseNominatimReverseResponse,
  type ResolvedMapAddress,
} from '@shared/domain/utils/locationUtils';

export interface GoogleMapsBundle {
  maps: any;
  core: any;
  marker: any;
  places: any;
  geocoding: any;
  routes: any;
}

export interface PlaceSuggestionItem {
  id: string;
  displayName: string;
  lat?: number;
  lng?: number;
  label?: string;
  city?: string;
  placePrediction?: any;
}

export const GOOGLE_MAPS_CONFIG = {
  apiKey: (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim(),
  mapId: (process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID').trim() || 'DEMO_MAP_ID',
} as const;

export const CARTO_VOYAGER_TILE_URL =
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

export const CARTO_VOYAGER_TILE_OPTIONS = {
  maxZoom: 20,
  subdomains: 'abcd',
} as const;

export const DEFAULT_MAP_CENTER = { lat: 12.9716, lng: 77.5946 } as const;

export const GPS_POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
};

let loadPromise: Promise<GoogleMapsBundle | null> | null = null;
let authFailed = false;
let placesNewBlocked = false;

export function isGoogleMapsConfigured(): boolean {
  return Boolean(GOOGLE_MAPS_CONFIG.apiKey) && !authFailed;
}

export function extractLatLng(pos: any): { lat: number; lng: number } | null {
  if (!pos) return null;
  const rawLat = typeof pos.lat === 'function' ? pos.lat() : pos.lat;
  const rawLng = typeof pos.lng === 'function' ? pos.lng() : pos.lng;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

export function escapePinText(text: string): string {
  return String(text || '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

/**
 * Shared HTML markup for map pins (used by Google AdvancedMarkerElement and Leaflet fallback).
 */
export function buildPinInnerHtml(color: string, label: string, maxLabelWidth = 140): string {
  const safeLabel = escapePinText(label || 'Location');
  return `
    <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;user-select:none;">
      <div style="background:${color};color:#fff;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.28);margin-bottom:3px;max-width:${maxLabelWidth}px;overflow:hidden;text-overflow:ellipsis;font-family:system-ui,-apple-system,sans-serif;line-height:1.25;">
        ${safeLabel}
      </div>
      <svg width="28" height="34" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;filter:drop-shadow(0 3px 5px rgba(0,0,0,0.32));">
        <path d="M12 0C5.37 0 0 5.37 0 12c0 8.25 12 18 12 18s12-9.75 12-18c0-6.63-5.37-12-12-12z" fill="${color}"/>
        <circle cx="12" cy="11.5" r="4.5" fill="#ffffff"/>
      </svg>
    </div>
  `;
}

export function createGooglePinElement(color: string, label: string, maxLabelWidth = 150): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.style.cursor = 'grab';
  wrapper.innerHTML = buildPinInnerHtml(color, label, maxLabelWidth);
  return wrapper;
}

/**
 * Loads the Google Maps JS API (v=weekly, loading=async) using google.maps.importLibrary.
 * Matches menza-order-web's loader and returns null when unconfigured or on failure/auth error.
 */
export async function loadGoogleMaps(): Promise<GoogleMapsBundle | null> {
  if (typeof window === 'undefined' || !isGoogleMapsConfigured()) {
    return null;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<GoogleMapsBundle | null>((resolve) => {
    const prevAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      authFailed = true;
      if (typeof prevAuthFailure === 'function') {
        try {
          prevAuthFailure();
        } catch {}
      }
      resolve(null);
    };

    const importAllLibraries = async () => {
      try {
        const gMaps = (window as any).google?.maps;
        if (!gMaps || typeof gMaps.importLibrary !== 'function') {
          resolve(null);
          return;
        }
        const [maps, core, marker, places, geocoding, routes] = await Promise.all([
          gMaps.importLibrary('maps'),
          gMaps.importLibrary('core').catch(() => ({})),
          gMaps.importLibrary('marker').catch(() => ({})),
          gMaps.importLibrary('places').catch(() => ({})),
          gMaps.importLibrary('geocoding').catch(() => ({})),
          gMaps.importLibrary('routes').catch(() => ({})),
        ]);
        if (authFailed) {
          resolve(null);
          return;
        }
        resolve({ maps, core, marker, places, geocoding, routes });
      } catch {
        resolve(null);
      }
    };

    if ((window as any).google?.maps?.importLibrary) {
      void importAllLibraries();
      return;
    }

    const existingScript = document.querySelector(
      'script[data-menza-google-maps="true"]'
    ) as HTMLScriptElement | null;
    if (existingScript) {
      const waitTimer = window.setInterval(() => {
        if (authFailed) {
          window.clearInterval(waitTimer);
          resolve(null);
        } else if ((window as any).google?.maps?.importLibrary) {
          window.clearInterval(waitTimer);
          void importAllLibraries();
        }
      }, 100);
      window.setTimeout(() => {
        window.clearInterval(waitTimer);
        if (!(window as any).google?.maps?.importLibrary) {
          resolve(null);
        }
      }, 9000);
      return;
    }

    const callbackName = '__menzaInitGoogleMaps';
    const timeoutId = window.setTimeout(() => {
      if (!(window as any).google?.maps?.importLibrary) {
        resolve(null);
      }
    }, 9000);

    (window as any)[callbackName] = () => {
      window.clearTimeout(timeoutId);
      void importAllLibraries();
    };

    const script = document.createElement('script');
    script.dataset.menzaGoogleMaps = 'true';
    script.async = true;
    script.defer = true;
    const params = new URLSearchParams({
      key: GOOGLE_MAPS_CONFIG.apiKey,
      v: 'weekly',
      loading: 'async',
      libraries: 'maps,marker,places,geocoding,routes',
      callback: callbackName,
    });
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.onerror = () => {
      window.clearTimeout(timeoutId);
      resolve(null);
    };
    document.head.appendChild(script);
  }).then((bundle) => {
    if (!bundle) {
      loadPromise = null;
    }
    return bundle;
  });

  return loadPromise;
}

export function formatGoogleAddressComponents(
  components: any[] | undefined,
  fallbackDisplay?: string
): { label: string; city: string; state: string; pincode: string } {
  const list = Array.isArray(components) ? components : [];
  const getComp = (types: string[]) => {
    const match = list.find(
      (c) => Array.isArray(c?.types) && types.some((t) => c.types.includes(t))
    );
    return match?.longText || match?.long_name || '';
  };

  const city =
    getComp(['locality']) ||
    getComp(['postal_town']) ||
    getComp(['administrative_area_level_2']) ||
    getComp(['administrative_area_level_1']);

  const state = getComp(['administrative_area_level_1']);
  const pincode = getComp(['postal_code']);

  const area = getComp(['sublocality_level_1', 'sublocality']) || getComp(['neighborhood']);

  if (area && city && area.toLowerCase() !== city.toLowerCase()) {
    return { label: `${area}, ${city}`, city, state, pincode };
  }
  if (city) {
    return { label: city, city, state, pincode };
  }
  if (fallbackDisplay) {
    const firstPart = fallbackDisplay.split(',')[0]?.trim();
    if (firstPart) return { label: firstPart, city: firstPart, state, pincode };
  }
  return { label: 'Pinned Map Area', city: '', state, pincode };
}

export async function reverseGeocodeGoogle(
  geocodingLib: any,
  lat: number,
  lng: number
): Promise<{
  label: string;
  city: string;
  state: string;
  pincode: string;
  formattedAddress?: string;
} | null> {
  try {
    const GeocoderCtor = geocodingLib?.Geocoder || (window as any).google?.maps?.Geocoder;
    if (!GeocoderCtor) return null;
    const geocoder = new GeocoderCtor();
    const res = await geocoder.geocode({ location: { lat, lng } });
    const top = Array.isArray(res?.results) ? res.results[0] : null;
    if (!top) return null;
    const { label, city, state, pincode } = formatGoogleAddressComponents(
      top.address_components,
      top.formatted_address
    );
    return { label, city, state, pincode, formattedAddress: top.formatted_address };
  } catch {
    return null;
  }
}

/**
 * Shared Google-first reverse geocoder with automatic Nominatim fallback.
 */
export async function reverseGeocodeLocation(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<ResolvedMapAddress | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || signal?.aborted) {
    return null;
  }

  if (isGoogleMapsConfigured()) {
    try {
      const bundle = await loadGoogleMaps();
      if (signal?.aborted) return null;
      if (bundle) {
        const gResult = await reverseGeocodeGoogle(bundle.geocoding, lat, lng);
        if (signal?.aborted) return null;
        if (gResult) {
          const primary = gResult.formattedAddress || gResult.label;
          return {
            displayName: primary,
            address: primary,
            city: gResult.city || '',
            state: gResult.state || '',
            pincode: gResult.pincode || '',
          };
        }
      }
    } catch {
      // Fall through to Nominatim fallback
    }
  }

  if (signal?.aborted) return null;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: 'application/json' }, signal }
    );
    if (!res.ok || signal?.aborted) return null;
    return parseNominatimReverseResponse(await res.json());
  } catch {
    return null;
  }
}

export async function searchPlacesGoogle(
  placesLib: any,
  geocodingLib: any,
  query: string,
  options?: {
    sessionToken?: any;
    regionCodes?: string[];
    locationBias?: { lat: number; lng: number } | null;
  }
): Promise<PlaceSuggestionItem[]> {
  const q = query.trim();
  if (!q) return [];

  if (!placesNewBlocked) {
    try {
      const AutocompleteSuggestion = placesLib?.AutocompleteSuggestion;
      if (AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
        const request: Record<string, any> = {
          input: q,
          includedRegionCodes: options?.regionCodes?.length ? options.regionCodes : ['in'],
        };
        if (options?.sessionToken) {
          request.sessionToken = options.sessionToken;
        }
        const bias = options?.locationBias;
        if (
          bias &&
          Number.isFinite(bias.lat) &&
          Number.isFinite(bias.lng) &&
          (bias.lat !== 0 || bias.lng !== 0)
        ) {
          request.locationBias = {
            center: { lat: bias.lat, lng: bias.lng },
            radius: 50000,
          };
        }
        const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        const suggestions = Array.isArray(response?.suggestions) ? response.suggestions : [];
        const mapped = suggestions
          .filter((s: any) => s?.placePrediction)
          .slice(0, 6)
          .map((s: any, idx: number) => ({
            id: s.placePrediction.placeId || `gp-${idx}-${Date.now()}`,
            displayName: s.placePrediction.text?.text || s.placePrediction.mainText?.text || q,
            placePrediction: s.placePrediction,
          }));
        if (mapped.length > 0) {
          return mapped;
        }
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (
        msg.includes('403') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('not authorized') ||
        msg.includes('has not been used') ||
        msg.includes('API key')
      ) {
        placesNewBlocked = true;
      }
    }
  }

  try {
    const GeocoderCtor = geocodingLib?.Geocoder || (window as any).google?.maps?.Geocoder;
    if (!GeocoderCtor) return [];
    const geocoder = new GeocoderCtor();
    const res = await geocoder.geocode({ address: q, region: 'IN' });
    const results = Array.isArray(res?.results) ? res.results : [];
    return results.slice(0, 6).reduce((acc: PlaceSuggestionItem[], item: any, idx: number) => {
      const pos = extractLatLng(item?.geometry?.location);
      if (!pos) return acc;
      const { label, city } = formatGoogleAddressComponents(
        item.address_components,
        item.formatted_address
      );
      acc.push({
        id: item.place_id || `gc-${idx}-${Date.now()}`,
        displayName: item.formatted_address || label,
        lat: pos.lat,
        lng: pos.lng,
        label,
        city,
      });
      return acc;
    }, []);
  } catch {
    return [];
  }
}

export async function resolveGooglePlaceSuggestion(
  item: PlaceSuggestionItem
): Promise<{ lat: number; lng: number; label: string; city: string } | null> {
  if (typeof item.lat === 'number' && typeof item.lng === 'number') {
    return {
      lat: item.lat,
      lng: item.lng,
      label: item.label || item.displayName.split(',')[0]?.trim() || 'Pinned Map Area',
      city: item.city || '',
    };
  }

  if (!item.placePrediction?.toPlace) return null;

  try {
    const place = item.placePrediction.toPlace();
    await place.fetchFields({
      fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
    });
    const pos = extractLatLng(place.location);
    if (!pos) return null;
    const { label, city } = formatGoogleAddressComponents(
      place.addressComponents,
      place.formattedAddress || place.displayName || item.displayName
    );
    return { lat: pos.lat, lng: pos.lng, label, city };
  } catch {
    return null;
  }
}
