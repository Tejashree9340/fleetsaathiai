export type Language =
  | 'hi'
  | 'kn'
  | 'en'
  | 'ta'
  | 'te'
  | 'mr'
  | 'ml'
  | 'bn'
  | 'gu'
  | 'pa';

export type AuthRole = 'driver' | 'fleet_manager' | 'corporate' | 'other';

export interface AuthUser {
  id: string;
  name: string;
  role: AuthRole;
  companyName?: string;
  phone?: string;
  truckCount?: '1-5' | '6-20' | '21-50' | '50+';
  languages: Language[];
  email?: string;
  avatar?: string;
  authProvider?: 'guest' | 'google';
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export type UserRole =
  | 'driver'
  | 'fleet_owner'
  | 'transport_manager'
  | 'dispatcher'
  | 'other';

export interface UserProfile {
  name: string;
  role: UserRole;
  truckCount?: '1-5' | '6-20' | '21-50' | '50+';
  languages: Language[];
  completed: boolean;
}

export type TruckStatus =
  | 'moving'
  | 'idle'
  | 'delayed'
  | 'breakdown'
  | 'replacement_en_route';

export type IssueType =
  | 'breakdown'
  | 'driver_unavailable'
  | 'delay'
  | 'missing_goods'
  | 'accident'
  | 'sos'
  | 'other';

export type Urgency = 'low' | 'medium' | 'high' | 'critical';

export type IncidentStatus =
  | 'open'
  | 'replacement_pending'
  | 'outreach_in_progress'
  | 'replacement_confirmed'
  | 'escalated'
  | 'resolved';

export interface GeoPoint {
  lat: number;
  lng: number;
  x: number;
  y: number;
}

export interface CityNode {
  id: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  x: number;
  y: number;
  isHub?: boolean;
  highways: string[];
}

export interface CorridorEdge {
  id: string;
  from: string;
  to: string;
  highway: string;
  distanceKm: number;
  waypoints: [number, number][];
  points: [number, number][];
}

export interface RouteGraph {
  viewBox: { width: number; height: number };
  cities: CityNode[];
  corridors: CorridorEdge[];
}

export interface Trip {
  id: string;
  origin: string;
  destination: string;
  routeCorridorId: string;
  cargo: string;
  etaMinutes: number;
  progress: number;
  direction: 1 | -1;
}

export interface TruckPosition {
  lat: number;
  lng: number;
  x: number;
  y: number;
  headingDeg: number;
  trail: GeoPoint[];
}

export interface Truck {
  id: string;
  number: string;
  type: string;
  capacityTons: number;
  status: TruckStatus;
  driverId: string | null;
  trip: Trip | null;
  position: TruckPosition;
  replacementRoute?: {
    from: { lat: number; lng: number; x: number; y: number; city: string };
    to: { lat: number; lng: number; x: number; y: number; city: string };
    driverName: string;
    progress: number;
  };
  lastUpdated: string;
}

export type DriverStatus =
  | 'on_trip'
  | 'available'
  | 'off_duty'
  | 'outreach_calling'
  | 'assigned_replacement';

export interface Driver {
  id: string;
  name: string;
  phone: string;
  languages: Language[];
  status: DriverStatus;
  hoursDrivenToday: number;
  homeCity: string;
  location: { lat: number; lng: number; x: number; y: number; city: string };
  truckId: string | null;
}

export interface VoiceParseResult {
  driver: Driver | null;
  truck: Truck | null;
  trip: Trip | null;
  location: string;
  locationCoords: GeoPoint;
  issue_type: IssueType;
  urgency: Urgency;
  summary_english: string;
  needs_human: boolean;
  confidence: number;
  readback_text: string;
  readback_language: Language;
  parser_source: 'gemini' | 'rules';
}

export interface Incident {
  id: string;
  incidentNumber?: number;
  truckId: string;
  truckNumber: string;
  driverId: string | null;
  driverName: string;
  language: Language;
  transcript: string;
  location: string;
  locationCoords: GeoPoint;
  issue_type: IssueType;
  urgency: Urgency;
  summary_english: string;
  needs_human: boolean;
  escalation_reason?: string;
  confidence: number;
  status: IncidentStatus;
  assignedReplacementDriverId?: string;
  assignedReplacementDriverName?: string;
  outreachCandidateId?: string;
  outreachState?: 'idle' | 'calling' | 'accepted' | 'declined';
  rejectedDriverIds?: string[];
  createdAt: string;
  resolvedAt?: string;
  tripSummary?: string;
  suggestedSteps: string[];
  attachments?: IncidentPhotoAttachment[];
  photoRequestedAt?: string;
  photoRequestNote?: string;
}

export interface IncidentPhotoAttachment {
  id: string;
  incidentId: string;
  truckId: string;
  uploadedByUserId?: string;
  driverId?: string | null;
  caption: string;
  aiCaption?: string;
  mimeType: string;
  fileSize: number;
  fileName: string;
  createdAt: string;
  location?: {
    lat: number;
    lng: number;
  };
}

export interface CallbackRequest {
  id: string;
  driverId: string | null;
  userId?: string;
  driverName: string;
  truckNumber: string;
  phone: string;
  reason: string;
  preferredTime: string;
  note?: string;
  status: 'pending' | 'done';
  createdAt: string;
  completedAt?: string;
  completedBy?: string;
}

export interface DriverNotification {
  id: string;
  driverId?: string | null;
  userId?: string;
  kind: 'document_verified' | 'document_rejected' | 'photo_requested';
  title: string;
  message: string;
  incidentId?: string;
  documentId?: string;
  createdAt: string;
}

export interface ReplacementCandidate {
  driver: Driver;
  score: number;
  distanceKm: number;
  languageMatch: boolean;
  reason: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  targetId: string;
  details: string;
  category:
    | 'voice'
    | 'incident'
    | 'dispatch'
    | 'safety'
    | 'demo'
    | 'auth'
    | 'agent'
    | 'documents';
  source?: 'voice' | 'ui' | 'system';
  transcript?: string;
  parsedIntent?: string;
  outcome?: string;
}

export interface FleetMetrics {
  incidentsToday: number;
  avgResolutionMinutes: number;
  managerMinutesSaved: number;
  openCriticalIncidents: number;
  trucksMoving: number;
  trucksIdle: number;
  trucksDelayed: number;
  trucksBreakdown: number;
  trucksReplacement: number;
}

export interface AgentAction {
  type:
    | 'none'
    | 'filter_map'
    | 'focus_truck'
    | 'fit_all'
    | 'approve_top_replacement'
    | 'escalate_latest'
    | 'open_tab';
  payload?: Record<string, string>;
}

export interface AgentCommandResponse {
  reply_text: string;
  spoken_language: Language;
  action: AgentAction;
  source: 'gemini' | 'rules';
}

export interface CustomerDraft {
  id: string;
  truckNumber: string;
  customerName: string;
  etaMinutes: number;
  message: string;
  createdAt: string;
  status: 'draft_ready';
}

export type SaathiIntent =
  | 'filter_trucks'
  | 'locate_truck'
  | 'summarize_today'
  | 'open_incident'
  | 'open_latest_critical'
  | 'find_available_drivers'
  | 'zoom_city'
  | 'fit_all'
  | 'time_saved_metrics'
  | 'approve_replacement'
  | 'reject_replacement'
  | 'escalate_incident'
  | 'call_driver'
  | 'resolve_incident'
  | 'draft_customer_delay'
  | 'brief_me'
  | 'check_documents'
  | 'confirm_action'
  | 'cancel_action'
  | 'undo_action'
  | 'clarify'
  | 'refuse_safety'
  | 'unknown';

export interface SaathiActionPreview {
  title: string;
  description: string;
  targetLabel: string;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface SaathiClientEffect {
  type:
    | 'none'
    | 'filter_map'
    | 'focus_truck'
    | 'zoom_city'
    | 'fit_all'
    | 'open_incident'
    | 'open_tab'
    | 'call_driver'
    | 'refresh_state';
  payload?: Record<string, string | number>;
}

export interface AssistantCommandResponse {
  intent: SaathiIntent;
  params: Record<string, unknown>;
  reply_text: string;
  spoken_language: Language;
  requires_confirmation: boolean;
  action_preview: SaathiActionPreview | null;
  confirmation_token?: string;
  expires_at?: number;
  clarification_needed?: boolean;
  undo_token?: string;
  undo_expires_at?: number;
  customer_draft?: CustomerDraft;
  available_drivers?: ReplacementCandidate[];
  client_effect?: SaathiClientEffect;
  source: 'gemini' | 'rules';
  executed?: boolean;
  expired?: boolean;
}

export type PlaceCategory = 'fuel' | 'hotel' | 'hospital' | 'parking';

export interface NearbyPlace {
  id: string;
  name: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  distanceKm: number;
  address?: string;
  corridorId?: string;
  highway?: string;
  phone?: string;
  openNow?: boolean | null;
  openingHoursText?: string;
}

export interface PlacesResponse {
  places: NearbyPlace[];
  source: 'overpass' | 'offline_sample';
  cached: boolean;
  radiusKm: number;
  attribution: string;
}

export interface DriverSelectedPlaceHighlight {
  id: string;
  truckId: string;
  truckNumber: string;
  driverName: string;
  reason: 'hospital' | 'breakdown';
  driverLat: number;
  driverLng: number;
  place: NearbyPlace;
  createdAt: string;
}

export type DriverAssistantIntent =
  | 'nearest_fuel'
  | 'nearest_hospital'
  | 'nearest_hotel'
  | 'nearest_parking'
  | 'locate_pickup'
  | 'locate_drop'
  | 'drop_distance'
  | 'navigate_place'
  | 'confirm_hospital_alert'
  | 'cancel_hospital_alert'
  | 'check_documents'
  | 'sos_trigger'
  | 'clarify'
  | 'unknown';

export interface DriverAssistantResponse {
  intent: DriverAssistantIntent;
  reply_text: string;
  spoken_language: Language;
  place?: NearbyPlace;
  places?: NearbyPlace[];
  requires_manager_alert_confirmation?: boolean;
  pending_alert_payload?: {
    issue_type: IssueType;
    urgency: Urgency;
    summary_english: string;
    readback_text: string;
    location: string;
    place?: NearbyPlace;
  };
  client_effect?: {
    type:
      | 'none'
      | 'fly_place'
      | 'fly_pickup'
      | 'fly_drop'
      | 'navigate_place'
      | 'trigger_hospital_incident';
    payload?: Record<string, unknown>;
  };
  source: 'gemini' | 'rules';
}

export interface ApiErrorShape {
  error: {
    code: string;
    message: string;
  };
}

export interface TripReport {
  id: string;
  tripId: string;
  truckId: string;
  truckNumber: string;
  driverId: string | null;
  driverName: string;
  routeLabel: string;
  cargo: string;
  status: 'completed';
  damaged_items: {
    count: number;
    note: string;
  };
  shortage: {
    count: number;
    note: string;
  };
  fuel_litres: number | null;
  odometer_km: number | null;
  delay_minutes: number;
  notes: string;
  transcript: string;
  language: Language;
  confidence: number;
  needs_clarification: boolean;
  clarifying_question?: string;
  readback_text: string;
  parser_source: 'gemini' | 'rules';
  createdAt: string;
  clientMutationId?: string;
}

export type DocumentType =
  | 'driving_licence'
  | 'rc'
  | 'insurance'
  | 'permit'
  | 'fitness_certificate'
  | 'puc'
  | 'other';

export type DocumentStatus = 'valid' | 'expiring_soon' | 'expired' | 'missing';

export interface FleetDocument {
  id: string;
  ownerType: 'driver' | 'truck';
  ownerId: string;
  ownerName: string;
  truckId?: string;
  truckNumber?: string;
  driverId?: string;
  driverName?: string;
  docType: DocumentType;
  docNumber: string;
  expiryDate: string;
  daysRemaining: number;
  status: DocumentStatus;
  uploadedByUserId?: string;
  uploadedAt?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  hasFile?: boolean;
  verificationStatus?: 'pending' | 'verified' | 'rejected';
  verificationReason?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  isSample?: boolean;
}

export interface DocumentReminderDraft {
  id: string;
  documentId: string;
  recipientName: string;
  docType: DocumentType;
  truckNumber?: string;
  expiryDate: string;
  language: Language;
  message: string;
  createdAt: string;
  status: 'draft_ready';
}

export interface DailyBriefing {
  generatedAt: string;
  language: Language;
  incidentsYesterdayTotal: number;
  incidentsByType: Record<string, number>;
  incidentsByUrgency: Record<string, number>;
  tripsCompleted: number;
  delayedTrucks: number;
  openCriticalItems: number;
  expiringDocsCount: number;
  expiredDocsCount: number;
  minutesSaved: number;
  summaryText: string;
  isEmpty: boolean;
}

export interface ShareFormatRequest {
  kind: 'incident' | 'trip_log' | 'briefing' | 'customer_draft';
  incidentId?: string;
  tripReportId?: string;
  language?: Language;
  customText?: string;
  truckNumber?: string;
}

export interface ShareFormatResponse {
  formattedText: string;
  channelHint: string;
}

export interface CustomerDelayDraft extends CustomerDraft {
  language: Language;
  reason: string;
  cargo: string;
  source: 'gemini' | 'rules';
}

export interface DriverSupportInsight {
  driverId: string;
  driverName: string;
  homeCity: string;
  languages: Language[];
  tripsCompleted: number;
  onTimeRatePct: number;
  incidentsReported: number;
  avgIncidentHandlingMinutes: number;
  documentsStatus: {
    valid: number;
    expiringSoon: number;
    expired: number;
  };
  supportNote: string;
}

export interface SyncBatchItem {
  clientMutationId: string;
  kind: 'incident' | 'trip_report' | 'sos' | 'doc_upload' | 'incident_photo';
  createdAt: string;
  payload: Record<string, unknown>;
}

export interface SyncBatchResponse {
  results: Array<{
    clientMutationId: string;
    status: 'synced' | 'duplicate' | 'error';
    message?: string;
  }>;
}

