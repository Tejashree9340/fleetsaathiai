import L from 'leaflet';
import {
  AlertTriangle,
  Check,
  Clock,
  Cross,
  ExternalLink,
  Fuel,
  List,
  LocateFixed,
  Map as MapIcon,
  Mic,
  MicOff,
  Minus,
  Moon,
  Navigation,
  ParkingSquare,
  PhoneCall,
  Plus,
  Route,
  Sun,
  UtensilsCrossed,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import {
  DriverAssistantResponse,
  Language,
  NearbyPlace,
  PlaceCategory,
  RouteGraph,
  Truck,
} from '../../shared/types';
import { SPEECH_LOCALE } from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';
import { TruckProgressLoader } from './TruckAnimations';

interface DriverTripMapProps {
  truck: Truck;
  routeGraph: RouteGraph;
  driverId?: string;
  driverName: string;
  driverLang: Language;
  onRequestHospitalAlert: (
    payload: NonNullable<DriverAssistantResponse['pending_alert_payload']>
  ) => void;
}

interface SpeechRecLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: {
    results: ArrayLike<{ isFinal: boolean; [i: number]: { transcript: string } }>;
  }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const CATEGORY_META: Record<
  PlaceCategory,
  {
    label: string;
    shortLabel: string;
    color: string;
    chipActiveClass: string;
  }
> = {
  fuel: {
    label: 'Petrol Bunks',
    shortLabel: 'Petrol',
    color: '#F59E0B',
    chipActiveClass: 'bg-amber-500 text-zinc-950 border-amber-500',
  },
  hotel: {
    label: 'Hotels & Dhabas',
    shortLabel: 'Dhabas',
    color: '#0F766E',
    chipActiveClass: 'bg-teal-700 text-white border-teal-700',
  },
  hospital: {
    label: 'Hospitals',
    shortLabel: 'Hospitals',
    color: '#DC2626',
    chipActiveClass: 'bg-red-600 text-white border-red-600',
  },
  parking: {
    label: 'Truck Parking',
    shortLabel: 'Parking',
    color: '#475569',
    chipActiveClass: 'bg-zinc-700 text-white border-zinc-700',
  },
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function googleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

function createPinDivIcon(kind: 'pickup' | 'drop', label: string): L.DivIcon {
  const bg = kind === 'pickup' ? '#16A34A' : '#DC2626';
  const tag = kind === 'pickup' ? 'PICKUP' : 'DROP';
  const html = `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="background:${bg};color:#FFFFFF;font-size:10px;font-weight:800;padding:2px 7px;border-radius:6px;white-space:nowrap;border:1.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);">
        ${tag}: ${label}
      </div>
      <div style="width:14px;height:14px;margin-top:2px;border-radius:9999px;background:${bg};border:2.5px solid #FFFFFF;box-shadow:0 2px 5px rgba(0,0,0,0.35);"></div>
    </div>
  `;
  return L.divIcon({
    className: 'fleetsaathi-trip-pin',
    html,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createDriverTruckDivIcon(truck: Truck): L.DivIcon {
  const heading = truck.position.headingDeg ?? 0;
  const isMoving = truck.status === 'moving';
  const wheelClass = isMoving ? 'animate-wheel-spin' : '';
  const bodyClass = isMoving ? 'animate-truck-bounce' : '';
  const html = `
    <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;left:50%;top:-15px;transform:translateX(-50%);background:#14181C;color:#F59E0B;font-family:var(--font-mono);font-size:10px;font-weight:700;padding:1px 6px;border-radius:4px;white-space:nowrap;border:1px solid #F59E0B;">YOU · ${truck.number}</div>
      <svg width="44" height="44" viewBox="0 0 40 40" style="overflow:visible;">
        <circle cx="20" cy="20" r="16" fill="#F59E0B" fill-opacity="0.24" stroke="#F59E0B" stroke-width="1.6" class="animate-truck-pulse" style="transform-origin:20px 20px;" />
        <g transform="translate(20, 20) rotate(${heading})">
          <g class="${bodyClass}">
            <g class="${wheelClass}" transform="translate(-7, -3)">
              <circle cx="0" cy="0" r="2.2" fill="#14181C" stroke="#E2E8F0" stroke-width="0.9" />
              <line x1="-1.5" y1="0" x2="1.5" y2="0" stroke="#F59E0B" stroke-width="0.8" />
            </g>
            <g class="${wheelClass}" transform="translate(7, -3)">
              <circle cx="0" cy="0" r="2.2" fill="#14181C" stroke="#E2E8F0" stroke-width="0.9" />
              <line x1="-1.5" y1="0" x2="1.5" y2="0" stroke="#F59E0B" stroke-width="0.8" />
            </g>
            <g class="${wheelClass}" transform="translate(-7, 6)">
              <circle cx="0" cy="0" r="2.2" fill="#14181C" stroke="#E2E8F0" stroke-width="0.9" />
              <line x1="-1.5" y1="0" x2="1.5" y2="0" stroke="#F59E0B" stroke-width="0.8" />
            </g>
            <g class="${wheelClass}" transform="translate(7, 6)">
              <circle cx="0" cy="0" r="2.2" fill="#14181C" stroke="#E2E8F0" stroke-width="0.9" />
              <line x1="-1.5" y1="0" x2="1.5" y2="0" stroke="#F59E0B" stroke-width="0.8" />
            </g>
            <rect x="-6" y="-5" width="12" height="14" rx="2" fill="#F59E0B" stroke="#14181C" stroke-width="1.5" />
            <path d="M-5 -5 L-3.5 -11 L3.5 -11 L5 -5 Z" fill="#0F766E" stroke="#14181C" stroke-width="1.3" />
            <rect x="-3" y="-9.5" width="6" height="2.5" rx="0.5" fill="#F6F4EF" />
          </g>
        </g>
      </svg>
    </div>
  `;
  return L.divIcon({
    className: 'fleetsaathi-driver-self-icon',
    html,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

function createPlaceDivIcon(
  place: NearbyPlace,
  isNearest: boolean,
  isSelected: boolean,
  delayMs: number
): L.DivIcon {
  const color = CATEGORY_META[place.category].color;
  const isHospital = place.category === 'hospital';
  const fill = isHospital ? '#FFFFFF' : color;
  const stroke = isHospital ? '#DC2626' : '#FFFFFF';
  const symbol =
    place.category === 'fuel'
      ? `<path d="M12 10h6v9h-6zM18 12l2 2v5" stroke="#14181C" stroke-width="1.7" fill="none" stroke-linecap="round"/><rect x="13.2" y="11.5" width="3.5" height="3" fill="#14181C"/>`
      : place.category === 'hotel'
        ? `<path d="M11 19v-7h10v7M11 15h10M13 12v-1.5M19 12v-1.5" stroke="#FFFFFF" stroke-width="1.7" fill="none" stroke-linecap="round"/>`
        : place.category === 'hospital'
          ? `<path d="M16 11v10M11 16h10" stroke="#DC2626" stroke-width="2.6" stroke-linecap="round"/>`
          : `<text x="16" y="20" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="800" font-family="var(--font-sans)">P</text>`;

  const pulseHtml = isNearest
    ? `<circle cx="16" cy="16" r="14" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.8" class="animate-truck-pulse" style="transform-origin:16px 16px;" />`
    : '';

  const selectRing = isSelected
    ? `<circle cx="16" cy="16" r="15" fill="none" stroke="#14181C" stroke-width="2.5" />`
    : '';

  const labelBadge =
    isNearest || isSelected
      ? `<div style="position:absolute;left:50%;bottom:-14px;transform:translateX(-50%);background:#14181C;color:#F6F4EF;font-size:9px;font-weight:700;padding:1px 5px;border-radius:4px;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.3);">${place.distanceKm} km</div>`
      : '';

  const html = `
    <div class="animate-marker-drop" style="animation-delay:${delayMs}ms;position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
      ${labelBadge}
      <svg width="32" height="32" viewBox="0 0 32 32" style="overflow:visible;">
        ${pulseHtml}
        ${selectRing}
        <circle cx="16" cy="16" r="11" fill="${fill}" stroke="${stroke}" stroke-width="2" />
        ${symbol}
      </svg>
    </div>
  `;

  return L.divIcon({
    className: 'fleetsaathi-place-icon',
    html,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function createClusterDivIcon(count: number, dominantColor: string): L.DivIcon {
  const html = `
    <div style="width:36px;height:36px;border-radius:9999px;background:${dominantColor};color:#FFFFFF;border:2.5px solid #14181C;display:flex;align-items:center;justify-content:center;font-family:var(--font-mono);font-size:12px;font-weight:800;box-shadow:0 2px 8px rgba(0,0,0,0.35);">
      ${count}
    </div>
  `;
  return L.divIcon({
    className: 'fleetsaathi-cluster-icon',
    html,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function MapController({
  waypoints,
  flyTarget,
  fitNonce,
  onZoomChange,
}: {
  waypoints: [number, number][];
  flyTarget: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  fitNonce: number;
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();
  const initialized = useRef(false);

  useMapEvents({
    zoomend: () => {
      onZoomChange(map.getZoom());
    },
  });

  useEffect(() => {
    if (!initialized.current && waypoints.length > 0) {
      initialized.current = true;
      map.fitBounds(L.latLngBounds(waypoints), { padding: [40, 40] });
      onZoomChange(map.getZoom());
    }
  }, [waypoints, map]);

  useEffect(() => {
    if (fitNonce > 0 && waypoints.length > 0) {
      map.fitBounds(L.latLngBounds(waypoints), { padding: [40, 40] });
    }
  }, [fitNonce]);

  useEffect(() => {
    if (!flyTarget) return;
    map.flyTo([flyTarget.lat, flyTarget.lng], flyTarget.zoom ?? 14, {
      duration: 0.9,
    });
  }, [flyTarget]);

  return null;
}

function DriverZoomControls({
  onFitRoute,
  onFocusMe,
}: {
  onFitRoute: () => void;
  onFocusMe: () => void;
}) {
  const map = useMap();
  return (
    <div className="leaflet-top leaflet-right pointer-events-auto z-[400] m-3 flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => map.zoomIn()}
        aria-label="Zoom in map"
        className="w-11 h-11 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-zinc-900 dark:text-zinc-100 flex items-center justify-center shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800"
      >
        <Plus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => map.zoomOut()}
        aria-label="Zoom out map"
        className="w-11 h-11 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-zinc-900 dark:text-zinc-100 flex items-center justify-center shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800"
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onFocusMe}
        aria-label="Center on my truck"
        className="w-11 h-11 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800"
      >
        <LocateFixed className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onFitRoute}
        aria-label="Fit entire trip route"
        className="min-h-[44px] px-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-zinc-900 dark:text-zinc-100 text-xs font-semibold shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800"
      >
        Fit Trip
      </button>
    </div>
  );
}

export function DriverTripMap({
  truck,
  routeGraph,
  driverId,
  driverName,
  driverLang,
  onRequestHospitalAlert,
}: DriverTripMapProps) {
  const theme = useFleetStore((s) => s.theme);
  const mapNightShift = useFleetStore((s) => s.mapNightShift);
  const toggleMapNightShift = useFleetStore((s) => s.toggleMapNightShift);
  const offline = useFleetStore((s) => s.offline);
  const fetchNearbyPlaces = useFleetStore((s) => s.fetchNearbyPlaces);
  const runDriverAssistantCommand = useFleetStore(
    (s) => s.runDriverAssistantCommand
  );
  const publishDriverPlaceHighlight = useFleetStore(
    (s) => s.publishDriverPlaceHighlight
  );

  // Resolve trip route waypoints ordered Pickup -> Drop
  const tripGeometry = useMemo(() => {
    const corridor =
      routeGraph.corridors.find((c) => c.id === truck.trip?.routeCorridorId) ??
      routeGraph.corridors[0];
    const rawWaypoints = corridor?.waypoints ?? [
      [12.9716, 77.5946],
      [13.3379, 77.1173],
    ];
    const waypoints: [number, number][] =
      truck.trip?.direction === -1 ? [...rawWaypoints].reverse() : rawWaypoints;
    const pickupCoord = waypoints[0];
    const dropCoord = waypoints[waypoints.length - 1];
    return {
      corridor,
      waypoints,
      pickupName: truck.trip?.origin ?? 'Bengaluru',
      dropName: truck.trip?.destination ?? 'Tumakuru',
      cargo: truck.trip?.cargo ?? 'Auto Components',
      etaMinutes: truck.trip?.etaMinutes ?? 45,
      pickupLat: pickupCoord[0],
      pickupLng: pickupCoord[1],
      dropLat: dropCoord[0],
      dropLng: dropCoord[1],
    };
  }, [routeGraph, truck.trip]);

  // Browser Geolocation with simulated truck fallback
  const [geoState, setGeoState] = useState<{
    mode: 'gps' | 'sim';
    lat: number;
    lng: number;
    statusNote: string;
  }>({
    mode: 'sim',
    lat: truck.position.lat,
    lng: truck.position.lng,
    statusNote: 'Simulated truck position active',
  });
  const [preferGps, setPreferGps] = useState(true);

  useEffect(() => {
    if (!preferGps || typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState({
        mode: 'sim',
        lat: truck.position.lat,
        lng: truck.position.lng,
        statusNote: 'Simulated truck position active',
      });
      return;
    }

    let cancelled = false;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        setGeoState({
          mode: 'gps',
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          statusNote: 'Live GPS position active',
        });
      },
      () => {
        if (cancelled) return;
        setGeoState({
          mode: 'sim',
          lat: truck.position.lat,
          lng: truck.position.lng,
          statusNote: 'Simulated truck position active (GPS permission unavailable)',
        });
      },
      { enableHighAccuracy: false, maximumAge: 15000, timeout: 6000 }
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [preferGps]);

  const driverLat =
    geoState.mode === 'gps' ? geoState.lat : truck.position.lat;
  const driverLng =
    geoState.mode === 'gps' ? geoState.lng : truck.position.lng;

  const remainingKm = useMemo(
    () =>
      haversineKm(
        driverLat,
        driverLng,
        tripGeometry.dropLat,
        tripGeometry.dropLng
      ),
    [driverLat, driverLng, tripGeometry.dropLat, tripGeometry.dropLng]
  );

  // Nearby Places state
  const [activeCategories, setActiveCategories] = useState<
    Record<PlaceCategory, boolean>
  >({
    fuel: true,
    hotel: true,
    hospital: true,
    parking: false,
  });
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [places, setPlaces] = useState<NearbyPlace[]>([]);
  const [placesMeta, setPlacesMeta] = useState<{
    source: 'overpass' | 'offline_sample';
    cached: boolean;
    attribution: string;
  }>({
    source: 'offline_sample',
    cached: false,
    attribution: 'Map data (c) OpenStreetMap contributors',
  });
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<NearbyPlace | null>(null);

  // Map tile & zoom state
  const [tileSuccess, setTileSuccess] = useState(false);
  const [tileErrors, setTileErrors] = useState(0);
  const [forceSvgFallback, setForceSvgFallback] = useState(false);
  const [mapZoom, setMapZoom] = useState(10);
  const [fitNonce, setFitNonce] = useState(0);
  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  // Voice assistant bar state
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<'denied' | 'unsupported' | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [assistantReply, setAssistantReply] = useState<DriverAssistantResponse | null>(
    null
  );
  const [voiceBusy, setVoiceBusy] = useState(false);
  const recRef = useRef<SpeechRecLike | null>(null);
  const transcriptRef = useRef('');
  const lastFetchedCoordRef = useRef<{ lat: number; lng: number; radius: number } | null>(
    null
  );

  const isNightMap = mapNightShift || theme === 'dark';
  const useSvgFallback =
    forceSvgFallback ||
    (!tileSuccess && tileErrors >= 4) ||
    (offline && !tileSuccess);

  const loadPlaces = async (force = false) => {
    const prev = lastFetchedCoordRef.current;
    if (
      !force &&
      prev &&
      prev.radius === radiusKm &&
      haversineKm(prev.lat, prev.lng, driverLat, driverLng) < 1.2
    ) {
      return;
    }

    lastFetchedCoordRef.current = { lat: driverLat, lng: driverLng, radius: radiusKm };
    setLoadingPlaces(true);
    try {
      const res = await fetchNearbyPlaces({
        lat: driverLat,
        lng: driverLng,
        radiusKm,
        types: ['fuel', 'hotel', 'hospital', 'parking'],
      });
      setPlaces(res.places);
      setPlacesMeta({
        source: res.source,
        cached: res.cached,
        attribution: res.attribution,
      });
    } catch {
      // ignore transient error
    } finally {
      setLoadingPlaces(false);
    }
  };

  useEffect(() => {
    void loadPlaces(true);
  }, [radiusKm]);

  useEffect(() => {
    void loadPlaces(false);
  }, [driverLat, driverLng]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.abort();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Counts per category
  const categoryCounts = useMemo(() => {
    const counts: Record<PlaceCategory, number> = {
      fuel: 0,
      hotel: 0,
      hospital: 0,
      parking: 0,
    };
    for (const p of places) {
      counts[p.category] += 1;
    }
    return counts;
  }, [places]);

  // Nearest place of each category (for pulsing ring)
  const nearestByCategory = useMemo(() => {
    const nearest: Partial<Record<PlaceCategory, string>> = {};
    for (const p of places) {
      if (!nearest[p.category]) {
        nearest[p.category] = p.id;
      }
    }
    return nearest;
  }, [places]);

  // Visible filtered places sorted ascending by distance
  const visiblePlaces = useMemo(
    () =>
      places
        .filter((p) => activeCategories[p.category])
        .sort((a, b) => a.distanceKm - b.distanceKm),
    [places, activeCategories]
  );

  // "Plan my stops": next petrol bunk & next hospital ahead on the route toward drop
  const plannedStopsAhead = useMemo(() => {
    const dLat = tripGeometry.dropLat - driverLat;
    const dLng = tripGeometry.dropLng - driverLng;
    const lenSq = dLat * dLat + dLng * dLng || 1e-6;

    const pickNextAhead = (cat: PlaceCategory): NearbyPlace | null => {
      const catPlaces = places.filter((p) => p.category === cat);
      if (catPlaces.length === 0) return null;
      const ahead = catPlaces.filter((p) => {
        const proj =
          ((p.lat - driverLat) * dLat + (p.lng - driverLng) * dLng) / lenSq;
        return proj > 0 && proj <= 1.15;
      });
      const pool = ahead.length > 0 ? ahead : catPlaces;
      return [...pool].sort((a, b) => a.distanceKm - b.distanceKm)[0] ?? null;
    };

    return {
      nextFuel: pickNextAhead('fuel'),
      nextHospital: pickNextAhead('hospital'),
    };
  }, [places, driverLat, driverLng, tripGeometry.dropLat, tripGeometry.dropLng]);

  // Spatial clustering when zoomed out (< 12)
  const clusteredMapItems = useMemo(() => {
    if (mapZoom >= 12) {
      return visiblePlaces.map((p) => ({ kind: 'single' as const, place: p }));
    }
    const gridDeg = mapZoom <= 8 ? 0.14 : mapZoom <= 10 ? 0.065 : 0.03;
    const buckets = new Map<string, NearbyPlace[]>();
    for (const p of visiblePlaces) {
      const key = `${Math.round(p.lat / gridDeg)}:${Math.round(p.lng / gridDeg)}`;
      const arr = buckets.get(key) ?? [];
      arr.push(p);
      buckets.set(key, arr);
    }

    const items: Array<
      | { kind: 'single'; place: NearbyPlace }
      | {
          kind: 'cluster';
          id: string;
          lat: number;
          lng: number;
          count: number;
          color: string;
        }
    > = [];

    buckets.forEach((arr, key) => {
      if (arr.length === 1) {
        items.push({ kind: 'single', place: arr[0] });
      } else {
        const avgLat = arr.reduce((s, p) => s + p.lat, 0) / arr.length;
        const avgLng = arr.reduce((s, p) => s + p.lng, 0) / arr.length;
        const dominant = CATEGORY_META[arr[0].category].color;
        items.push({
          kind: 'cluster',
          id: `cluster-${key}`,
          lat: avgLat,
          lng: avgLng,
          count: arr.length,
          color: dominant,
        });
      }
    });

    return items;
  }, [visiblePlaces, mapZoom]);

  const speakReply = (text: string, lang: Language) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = SPEECH_LOCALE[lang] ?? 'en-IN';
      u.rate = 0.96;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore
    }
  };

  const selectPlaceAndNotify = (place: NearbyPlace, reasonOverride?: 'hospital' | 'breakdown') => {
    setSelectedPlace(place);
    setFlyTarget({ lat: place.lat, lng: place.lng, zoom: 14, nonce: Date.now() });
    if (place.category === 'hospital' || reasonOverride) {
      void publishDriverPlaceHighlight({
        truckId: truck.id,
        truckNumber: truck.number,
        driverName,
        reason: reasonOverride ?? 'hospital',
        driverLat,
        driverLng,
        place,
      });
    }
  };

  const handleDriverVoiceCommand = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setVoiceTranscript(clean);
    setVoiceBusy(true);
    try {
      const hasPendingAlert = Boolean(
        assistantReply?.requires_manager_alert_confirmation &&
          assistantReply.pending_alert_payload
      );
      const res = await runDriverAssistantCommand({
        transcript: clean,
        language: driverLang,
        lat: driverLat,
        lng: driverLng,
        radiusKm,
        truckNumber: truck.number,
        pickupName: tripGeometry.pickupName,
        pickupLat: tripGeometry.pickupLat,
        pickupLng: tripGeometry.pickupLng,
        dropName: tripGeometry.dropName,
        dropLat: tripGeometry.dropLat,
        dropLng: tripGeometry.dropLng,
        etaMinutes: tripGeometry.etaMinutes,
        hasPendingHospitalAlert: hasPendingAlert,
        driverId,
        truckId: truck.id,
      });

      if (
        res.client_effect?.type === 'trigger_hospital_incident' &&
        assistantReply?.pending_alert_payload
      ) {
        if (assistantReply.pending_alert_payload.place) {
          void publishDriverPlaceHighlight({
            truckId: truck.id,
            truckNumber: truck.number,
            driverName,
            reason: 'hospital',
            driverLat,
            driverLng,
            place: assistantReply.pending_alert_payload.place,
          });
        }
        onRequestHospitalAlert(assistantReply.pending_alert_payload);
        setAssistantReply(null);
        return;
      }

      setAssistantReply(res);
      speakReply(res.reply_text, res.spoken_language);

      if (res.place) {
        setActiveCategories((prev) => ({
          ...prev,
          [res.place!.category]: true,
        }));
        selectPlaceAndNotify(
          res.place,
          res.place.category === 'hospital' ? 'hospital' : undefined
        );
      } else if (res.client_effect?.type === 'fly_pickup') {
        setFlyTarget({
          lat: tripGeometry.pickupLat,
          lng: tripGeometry.pickupLng,
          zoom: 12,
          nonce: Date.now(),
        });
      } else if (res.client_effect?.type === 'fly_drop') {
        setFlyTarget({
          lat: tripGeometry.dropLat,
          lng: tripGeometry.dropLng,
          zoom: 12,
          nonce: Date.now(),
        });
      } else if (res.client_effect?.type === 'navigate_place') {
        const navTarget =
          selectedPlace ??
          assistantReply?.place ?? {
            lat: tripGeometry.dropLat,
            lng: tripGeometry.dropLng,
          };
        window.open(
          googleMapsDirectionsUrl(navTarget.lat, navTarget.lng),
          '_blank',
          'noopener,noreferrer'
        );
      }
    } finally {
      setVoiceBusy(false);
    }
  };

  const startDriverMapMic = () => {
    setMicError(null);
    const Ctor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecLike;
          webkitSpeechRecognition?: new () => SpeechRecLike;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecLike;
        }
      ).webkitSpeechRecognition;

    if (!Ctor) {
      setMicError('unsupported');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALE[driverLang] ?? 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;
      let captured = '';

      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i++) {
          combined += ev.results[i][0]?.transcript ?? '';
          if (ev.results[i].isFinal) captured = combined;
        }
        setVoiceTranscript(combined);
        transcriptRef.current = combined;
      };

      rec.onerror = (ev) => {
        setIsListening(false);
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setMicError('denied');
        }
      };

      rec.onend = () => {
        setIsListening(false);
        const finalText = (captured || transcriptRef.current).trim();
        if (finalText.length >= 2) {
          void handleDriverVoiceCommand(finalText);
        }
      };

      recRef.current = rec;
      setVoiceTranscript('');
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      setMicError('denied');
    }
  };

  const stopDriverMapMic = () => {
    try {
      recRef.current?.stop();
    } catch {
      setIsListening(false);
    }
  };

  const voiceQuickChips = useMemo(() => {
    if (driverLang === 'hi') {
      return [
        { label: 'पास का पेट्रोल पंप', text: 'पास का पेट्रोल पंप कहाँ है' },
        { label: 'नज़दीकी अस्पताल', text: 'नज़दीकी अस्पताल' },
        { label: 'होटल या ढाबा', text: 'पास में होटल या ढाबा' },
        { label: 'ड्रॉप कितनी दूर है?', text: 'ड्रॉप कितनी दूर है' },
        { label: 'क्या मेरा परमिट वैध है?', text: 'क्या मेरा परमिट वैध है?' },
      ];
    }
    if (driverLang === 'kn') {
      return [
        { label: 'ಹತ್ತಿರದ ಪೆಟ್ರೋಲ್ ಬಂಕ್', text: 'ಹತ್ತಿರದ ಪೆಟ್ರೋಲ್ ಬಂಕ್ ಎಲ್ಲಿದೆ' },
        { label: 'ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆ', text: 'ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆ' },
        { label: 'ಹತ್ತಿರದ ಹೋಟೆಲ್', text: 'ಹತ್ತಿರದ ಹೋಟೆಲ್' },
        { label: 'ಡ್ರಾಪ್ ಎಷ್ಟು ದೂರ?', text: 'ಡ್ರಾಪ್ ಎಷ್ಟು ದೂರ' },
        { label: 'ನನ್ನ ಪರ್ಮಿಟ್ ಮಾನ್ಯವಾಗಿದೆಯೇ?', text: 'ನನ್ನ ಪರ್ಮಿಟ್ ಮಾನ್ಯವಾಗಿದೆಯೇ?' },
      ];
    }
    return [
      { label: 'Nearest petrol bunk', text: 'Nearest petrol bunk' },
      { label: 'Nearest hospital', text: 'Nearest hospital' },
      { label: 'Nearest hotel or dhaba', text: 'Nearest hotel or dhaba' },
      { label: 'How far is the drop?', text: 'How far is the drop?' },
      { label: 'Is my permit valid?', text: 'Is my permit valid?' },
    ];
  }, [driverLang]);

  return (
    <div className="space-y-4">
      {/* 1. TOP TRIP CARD */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                {truck.number}
              </span>
              <span className="text-zinc-500 dark:text-zinc-400">
                {tripGeometry.cargo}
              </span>
              <span className="text-zinc-400">·</span>
              <span className="text-teal-700 dark:text-teal-400 font-bold tabular-nums">
                {remainingKm} km left
              </span>
              <span className="text-zinc-400">·</span>
              <span className="inline-flex items-center gap-1 text-zinc-700 dark:text-zinc-300 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                ETA {tripGeometry.etaMinutes}m
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-green-600 inline-block" />
                {tripGeometry.pickupName}
              </span>
              <Route className="w-4 h-4 text-zinc-400" aria-hidden="true" />
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
                {tripGeometry.dropName}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <LocateFixed className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>{geoState.statusNote}</span>
              <button
                type="button"
                onClick={() => setPreferGps((v) => !v)}
                className="underline font-semibold text-zinc-700 dark:text-zinc-300 hover:text-amber-600"
              >
                {preferGps && geoState.mode === 'gps'
                  ? 'Switch to truck simulator'
                  : 'Use browser GPS'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
            <a
              href={googleMapsDirectionsUrl(
                tripGeometry.pickupLat,
                tripGeometry.pickupLng
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-green-600/40 bg-green-600/10 hover:bg-green-600/20 text-green-700 dark:text-green-400 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Navigation className="w-4 h-4" aria-hidden="true" />
              <span>Navigate to pickup</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
            </a>
            <a
              href={googleMapsDirectionsUrl(
                tripGeometry.dropLat,
                tripGeometry.dropLng
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Navigation className="w-4 h-4" aria-hidden="true" />
              <span>Navigate to drop</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* 2. VOICE COMMAND BAR FOR MOVING DRIVERS (NO TYPING REQUIRED) */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={isListening ? stopDriverMapMic : startDriverMapMic}
              className={`min-h-[56px] px-5 rounded-xl font-bold text-sm flex items-center gap-2.5 shadow-sm transition-colors ${
                isListening
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
              }`}
            >
              <Mic className="w-5 h-5" aria-hidden="true" />
              <span>
                {isListening ? 'Listening... Tap to stop' : 'Speak Map Request'}
              </span>
            </button>
            <div className="text-xs text-zinc-600 dark:text-zinc-400">
              <p className="font-semibold text-zinc-800 dark:text-zinc-200">
                Hands-free stops ({SPEECH_LOCALE[driverLang]})
              </p>
              <p>Ask for petrol bunk, hospital, dhaba, or drop distance</p>
            </div>
          </div>

          {voiceBusy && (
            <TruckProgressLoader compact label="Searching route..." />
          )}
        </div>

        {micError && (
          <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 p-3 text-xs flex items-center gap-2 text-zinc-800 dark:text-zinc-200">
            <MicOff className="w-4 h-4 text-orange-600 shrink-0" />
            <span>
              {micError === 'denied'
                ? 'Microphone access blocked. Use Chrome and allow microphone, or tap a voice button below.'
                : 'Speech recognition unavailable in this browser. Tap a quick voice chip below.'}
            </span>
          </div>
        )}

        {/* Quick one-tap voice chips so driver never has to type */}
        <div className="flex flex-wrap gap-2">
          {voiceQuickChips.map((chip) => (
            <button
              key={chip.text}
              type="button"
              onClick={() => void handleDriverVoiceCommand(chip.text)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-amber-500 text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 transition-colors"
            >
              “{chip.label}”
            </button>
          ))}
        </div>

        {(voiceTranscript || assistantReply) && (
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-3.5 space-y-2.5">
            {voiceTranscript && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Heard: <span className="font-semibold text-zinc-800 dark:text-zinc-200">“{voiceTranscript}”</span>
              </p>
            )}
            {assistantReply && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {assistantReply.reply_text}
                </p>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      speakReply(
                        assistantReply.reply_text,
                        assistantReply.spoken_language
                      )
                    }
                    className="min-h-[40px] px-3 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-amber-500" />
                    Replay
                  </button>
                  {assistantReply.requires_manager_alert_confirmation &&
                    assistantReply.pending_alert_payload && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (assistantReply.pending_alert_payload?.place) {
                              void publishDriverPlaceHighlight({
                                truckId: truck.id,
                                truckNumber: truck.number,
                                driverName,
                                reason: 'hospital',
                                driverLat,
                                driverLng,
                                place: assistantReply.pending_alert_payload.place,
                              });
                            }
                            onRequestHospitalAlert(
                              assistantReply.pending_alert_payload!
                            );
                            setAssistantReply(null);
                          }}
                          className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          Yes, alert manager
                        </button>
                        <button
                          type="button"
                          onClick={() => setAssistantReply(null)}
                          className="min-h-[44px] px-3 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold"
                        >
                          No
                        </button>
                      </>
                    )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. PLAN MY STOPS STRIP (Next Fuel & Next Hospital Ahead on Route) */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            Plan my stops (ahead toward {tripGeometry.dropName})
          </h2>
          <span className="text-[11px] font-mono text-zinc-500">
            Tap a stop to focus &amp; navigate
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!plannedStopsAhead.nextFuel}
            onClick={() =>
              plannedStopsAhead.nextFuel &&
              selectPlaceAndNotify(plannedStopsAhead.nextFuel)
            }
            className="min-h-[52px] rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 px-4 py-2.5 text-left flex items-center justify-between gap-3 disabled:opacity-50"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Fuel className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 block">
                  Next Petrol Bunk Ahead
                </span>
                <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate block">
                  {plannedStopsAhead.nextFuel?.name ?? 'Searching corridor...'}
                </span>
              </div>
            </div>
            {plannedStopsAhead.nextFuel && (
              <span className="font-mono text-xs font-bold text-zinc-800 dark:text-zinc-200 shrink-0 tabular-nums">
                {plannedStopsAhead.nextFuel.distanceKm} km
              </span>
            )}
          </button>

          <div className="rounded-xl border border-red-500/40 bg-red-600/10 px-4 py-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!plannedStopsAhead.nextHospital}
              onClick={() =>
                plannedStopsAhead.nextHospital &&
                selectPlaceAndNotify(plannedStopsAhead.nextHospital, 'hospital')
              }
              className="min-h-[44px] flex-1 text-left flex items-center justify-between gap-3 disabled:opacity-50 min-w-0"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Cross className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-red-700 dark:text-red-300 block">
                    Next Hospital Ahead
                  </span>
                  <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate block">
                    {plannedStopsAhead.nextHospital?.name ?? 'Searching corridor...'}
                  </span>
                </div>
              </div>
              {plannedStopsAhead.nextHospital && (
                <span className="font-mono text-xs font-bold text-zinc-800 dark:text-zinc-200 shrink-0 tabular-nums">
                  {plannedStopsAhead.nextHospital.distanceKm} km
                </span>
              )}
            </button>
            {plannedStopsAhead.nextHospital?.phone && (
              <a
                href={`tel:${plannedStopsAhead.nextHospital.phone.replace(/\s+/g, '')}`}
                className="min-h-[38px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>{plannedStopsAhead.nextHospital.phone}</span>
              </a>
            )}
          </div>
        </div>
      </section>

      {/* 4. NEARBY PLACES LAYER CHIPS, RADIUS, VIEW SWITCH & MAP/LIST */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
        <div className="p-4 border-b border-stone-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Layer toggle chips (min 48px touch targets) */}
            <div className="flex flex-wrap items-center gap-2">
              {(['fuel', 'hotel', 'hospital', 'parking'] as PlaceCategory[]).map(
                (cat) => {
                  const active = activeCategories[cat];
                  const meta = CATEGORY_META[cat];
                  const Icon =
                    cat === 'fuel'
                      ? Fuel
                      : cat === 'hotel'
                        ? UtensilsCrossed
                        : cat === 'hospital'
                          ? Cross
                          : ParkingSquare;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setActiveCategories((s) => ({ ...s, [cat]: !s[cat] }))
                      }
                      className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors ${
                        active
                          ? meta.chipActiveClass
                          : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{meta.shortLabel}</span>
                      <span className="font-mono text-xs opacity-90 tabular-nums">
                        ({categoryCounts[cat]})
                      </span>
                    </button>
                  );
                }
              )}
            </div>

            {/* Radius selector + Map/List switch + Night toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Search radius"
                className="flex items-center rounded-xl bg-stone-100 dark:bg-zinc-800 p-1"
              >
                {[2, 5, 10].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRadiusKm(r)}
                    className={`min-h-[40px] px-3 rounded-lg text-xs font-mono font-bold transition-colors ${
                      radiusKm === r
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {r} km
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-xl bg-stone-100 dark:bg-zinc-800 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                    viewMode === 'map'
                      ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                    viewMode === 'list'
                      ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>List ({visiblePlaces.length})</span>
                </button>
              </div>

              <button
                type="button"
                onClick={toggleMapNightShift}
                aria-label="Toggle map night mode"
                className="min-h-[44px] px-3 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5"
              >
                {mapNightShift ? (
                  <Sun className="w-4 h-4 text-amber-500" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {loadingPlaces && (
                <TruckProgressLoader compact label="Finding nearby stops..." />
              )}
              {!loadingPlaces && placesMeta.source === 'offline_sample' && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 font-semibold">
                  Offline sample data
                </span>
              )}
              {!loadingPlaces && placesMeta.source === 'overpass' && (
                <span className="px-2.5 py-1 rounded-lg bg-teal-600/15 text-teal-800 dark:text-teal-300 font-semibold">
                  Live OpenStreetMap stops {placesMeta.cached ? '(cached)' : ''}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setForceSvgFallback((v) => !v)}
              className="text-xs underline text-zinc-600 dark:text-zinc-400"
            >
              {useSvgFallback ? 'Switch to Road Tiles' : 'Use Offline Corridor SVG'}
            </button>
          </div>
        </div>

        {/* MAP OR LIST VIEW */}
        {viewMode === 'list' ? (
          <div className="divide-y divide-stone-200 dark:divide-zinc-800 max-h-[500px] overflow-y-auto">
            {visiblePlaces.length === 0 ? (
              <p className="p-8 text-center text-sm text-zinc-500">
                No places match active filters within {radiusKm} km. Try expanding to 10 km.
              </p>
            ) : (
              visiblePlaces.map((p) => {
                const isNearest = nearestByCategory[p.category] === p.id;
                return (
                  <div
                    key={p.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-zinc-800/40"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block"
                          style={{ backgroundColor: CATEGORY_META[p.category].color }}
                        />
                        <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                          {p.name}
                        </span>
                        {isNearest && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                            Nearest {CATEGORY_META[p.category].shortLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                          {p.distanceKm} km
                        </span>
                        {p.highway ? ` · ${p.highway}` : ''}
                        {p.openingHoursText ? ` · ${p.openingHoursText}` : ''}
                        {p.phone ? ` · ${p.phone}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('map');
                          selectPlaceAndNotify(
                            p,
                            p.category === 'hospital' ? 'hospital' : undefined
                          );
                        }}
                        className="min-h-[44px] px-3.5 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold"
                      >
                        Show on map
                      </button>
                      <a
                        href={googleMapsDirectionsUrl(p.lat, p.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Navigate
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : useSvgFallback ? (
          <div
            className={`relative w-full h-[460px] p-4 flex flex-col justify-between ${
              isNightMap ? 'bg-[#141A20]' : 'bg-[#EFECE4]'
            }`}
          >
            <svg
              viewBox="0 0 600 320"
              className="w-full h-full"
              role="img"
              aria-label="Driver trip offline SVG corridor"
            >
              <line
                x1="70"
                y1="240"
                x2="530"
                y2="80"
                stroke="#0F766E"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <circle cx="70" cy="240" r="10" fill="#16A34A" stroke="#FFFFFF" strokeWidth="2" />
              <text x="70" y="266" textAnchor="middle" fill={isNightMap ? '#F6F4EF' : '#14181C'} fontSize="12" fontWeight="700">
                Pickup: {tripGeometry.pickupName}
              </text>
              <circle cx="530" cy="80" r="10" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2" />
              <text x="530" y="60" textAnchor="middle" fill={isNightMap ? '#F6F4EF' : '#14181C'} fontSize="12" fontWeight="700">
                Drop: {tripGeometry.dropName}
              </text>
              <circle cx="290" cy="164" r="11" fill="#F59E0B" stroke="#14181C" strokeWidth="2.5" />
              <text x="290" y="190" textAnchor="middle" fill="#F59E0B" fontSize="11" fontWeight="800">
                YOU · {truck.number}
              </text>
              {visiblePlaces.slice(0, 6).map((p, i) => {
                const px = 140 + (i % 5) * 85;
                const py = 120 + (i % 2 === 0 ? -36 : 42);
                return (
                  <g
                    key={p.id}
                    onClick={() => selectPlaceAndNotify(p)}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle
                      cx={px}
                      cy={py}
                      r="8"
                      fill={CATEGORY_META[p.category].color}
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    <text
                      x={px}
                      y={py + 18}
                      textAnchor="middle"
                      fill={isNightMap ? '#E2E8F0' : '#14181C'}
                      fontSize="9"
                      fontWeight="600"
                    >
                      {p.distanceKm}km
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <div className="relative w-full h-[460px] sm:h-[520px]">
            <MapContainer
              center={[driverLat, driverLng]}
              zoom={11}
              zoomControl={false}
              className={`w-full h-full z-0 ${
                isNightMap
                  ? 'fleetsaathi-dark-tiles'
                  : 'fleetsaathi-light-tiles'
              }`}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                eventHandlers={{
                  tileload: () => setTileSuccess(true),
                  tileerror: () => setTileErrors((c) => c + 1),
                }}
              />

              <MapController
                waypoints={tripGeometry.waypoints}
                flyTarget={flyTarget}
                fitNonce={fitNonce}
                onZoomChange={setMapZoom}
              />

              <DriverZoomControls
                onFitRoute={() => setFitNonce((n) => n + 1)}
                onFocusMe={() =>
                  setFlyTarget({
                    lat: driverLat,
                    lng: driverLng,
                    zoom: 13,
                    nonce: Date.now(),
                  })
                }
              />

              {/* Trip Corridor Polyline */}
              <Polyline
                positions={tripGeometry.waypoints}
                pathOptions={{
                  color: '#0F766E',
                  weight: 5,
                  opacity: 0.85,
                }}
              />

              {/* Green Pickup Pin */}
              <Marker
                position={[tripGeometry.pickupLat, tripGeometry.pickupLng]}
                icon={createPinDivIcon('pickup', tripGeometry.pickupName)}
              />

              {/* Red Drop Pin */}
              <Marker
                position={[tripGeometry.dropLat, tripGeometry.dropLng]}
                icon={createPinDivIcon('drop', tripGeometry.dropName)}
              />

              {/* Radius Search Circle around Driver */}
              <CircleMarker
                center={[driverLat, driverLng]}
                radius={18}
                pathOptions={{
                  color: '#F59E0B',
                  weight: 1.5,
                  fillColor: '#F59E0B',
                  fillOpacity: 0.08,
                }}
              />

              {/* Nearby Place Markers or Zoom-Out Clusters */}
              {clusteredMapItems.map((item, idx) =>
                item.kind === 'cluster' ? (
                  <Marker
                    key={item.id}
                    position={[item.lat, item.lng]}
                    icon={createClusterDivIcon(item.count, item.color)}
                    eventHandlers={{
                      click: () =>
                        setFlyTarget({
                          lat: item.lat,
                          lng: item.lng,
                          zoom: Math.min(14, mapZoom + 2),
                          nonce: Date.now(),
                        }),
                    }}
                  />
                ) : (
                  <Marker
                    key={item.place.id}
                    position={[item.place.lat, item.place.lng]}
                    icon={createPlaceDivIcon(
                      item.place,
                      nearestByCategory[item.place.category] === item.place.id,
                      selectedPlace?.id === item.place.id,
                      Math.min(idx, 12) * 35
                    )}
                    eventHandlers={{
                      click: () =>
                        selectPlaceAndNotify(
                          item.place,
                          item.place.category === 'hospital'
                            ? 'hospital'
                            : undefined
                        ),
                    }}
                  >
                    <Tooltip direction="top" offset={[0, -14]}>
                      <span className="font-semibold text-xs">
                        {item.place.name} ({item.place.distanceKm} km)
                      </span>
                    </Tooltip>
                  </Marker>
                )
              )}

              {/* Driver's Own Animated Truck Marker */}
              <Marker
                position={[driverLat, driverLng]}
                icon={createDriverTruckDivIcon(truck)}
              />
            </MapContainer>
          </div>
        )}

        {/* Attribution footer */}
        <div className="px-4 py-2.5 border-t border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <span>
            Showing {visiblePlaces.length} places within {radiusKm} km · Nearest stop pulses on map
          </span>
          <span className="font-mono text-[11px]">
            Map data (c) OpenStreetMap contributors
          </span>
        </div>
      </section>

      {/* 5. MOBILE BOTTOM SHEET / SELECTED PLACE CARD */}
      <AnimatePresence>
        {selectedPlace && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-x-0 bottom-0 z-40 sm:static sm:z-auto px-3 pb-3 sm:px-0 sm:pb-0"
          >
            <div className="max-w-2xl mx-auto rounded-2xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] p-4 sm:p-5 shadow-2xl">
              <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-zinc-700 mx-auto mb-3 sm:hidden" />

              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className="px-2 py-0.5 rounded-md font-bold text-white"
                      style={{
                        backgroundColor:
                          CATEGORY_META[selectedPlace.category].color,
                      }}
                    >
                      {CATEGORY_META[selectedPlace.category].shortLabel}
                    </span>
                    <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                      {selectedPlace.distanceKm} km from truck
                    </span>
                    {selectedPlace.openNow === true && (
                      <span className="text-green-600 dark:text-green-400 font-semibold">
                        Open now
                      </span>
                    )}
                    {selectedPlace.openNow === false && (
                      <span className="text-orange-600 dark:text-orange-400 font-semibold">
                        May be closed
                      </span>
                    )}
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50">
                    {selectedPlace.name}
                  </h3>
                  {(selectedPlace.address ||
                    selectedPlace.highway ||
                    selectedPlace.openingHoursText) && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {[
                        selectedPlace.highway,
                        selectedPlace.address,
                        selectedPlace.openingHoursText,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlace(null)}
                  aria-label="Close stop details"
                  className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <a
                  href={googleMapsDirectionsUrl(
                    selectedPlace.lat,
                    selectedPlace.lng
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Navigation className="w-4 h-4" />
                  <span>Navigate</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                </a>

                {selectedPlace.phone && (
                  <a
                    href={`tel:${selectedPlace.phone.replace(/\s+/g, '')}`}
                    className="min-h-[48px] px-4 rounded-xl border border-teal-700 bg-teal-700/10 hover:bg-teal-700/20 text-teal-800 dark:text-teal-300 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <PhoneCall className="w-4 h-4" />
                    <span>Call ({selectedPlace.phone})</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const reason =
                      selectedPlace.category === 'hospital'
                        ? 'hospital'
                        : 'breakdown';
                    void publishDriverPlaceHighlight({
                      truckId: truck.id,
                      truckNumber: truck.number,
                      driverName,
                      reason,
                      driverLat,
                      driverLng,
                      place: selectedPlace,
                    });
                    if (selectedPlace.category === 'hospital') {
                      onRequestHospitalAlert({
                        issue_type: 'driver_unavailable',
                        urgency: 'high',
                        summary_english: `${truck.number} driver highlighted hospital ${selectedPlace.name} (${selectedPlace.distanceKm} km away).`,
                        readback_text: `Truck ${truck.number}: Alert manager about stopping at ${selectedPlace.name}?`,
                        location: `${selectedPlace.name} (${selectedPlace.distanceKm} km from truck)`,
                        place: selectedPlace,
                      });
                    }
                  }}
                  className="min-h-[48px] px-4 rounded-xl border border-red-500/40 bg-red-600/10 hover:bg-red-600/20 text-red-700 dark:text-red-300 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>
                    {selectedPlace.category === 'hospital'
                      ? 'Alert Manager'
                      : 'Highlight on Manager Map'}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
