export interface ParsedCoordinates {
  latitude: number;
  longitude: number;
}

/**
 * Validates non-zero decimal geographic coordinates.
 */
export function isValidCoordinates(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Extracts Latitude & Longitude from free-form coordinate strings OR pasted Google Maps URLs
 * without calling any paid Geocoding/Places API:
 * - "12.9716, 77.5946"
 * - "https://www.google.com/maps/place/.../@12.9716,77.5946,17z"
 * - "https://maps.google.com/?q=12.9716,77.5946"
 * - "https://www.google.com/maps/search/?api=1&query=12.9716,77.5946"
 * - "geo:12.9716,77.5946"
 * - "!3d12.9716!4d77.5946"
 */
export function parseCoordinatesFromInput(rawInput: string): ParsedCoordinates | null {
  const input = (rawInput || '').trim();
  if (!input) return null;

  const patterns: RegExp[] = [
    /@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /geo:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const regex of patterns) {
    const match = input.match(regex);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (isValidCoordinates(lat, lng)) {
        return {
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        };
      }
    }
  }

  return null;
}

export function formatCoordInput(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  return value.toFixed(6);
}

export interface ResolvedMapAddress {
  displayName: string;
  address: string;
  city: string;
  state: string;
  pincode?: string;
}

export interface OsmPlaceSuggestion {
  placeId: string;
  displayName: string;
  shortLabel: string;
  latitude: number;
  longitude: number;
}

/**
 * Searches OpenStreetMap Nominatim for place suggestions (used as fallback when Google Places is unavailable).
 */
export async function searchOsmPlaces(
  query: string,
  signal?: AbortSignal
): Promise<OsmPlaceSuggestion[]> {
  const trimmed = (query || '').trim();
  if (!trimmed || signal?.aborted) return [];

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=in&q=${encodeURIComponent(
        trimmed
      )}`,
      { headers: { Accept: 'application/json' }, signal }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];

    return rows
      .map((row: any): OsmPlaceSuggestion | null => {
        const lat = Number(row?.lat);
        const lng = Number(row?.lon);
        const displayName = typeof row?.display_name === 'string' ? row.display_name.trim() : '';
        if (!displayName || !isValidCoordinates(lat, lng)) return null;
        const shortLabel =
          (typeof row?.name === 'string' && row.name.trim()) ||
          displayName.split(',')[0]?.trim() ||
          displayName;
        return {
          placeId: String(row?.place_id ?? `${lat}_${lng}`),
          displayName,
          shortLabel,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        };
      })
      .filter((item): item is OsmPlaceSuggestion => item !== null);
  } catch {
    return [];
  }
}

/**
 * Parses a Nominatim `/reverse?format=jsonv2` payload into clean street/city/state fields.
 */
export function parseNominatimReverseResponse(data: any): ResolvedMapAddress | null {
  if (!data || typeof data !== 'object') return null;

  const rawDisplay = typeof data.display_name === 'string' ? data.display_name.trim() : '';
  const addr = data.address && typeof data.address === 'object' ? data.address : {};

  const area = addr.neighbourhood || addr.suburb || addr.quarter || addr.residential || '';
  const street = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
  const conciseAddress = [street, area].filter(Boolean).join(', ').trim();

  const city = String(
    addr.city || addr.town || addr.village || addr.municipality || addr.state_district || addr.county || ''
  ).trim();
  const state = String(addr.state || '').trim();
  const pincode = String(addr.postcode || '').trim();

  const fallbackAddress = rawDisplay
    ? rawDisplay
        .split(',')
        .slice(0, 3)
        .map((part: string) => part.trim())
        .filter(Boolean)
        .join(', ')
    : '';

  const address = conciseAddress || fallbackAddress;
  const displayName = rawDisplay || [address, city, state].filter(Boolean).join(', ');
  if (!displayName && !address) return null;

  return {
    displayName,
    address,
    city,
    state,
    ...(pincode ? { pincode } : {}),
  };
}
