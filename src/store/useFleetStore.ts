import { create } from 'zustand';
import {
  AgentCommandResponse,
  AssistantCommandResponse,
  AuditEntry,
  AuthRole,
  AuthSession,
  CallbackRequest,
  CustomerDelayDraft,
  CustomerDraft,
  DailyBriefing,
  DocumentReminderDraft,
  DocumentType,
  Driver,
  DriverAssistantResponse,
  DriverNotification,
  DriverSelectedPlaceHighlight,
  DriverSupportInsight,
  FleetDocument,
  FleetMetrics,
  Incident,
  IncidentPhotoAttachment,
  Language,
  NearbyPlace,
  PlaceCategory,
  PlacesResponse,
  ReplacementCandidate,
  RouteGraph,
  ShareFormatRequest,
  ShareFormatResponse,
  SyncBatchResponse,
  TripReport,
  Truck,
  UserProfile,
  VoiceParseResult,
} from '../../shared/types';
import { fileToDataUrl } from '../lib/mediaUpload';
import {
  cacheDriverTripData,
  cacheNearbyPlaces,
  createMutationId,
  isCellularConnectionHint,
  loadCachedDriverTripData,
  loadCachedNearbyPlaces,
  loadOfflineQueue,
  loadWifiOnlySetting,
  parseVoiceOfflineFallback,
  QueuedOfflineItem,
  saveOfflineQueue,
  saveWifiOnlySetting,
} from '../lib/offlineQueue';

export type AppView = 'login' | 'landing' | 'onboarding' | 'driver' | 'manager';
export type DriverTab = 'voice' | 'trip_map' | 'documents';
export type ManagerTab =
  | 'map'
  | 'incidents'
  | 'callbacks'
  | 'fleet'
  | 'trip_logs'
  | 'documents'
  | 'scorecard'
  | 'audit'
  | 'records';

const PROFILE_STORAGE_KEY = 'fleetsaathi_profile_v1';

export function isManagerRole(role?: AuthRole | null): boolean {
  return role === 'fleet_manager' || role === 'corporate' || role === 'other';
}

function loadStoredProfile(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'critical';
  message: string;
}

export interface DemoState {
  active: boolean;
  step: number;
  paused: boolean;
  caption: string;
  showComparison: boolean;
}

export interface LoginPayload {
  name: string;
  role: AuthRole;
  companyName?: string;
  phone?: string;
  truckCount?: '1-5' | '6-20' | '21-50' | '50+';
  languages: Language[];
  authProvider?: 'guest' | 'google';
  credential?: string;
}

interface FleetState {
  view: AppView;
  driverTab: DriverTab;
  managerTab: ManagerTab;
  theme: 'light' | 'dark';
  mapNightShift: boolean;
  driverLang: Language;
  profile: UserProfile | null;
  session: AuthSession | null;
  demoTokens: { driverToken?: string; managerToken?: string };
  loading: boolean;
  offline: boolean;
  simulateOffline: boolean;
  wifiOnlyUploads: boolean;
  offlineQueue: QueuedOfflineItem[];
  syncingOfflineQueue: boolean;
  geminiEnabled: boolean;

  routeGraph: RouteGraph | null;
  trucks: Truck[];
  drivers: Driver[];
  incidents: Incident[];
  tripLogs: TripReport[];
  documents: FleetDocument[];
  scorecard: DriverSupportInsight[];
  dailyBriefing: DailyBriefing | null;
  activeSosAlert: Incident | null;
  audit: AuditEntry[];
  metrics: FleetMetrics;
  customerDrafts: CustomerDraft[];
  driverPlaceHighlights: DriverSelectedPlaceHighlight[];
  callbacks: CallbackRequest[];
  driverNotifications: DriverNotification[];

  selectedTruckId: string | null;
  selectedIncidentId: string | null;
  flyToTruckTrigger: { truckId: string; nonce: number } | null;
  flyToCityTrigger: { lat: number; lng: number; city: string; nonce: number } | null;
  fitAllTrigger: number;
  statusFilter: 'all' | Truck['status'];
  replacementsByIncident: Record<string, ReplacementCandidate[]>;
  outreachBanner: {
    incidentId: string;
    driverName: string;
    state: 'calling' | 'accepted' | 'declined';
    message: string;
  } | null;

  toast: ToastMessage | null;
  demo: DemoState;

  setView: (view: AppView) => void;
  setDriverTab: (tab: DriverTab) => void;
  setManagerTab: (tab: ManagerTab) => void;
  toggleTheme: () => void;
  toggleMapNightShift: () => void;
  setDriverLang: (lang: Language) => void;
  saveProfile: (profile: UserProfile) => void;
  clearProfile: () => void;
  setSelectedTruckId: (id: string | null) => void;
  setSelectedIncidentId: (id: string | null) => void;
  triggerFlyToTruck: (truckId: string) => void;
  triggerFlyToCity: (lat: number, lng: number, city: string) => void;
  triggerFitAll: () => void;
  setStatusFilter: (filter: 'all' | Truck['status']) => void;
  showToast: (type: ToastMessage['type'], message: string) => void;
  clearToast: () => void;

  login: (payload: LoginPayload) => Promise<AuthSession>;
  logout: () => Promise<void>;
  runAgentCommand: (
    command: string,
    language: Language
  ) => Promise<AgentCommandResponse>;
  runSaathiCommand: (
    transcript: string,
    language: Language,
    confirmationToken?: string
  ) => Promise<AssistantCommandResponse>;
  confirmSaathiAction: (
    token: string,
    language: Language
  ) => Promise<AssistantCommandResponse>;
  cancelSaathiAction: (
    token: string,
    language: Language
  ) => Promise<AssistantCommandResponse>;
  undoSaathiAction: (
    undoToken: string,
    language: Language
  ) => Promise<AssistantCommandResponse>;
  downloadRecordsCsv: () => Promise<void>;

  bootstrap: () => Promise<void>;
  connectStream: () => () => void;
  refreshAuditAndIncidents: (tokenOverride?: string) => Promise<void>;
  parseVoice: (
    transcript: string,
    language: Language,
    driverId?: string,
    tokenOverride?: string
  ) => Promise<VoiceParseResult>;
  submitIncident: (
    parsed: VoiceParseResult,
    transcript: string,
    language: Language,
    tokenOverride?: string
  ) => Promise<Incident>;
  fetchReplacements: (
    incidentId: string,
    tokenOverride?: string
  ) => Promise<ReplacementCandidate[]>;
  approveReplacement: (
    incidentId: string,
    driverId: string,
    simulateDecline?: boolean,
    tokenOverride?: string
  ) => Promise<void>;
  rejectCandidate: (incidentId: string, driverId?: string) => Promise<void>;
  escalateIncident: (incidentId: string, reason?: string) => Promise<void>;
  resolveIncident: (incidentId: string) => Promise<void>;

  fetchNearbyPlaces: (params: {
    lat: number;
    lng: number;
    radiusKm: number;
    types: PlaceCategory[];
  }) => Promise<PlacesResponse>;
  runDriverAssistantCommand: (payload: {
    transcript: string;
    language: Language;
    lat: number;
    lng: number;
    radiusKm?: number;
    truckNumber?: string;
    pickupName?: string;
    pickupLat?: number;
    pickupLng?: number;
    dropName?: string;
    dropLat?: number;
    dropLng?: number;
    etaMinutes?: number;
    hasPendingHospitalAlert?: boolean;
    driverId?: string;
    truckId?: string;
  }) => Promise<DriverAssistantResponse>;
  publishDriverPlaceHighlight: (payload: {
    truckId: string;
    truckNumber: string;
    driverName?: string;
    reason: 'hospital' | 'breakdown';
    driverLat: number;
    driverLng: number;
    place: NearbyPlace;
  }) => Promise<void>;

  setSimulateOffline: (simulate: boolean) => void;
  setWifiOnlyUploads: (enabled: boolean) => void;
  initOfflineQueue: () => Promise<void>;
  enqueueOfflineItem: (
    kind: QueuedOfflineItem['kind'],
    label: string,
    payload: Record<string, unknown>
  ) => Promise<QueuedOfflineItem>;
  flushOfflineQueue: (overrideWifiOnly?: boolean) => Promise<void>;

  submitTripReport: (payload: {
    tripId: string;
    truckId: string;
    driverId?: string;
    driverName?: string;
    transcript: string;
    language: Language;
    confirm: boolean;
    clientMutationId?: string;
  }) => Promise<{ saved: boolean; queuedOffline?: boolean; report: TripReport }>;

  triggerSos: (payload: {
    truckId?: string;
    truckNumber?: string;
    driverId?: string;
    driverName?: string;
    language: Language;
    lat?: number;
    lng?: number;
    note?: string;
  }) => Promise<{ queuedOffline: boolean; incident?: Incident }>;
  acknowledgeSos: (incidentId: string) => Promise<void>;
  dismissSosOverlay: () => void;

  fetchDailyBriefing: (lang?: Language) => Promise<DailyBriefing | null>;
  formatShareText: (req: ShareFormatRequest) => Promise<ShareFormatResponse>;
  createCustomerDelayNotice: (payload: {
    truckId?: string;
    truckNumber?: string;
    incidentId?: string;
    language: Language;
    reason?: string;
  }) => Promise<CustomerDelayDraft>;
  fetchDocuments: () => Promise<FleetDocument[]>;
  uploadDocument: (params: {
    docType: DocumentType;
    expiryDate: string;
    docNumber?: string;
    replaceDocId?: string;
    file: File;
    dataUrl?: string;
    language: Language;
    forceUpload?: boolean;
  }) => Promise<{
    queuedOffline: boolean;
    document?: FleetDocument;
    exifStripped?: boolean;
  }>;
  deleteDocument: (docId: string) => Promise<void>;
  deleteMyFiles: () => Promise<number>;
  reviewDocument: (
    docId: string,
    decision: 'verified' | 'rejected',
    reason?: string
  ) => Promise<FleetDocument>;
  createDocumentReminderDraft: (
    docId: string,
    language: Language
  ) => Promise<DocumentReminderDraft>;
  attachIncidentPhotos: (params: {
    incidentId: string;
    photos: Array<{ file: File; dataUrl?: string; caption: string }>;
    lat?: number;
    lng?: number;
    language: Language;
    forceUpload?: boolean;
  }) => Promise<{
    queuedOffline: boolean;
    attachments?: IncidentPhotoAttachment[];
  }>;
  requestMoreIncidentPhotos: (
    incidentId: string,
    note?: string
  ) => Promise<Incident>;
  describeIncidentPhoto: (
    attachmentId: string
  ) => Promise<{ aiCaption: string; label: string }>;
  fetchCallbacks: () => Promise<CallbackRequest[]>;
  createCallbackRequest: (payload: {
    reason: string;
    preferredTime: string;
    note?: string;
    truckNumber?: string;
    phone?: string;
  }) => Promise<CallbackRequest>;
  markCallbackDone: (id: string) => Promise<CallbackRequest>;
  fetchNotifications: () => Promise<DriverNotification[]>;
  dismissNotification: (id: string) => void;
  fetchTripLogs: () => Promise<TripReport[]>;
  fetchScorecard: () => Promise<DriverSupportInsight[]>;

  setDemoState: (patch: Partial<DemoState>) => void;
  resetBackendDemo: () => Promise<void>;
  startBackendDemo: () => Promise<{ driverToken?: string; managerToken?: string }>;
}

const DEFAULT_METRICS: FleetMetrics = {
  incidentsToday: 0,
  avgResolutionMinutes: 0,
  managerMinutesSaved: 0,
  openCriticalIncidents: 0,
  trucksMoving: 0,
  trucksIdle: 0,
  trucksDelayed: 0,
  trucksBreakdown: 0,
  trucksReplacement: 0,
};

const initialProfile = loadStoredProfile();

export const useFleetStore = create<FleetState>((set, get) => {
  async function apiJson<T>(
    url: string,
    init?: RequestInit,
    tokenOverride?: string
  ): Promise<T> {
    if (get().simulateOffline) {
      throw new Error('Offline simulation active');
    }
    const token = tokenOverride ?? get().session?.token;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(url, {
      ...init,
      headers,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message ?? 'Request failed');
    }
    return data as T;
  }

  async function applySaathiSideEffects(
    res: AssistantCommandResponse,
    authToken?: string
  ) {
    if (res.customer_draft) {
      set((s) => ({
        customerDrafts: [res.customer_draft!, ...s.customerDrafts],
      }));
    }

    const eff = res.client_effect;
    if (eff) {
      if (eff.type === 'filter_map' && eff.payload?.status) {
        set({
          statusFilter: eff.payload.status as 'all' | Truck['status'],
          managerTab: 'map',
        });
      } else if (eff.type === 'focus_truck' && eff.payload?.truckId) {
        set({ managerTab: 'map' });
        get().triggerFlyToTruck(String(eff.payload.truckId));
      } else if (
        eff.type === 'zoom_city' &&
        typeof eff.payload?.lat === 'number' &&
        typeof eff.payload?.lng === 'number'
      ) {
        set({ managerTab: 'map' });
        get().triggerFlyToCity(
          eff.payload.lat,
          eff.payload.lng,
          String(eff.payload.city ?? '')
        );
      } else if (eff.type === 'fit_all') {
        set({ managerTab: 'map' });
        get().triggerFitAll();
      } else if (eff.type === 'open_incident' && eff.payload?.incidentId) {
        set({ managerTab: 'map' });
        get().setSelectedIncidentId(String(eff.payload.incidentId));
        if (eff.payload.truckId) {
          get().triggerFlyToTruck(String(eff.payload.truckId));
        }
      } else if (eff.type === 'open_tab' && eff.payload?.tab) {
        set({ managerTab: eff.payload.tab as ManagerTab });
      }
    }

    if (res.executed || res.client_effect?.type === 'refresh_state') {
      const trucksRes = await apiJson<{ trucks: Truck[] }>('/api/fleet/trucks');
      set({ trucks: trucksRes.trucks });
    }
    await get().refreshAuditAndIncidents(authToken);
  }

  return {
    view: 'login',
    driverTab: 'voice',
    managerTab: 'map',
    theme: 'dark',
    mapNightShift: false,
    driverLang: initialProfile?.languages?.[0] ?? 'hi',
    profile: initialProfile,
    session: null,
    demoTokens: {},
    loading: true,
    offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    simulateOffline: false,
    wifiOnlyUploads: loadWifiOnlySetting(),
    offlineQueue: [],
    syncingOfflineQueue: false,
    geminiEnabled: false,

    routeGraph: null,
    trucks: [],
    drivers: [],
    incidents: [],
    tripLogs: [],
    documents: [],
    scorecard: [],
    dailyBriefing: null,
    activeSosAlert: null,
    audit: [],
    metrics: DEFAULT_METRICS,
    customerDrafts: [],
    driverPlaceHighlights: [],
    callbacks: [],
    driverNotifications: [],

    selectedTruckId: null,
    selectedIncidentId: null,
    flyToTruckTrigger: null,
    flyToCityTrigger: null,
    fitAllTrigger: 0,
    statusFilter: 'all',
    replacementsByIncident: {},
    outreachBanner: null,
    toast: null,
    demo: {
      active: false,
      step: 0,
      paused: false,
      caption: '',
      showComparison: false,
    },

    setView: (nextView) => {
      const { session, demo, showToast } = get();
      // Guided demo switches between driver and manager views using demo tokens
      if (demo.active && (nextView === 'driver' || nextView === 'manager')) {
        set({ view: nextView });
        return;
      }

      if (nextView === 'driver' || nextView === 'manager') {
        if (!session) {
          showToast('warning', 'Please sign in first to access your workspace.');
          set({ view: 'login' });
          return;
        }
        if (session.user.role === 'driver' && nextView === 'manager') {
          showToast(
            'warning',
            'Restricted: Driver accounts cannot open Fleet Manager controls.'
          );
          set({ view: 'driver' });
          return;
        }
        if (isManagerRole(session.user.role) && nextView === 'driver') {
          showToast(
            'warning',
            'Restricted: Fleet Managers cannot access Driver voice reporting.'
          );
          set({ view: 'manager' });
          return;
        }
      }

      set({ view: nextView });
    },

    setDriverTab: (driverTab) => set({ driverTab }),
    setManagerTab: (managerTab) => set({ managerTab }),
    toggleTheme: () =>
      set((s) => {
        const next = s.theme === 'dark' ? 'light' : 'dark';
        if (typeof document !== 'undefined') {
          document.documentElement.classList.toggle('dark', next === 'dark');
        }
        return { theme: next };
      }),
    toggleMapNightShift: () =>
      set((s) => ({ mapNightShift: !s.mapNightShift })),
    setDriverLang: (driverLang) => set({ driverLang }),

    saveProfile: (profile) => {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
        } catch {
          // ignore storage quota errors
        }
      }
      set({
        profile,
        driverLang: profile.languages[0] ?? get().driverLang,
      });
    },

    clearProfile: () => {
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(PROFILE_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      set({ profile: null });
    },

    setSelectedTruckId: (selectedTruckId) => set({ selectedTruckId }),
    setSelectedIncidentId: (selectedIncidentId) => {
      set({ selectedIncidentId });
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session && isManagerRole(get().session?.user.role)
            ? get().session?.token
            : undefined;
      if (selectedIncidentId && token) {
        void get().fetchReplacements(selectedIncidentId, token);
      }
    },
    triggerFlyToTruck: (truckId) =>
      set({
        selectedTruckId: truckId,
        flyToTruckTrigger: { truckId, nonce: Date.now() },
      }),
    triggerFlyToCity: (lat, lng, city) =>
      set({
        flyToCityTrigger: { lat, lng, city, nonce: Date.now() },
      }),
    triggerFitAll: () =>
      set((s) => ({
        statusFilter: 'all',
        selectedTruckId: null,
        fitAllTrigger: s.fitAllTrigger + 1,
      })),
    setStatusFilter: (statusFilter) => set({ statusFilter }),

    showToast: (type, message) => {
      const id = `${Date.now()}`;
      set({ toast: { id, type, message } });
      setTimeout(() => {
        if (get().toast?.id === id) {
          set({ toast: null });
        }
      }, 4500);
    },
    clearToast: () => set({ toast: null }),

    login: async (payload) => {
      const data = await apiJson<AuthSession>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const syncedProfile: UserProfile = {
        name: data.user.name,
        role:
          data.user.role === 'driver'
            ? 'driver'
            : data.user.role === 'fleet_manager'
              ? 'transport_manager'
              : data.user.role === 'corporate'
                ? 'fleet_owner'
                : 'other',
        truckCount: data.user.truckCount,
        languages: data.user.languages,
        completed: true,
      };
      get().saveProfile(syncedProfile);

      set({
        session: data,
        driverLang: data.user.languages[0] ?? get().driverLang,
        view: data.user.role === 'driver' ? 'driver' : 'manager',
      });

      if (isManagerRole(data.user.role)) {
        await Promise.all([
          get().refreshAuditAndIncidents(data.token),
          get().fetchDailyBriefing(data.user.languages?.[0] ?? 'en'),
          get().fetchDocuments(),
          get().fetchTripLogs(),
          get().fetchScorecard(),
          get().fetchCallbacks(),
        ]);
        const openIncident = get().selectedIncidentId;
        if (openIncident) {
          void get().fetchReplacements(openIncident, data.token);
        }
      } else {
        await Promise.all([
          get().fetchDocuments(),
          get().fetchCallbacks(),
          get().fetchNotifications(),
        ]);
      }

      get().showToast(
        'success',
        `Signed in as ${data.user.name} (${data.user.role.replace(/_/g, ' ')})`
      );
      return data;
    },

    logout: async () => {
      const token = get().session?.token;
      if (token) {
        try {
          await apiJson('/api/auth/logout', { method: 'POST' }, token);
        } catch {
          // clear local session regardless
        }
      }
      set({
        session: null,
        demoTokens: {},
        audit: [],
        customerDrafts: [],
        replacementsByIncident: {},
        view: 'login',
      });
    },

    runAgentCommand: async (command, language) => {
      const res = await apiJson<AgentCommandResponse>('/api/agent/command', {
        method: 'POST',
        body: JSON.stringify({ command, language }),
      });

      const { action } = res;
      if (action.type === 'filter_map' && action.payload?.status) {
        set({
          statusFilter: action.payload.status as 'all' | Truck['status'],
          managerTab: 'map',
        });
      } else if (action.type === 'focus_truck' && action.payload?.truckId) {
        set({ managerTab: 'map' });
        get().triggerFlyToTruck(action.payload.truckId);
      } else if (action.type === 'fit_all') {
        set({ managerTab: 'map' });
        get().triggerFitAll();
      } else if (action.type === 'open_tab' && action.payload?.tab) {
        set({ managerTab: action.payload.tab as ManagerTab });
      } else if (
        action.type === 'approve_top_replacement' ||
        action.type === 'escalate_latest'
      ) {
        await get().refreshAuditAndIncidents();
      }

      return res;
    },

    runSaathiCommand: async (transcript, language, confirmationToken) => {
      const token =
        get().session && isManagerRole(get().session?.user.role)
          ? get().session?.token
          : get().demo.active
            ? get().demoTokens.managerToken
            : get().session?.token;

      const res = await apiJson<AssistantCommandResponse>(
        '/api/assistant/command',
        {
          method: 'POST',
          body: JSON.stringify({ transcript, language, confirmationToken }),
        },
        token
      );
      await applySaathiSideEffects(res, token);
      return res;
    },

    confirmSaathiAction: async (tokenStr, language) => {
      const authToken =
        get().session && isManagerRole(get().session?.user.role)
          ? get().session?.token
          : get().demo.active
            ? get().demoTokens.managerToken
            : get().session?.token;

      const res = await apiJson<AssistantCommandResponse>(
        '/api/assistant/confirm',
        {
          method: 'POST',
          body: JSON.stringify({ token: tokenStr, language }),
        },
        authToken
      );
      await applySaathiSideEffects(res, authToken);
      return res;
    },

    cancelSaathiAction: async (tokenStr, language) => {
      const authToken =
        get().session && isManagerRole(get().session?.user.role)
          ? get().session?.token
          : get().demo.active
            ? get().demoTokens.managerToken
            : get().session?.token;

      const res = await apiJson<AssistantCommandResponse>(
        '/api/assistant/cancel',
        {
          method: 'POST',
          body: JSON.stringify({ token: tokenStr, language }),
        },
        authToken
      );
      await get().refreshAuditAndIncidents(authToken);
      return res;
    },

    undoSaathiAction: async (undoToken, language) => {
      const authToken =
        get().session && isManagerRole(get().session?.user.role)
          ? get().session?.token
          : get().demo.active
            ? get().demoTokens.managerToken
            : get().session?.token;

      const res = await apiJson<AssistantCommandResponse>(
        '/api/assistant/undo',
        {
          method: 'POST',
          body: JSON.stringify({ undoToken, language }),
        },
        authToken
      );
      if (res.executed && res.params?.revertedKind === 'draft_customer_delay') {
        set((s) => ({ customerDrafts: s.customerDrafts.slice(1) }));
      }
      await applySaathiSideEffects(res, authToken);
      return res;
    },

    downloadRecordsCsv: async () => {
      const token =
        get().session?.token ??
        (get().demo.active ? get().demoTokens.managerToken : undefined);
      if (!token) {
        get().showToast('warning', 'Please sign in as a Fleet Manager to export CSV.');
        return;
      }
      const res = await fetch('/api/records.csv', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        get().showToast('warning', 'Only Fleet Managers or Corporate accounts can export CSV.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fleet-sarthi-incidents.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },

    bootstrap: async () => {
      set({ loading: true });
      try {
        const [health, routes, trucksRes, driversRes, incRes, metrics, hlRes] =
          await Promise.all([
            apiJson<{ geminiEnabled?: boolean }>('/api/health').catch(() => ({
              geminiEnabled: false,
            })),
            apiJson<RouteGraph>('/api/routes'),
            apiJson<{ trucks: Truck[] }>('/api/fleet/trucks'),
            apiJson<{ drivers: Driver[] }>('/api/fleet/drivers'),
            apiJson<{ incidents: Incident[] }>('/api/incidents'),
            apiJson<FleetMetrics>('/api/metrics'),
            apiJson<{ highlights: DriverSelectedPlaceHighlight[] }>(
              '/api/driver-map/highlights'
            ).catch(() => ({ highlights: [] })),
          ]);

        const openIncident =
          incRes.incidents.find(
            (i) => i.status === 'replacement_pending' || i.status === 'escalated'
          ) ??
          incRes.incidents.find((i) => i.status !== 'resolved') ??
          null;

        const managerToken =
          get().demo.active && get().demoTokens.managerToken
            ? get().demoTokens.managerToken
            : isManagerRole(get().session?.user.role)
              ? get().session?.token
              : undefined;

        let auditEntries: AuditEntry[] = get().audit;
        if (managerToken) {
          try {
            const auditRes = await apiJson<{ audit: AuditEntry[] }>(
              '/api/audit',
              undefined,
              managerToken
            );
            auditEntries = auditRes.audit;
          } catch {
            // ignore if unprivileged
          }
        }

        const unackedSos =
          incRes.incidents.find(
            (i) =>
              i.issue_type === 'sos' &&
              i.status !== 'resolved' &&
              !i.escalation_reason?.includes('SOS acknowledged')
          ) ?? null;

        set({
          geminiEnabled: Boolean(health.geminiEnabled),
          routeGraph: routes,
          trucks: trucksRes.trucks,
          drivers: driversRes.drivers,
          incidents: incRes.incidents,
          metrics,
          audit: auditEntries,
          driverPlaceHighlights: hlRes.highlights,
          selectedIncidentId: openIncident?.id ?? null,
          activeSosAlert: unackedSos,
          loading: false,
          offline: get().simulateOffline || (typeof navigator !== 'undefined' ? !navigator.onLine : false),
        });

        // Cache active driver truck for offline Driver Trip Map resilience
        const firstAssigned = trucksRes.trucks.find((t) => t.trip) ?? trucksRes.trucks[0] ?? null;
        cacheDriverTripData(firstAssigned);
        await get().initOfflineQueue();

        if (openIncident && managerToken) {
          void get().fetchReplacements(openIncident.id, managerToken);
        }
      } catch {
        const cachedTruck = loadCachedDriverTripData();
        set((s) => ({
          loading: false,
          offline: true,
          trucks: s.trucks.length > 0 ? s.trucks : cachedTruck ? [cachedTruck] : [],
        }));
        await get().initOfflineQueue();
      }
    },

    refreshAuditAndIncidents: async (tokenOverride) => {
      try {
        const [incRes, driversRes, metrics] = await Promise.all([
          apiJson<{ incidents: Incident[] }>('/api/incidents'),
          apiJson<{ drivers: Driver[] }>('/api/fleet/drivers'),
          apiJson<FleetMetrics>('/api/metrics'),
        ]);

        const managerToken =
          tokenOverride ??
          (get().demo.active && get().demoTokens.managerToken
            ? get().demoTokens.managerToken
            : isManagerRole(get().session?.user.role)
              ? get().session?.token
              : undefined);

        let auditEntries = get().audit;
        if (managerToken) {
          try {
            const auditRes = await apiJson<{ audit: AuditEntry[] }>(
              '/api/audit',
              undefined,
              managerToken
            );
            auditEntries = auditRes.audit;
          } catch {
            // ignore
          }
        }

        set({
          incidents: incRes.incidents,
          drivers: driversRes.drivers,
          audit: auditEntries,
          metrics,
        });
      } catch {
        // ignore background refresh error
      }
    },

    connectStream: () => {
      const es = new EventSource('/api/stream');
      let lastTruckPaint = 0;

      const onBrowserOnline = () => {
        if (!get().simulateOffline) {
          set({ offline: false });
          void get().flushOfflineQueue();
        }
      };
      const onBrowserOffline = () => {
        set({ offline: true });
      };
      if (typeof window !== 'undefined') {
        window.addEventListener('online', onBrowserOnline);
        window.addEventListener('offline', onBrowserOffline);
      }

      es.onopen = () => {
        if (!get().simulateOffline) {
          set({ offline: false });
          void get().flushOfflineQueue();
        }
      };

      es.onerror = () => {
        set({ offline: true });
      };

      es.addEventListener('truck_position', (e) => {
        try {
          const now = performance.now();
          if (now - lastTruckPaint < 850) return;
          lastTruckPaint = now;
          const data = JSON.parse((e as MessageEvent).data) as { trucks: Truck[] };
          set({ trucks: data.trucks, offline: false });
        } catch {
          // ignore parse error
        }
      });

      es.addEventListener('metrics_update', (e) => {
        try {
          const metrics = JSON.parse((e as MessageEvent).data) as FleetMetrics;
          set({ metrics });
        } catch {
          // ignore
        }
      });

      es.addEventListener('incident_created', (e) => {
        try {
          const incident = JSON.parse((e as MessageEvent).data) as Incident;
          set((state) => {
            const exists = state.incidents.some((i) => i.id === incident.id);
            const nextIncidents = exists
              ? state.incidents
              : [incident, ...state.incidents];
            return {
              incidents: nextIncidents,
              selectedIncidentId: incident.id,
              selectedTruckId: incident.truckId,
              flyToTruckTrigger: { truckId: incident.truckId, nonce: Date.now() },
            };
          });
          const mgrToken =
            get().demo.active && get().demoTokens.managerToken
              ? get().demoTokens.managerToken
              : isManagerRole(get().session?.user.role)
                ? get().session?.token
                : undefined;
          if (mgrToken) {
            void get().fetchReplacements(incident.id, mgrToken);
          }
          void get().refreshAuditAndIncidents(mgrToken);
          get().showToast(
            incident.needs_human ? 'critical' : 'warning',
            incident.needs_human
              ? `ESCALATION: ${incident.truckNumber} requires immediate manager contact`
              : `New incident logged for ${incident.truckNumber}`
          );
        } catch {
          // ignore
        }
      });

      es.addEventListener('incident_updated', (e) => {
        try {
          const incident = JSON.parse((e as MessageEvent).data) as Incident;
          set((state) => ({
            incidents: state.incidents.map((i) =>
              i.id === incident.id ? incident : i
            ),
          }));
          const mgrToken =
            get().demo.active && get().demoTokens.managerToken
              ? get().demoTokens.managerToken
              : isManagerRole(get().session?.user.role)
                ? get().session?.token
                : undefined;
          if (mgrToken) {
            void get().fetchReplacements(incident.id, mgrToken);
          }
          void get().refreshAuditAndIncidents(mgrToken);
        } catch {
          // ignore
        }
      });

      es.addEventListener('replacement_status', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as {
            incidentId: string;
            driverId: string;
            driverName: string;
            state: 'calling' | 'accepted' | 'declined';
            message: string;
          };
          set({
            outreachBanner: {
              incidentId: data.incidentId,
              driverName: data.driverName,
              state: data.state,
              message: data.message,
            },
          });
          if (data.state === 'accepted') {
            get().showToast('success', data.message);
          } else if (data.state === 'declined') {
            get().showToast('warning', data.message);
            const mgrToken =
              get().demo.active && get().demoTokens.managerToken
                ? get().demoTokens.managerToken
                : isManagerRole(get().session?.user.role)
                  ? get().session?.token
                  : undefined;
            if (mgrToken) {
              void get().fetchReplacements(data.incidentId, mgrToken);
            }
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener('driver_place_highlight', (e) => {
        try {
          const hl = JSON.parse(
            (e as MessageEvent).data
          ) as DriverSelectedPlaceHighlight;
          set((s) => ({
            driverPlaceHighlights: [
              hl,
              ...s.driverPlaceHighlights.filter((x) => x.truckId !== hl.truckId),
            ].slice(0, 12),
          }));
          if (hl.reason === 'hospital') {
            get().showToast(
              'warning',
              `${hl.truckNumber}: Driver highlighted ${hl.place.name} (${hl.place.distanceKm} km)`
            );
          }
          void get().refreshAuditAndIncidents();
        } catch {
          // ignore
        }
      });

      es.addEventListener('sos_created', (e) => {
        try {
          const sosInc = JSON.parse((e as MessageEvent).data) as Incident;
          set((s) => ({
            activeSosAlert: sosInc,
            selectedIncidentId: sosInc.id,
            selectedTruckId: sosInc.truckId,
            flyToTruckTrigger: { truckId: sosInc.truckId, nonce: Date.now() },
            incidents: s.incidents.some((i) => i.id === sosInc.id)
              ? s.incidents
              : [sosInc, ...s.incidents],
          }));
        } catch {
          // ignore
        }
      });

      es.addEventListener('trip_report_saved', (e) => {
        try {
          const report = JSON.parse((e as MessageEvent).data) as TripReport;
          set((s) => ({
            tripLogs: s.tripLogs.some((l) => l.id === report.id)
              ? s.tripLogs
              : [report, ...s.tripLogs],
          }));
          void get().refreshAuditAndIncidents();
        } catch {
          // ignore
        }
      });

      es.addEventListener('document_alert', () => {
        void get().fetchDocuments();
      });

      es.addEventListener('callback_created', (e) => {
        try {
          const cb = JSON.parse((e as MessageEvent).data) as CallbackRequest;
          set((s) => ({
            callbacks: s.callbacks.some((x) => x.id === cb.id)
              ? s.callbacks
              : [cb, ...s.callbacks],
          }));
          if (isManagerRole(get().session?.user.role) || get().demo.active) {
            get().showToast(
              'info',
              `Callback requested by ${cb.driverName} (${cb.truckNumber}): ${cb.reason}`
            );
          }
          void get().refreshAuditAndIncidents();
        } catch {
          // ignore
        }
      });

      es.addEventListener('callback_updated', (e) => {
        try {
          const cb = JSON.parse((e as MessageEvent).data) as CallbackRequest;
          set((s) => ({
            callbacks: s.callbacks.map((x) => (x.id === cb.id ? cb : x)),
          }));
          void get().refreshAuditAndIncidents();
        } catch {
          // ignore
        }
      });

      es.addEventListener('driver_notification', (e) => {
        try {
          const notif = JSON.parse((e as MessageEvent).data) as DriverNotification;
          set((s) => ({
            driverNotifications: [
              notif,
              ...s.driverNotifications.filter((n) => n.id !== notif.id),
            ].slice(0, 30),
          }));
          if (get().session?.user.role === 'driver') {
            get().showToast(
              notif.kind === 'document_rejected' ? 'warning' : 'info',
              `${notif.title}: ${notif.message}`
            );
          }
        } catch {
          // ignore
        }
      });

      return () => {
        es.close();
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', onBrowserOnline);
          window.removeEventListener('offline', onBrowserOffline);
        }
      };
    },

    parseVoice: async (transcript, language, driverId, tokenOverride) => {
      if (get().offline || get().simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const truck = get().trucks.find((t) => t.trip) ?? get().trucks[0] ?? loadCachedDriverTripData();
        return parseVoiceOfflineFallback({ transcript, language, truck });
      }
      try {
        return await apiJson<VoiceParseResult>(
          '/api/voice/parse',
          {
            method: 'POST',
            body: JSON.stringify({ transcript, language, driverId }),
          },
          tokenOverride
        );
      } catch {
        set({ offline: true });
        const truck = get().trucks.find((t) => t.trip) ?? get().trucks[0] ?? loadCachedDriverTripData();
        return parseVoiceOfflineFallback({ transcript, language, truck });
      }
    },

    submitIncident: async (parsed, transcript, language, tokenOverride) => {
      const clientMutationId = createMutationId('inc');
      const payload = {
        truckId: parsed.truck?.id,
        truckNumber: parsed.truck?.number,
        driverId: parsed.driver?.id ?? null,
        driverName: parsed.driver?.name,
        language,
        transcript,
        location: parsed.location,
        locationCoords: parsed.locationCoords,
        issue_type: parsed.issue_type,
        urgency: parsed.urgency,
        summary_english: parsed.summary_english,
        needs_human: parsed.needs_human,
        confidence: parsed.confidence,
        clientMutationId,
      };

      if (get().offline || get().simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await get().enqueueOfflineItem(
          'incident',
          `Incident · ${parsed.truck?.number ?? 'Truck'}`,
          payload
        );
        const localInc: Incident = {
          id: clientMutationId,
          truckId: parsed.truck?.id ?? 'trk-1',
          truckNumber: parsed.truck?.number ?? 'KA01AB1234',
          driverId: parsed.driver?.id ?? null,
          driverName: parsed.driver?.name ?? get().session?.user.name ?? 'Driver',
          language,
          transcript,
          location: parsed.location,
          locationCoords: parsed.locationCoords,
          issue_type: parsed.issue_type,
          urgency: parsed.urgency,
          summary_english: parsed.summary_english,
          needs_human: parsed.needs_human,
          confidence: parsed.confidence,
          status: parsed.needs_human ? 'escalated' : 'open',
          createdAt: new Date().toISOString(),
          suggestedSteps: ['Queued offline — will send automatically when signal returns.'],
        };
        return localInc;
      }

      try {
        const res = await apiJson<{ incident: Incident }>(
          '/api/incidents',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
          tokenOverride
        );
        set({
          selectedIncidentId: res.incident.id,
          selectedTruckId: res.incident.truckId,
          flyToTruckTrigger: { truckId: res.incident.truckId, nonce: Date.now() },
        });
        return res.incident;
      } catch {
        set({ offline: true });
        await get().enqueueOfflineItem(
          'incident',
          `Incident · ${parsed.truck?.number ?? 'Truck'}`,
          payload
        );
        return {
          id: clientMutationId,
          truckId: parsed.truck?.id ?? 'trk-1',
          truckNumber: parsed.truck?.number ?? 'KA01AB1234',
          driverId: parsed.driver?.id ?? null,
          driverName: parsed.driver?.name ?? get().session?.user.name ?? 'Driver',
          language,
          transcript,
          location: parsed.location,
          locationCoords: parsed.locationCoords,
          issue_type: parsed.issue_type,
          urgency: parsed.urgency,
          summary_english: parsed.summary_english,
          needs_human: parsed.needs_human,
          confidence: parsed.confidence,
          status: parsed.needs_human ? 'escalated' : 'open',
          createdAt: new Date().toISOString(),
          suggestedSteps: ['Queued offline — will send automatically when signal returns.'],
        };
      }
    },

    fetchReplacements: async (incidentId, tokenOverride) => {
      try {
        const res = await apiJson<{ candidates: ReplacementCandidate[] }>(
          `/api/incidents/${incidentId}/replacements`,
          undefined,
          tokenOverride
        );
        set((s) => ({
          replacementsByIncident: {
            ...s.replacementsByIncident,
            [incidentId]: res.candidates,
          },
        }));
        return res.candidates;
      } catch {
        return [];
      }
    },

    approveReplacement: async (
      incidentId,
      driverId,
      simulateDecline = false,
      tokenOverride
    ) => {
      await apiJson(
        `/api/incidents/${incidentId}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({ driverId, simulateDecline }),
        },
        tokenOverride
      );
    },

    rejectCandidate: async (incidentId, driverId) => {
      const res = await apiJson<{
        incident: Incident;
        remainingCandidates: ReplacementCandidate[];
      }>(`/api/incidents/${incidentId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ driverId }),
      });
      set((s) => ({
        replacementsByIncident: {
          ...s.replacementsByIncident,
          [incidentId]: res.remainingCandidates,
        },
      }));
      get().showToast('info', 'Moved to next ranked driver candidate.');
    },

    escalateIncident: async (incidentId, reason) => {
      await apiJson(`/api/incidents/${incidentId}/escalate`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      get().showToast('critical', 'Incident escalated for direct manager handling.');
    },

    resolveIncident: async (incidentId) => {
      await apiJson(`/api/incidents/${incidentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved' }),
      });
      get().showToast('success', 'Incident marked as resolved.');
    },

    fetchNearbyPlaces: async ({ lat, lng, radiusKm, types }) => {
      if (get().offline || get().simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const cached = loadCachedNearbyPlaces().filter((p) => types.includes(p.category));
        return {
          places: cached,
          source: 'offline_sample',
          cached: true,
          radiusKm,
          attribution: 'Cached offline corridor stops (OpenStreetMap)',
        };
      }
      try {
        const qs = new URLSearchParams({
          lat: String(lat),
          lng: String(lng),
          radius: String(radiusKm),
          types: types.join(','),
        });
        const res = await apiJson<PlacesResponse>(`/api/places?${qs.toString()}`);
        cacheNearbyPlaces(res.places);
        return res;
      } catch {
        const cached = loadCachedNearbyPlaces().filter((p) => types.includes(p.category));
        return {
          places: cached,
          source: 'offline_sample',
          cached: true,
          radiusKm,
          attribution: 'Cached offline corridor stops (OpenStreetMap)',
        };
      }
    },

    runDriverAssistantCommand: async (payload) => {
      const driverToken =
        get().demo.active && get().demoTokens.driverToken
          ? get().demoTokens.driverToken
          : get().session?.token;
      return apiJson<DriverAssistantResponse>(
        '/api/driver-assistant/command',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        driverToken
      );
    },

    publishDriverPlaceHighlight: async (payload) => {
      const driverToken =
        get().demo.active && get().demoTokens.driverToken
          ? get().demoTokens.driverToken
          : get().session?.token;
      if (!driverToken) return;
      try {
        await apiJson(
          '/api/driver-map/highlight',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
          driverToken
        );
      } catch {
        // non-blocking best-effort highlight push
      }
    },

    setSimulateOffline: (simulate) => {
      const browserOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
      set({
        simulateOffline: simulate,
        offline: simulate || browserOffline,
      });
      if (!simulate && !browserOffline) {
        void get().flushOfflineQueue(false);
      }
    },

    setWifiOnlyUploads: (enabled) => {
      saveWifiOnlySetting(enabled);
      set({ wifiOnlyUploads: enabled });
    },

    initOfflineQueue: async () => {
      const items = await loadOfflineQueue();
      set({ offlineQueue: items });
    },

    enqueueOfflineItem: async (kind, label, payload) => {
      const item: QueuedOfflineItem = {
        clientMutationId: String(payload.clientMutationId ?? createMutationId(kind)),
        kind,
        createdAt: new Date().toISOString(),
        payload,
        status: 'queued',
        attempts: 0,
        label,
      };
      const next = [item, ...get().offlineQueue].slice(0, 30);
      set({ offlineQueue: next });
      await saveOfflineQueue(next);
      return item;
    },

    flushOfflineQueue: async (overrideWifiOnly = false) => {
      if (get().syncingOfflineQueue || get().simulateOffline) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      const driverToken =
        get().session?.user.role === 'driver'
          ? get().session?.token
          : get().demo.active
            ? get().demoTokens.driverToken
            : undefined;
      if (!driverToken) return;

      const skipMediaOnCellular =
        !overrideWifiOnly && get().wifiOnlyUploads && isCellularConnectionHint();

      const pendingAll = get().offlineQueue.filter((i) => i.status !== 'sent');
      const pending = skipMediaOnCellular
        ? pendingAll.filter(
            (i) => i.kind !== 'doc_upload' && i.kind !== 'incident_photo'
          )
        : pendingAll;
      if (pending.length === 0) return;

      const pendingIds = new Set(pending.map((p) => p.clientMutationId));
      set({ syncingOfflineQueue: true });
      const syncingQueue = get().offlineQueue.map((i) =>
        pendingIds.has(i.clientMutationId)
          ? { ...i, status: 'syncing' as const }
          : i
      );
      set({ offlineQueue: syncingQueue });
      await saveOfflineQueue(syncingQueue);

      const attemptSync = async (delayMs: number, retryIdx: number): Promise<void> => {
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        if (get().simulateOffline) return;

        try {
          const orderedPending = [...pending].reverse();
          const res = await apiJson<SyncBatchResponse>(
            '/api/sync',
            {
              method: 'POST',
              body: JSON.stringify({
                items: orderedPending.map((p) => ({
                  clientMutationId: p.clientMutationId,
                  kind: p.kind,
                  createdAt: p.createdAt,
                  payload: p.payload,
                })),
              }),
            },
            driverToken
          );

          const statusMap = new Map(res.results.map((r) => [r.clientMutationId, r.status]));
          const updated = get().offlineQueue.map((item) => {
            const st = statusMap.get(item.clientMutationId);
            if (st === 'synced' || st === 'duplicate') {
              return { ...item, status: 'sent' as const };
            }
            if (pendingIds.has(item.clientMutationId)) {
              return { ...item, status: 'queued' as const, attempts: item.attempts + 1 };
            }
            return item;
          });
          set({ offlineQueue: updated });
          await saveOfflineQueue(updated);
          get().showToast(
            'success',
            `Synced ${pending.length} queued item${pending.length > 1 ? 's' : ''} to FleetSaathi.`
          );
          await Promise.all([
            get().refreshAuditAndIncidents(),
            get().fetchDocuments(),
          ]);
        } catch {
          const hasSos = pending.some((p) => p.kind === 'sos');
          if (retryIdx < (hasSos ? 3 : 2) && !get().simulateOffline) {
            const nextDelay = hasSos ? 1200 * (retryIdx + 1) : 2000 * Math.pow(2, retryIdx);
            await attemptSync(nextDelay, retryIdx + 1);
          } else {
            const reverted = get().offlineQueue.map((item) =>
              item.status === 'syncing'
                ? { ...item, status: 'queued' as const, attempts: item.attempts + 1 }
                : item
            );
            set({ offlineQueue: reverted });
            await saveOfflineQueue(reverted);
          }
        }
      };

      try {
        await attemptSync(0, 0);
      } finally {
        set({ syncingOfflineQueue: false });
      }
    },

    submitTripReport: async (payload) => {
      const driverToken =
        get().demo.active && get().demoTokens.driverToken
          ? get().demoTokens.driverToken
          : get().session?.token;
      const clientMutationId = payload.clientMutationId ?? createMutationId('trip');

      if (
        payload.confirm &&
        (get().offline || get().simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine))
      ) {
        await get().enqueueOfflineItem(
          'trip_report',
          `Trip Report · ${payload.truckId}`,
          {
            transcript: payload.transcript,
            language: payload.language,
            confirm: true,
            truckId: payload.truckId,
            driverId: payload.driverId,
            driverName: payload.driverName,
            clientMutationId,
          }
        );
        const synthetic: TripReport = {
          id: clientMutationId,
          tripId: payload.tripId,
          truckId: payload.truckId,
          truckNumber: get().trucks.find((t) => t.id === payload.truckId)?.number ?? 'TRUCK',
          driverId: payload.driverId ?? null,
          driverName: payload.driverName ?? 'Driver',
          routeLabel: 'Queued Offline',
          cargo: 'Freight',
          status: 'completed',
          damaged_items: { count: 0, note: 'Queued offline' },
          shortage: { count: 0, note: 'Queued offline' },
          fuel_litres: null,
          odometer_km: null,
          delay_minutes: 0,
          notes: payload.transcript,
          transcript: payload.transcript,
          language: payload.language,
          confidence: 0.8,
          needs_clarification: false,
          readback_text: 'Saved offline — will send automatically when back online.',
          parser_source: 'rules',
          createdAt: new Date().toISOString(),
          clientMutationId,
        };
        return { saved: false, queuedOffline: true, report: synthetic };
      }

      if (!payload.confirm && (get().offline || get().simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine))) {
        const readback =
          payload.language === 'hi'
            ? `ऑफ़लाइन ट्रिप रिपोर्ट: "${payload.transcript}"। सिग्नल आने पर सेव होगी। क्या यह सही है?`
            : payload.language === 'kn'
              ? `ಆಫ್‌ಲೈನ್ ಟ್ರಿಪ್ ವರದಿ: "${payload.transcript}". ಸಿಗ್ನಲ್ ಬಂದಾಗ ಕಳುಹಿಸಲಾಗುತ್ತದೆ. ಸರಿಯೇ?`
              : `Offline trip report: "${payload.transcript}". Will send when online. Correct?`;
        const preview: TripReport = {
          id: 'preview',
          tripId: payload.tripId,
          truckId: payload.truckId,
          truckNumber: get().trucks.find((t) => t.id === payload.truckId)?.number ?? 'TRUCK',
          driverId: payload.driverId ?? null,
          driverName: payload.driverName ?? 'Driver',
          routeLabel: 'Active Route',
          cargo: 'Freight',
          status: 'completed',
          damaged_items: { count: 0, note: 'Pending online parse' },
          shortage: { count: 0, note: 'Pending online parse' },
          fuel_litres: null,
          odometer_km: null,
          delay_minutes: 0,
          notes: payload.transcript,
          transcript: payload.transcript,
          language: payload.language,
          confidence: 0.85,
          needs_clarification: false,
          readback_text: readback,
          parser_source: 'rules',
          createdAt: new Date().toISOString(),
        };
        return { saved: false, queuedOffline: false, report: preview };
      }

      const res = await apiJson<{ saved: boolean; report: TripReport }>(
        `/api/trips/${encodeURIComponent(payload.tripId)}/report`,
        {
          method: 'POST',
          body: JSON.stringify({
            transcript: payload.transcript,
            language: payload.language,
            confirm: payload.confirm,
            truckId: payload.truckId,
            driverId: payload.driverId,
            driverName: payload.driverName,
            clientMutationId,
          }),
        },
        driverToken
      );
      if (res.saved) {
        set((s) => ({
          tripLogs: [res.report, ...s.tripLogs.filter((l) => l.id !== res.report.id)],
        }));
      }
      return res;
    },

    triggerSos: async (payload) => {
      const driverToken =
        get().demo.active && get().demoTokens.driverToken
          ? get().demoTokens.driverToken
          : get().session?.token;
      const clientMutationId = createMutationId('sos');
      const body = { ...payload, clientMutationId };

      if (get().offline || get().simulateOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await get().enqueueOfflineItem(
          'sos',
          `SOS · ${payload.truckNumber ?? 'Emergency'}`,
          body
        );
        return { queuedOffline: true };
      }

      try {
        const res = await apiJson<{ incident: Incident }>(
          '/api/sos',
          {
            method: 'POST',
            body: JSON.stringify(body),
          },
          driverToken
        );
        return { queuedOffline: false, incident: res.incident };
      } catch {
        set({ offline: true });
        await get().enqueueOfflineItem(
          'sos',
          `SOS · ${payload.truckNumber ?? 'Emergency'}`,
          body
        );
        return { queuedOffline: true };
      }
    },

    acknowledgeSos: async (incidentId) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ incident: Incident }>(
        `/api/sos/${encodeURIComponent(incidentId)}/acknowledge`,
        { method: 'POST' },
        token
      );
      set((s) => ({
        activeSosAlert:
          s.activeSosAlert?.id === incidentId ? null : s.activeSosAlert,
        incidents: s.incidents.map((i) => (i.id === incidentId ? res.incident : i)),
      }));
      get().showToast('success', `SOS acknowledged for ${res.incident.truckNumber}.`);
    },

    dismissSosOverlay: () => set({ activeSosAlert: null }),

    fetchDailyBriefing: async (lang) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : isManagerRole(get().session?.user.role)
            ? get().session?.token
            : undefined;
      if (!token || get().simulateOffline) return null;
      try {
        const targetLang = lang ?? get().session?.user.languages?.[0] ?? 'en';
        const res = await apiJson<{ briefing: DailyBriefing }>(
          `/api/briefing/daily?lang=${encodeURIComponent(targetLang)}`,
          undefined,
          token
        );
        set({ dailyBriefing: res.briefing });
        return res.briefing;
      } catch {
        return null;
      }
    },

    formatShareText: async (req) => {
      const token =
        get().session?.token ??
        get().demoTokens.managerToken ??
        get().demoTokens.driverToken;
      if (!token || get().offline || get().simulateOffline) {
        return {
          formattedText: req.customText ?? 'FleetSaathi Dispatch Update',
          channelHint: 'Review before sharing manually.',
        };
      }
      return apiJson<ShareFormatResponse>(
        '/api/share/format',
        {
          method: 'POST',
          body: JSON.stringify(req),
        },
        token
      );
    },

    createCustomerDelayNotice: async (payload) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ draft: CustomerDelayDraft }>(
        '/api/drafts/customer',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      );
      set((s) => ({
        customerDrafts: [res.draft, ...s.customerDrafts],
      }));
      void get().refreshAuditAndIncidents(token);
      return res.draft;
    },

    fetchDocuments: async () => {
      const token =
        get().session?.token ??
        get().demoTokens.managerToken ??
        get().demoTokens.driverToken;
      if (!token || get().simulateOffline) return get().documents;
      try {
        const res = await apiJson<{ documents: FleetDocument[] }>(
          '/api/documents',
          undefined,
          token
        );
        set({ documents: res.documents });
        return res.documents;
      } catch {
        return get().documents;
      }
    },

    uploadDocument: async (params) => {
      const token =
        get().session?.token ??
        get().demoTokens.driverToken ??
        get().demoTokens.managerToken;
      if (!token) {
        throw new Error('Please sign in to upload documents.');
      }

      const clientMutationId = createMutationId('doc');
      const shouldQueue =
        get().offline ||
        get().simulateOffline ||
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        (!params.forceUpload &&
          get().wifiOnlyUploads &&
          isCellularConnectionHint());

      if (shouldQueue) {
        const dataBase64 = params.dataUrl ?? (await fileToDataUrl(params.file));
        await get().enqueueOfflineItem(
          'doc_upload',
          `Doc · ${params.docType.replace(/_/g, ' ').toUpperCase()}`,
          {
            docType: params.docType,
            expiryDate: params.expiryDate,
            docNumber: params.docNumber,
            replaceDocId: params.replaceDocId,
            fileName: params.file.name,
            language: params.language,
            dataBase64,
            clientMutationId,
          }
        );
        return { queuedOffline: true };
      }

      const form = new FormData();
      form.append('file', params.file);
      form.append('docType', params.docType);
      form.append('expiryDate', params.expiryDate);
      if (params.docNumber) form.append('docNumber', params.docNumber);
      if (params.replaceDocId) form.append('replaceDocId', params.replaceDocId);
      form.append('language', params.language);
      form.append('clientMutationId', clientMutationId);

      try {
        const res = await fetch('/api/documents/upload', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message ?? 'Document upload failed.');
        }
        await get().fetchDocuments();
        return {
          queuedOffline: false,
          document: data.document as FleetDocument,
          exifStripped: Boolean(data.exifStripped),
        };
      } catch (err) {
        if (err instanceof TypeError) {
          const dataBase64 = params.dataUrl ?? (await fileToDataUrl(params.file));
          await get().enqueueOfflineItem(
            'doc_upload',
            `Doc · ${params.docType.replace(/_/g, ' ').toUpperCase()}`,
            {
              docType: params.docType,
              expiryDate: params.expiryDate,
              docNumber: params.docNumber,
              replaceDocId: params.replaceDocId,
              fileName: params.file.name,
              language: params.language,
              dataBase64,
              clientMutationId,
            }
          );
          return { queuedOffline: true };
        }
        throw err;
      }
    },

    deleteDocument: async (docId) => {
      const token =
        get().session?.token ??
        get().demoTokens.driverToken ??
        get().demoTokens.managerToken;
      await apiJson(
        `/api/documents/${encodeURIComponent(docId)}`,
        { method: 'DELETE' },
        token
      );
      await get().fetchDocuments();
    },

    deleteMyFiles: async () => {
      const token =
        get().session?.token ?? get().demoTokens.driverToken;
      const res = await apiJson<{ deletedCount: number }>(
        '/api/documents/my-files',
        { method: 'DELETE' },
        token
      );
      await get().fetchDocuments();
      return res.deletedCount;
    },

    reviewDocument: async (docId, decision, reason) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ document: FleetDocument }>(
        `/api/documents/${encodeURIComponent(docId)}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, reason }),
        },
        token
      );
      set((s) => ({
        documents: s.documents.map((d) =>
          d.id === docId ? res.document : d
        ),
      }));
      void get().refreshAuditAndIncidents(token);
      return res.document;
    },

    createDocumentReminderDraft: async (docId, language) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ draft: DocumentReminderDraft }>(
        `/api/documents/${encodeURIComponent(docId)}/reminder-draft`,
        {
          method: 'POST',
          body: JSON.stringify({ language }),
        },
        token
      );
      void get().refreshAuditAndIncidents(token);
      return res.draft;
    },

    attachIncidentPhotos: async (params) => {
      const token =
        get().session?.token ??
        get().demoTokens.driverToken ??
        get().demoTokens.managerToken;
      if (!token) {
        throw new Error('Please sign in to upload incident photos.');
      }
      const clientMutationId = createMutationId('photo');
      const shouldQueue =
        get().offline ||
        get().simulateOffline ||
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        (!params.forceUpload &&
          get().wifiOnlyUploads &&
          isCellularConnectionHint());

      if (shouldQueue) {
        const serializedPhotos = await Promise.all(
          params.photos.map(async (p) => ({
            fileName: p.file.name,
            caption: p.caption,
            lat: params.lat,
            lng: params.lng,
            dataBase64: p.dataUrl ?? (await fileToDataUrl(p.file)),
          }))
        );
        await get().enqueueOfflineItem(
          'incident_photo',
          `Photos (${params.photos.length}) · ${params.incidentId}`,
          {
            incidentId: params.incidentId,
            photos: serializedPhotos,
            clientMutationId,
          }
        );
        return { queuedOffline: true };
      }

      const form = new FormData();
      for (const p of params.photos) {
        form.append('photos', p.file);
      }
      form.append(
        'captions',
        JSON.stringify(params.photos.map((p) => p.caption))
      );
      form.append('language', params.language);
      form.append('clientMutationId', clientMutationId);
      if (typeof params.lat === 'number' && typeof params.lng === 'number') {
        form.append('lat', String(params.lat));
        form.append('lng', String(params.lng));
      }

      const res = await fetch(
        `/api/incidents/${encodeURIComponent(params.incidentId)}/attachments`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? 'Photo upload failed.');
      }
      set((s) => ({
        incidents: s.incidents.map((inc) =>
          inc.id === params.incidentId ? (data.incident as Incident) : inc
        ),
      }));
      void get().refreshAuditAndIncidents(token);
      return {
        queuedOffline: false,
        attachments: data.attachments as IncidentPhotoAttachment[],
      };
    },

    requestMoreIncidentPhotos: async (incidentId, note) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ incident: Incident }>(
        `/api/incidents/${encodeURIComponent(incidentId)}/request-photos`,
        {
          method: 'POST',
          body: JSON.stringify({ note }),
        },
        token
      );
      set((s) => ({
        incidents: s.incidents.map((inc) =>
          inc.id === incidentId ? res.incident : inc
        ),
      }));
      void get().refreshAuditAndIncidents(token);
      return res.incident;
    },

    describeIncidentPhoto: async (attachmentId) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ aiCaption: string; label: string }>(
        `/api/attachments/${encodeURIComponent(attachmentId)}/describe`,
        { method: 'POST' },
        token
      );
      set((s) => ({
        incidents: s.incidents.map((inc) => ({
          ...inc,
          attachments: inc.attachments?.map((a) =>
            a.id === attachmentId ? { ...a, aiCaption: res.aiCaption } : a
          ),
        })),
      }));
      return res;
    },

    fetchCallbacks: async () => {
      const token =
        get().session?.token ??
        get().demoTokens.managerToken ??
        get().demoTokens.driverToken;
      if (!token || get().simulateOffline) return get().callbacks;
      try {
        const res = await apiJson<{ callbacks: CallbackRequest[] }>(
          '/api/callbacks',
          undefined,
          token
        );
        set({ callbacks: res.callbacks });
        return res.callbacks;
      } catch {
        return get().callbacks;
      }
    },

    createCallbackRequest: async (payload) => {
      const token =
        get().session?.token ?? get().demoTokens.driverToken;
      const res = await apiJson<{ callback: CallbackRequest }>(
        '/api/callbacks',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        token
      );
      set((s) => ({
        callbacks: [
          res.callback,
          ...s.callbacks.filter((c) => c.id !== res.callback.id),
        ],
      }));
      return res.callback;
    },

    markCallbackDone: async (id) => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : get().session?.token;
      const res = await apiJson<{ callback: CallbackRequest }>(
        `/api/callbacks/${encodeURIComponent(id)}/done`,
        { method: 'POST' },
        token
      );
      set((s) => ({
        callbacks: s.callbacks.map((c) => (c.id === id ? res.callback : c)),
      }));
      void get().refreshAuditAndIncidents(token);
      return res.callback;
    },

    fetchNotifications: async () => {
      const token =
        get().session?.token ?? get().demoTokens.driverToken;
      if (!token || get().simulateOffline) return get().driverNotifications;
      try {
        const res = await apiJson<{ notifications: DriverNotification[] }>(
          '/api/notifications',
          undefined,
          token
        );
        set({ driverNotifications: res.notifications });
        return res.notifications;
      } catch {
        return get().driverNotifications;
      }
    },

    dismissNotification: (id) => {
      set((s) => ({
        driverNotifications: s.driverNotifications.filter((n) => n.id !== id),
      }));
    },

    fetchTripLogs: async () => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : isManagerRole(get().session?.user.role)
            ? get().session?.token
            : undefined;
      if (!token || get().simulateOffline) return get().tripLogs;
      try {
        const res = await apiJson<{ logs: TripReport[] }>(
          '/api/trips/logs',
          undefined,
          token
        );
        set({ tripLogs: res.logs });
        return res.logs;
      } catch {
        return get().tripLogs;
      }
    },

    fetchScorecard: async () => {
      const token =
        get().demo.active && get().demoTokens.managerToken
          ? get().demoTokens.managerToken
          : isManagerRole(get().session?.user.role)
            ? get().session?.token
            : undefined;
      if (!token || get().simulateOffline) return get().scorecard;
      try {
        const res = await apiJson<{ insights: DriverSupportInsight[] }>(
          '/api/scorecard',
          undefined,
          token
        );
        set({ scorecard: res.insights });
        return res.insights;
      } catch {
        return get().scorecard;
      }
    },

    setDemoState: (patch) =>
      set((s) => ({ demo: { ...s.demo, ...patch } })),

    startBackendDemo: async () => {
      const data = await apiJson<{
        status: string;
        active: boolean;
        driverToken?: string;
        managerToken?: string;
      }>('/api/demo/run', { method: 'POST' });
      const tokens = {
        driverToken: data.driverToken,
        managerToken: data.managerToken,
      };
      set({ demoTokens: tokens });
      await get().bootstrap();
      if (tokens.managerToken) {
        await get().refreshAuditAndIncidents(tokens.managerToken);
      }
      return tokens;
    },

    resetBackendDemo: async () => {
      await apiJson('/api/demo/reset', { method: 'POST' });
      const session = get().session;
      set({
        outreachBanner: null,
        demoTokens: {},
        demo: {
          active: false,
          step: 0,
          paused: false,
          caption: '',
          showComparison: false,
        },
        view: session
          ? session.user.role === 'driver'
            ? 'driver'
            : 'manager'
          : 'login',
      });
      await get().bootstrap();
    },
  };
});

