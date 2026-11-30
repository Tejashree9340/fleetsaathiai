import {
  IssueType,
  Language,
  NearbyPlace,
  Truck,
  Urgency,
  VoiceParseResult,
} from '../../shared/types';

export type OfflineQueueStatus = 'queued' | 'syncing' | 'sent';

export interface QueuedOfflineItem {
  clientMutationId: string;
  kind: 'incident' | 'trip_report' | 'sos' | 'doc_upload' | 'incident_photo';
  createdAt: string;
  payload: Record<string, unknown>;
  status: OfflineQueueStatus;
  attempts: number;
  label: string;
}

const DB_NAME = 'fleetsaathi_offline_v1';
const STORE_NAME = 'mutation_queue';
const LS_QUEUE_KEY = 'fleetsaathi_offline_queue_v1';
const LS_TRIP_CACHE_KEY = 'fleetsaathi_driver_trip_cache_v1';
const LS_PLACES_CACHE_KEY = 'fleetsaathi_driver_places_cache_v1';
const LS_WIFI_ONLY_KEY = 'fleetsaathi_wifi_only_uploads_v1';

export function loadWifiOnlySetting(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(LS_WIFI_ONLY_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveWifiOnlySetting(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_WIFI_ONLY_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function isCellularConnectionHint(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    connection?: { type?: string; effectiveType?: string };
  };
  const connType = nav.connection?.type;
  return connType === 'cellular';
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'clientMutationId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLsQueue(): QueuedOfflineItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLsQueue(items: QueuedOfflineItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadOfflineQueue(): Promise<QueuedOfflineItem[]> {
  const db = await openOfflineDb();
  if (!db) return readLsQueue();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as QueuedOfflineItem[] | undefined) ?? [];
        resolve(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      };
      req.onerror = () => resolve(readLsQueue());
    } catch {
      resolve(readLsQueue());
    }
  });
}

export async function saveOfflineQueue(items: QueuedOfflineItem[]): Promise<void> {
  writeLsQueue(items);
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function createMutationId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function cacheDriverTripData(truck: Truck | null): void {
  if (typeof window === 'undefined' || !truck) return;
  try {
    window.localStorage.setItem(LS_TRIP_CACHE_KEY, JSON.stringify(truck));
  } catch {
    // ignore
  }
}

export function loadCachedDriverTripData(): Truck | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LS_TRIP_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Truck) : null;
  } catch {
    return null;
  }
}

export function cacheNearbyPlaces(places: NearbyPlace[]): void {
  if (typeof window === 'undefined' || places.length === 0) return;
  try {
    window.localStorage.setItem(LS_PLACES_CACHE_KEY, JSON.stringify(places));
  } catch {
    // ignore
  }
}

export function loadCachedNearbyPlaces(): NearbyPlace[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_PLACES_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseVoiceOfflineFallback(params: {
  transcript: string;
  language: Language;
  truck: Truck | null;
}): VoiceParseResult {
  const { transcript, language, truck } = params;
  const lower = transcript.toLowerCase();

  let issueType: IssueType = 'other';
  let urgency: Urgency = 'medium';
  let needsHuman = false;

  if (/(accident|crash|collision|एक्सीडेंट|दुर्घटना|ಅಪಘಾತ)/i.test(lower)) {
    issueType = 'accident';
    urgency = 'critical';
    needsHuman = true;
  } else if (/(breakdown|engine|tyre|puncture|smoke|खराब|पंक्चर|ಕೆಟ್ಟು|ಪಂಕ್ಚರ್)/i.test(lower)) {
    issueType = 'breakdown';
    urgency = 'high';
  } else if (/(fever|sick|relief|unwell|बुखार|तबीयत|ಜ್ವರ|ಅನಾರೋಗ್ಯ)/i.test(lower)) {
    issueType = 'driver_unavailable';
    urgency = 'high';
  } else if (/(jam|traffic|delay|late|जाम|देरी|ಟ್ರಾಫಿಕ್|ತಡ)/i.test(lower)) {
    issueType = 'delay';
    urgency = 'medium';
  } else if (/(missing|short|box|crate|गायब|कम|ಕಾಣೆ)/i.test(lower)) {
    issueType = 'missing_goods';
    urgency = 'high';
  }

  const truckNum = truck?.number ?? 'KA01AB1234';
  const locName = truck?.trip ? `${truck.trip.origin}–${truck.trip.destination} highway` : 'Active Corridor';

  const readback =
    language === 'hi'
      ? `ऑफ़लाइन सारांश: ट्रक ${truckNum}, समस्या ${issueType.replace(/_/g, ' ')}, स्थान ${locName}। सिग्नल मिलने पर भेजा जाएगा। क्या यह सही है?`
      : language === 'kn'
        ? `ಆಫ್‌ಲೈನ್ ಸಾರಾಂಶ: ಟ್ರಕ್ ${truckNum}, ಸಮಸ್ಯೆ ${issueType.replace(/_/g, ' ')}, ಸ್ಥಳ ${locName}. ಸಿಗ್ನಲ್ ಬಂದ ತಕ್ಷಣ ಕಳುಹಿಸಲಾಗುತ್ತದೆ. ಸರಿಯೇ?`
        : `Offline summary: Truck ${truckNum}, ${issueType.replace(/_/g, ' ')} near ${locName}. Will sync when online. Correct?`;

  return {
    driver: null,
    truck,
    trip: truck?.trip ?? null,
    location: locName,
    locationCoords: truck
      ? {
          lat: truck.position.lat,
          lng: truck.position.lng,
          x: truck.position.x,
          y: truck.position.y,
        }
      : { lat: 13.1, lng: 77.3, x: 400, y: 300 },
    issue_type: issueType,
    urgency,
    summary_english: `[Offline Queued] ${truckNum}: ${transcript.trim()}`,
    needs_human: needsHuman,
    confidence: 0.78,
    readback_text: readback,
    readback_language: language,
    parser_source: 'rules',
  };
}
