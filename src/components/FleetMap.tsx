import L from 'leaflet';
import { Maximize2, Minus, Moon, Plus, Sun } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet';
import {
  DriverSelectedPlaceHighlight,
  RouteGraph,
  Truck,
  TruckStatus,
} from '../../shared/types';
import { useFleetStore } from '../store/useFleetStore';

function projectClientLatLngToSvg(lat: number, lng: number): { x: number; y: number } {
  const padX = 110;
  const padY = 48;
  const usableW = 1000 - padX * 2;
  const usableH = 640 - padY * 2;
  const nx = (lng - 75.8) / (81.1 - 75.8);
  const ny = (17.9 - lat) / (17.9 - 10.6);
  return {
    x: Math.round((padX + nx * usableW) * 10) / 10,
    y: Math.round((padY + ny * usableH) * 10) / 10,
  };
}

function createDriverHighlightIcon(hl: DriverSelectedPlaceHighlight): L.DivIcon {
  const isHospital = hl.reason === 'hospital' || hl.place.category === 'hospital';
  const color = isHospital ? '#DC2626' : '#F59E0B';
  const symbol = isHospital
    ? `<path d="M13 8v10M8 13h10" stroke="#DC2626" stroke-width="2.5" stroke-linecap="round"/>`
    : `<circle cx="13" cy="13" r="4" fill="#FFFFFF"/>`;
  const html = `
    <div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;left:50%;top:-15px;transform:translateX(-50%);background:${color};color:#FFFFFF;font-size:9px;font-weight:700;padding:1px 5px;border-radius:4px;white-space:nowrap;border:1px solid #14181C;">
        ${hl.truckNumber} · ${hl.place.name.slice(0, 18)}
      </div>
      <svg width="26" height="26" viewBox="0 0 26 26">
        <circle cx="13" cy="13" r="10" fill="${isHospital ? '#FFFFFF' : color}" stroke="${color}" stroke-width="2.2"/>
        ${symbol}
      </svg>
    </div>
  `;
  return L.divIcon({
    className: 'fleetsaathi-driver-highlight-icon',
    html,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

const STATUS_META: Record<
  TruckStatus,
  { label: string; color: string }
> = {
  moving: { label: 'Moving', color: '#0F766E' },
  idle: { label: 'Idle', color: '#64748B' },
  delayed: { label: 'Delayed', color: '#EA580C' },
  breakdown: { label: 'Breakdown', color: '#DC2626' },
  replacement_en_route: { label: 'Replacement', color: '#F59E0B' },
};

function createTruckDivIcon(
  truck: Truck,
  selected: boolean
): L.DivIcon {
  const color = STATUS_META[truck.status].color;
  const isBreakdown = truck.status === 'breakdown';
  const isMoving = truck.status === 'moving';
  const showLabel =
    selected || isBreakdown || truck.status === 'replacement_en_route';
  const heading = truck.position.headingDeg ?? 0;

  const pulseRing = isBreakdown
    ? `<circle cx="20" cy="20" r="15" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="2" class="animate-truck-pulse" style="transform-origin: 20px 20px;" />`
    : '';

  const selectRing = selected
    ? `<circle cx="20" cy="20" r="16" fill="none" stroke="#F59E0B" stroke-width="2.5" />`
    : '';

  const labelHtml = showLabel
    ? `<div style="position:absolute;left:50%;top:-14px;transform:translateX(-50%);background:${
        isBreakdown ? '#DC2626' : '#14181C'
      };color:#FFFFFF;font-family:var(--font-mono);font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;white-space:nowrap;border:1px solid rgba(255,255,255,0.2);">${truck.number}</div>`
    : '';

  const wheelClass = isMoving ? 'animate-wheel-spin' : '';
  const bodyClass = isMoving ? 'animate-truck-bounce' : '';

  // SVG truck points North (up) at 0 deg, rotated clockwise by headingDeg
  const html = `
    <div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">
      ${labelHtml}
      <svg width="40" height="40" viewBox="0 0 40 40" style="overflow:visible;">
        ${pulseRing}
        ${selectRing}
        <g transform="translate(20, 20) rotate(${heading})">
          <g class="${bodyClass}">
            <!-- Wheels (spinning spokes when moving) -->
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
            <!-- Cargo body & cab -->
            <rect x="-6" y="-5" width="12" height="14" rx="2" fill="${color}" stroke="#FFFFFF" stroke-width="1.5" />
            <path d="M-5 -5 L-3.5 -11 L3.5 -11 L5 -5 Z" fill="${color}" stroke="#FFFFFF" stroke-width="1.3" />
            <rect x="-3" y="-9.5" width="6" height="2.5" rx="0.5" fill="#F6F4EF" fill-opacity="0.85" />
          </g>
        </g>
      </svg>
    </div>
  `;

  return L.divIcon({
    className: 'fleetsaathi-truck-icon',
    html,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
}

function createReliefDriverIcon(driverName: string, bearingDeg = 90): L.DivIcon {
  const first = driverName.split(' ')[0];
  const html = `
    <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;left:50%;top:-18px;transform:translateX(-50%);background:#F59E0B;color:#14181C;font-size:10px;font-weight:700;padding:1px 6px;border-radius:4px;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.35);">Relief: ${first}</div>
      <svg width="32" height="32" viewBox="0 0 32 32" style="overflow:visible;">
        <circle cx="16" cy="16" r="12" fill="#F59E0B" fill-opacity="0.24" class="animate-truck-pulse" style="transform-origin:16px 16px;" />
        <g transform="translate(16, 16) rotate(${bearingDeg})">
          <g class="animate-truck-bounce">
            <rect x="-5" y="-4" width="10" height="12" rx="2" fill="#F59E0B" stroke="#14181C" stroke-width="1.4" />
            <path d="M-4 -4 L-2.8 -9.5 L2.8 -9.5 L4 -4 Z" fill="#0F766E" stroke="#14181C" stroke-width="1.2" />
            <rect x="-2.2" y="-8" width="4.4" height="2" rx="0.4" fill="#F6F4EF" />
          </g>
        </g>
      </svg>
    </div>
  `;
  return L.divIcon({
    className: 'fleetsaathi-relief-icon',
    html,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function MapViewportController({
  routeGraph,
  trucks,
  flyToTruckTrigger,
  flyToCityTrigger,
  fitNonce,
}: {
  routeGraph: RouteGraph;
  trucks: Truck[];
  flyToTruckTrigger: { truckId: string; nonce: number } | null;
  flyToCityTrigger: { lat: number; lng: number; city: string; nonce: number } | null;
  fitNonce: number;
}) {
  const map = useMap();
  const initialFitDone = useRef(false);

  const fitAll = () => {
    const pts: [number, number][] = routeGraph.cities.map((c) => [c.lat, c.lng]);
    if (pts.length > 0) {
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36] });
    }
  };

  useEffect(() => {
    if (!initialFitDone.current) {
      initialFitDone.current = true;
      fitAll();
    }
  }, [routeGraph]);

  useEffect(() => {
    if (fitNonce > 0) {
      fitAll();
    }
  }, [fitNonce]);

  useEffect(() => {
    if (!flyToTruckTrigger) return;
    const truck = trucks.find((t) => t.id === flyToTruckTrigger.truckId);
    if (!truck) return;
    map.flyTo([truck.position.lat, truck.position.lng], 9, {
      duration: 1.0,
    });
  }, [flyToTruckTrigger]);

  useEffect(() => {
    if (!flyToCityTrigger) return;
    map.flyTo([flyToCityTrigger.lat, flyToCityTrigger.lng], 10, {
      duration: 1.0,
    });
  }, [flyToCityTrigger]);

  return null;
}

function CustomZoomControls({
  onFitAll,
}: {
  onFitAll: () => void;
}) {
  const map = useMap();
  return (
    <div className="leaflet-top leaflet-right pointer-events-auto z-[400] m-3 flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => map.zoomIn()}
        aria-label="Zoom in map"
        className="w-10 h-10 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-zinc-900 dark:text-zinc-100 flex items-center justify-center shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800"
      >
        <Plus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => map.zoomOut()}
        aria-label="Zoom out map"
        className="w-10 h-10 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-zinc-900 dark:text-zinc-100 flex items-center justify-center shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800"
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onFitAll}
        title="Fit all trucks"
        aria-label="Fit all trucks"
        className="h-10 px-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 text-xs font-semibold shadow-sm hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
      >
        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Fit all trucks</span>
      </button>
    </div>
  );
}

function FallbackSvgCorridorMap({
  routeGraph,
  visibleTrucks,
  replacementTrucks,
  driverPlaceHighlights,
  selectedTruckId,
  setSelectedTruckId,
  isNightMap,
}: {
  routeGraph: RouteGraph;
  visibleTrucks: Truck[];
  replacementTrucks: Truck[];
  driverPlaceHighlights: DriverSelectedPlaceHighlight[];
  selectedTruckId: string | null;
  setSelectedTruckId: (id: string) => void;
  isNightMap: boolean;
}) {
  return (
    <div
      className={`relative w-full h-[480px] sm:h-[520px] transition-colors ${
        isNightMap ? 'bg-[#0E1317]' : 'bg-[#EFECE4]'
      }`}
    >
      <svg
        viewBox={`0 0 ${routeGraph.viewBox.width} ${routeGraph.viewBox.height}`}
        className="w-full h-full block select-none"
        role="img"
        aria-label="Offline South India corridor fallback map"
      >
        <rect
          width={routeGraph.viewBox.width}
          height={routeGraph.viewBox.height}
          fill={isNightMap ? '#141A20' : '#F8F6F0'}
        />

        {routeGraph.corridors.map((edge) => {
          const pathD = edge.points
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`)
            .join(' ');
          return (
            <path
              key={edge.id}
              d={pathD}
              fill="none"
              stroke={isNightMap ? '#334155' : '#C5BFB0'}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {replacementTrucks.map((t) => {
          const rr = t.replacementRoute!;
          const cx = rr.from.x + (rr.to.x - rr.from.x) * Math.min(1, rr.progress);
          const cy = rr.from.y + (rr.to.y - rr.from.y) * Math.min(1, rr.progress);
          const angle =
            (Math.atan2(rr.to.y - rr.from.y, rr.to.x - rr.from.x) * 180) / Math.PI +
            90;
          return (
            <g key={`fb-rep-${t.id}`}>
              <line
                x1={rr.from.x}
                y1={rr.from.y}
                x2={rr.to.x}
                y2={rr.to.y}
                stroke="#F59E0B"
                strokeWidth="3"
                strokeDasharray="8 6"
              />
              <g
                transform={`translate(${cx}, ${cy}) rotate(${angle})`}
                className="animate-truck-bounce"
              >
                <rect x="-5" y="-4" width="10" height="12" rx="2" fill="#F59E0B" stroke="#14181C" strokeWidth="1.4" />
                <path d="M-4 -4 L-2.8 -9 L2.8 -9 L4 -4 Z" fill="#0F766E" stroke="#14181C" strokeWidth="1.2" />
              </g>
            </g>
          );
        })}

        {routeGraph.cities.map((city) => (
          <g key={city.id}>
            <circle
              cx={city.x}
              cy={city.y}
              r={city.isHub ? 6 : 4.5}
              fill={isNightMap ? '#E2E8F0' : '#1C2228'}
            />
            <text
              x={city.x}
              y={city.y + (city.id === 'HYD' ? -12 : 17)}
              fill={isNightMap ? '#E2E8F0' : '#1C2228'}
              fontSize="11.5"
              fontWeight="600"
              textAnchor="middle"
            >
              {city.name}
            </text>
          </g>
        ))}

        {driverPlaceHighlights.map((hl) => {
          const fromPt = projectClientLatLngToSvg(hl.driverLat, hl.driverLng);
          const toPt = projectClientLatLngToSvg(hl.place.lat, hl.place.lng);
          const color = hl.reason === 'hospital' ? '#DC2626' : '#F59E0B';
          return (
            <g key={`svg-hl-${hl.id}`}>
              <line
                x1={fromPt.x}
                y1={fromPt.y}
                x2={toPt.x}
                y2={toPt.y}
                stroke={color}
                strokeWidth="2.5"
                strokeDasharray="5 4"
              />
              <circle
                cx={toPt.x}
                cy={toPt.y}
                r="6"
                fill="#FFFFFF"
                stroke={color}
                strokeWidth="2.5"
              />
            </g>
          );
        })}

        {visibleTrucks.map((truck) => {
          const color = STATUS_META[truck.status].color;
          const selected = selectedTruckId === truck.id;
          return (
            <g
              key={truck.id}
              onClick={() => setSelectedTruckId(truck.id)}
              style={{
                transform: `translate(${truck.position.x}px, ${truck.position.y}px)`,
                transition: 'transform 0.9s linear',
                cursor: 'pointer',
              }}
            >
              <circle r="15" fill="transparent" />
              {truck.status === 'breakdown' && (
                <circle
                  r="14"
                  fill="#DC2626"
                  fillOpacity="0.28"
                  stroke="#DC2626"
                  strokeWidth="2"
                  className="animate-truck-pulse"
                />
              )}
              {selected && (
                <circle r="14" fill="none" stroke="#F59E0B" strokeWidth="2" />
              )}
              <circle r="6" fill={color} stroke="#FFFFFF" strokeWidth="1.5" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function FleetMap() {
  const routeGraph = useFleetStore((s) => s.routeGraph);
  const trucks = useFleetStore((s) => s.trucks);
  const statusFilter = useFleetStore((s) => s.statusFilter);
  const setStatusFilter = useFleetStore((s) => s.setStatusFilter);
  const selectedTruckId = useFleetStore((s) => s.selectedTruckId);
  const setSelectedTruckId = useFleetStore((s) => s.setSelectedTruckId);
  const flyToTruckTrigger = useFleetStore((s) => s.flyToTruckTrigger);
  const flyToCityTrigger = useFleetStore((s) => s.flyToCityTrigger);
  const fitAllTrigger = useFleetStore((s) => s.fitAllTrigger);
  const mapNightShift = useFleetStore((s) => s.mapNightShift);
  const toggleMapNightShift = useFleetStore((s) => s.toggleMapNightShift);
  const theme = useFleetStore((s) => s.theme);
  const offline = useFleetStore((s) => s.offline);
  const driverPlaceHighlights = useFleetStore((s) => s.driverPlaceHighlights);

  const [fitNonce, setFitNonce] = useState(0);
  const [tileSuccess, setTileSuccess] = useState(false);
  const [tileErrors, setTileErrors] = useState(0);
  const [forceSvgFallback, setForceSvgFallback] = useState(false);

  const isNightMap = mapNightShift || theme === 'dark';
  const useSvgFallback =
    forceSvgFallback || (!tileSuccess && tileErrors >= 4) || (offline && !tileSuccess);

  const counts = useMemo(() => {
    const c: Record<'all' | TruckStatus, number> = {
      all: trucks.length,
      moving: 0,
      idle: 0,
      delayed: 0,
      breakdown: 0,
      replacement_en_route: 0,
    };
    for (const t of trucks) {
      c[t.status] += 1;
    }
    return c;
  }, [trucks]);

  const visibleTrucks = useMemo(() => {
    if (statusFilter === 'all') return trucks;
    return trucks.filter((t) => t.status === statusFilter);
  }, [trucks, statusFilter]);

  const replacementTrucks = useMemo(
    () =>
      trucks.filter(
        (t) => t.status === 'replacement_en_route' && t.replacementRoute
      ),
    [trucks]
  );

  if (!routeGraph) {
    return (
      <div className="h-[520px] rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] animate-pulse" />
    );
  }

  const filterButtons: Array<{ key: 'all' | TruckStatus; label: string }> = [
    { key: 'all', label: `All (${counts.all})` },
    { key: 'moving', label: `Moving (${counts.moving})` },
    { key: 'delayed', label: `Delayed (${counts.delayed})` },
    { key: 'breakdown', label: `Breakdown (${counts.breakdown})` },
    {
      key: 'replacement_en_route',
      label: `Replacement (${counts.replacement_en_route})`,
    },
    { key: 'idle', label: `Idle (${counts.idle})` },
  ];

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
      {/* Map Controls Toolbar */}
      <div className="px-4 py-3 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter trucks by status"
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterButtons.map((btn) => {
            const active = statusFilter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setStatusFilter(btn.key)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                    : 'bg-stone-100 text-zinc-700 hover:bg-stone-200 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:bg-zinc-700'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setForceSvgFallback((v) => !v)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            {useSvgFallback ? 'Use Road Tiles' : 'Corridor SVG'}
          </button>

          <button
            type="button"
            onClick={toggleMapNightShift}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {mapNightShift ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                <span>Day Map</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Night Shift</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Leaflet Real OpenStreetMap OR Offline SVG Fallback */}
      {useSvgFallback ? (
        <FallbackSvgCorridorMap
          routeGraph={routeGraph}
          visibleTrucks={visibleTrucks}
          replacementTrucks={replacementTrucks}
          driverPlaceHighlights={driverPlaceHighlights}
          selectedTruckId={selectedTruckId}
          setSelectedTruckId={(id) => setSelectedTruckId(id)}
          isNightMap={isNightMap}
        />
      ) : (
        <div className="relative w-full h-[480px] sm:h-[520px]">
          <MapContainer
            center={[13.2, 78.1]}
            zoom={7}
            zoomControl={false}
            className={`w-full h-full z-0 ${
              isNightMap
                ? 'fleetsaathi-dark-tiles'
                : 'fleetsaathi-light-tiles'
            }`}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              eventHandlers={{
                tileload: () => setTileSuccess(true),
                tileerror: () => setTileErrors((c) => c + 1),
              }}
            />

            <MapViewportController
              routeGraph={routeGraph}
              trucks={trucks}
              flyToTruckTrigger={flyToTruckTrigger}
              flyToCityTrigger={flyToCityTrigger}
              fitNonce={fitNonce + fitAllTrigger}
            />

            <CustomZoomControls
              onFitAll={() => setFitNonce((n) => n + 1)}
            />

            {/* Hand-defined NH44 / NH48 / NH275 / NH544 corridor polylines */}
            {routeGraph.corridors.map((edge) => (
              <Polyline
                key={edge.id}
                positions={edge.waypoints}
                pathOptions={{
                  color: isNightMap ? '#38BDF8' : '#0F766E',
                  weight: 3,
                  opacity: isNightMap ? 0.35 : 0.45,
                }}
              />
            ))}

            {/* Replacement En Route dashed amber lines & animated relief truck */}
            {replacementTrucks.map((t) => {
              const rr = t.replacementRoute!;
              const prog = Math.min(1, rr.progress);
              const curLat = rr.from.lat + (rr.to.lat - rr.from.lat) * prog;
              const curLng = rr.from.lng + (rr.to.lng - rr.from.lng) * prog;
              const dLat = rr.to.lat - rr.from.lat;
              const dLng = rr.to.lng - rr.from.lng;
              const bearing =
                ((Math.atan2(dLng * Math.cos((curLat * Math.PI) / 180), dLat) * 180) /
                  Math.PI +
                  360) %
                360;
              return (
                <div key={`leaflet-rep-${t.id}`}>
                  <Polyline
                    positions={[
                      [rr.from.lat, rr.from.lng],
                      [rr.to.lat, rr.to.lng],
                    ]}
                    pathOptions={{
                      color: '#F59E0B',
                      weight: 3.5,
                      dashArray: '8 6',
                      opacity: 0.95,
                    }}
                  />
                  <Marker
                    position={[curLat, curLng]}
                    icon={createReliefDriverIcon(rr.driverName, bearing)}
                  />
                </div>
              );
            })}

            {/* South India City Nodes */}
            {routeGraph.cities.map((city) => (
              <CircleMarker
                key={city.id}
                center={[city.lat, city.lng]}
                radius={city.isHub ? 6 : 4.5}
                pathOptions={{
                  color: isNightMap ? '#F59E0B' : '#14181C',
                  fillColor: isNightMap ? '#14181C' : '#F6F4EF',
                  fillOpacity: 1,
                  weight: 2,
                }}
              >
                <Tooltip
                  permanent
                  direction={city.id === 'HYD' ? 'top' : 'bottom'}
                  offset={[0, city.id === 'HYD' ? -6 : 6]}
                  className="!bg-transparent !border-0 !shadow-none !text-[11px] !font-bold !text-zinc-900 dark:!text-zinc-100 !px-0"
                >
                  <span className="px-1.5 py-0.5 rounded bg-white/85 dark:bg-[#14181C]/85 text-zinc-900 dark:text-zinc-100">
                    {city.name}
                  </span>
                </Tooltip>
              </CircleMarker>
            ))}

            {/* Faint Breadcrumb Trails for Moving/Delayed Trucks */}
            {visibleTrucks.map((truck) => {
              if (truck.position.trail.length < 2) return null;
              const trailCoords: [number, number][] = truck.position.trail.map(
                (p) => [p.lat, p.lng]
              );
              return (
                <Polyline
                  key={`trail-${truck.id}`}
                  positions={trailCoords}
                  pathOptions={{
                    color: STATUS_META[truck.status].color,
                    weight: 2.5,
                    opacity: 0.4,
                  }}
                />
              );
            })}

            {/* Driver-Selected Hospital / Breakdown Stop Highlights */}
            {driverPlaceHighlights.map((hl) => {
              const liveTruck = trucks.find((t) => t.id === hl.truckId);
              const originLat = liveTruck?.position.lat ?? hl.driverLat;
              const originLng = liveTruck?.position.lng ?? hl.driverLng;
              const lineColor = hl.reason === 'hospital' ? '#DC2626' : '#F59E0B';
              return (
                <div key={`hl-wrap-${hl.id}`}>
                  <Polyline
                    positions={[
                      [originLat, originLng],
                      [hl.place.lat, hl.place.lng],
                    ]}
                    pathOptions={{
                      color: lineColor,
                      weight: 2.5,
                      dashArray: '6 5',
                      opacity: 0.9,
                    }}
                  />
                  <Marker
                    position={[hl.place.lat, hl.place.lng]}
                    icon={createDriverHighlightIcon(hl)}
                  >
                    <Tooltip direction="top">
                      <span className="text-xs font-semibold">
                        {hl.truckNumber} ({hl.driverName}) → {hl.place.name} ({hl.place.distanceKm} km)
                      </span>
                    </Tooltip>
                  </Marker>
                </div>
              );
            })}

            {/* All 24 Animated Fleet Truck Markers */}
            {visibleTrucks.map((truck) => (
              <Marker
                key={truck.id}
                position={[truck.position.lat, truck.position.lng]}
                icon={createTruckDivIcon(truck, selectedTruckId === truck.id)}
                eventHandlers={{
                  click: () => setSelectedTruckId(truck.id),
                }}
              />
            ))}
          </MapContainer>
        </div>
      )}

      {/* Map Status Legend */}
      <div className="px-4 py-2.5 border-t border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        <div className="flex flex-wrap items-center gap-4">
          {(Object.keys(STATUS_META) as TruckStatus[]).map((status) => (
            <div key={status} className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                style={{ backgroundColor: STATUS_META[status].color }}
                aria-hidden="true"
              />
              <span>{STATUS_META[status].label}</span>
            </div>
          ))}
        </div>
        <span className="font-mono text-[11px] tabular-nums">
          Map data (c) OpenStreetMap contributors · Click any truck for driver, cargo &amp; history
        </span>
      </div>
    </div>
  );
}
