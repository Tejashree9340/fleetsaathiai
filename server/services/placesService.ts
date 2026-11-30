import { NearbyPlace, PlaceCategory, PlacesResponse } from '../../shared/types.js';
import { OFFLINE_CORRIDOR_PLACES } from '../data/corridorPlaces.js';

export const OSM_ATTRIBUTION = 'Map data (c) OpenStreetMap contributors';

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const aLat = (lat1 * Math.PI) / 180;
  const bLat = (lat2 * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat) * Math.cos(bLat) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  return Math.round(km * 10) / 10;
}

export function roundCoordForCache(value: number): number {
  return Math.round(value * 100) / 100;
}

interface OverpassElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassJson {
  elements?: OverpassElement[];
}

function buildOverpassQuery(
  lat: number,
  lng: number,
  radiusMeters: number,
  types: PlaceCategory[]
): string {
  const clauses: string[] = [];
  const around = `(around:${radiusMeters},${lat},${lng})`;

  if (types.includes('fuel')) {
    clauses.push(`node["amenity"="fuel"]${around};`);
    clauses.push(`way["amenity"="fuel"]${around};`);
  }
  if (types.includes('hotel')) {
    clauses.push(`node["tourism"~"^(hotel|guest_house)$"]${around};`);
    clauses.push(`way["tourism"~"^(hotel|guest_house)$"]${around};`);
    // Highway-side restaurants / dhabas (named roadside stops)
    clauses.push(`node["amenity"~"^(restaurant|fast_food)$"]["name"]${around};`);
  }
  if (types.includes('hospital')) {
    clauses.push(`node["amenity"~"^(hospital|clinic)$"]${around};`);
    clauses.push(`way["amenity"~"^(hospital|clinic)$"]${around};`);
  }
  if (types.includes('parking')) {
    clauses.push(`node["amenity"="parking"]["hgv"!="no"]${around};`);
    clauses.push(`way["amenity"="parking"]["hgv"!="no"]${around};`);
  }

  return `[out:json][timeout:6];(\n${clauses.join('\n')}\n);out center 80;`;
}

function inferCategory(tags: Record<string, string>): PlaceCategory | null {
  const amenity = tags.amenity ?? '';
  const tourism = tags.tourism ?? '';
  if (amenity === 'fuel') return 'fuel';
  if (amenity === 'hospital' || amenity === 'clinic') return 'hospital';
  if (amenity === 'parking' && tags.hgv !== 'no') return 'parking';
  if (
    tourism === 'hotel' ||
    tourism === 'guest_house' ||
    amenity === 'restaurant' ||
    amenity === 'fast_food'
  ) {
    return 'hotel';
  }
  return null;
}

function inferOpenNow(openingHours?: string): boolean | null {
  if (!openingHours) return null;
  const norm = openingHours.trim().toLowerCase();
  if (norm === '24/7' || norm.includes('00:00-24:00')) return true;
  if (norm.includes('off') || norm.includes('closed')) return false;
  return null;
}

export function getOfflineFallbackPlaces(params: {
  lat: number;
  lng: number;
  radiusKm: number;
  types: PlaceCategory[];
}): NearbyPlace[] {
  const { lat, lng, radiusKm, types } = params;
  const withDist = OFFLINE_CORRIDOR_PLACES.filter((p) =>
    types.includes(p.category)
  ).map((p) => ({
    ...p,
    distanceKm: haversineKm(lat, lng, p.lat, p.lng),
  }));

  withDist.sort((a, b) => a.distanceKm - b.distanceKm);

  const withinRadius = withDist.filter((p) => p.distanceKm <= radiusKm);
  if (withinRadius.length >= 3) {
    return withinRadius;
  }

  // Ensure a driver on a rural highway stretch never gets an empty map in fallback mode:
  // widen up to max(radiusKm * 3, 25km) or return top 3 nearest per requested type
  const expanded = withDist.filter(
    (p) => p.distanceKm <= Math.max(radiusKm * 3, 25)
  );
  if (expanded.length > 0) {
    return expanded;
  }

  const perType: NearbyPlace[] = [];
  for (const cat of types) {
    perType.push(...withDist.filter((p) => p.category === cat).slice(0, 3));
  }
  return perType.sort((a, b) => a.distanceKm - b.distanceKm);
}

interface CacheEntry {
  places: NearbyPlace[];
  source: 'overpass' | 'offline_sample';
  expiresAt: number;
}

export class PlacesService {
  private cache = new Map<string, CacheEntry>();
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly fetchFn: typeof fetch;
  private readonly overpassUrl: string;

  constructor(options?: {
    cacheTtlMs?: number;
    timeoutMs?: number;
    now?: () => number;
    fetchFn?: typeof fetch;
    overpassUrl?: string;
  }) {
    this.cacheTtlMs = options?.cacheTtlMs ?? 10 * 60_000;
    this.timeoutMs = options?.timeoutMs ?? 6000;
    this.now = options?.now ?? (() => Date.now());
    this.fetchFn = options?.fetchFn ?? fetch;
    this.overpassUrl =
      options?.overpassUrl ?? 'https://overpass-api.de/api/interpreter';
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public async getNearbyPlaces(params: {
    lat: number;
    lng: number;
    radiusKm: number;
    types: PlaceCategory[];
  }): Promise<PlacesResponse> {
    const roundedLat = roundCoordForCache(params.lat);
    const roundedLng = roundCoordForCache(params.lng);
    const sortedTypes = [...new Set(params.types)].sort();
    const cacheKey = `${roundedLat}:${roundedLng}:${params.radiusKm}:${sortedTypes.join(',')}`;

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > this.now()) {
      // Re-compute exact distance from caller's current position and re-sort ascending
      const places = cached.places
        .map((p) => ({
          ...p,
          distanceKm: haversineKm(params.lat, params.lng, p.lat, p.lng),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);
      return {
        places,
        source: cached.source,
        cached: true,
        radiusKm: params.radiusKm,
        attribution: OSM_ATTRIBUTION,
      };
    }

    let places: NearbyPlace[] = [];
    let source: 'overpass' | 'offline_sample' = 'overpass';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const query = buildOverpassQuery(
          roundedLat,
          roundedLng,
          Math.round(params.radiusKm * 1000),
          sortedTypes
        );
        const resp = await this.fetchFn(this.overpassUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'User-Agent': 'FleetSaathiAI/1.0 (OpenStreetMap Overpass Proxy)',
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
        });

        if (!resp.ok) {
          throw new Error(`Overpass HTTP ${resp.status}`);
        }
        const json = (await resp.json()) as OverpassJson;
        const elements = Array.isArray(json.elements) ? json.elements : [];

        const seen = new Set<string>();
        for (const el of elements) {
          const elLat = el.lat ?? el.center?.lat;
          const elLng = el.lon ?? el.center?.lon;
          const tags = el.tags ?? {};
          const category = inferCategory(tags);
          if (
            typeof elLat !== 'number' ||
            typeof elLng !== 'number' ||
            !category ||
            !sortedTypes.includes(category)
          ) {
            continue;
          }

          // Highway-side filter for restaurants/fast_food if they have no highway/fuel/brand hint?
          // Keep named dining places within requested radius, deduplicating nearby duplicates
          const name =
            tags.name ||
            tags.brand ||
            (category === 'fuel'
              ? 'Highway Fuel Station'
              : category === 'hospital'
                ? 'Nearby Hospital / Clinic'
                : category === 'parking'
                  ? 'Truck Parking / Rest Area'
                  : 'Highway Hotel / Dhaba');

          const dedupKey = `${category}:${name.toLowerCase()}:${Math.round(elLat * 1000)}:${Math.round(elLng * 1000)}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const phone =
            tags.phone || tags['contact:phone'] || tags['contact:mobile'] || undefined;
          const openingHours = tags.opening_hours;
          const address =
            [tags['addr:street'], tags['addr:city']].filter(Boolean).join(', ') ||
            tags['addr:full'] ||
            undefined;

          places.push({
            id: `osm-${el.type ?? 'node'}-${el.id ?? seen.size}`,
            name,
            category,
            lat: elLat,
            lng: elLng,
            distanceKm: haversineKm(params.lat, params.lng, elLat, elLng),
            address,
            phone,
            openNow: inferOpenNow(openingHours),
            openingHoursText: openingHours,
          });
        }

        if (places.length === 0) {
          throw new Error('Overpass returned empty set; falling back to sample corridor data');
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      source = 'offline_sample';
      places = getOfflineFallbackPlaces({
        lat: params.lat,
        lng: params.lng,
        radiusKm: params.radiusKm,
        types: sortedTypes,
      });
    }

    places.sort((a, b) => a.distanceKm - b.distanceKm);

    this.cache.set(cacheKey, {
      places,
      source,
      expiresAt: this.now() + this.cacheTtlMs,
    });

    return {
      places,
      source,
      cached: false,
      radiusKm: params.radiusKm,
      attribution: OSM_ATTRIBUTION,
    };
  }
}

export const defaultPlacesService = new PlacesService();
