import {
  AlertOctagon,
  CheckCircle2,
  Cross,
  ExternalLink,
  MapPin,
  PhoneCall,
  ShieldAlert,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { NearbyPlace } from '../../shared/types';
import { useFleetStore } from '../store/useFleetStore';

export function ManagerSosOverlay() {
  const prefersReduced = useReducedMotion();
  const activeSosAlert = useFleetStore((s) => s.activeSosAlert);
  const drivers = useFleetStore((s) => s.drivers);
  const fetchNearbyPlaces = useFleetStore((s) => s.fetchNearbyPlaces);
  const acknowledgeSos = useFleetStore((s) => s.acknowledgeSos);
  const dismissSosOverlay = useFleetStore((s) => s.dismissSosOverlay);
  const triggerFlyToTruck = useFleetStore((s) => s.triggerFlyToTruck);
  const setManagerTab = useFleetStore((s) => s.setManagerTab);

  const [nearestHospital, setNearestHospital] = useState<NearbyPlace | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);

  const driverPhone = useMemo(() => {
    if (!activeSosAlert) return '+91 80 4120 9900';
    const matched = drivers.find(
      (d) =>
        (activeSosAlert.driverId && d.id === activeSosAlert.driverId) ||
        d.name.toLowerCase() === activeSosAlert.driverName.toLowerCase()
    );
    return matched?.phone ?? '+91 80 4120 9900';
  }, [activeSosAlert, drivers]);

  useEffect(() => {
    if (!activeSosAlert) {
      setNearestHospital(null);
      return;
    }
    let cancelled = false;
    void fetchNearbyPlaces({
      lat: activeSosAlert.locationCoords.lat,
      lng: activeSosAlert.locationCoords.lng,
      radiusKm: 15,
      types: ['hospital'],
    })
      .then((res) => {
        if (!cancelled) {
          setNearestHospital(
            res.places.find((p) => p.category === 'hospital') ?? res.places[0] ?? null
          );
        }
      })
      .catch(() => {
        if (!cancelled) setNearestHospital(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSosAlert?.id]);

  if (!activeSosAlert) return null;

  const handleAcknowledge = async () => {
    if (acknowledging) return;
    setAcknowledging(true);
    try {
      await acknowledgeSos(activeSosAlert.id);
    } finally {
      setAcknowledging(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Driver SOS Emergency Alert"
      className="fixed inset-0 z-[70] bg-red-950/90 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        className={`w-full max-w-xl rounded-2xl border-4 border-red-500 bg-[#14181C] text-white p-6 sm:p-7 shadow-2xl space-y-5 ${
          prefersReduced ? '' : 'ring-4 ring-red-500/40'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-12 h-12 rounded-2xl bg-red-600 flex items-center justify-center shrink-0 ${
                prefersReduced ? '' : 'animate-pulse'
              }`}
            >
              <AlertOctagon className="w-7 h-7 text-white" aria-hidden="true" />
            </div>
            <div>
              <span className="inline-block font-mono text-xs font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded bg-red-600 text-white">
                CRITICAL DRIVER SOS
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-black text-white">
                {activeSosAlert.truckNumber} · {activeSosAlert.driverName}
              </h2>
              <p className="mt-1 text-sm text-red-200">
                {activeSosAlert.summary_english}
              </p>
            </div>
          </div>
        </div>

        {/* Location & Nearest Hospital */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border border-red-500/40 bg-[#1C2228] p-3.5 space-y-1">
            <span className="text-xs font-mono text-red-300 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              GPS Coordinates
            </span>
            <p className="font-mono font-bold text-white">
              {activeSosAlert.locationCoords.lat.toFixed(4)},{' '}
              {activeSosAlert.locationCoords.lng.toFixed(4)}
            </p>
            <p className="text-xs text-zinc-400">{activeSosAlert.location}</p>
          </div>

          <div className="rounded-xl border border-red-500/40 bg-[#1C2228] p-3.5 space-y-1">
            <span className="text-xs font-mono text-red-300 flex items-center gap-1.5">
              <Cross className="w-3.5 h-3.5" />
              Nearest Hospital
            </span>
            {nearestHospital ? (
              <>
                <p className="font-bold text-white truncate">
                  {nearestHospital.name}
                </p>
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
                  <span className="font-mono">{nearestHospital.distanceKm} km away</span>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${nearestHospital.lat},${nearestHospital.lng}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-400 hover:underline inline-flex items-center gap-1 font-semibold"
                  >
                    <span>Directions</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </>
            ) : (
              <p className="text-xs text-zinc-400">Locating nearest medical facility...</p>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <a
            href={`tel:${driverPhone.replace(/\s+/g, '')}`}
            className="min-h-[56px] px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-black text-base flex items-center justify-center gap-2 transition-colors"
          >
            <PhoneCall className="w-5 h-5" />
            <span>Call Driver ({driverPhone})</span>
          </a>

          <button
            type="button"
            disabled={acknowledging}
            onClick={() => void handleAcknowledge()}
            className="min-h-[56px] px-5 py-3 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white font-black text-base flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>{acknowledging ? 'Acknowledging...' : 'Acknowledge SOS'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800 text-xs">
          <button
            type="button"
            onClick={() => {
              setManagerTab('map');
              triggerFlyToTruck(activeSosAlert.truckId);
              dismissSosOverlay();
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-zinc-700 text-zinc-200 hover:bg-zinc-800 font-semibold flex items-center gap-1.5"
          >
            <ShieldAlert className="w-4 h-4 text-red-400" />
            <span>Inspect Truck on Map</span>
          </button>
          <span className="text-zinc-400">
            In-app emergency alert · National Emergency: 112
          </span>
        </div>
      </div>
    </div>
  );
}
