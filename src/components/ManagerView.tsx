import {
  AlertOctagon,
  Award,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ClipboardList,
  Cross,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileWarning,
  Fuel,
  HeartHandshake,
  Lock,
  MessageSquare,
  Mic,
  Pause,
  PhoneCall,
  Play,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  SunMedium,
  Ticket,
  UserCheck,
  UtensilsCrossed,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import {
  CustomerDelayDraft,
  DocumentReminderDraft,
  FleetDocument,
  Incident,
  Language,
  NearbyPlace,
  TripReport,
  Truck,
} from '../../shared/types';
import { ISSUE_DISPLAY, SPEECH_LOCALE } from '../i18n/driverStrings';
import { ManagerTab, useFleetStore } from '../store/useFleetStore';
import { FleetMap } from './FleetMap';
import { ManagerSosOverlay } from './ManagerSosOverlay';
import { ProtectedMedia } from './ProtectedMedia';
import { SaathiAssistant } from './SaathiAssistant';
import { ShareModal } from './ShareModal';
import { TruckProgressLoader } from './TruckAnimations';
import { VoiceAgentPanel } from './VoiceAgentPanel';

function AnimatedCounter({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const start = display;
    const diff = value - start;
    if (diff === 0) return;
    const duration = 380;
    const startTime = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(start + diff * eased));
      if (t < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <span className="font-mono tabular-nums">
      {display}
      {suffix}
    </span>
  );
}

const URGENCY_STYLES: Record<
  Incident['urgency'],
  { text: string; bg: string; label: string }
> = {
  critical: {
    text: 'text-red-600 dark:text-red-400',
    bg: 'bg-red-600/12',
    label: 'Critical',
  },
  high: {
    text: 'text-orange-600 dark:text-orange-400',
    bg: 'bg-orange-500/12',
    label: 'High',
  },
  medium: {
    text: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-500/12',
    label: 'Medium',
  },
  low: {
    text: 'text-teal-700 dark:text-teal-400',
    bg: 'bg-teal-600/12',
    label: 'Low',
  },
};

export function ManagerView() {
  const managerTab = useFleetStore((s) => s.managerTab);
  const setManagerTab = useFleetStore((s) => s.setManagerTab);
  const metrics = useFleetStore((s) => s.metrics);
  const trucks = useFleetStore((s) => s.trucks);
  const drivers = useFleetStore((s) => s.drivers);
  const incidents = useFleetStore((s) => s.incidents);
  const audit = useFleetStore((s) => s.audit);
  const selectedTruckId = useFleetStore((s) => s.selectedTruckId);
  const setSelectedTruckId = useFleetStore((s) => s.setSelectedTruckId);
  const selectedIncidentId = useFleetStore((s) => s.selectedIncidentId);
  const setSelectedIncidentId = useFleetStore((s) => s.setSelectedIncidentId);
  const replacementsByIncident = useFleetStore((s) => s.replacementsByIncident);
  const outreachBanner = useFleetStore((s) => s.outreachBanner);
  const approveReplacement = useFleetStore((s) => s.approveReplacement);
  const rejectCandidate = useFleetStore((s) => s.rejectCandidate);
  const escalateIncident = useFleetStore((s) => s.escalateIncident);
  const resolveIncident = useFleetStore((s) => s.resolveIncident);
  const triggerFlyToTruck = useFleetStore((s) => s.triggerFlyToTruck);
  const downloadRecordsCsv = useFleetStore((s) => s.downloadRecordsCsv);
  const fetchNearbyPlaces = useFleetStore((s) => s.fetchNearbyPlaces);
  const tripLogs = useFleetStore((s) => s.tripLogs);
  const documents = useFleetStore((s) => s.documents);
  const scorecard = useFleetStore((s) => s.scorecard);
  const dailyBriefing = useFleetStore((s) => s.dailyBriefing);
  const fetchDailyBriefing = useFleetStore((s) => s.fetchDailyBriefing);
  const formatShareText = useFleetStore((s) => s.formatShareText);
  const createCustomerDelayNotice = useFleetStore((s) => s.createCustomerDelayNotice);
  const fetchDocuments = useFleetStore((s) => s.fetchDocuments);
  const createDocumentReminderDraft = useFleetStore(
    (s) => s.createDocumentReminderDraft
  );
  const fetchTripLogs = useFleetStore((s) => s.fetchTripLogs);
  const fetchScorecard = useFleetStore((s) => s.fetchScorecard);
  const showToast = useFleetStore((s) => s.showToast);
  const session = useFleetStore((s) => s.session);
  const profile = useFleetStore((s) => s.profile);
  const loading = useFleetStore((s) => s.loading);
  const geminiEnabled = useFleetStore((s) => s.geminiEnabled);
  const callbacks = useFleetStore((s) => s.callbacks);
  const fetchCallbacks = useFleetStore((s) => s.fetchCallbacks);
  const markCallbackDone = useFleetStore((s) => s.markCallbackDone);
  const reviewDocument = useFleetStore((s) => s.reviewDocument);
  const requestMoreIncidentPhotos = useFleetStore(
    (s) => s.requestMoreIncidentPhotos
  );
  const describeIncidentPhoto = useFleetStore((s) => s.describeIncidentPhoto);

  const [fleetSearch, setFleetSearch] = useState('');
  const [simulateDeclineNext, setSimulateDeclineNext] = useState(false);
  const [breakdownSupportStops, setBreakdownSupportStops] = useState<
    NearbyPlace[]
  >([]);

  const [briefingLang, setBriefingLang] = useState<Language>(
    session?.user.languages?.[0] ?? 'en'
  );
  const [briefingSpeaking, setBriefingSpeaking] = useState(false);

  const [shareModalState, setShareModalState] = useState<{
    open: boolean;
    title: string;
    text: string;
    hint?: string;
  }>({ open: false, title: '', text: '' });

  const [customerDraftModal, setCustomerDraftModal] = useState<{
    draft: CustomerDelayDraft;
    text: string;
    truckId: string;
    incidentId?: string;
  } | null>(null);
  const [creatingCustomerDraft, setCreatingCustomerDraft] = useState(false);

  const [docReminderModal, setDocReminderModal] = useState<{
    draft: DocumentReminderDraft;
    text: string;
    doc: FleetDocument;
  } | null>(null);

  const [tripLogFilter, setTripLogFilter] = useState<'all' | 'issues' | 'delayed'>('all');
  const [selectedTripLog, setSelectedTripLog] = useState<TripReport | null>(null);
  const [docFilter, setDocFilter] = useState<
    'all' | 'expiring_soon' | 'expired' | 'valid' | 'missing'
  >('all');
  const [docViewerModal, setDocViewerModal] = useState<FleetDocument | null>(null);
  const [docViewerZoom, setDocViewerZoom] = useState<1 | 1.25 | 1.5 | 2>(1);
  const [rejectingDocId, setRejectingDocId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [photoLightbox, setPhotoLightbox] = useState<{
    incidentId: string;
    attachmentId: string;
  } | null>(null);
  const [photoReqNote, setPhotoReqNote] = useState('');
  const [describingPhotoId, setDescribingPhotoId] = useState<string | null>(null);
  const [requestingPhotosId, setRequestingPhotosId] = useState<string | null>(null);

  const getDriverPhone = (
    driverId?: string | null,
    driverName?: string,
    truckId?: string
  ): string | undefined => {
    const match = drivers.find(
      (d) =>
        (driverId && d.id === driverId) ||
        (truckId && d.truckId === truckId) ||
        (driverName && d.name.toLowerCase() === driverName.toLowerCase())
    );
    return match?.phone;
  };

  const escalatedIncidents = useMemo(
    () =>
      incidents.filter(
        (i) => i.needs_human && i.status !== 'resolved'
      ),
    [incidents]
  );

  const activeIncidents = useMemo(
    () => incidents.filter((i) => i.status !== 'resolved'),
    [incidents]
  );

  const selectedIncident = useMemo(
    () =>
      incidents.find((i) => i.id === selectedIncidentId) ??
      activeIncidents[0] ??
      null,
    [incidents, selectedIncidentId, activeIncidents]
  );

  const selectedTruck: Truck | null = useMemo(
    () => trucks.find((t) => t.id === selectedTruckId) ?? null,
    [trucks, selectedTruckId]
  );

  const selectedTruckDriver = useMemo(() => {
    if (!selectedTruck?.driverId) return null;
    return drivers.find((d) => d.id === selectedTruck.driverId) ?? null;
  }, [selectedTruck, drivers]);

  const selectedTruckIncidents = useMemo(() => {
    if (!selectedTruck) return [];
    return incidents.filter((i) => i.truckId === selectedTruck.id);
  }, [selectedTruck, incidents]);

  const candidates = selectedIncident
    ? replacementsByIncident[selectedIncident.id] ?? []
    : [];

  useEffect(() => {
    if (!selectedIncident || selectedIncident.issue_type !== 'breakdown') {
      setBreakdownSupportStops([]);
      return;
    }
    let cancelled = false;
    void fetchNearbyPlaces({
      lat: selectedIncident.locationCoords.lat,
      lng: selectedIncident.locationCoords.lng,
      radiusKm: 15,
      types: ['fuel', 'hotel', 'hospital'],
    })
      .then((res) => {
        if (cancelled) return;
        const picked: NearbyPlace[] = [];
        for (const cat of ['fuel', 'hotel', 'hospital'] as const) {
          const match = res.places.find((p) => p.category === cat);
          if (match) picked.push(match);
        }
        setBreakdownSupportStops(picked);
      })
      .catch(() => {
        if (!cancelled) setBreakdownSupportStops([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedIncident?.id, selectedIncident?.issue_type]);

  const filteredTrucks = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    if (!q) return trucks;
    return trucks.filter(
      (t) =>
        t.number.toLowerCase().includes(q) ||
        t.type.toLowerCase().includes(q) ||
        t.trip?.origin.toLowerCase().includes(q) ||
        t.trip?.destination.toLowerCase().includes(q) ||
        t.trip?.cargo.toLowerCase().includes(q)
    );
  }, [trucks, fleetSearch]);

  useEffect(() => {
    void fetchDailyBriefing(briefingLang);
    void fetchDocuments();
    void fetchTripLogs();
    void fetchScorecard();
    void fetchCallbacks();
  }, [briefingLang]);

  const docStats = useMemo(() => {
    let expiringSoon = 0;
    let expired = 0;
    let missing = 0;
    for (const d of documents) {
      if (d.status === 'expiring_soon') expiringSoon++;
      else if (d.status === 'expired') expired++;
      else if (d.status === 'missing') missing++;
    }
    return { expiringSoon, expired, missing };
  }, [documents]);

  const pendingCallbacksCount = useMemo(
    () => callbacks.filter((c) => c.status === 'pending').length,
    [callbacks]
  );

  const activeLightboxContext = useMemo(() => {
    if (!photoLightbox) return null;
    const inc = incidents.find((i) => i.id === photoLightbox.incidentId);
    const att = inc?.attachments?.find((a) => a.id === photoLightbox.attachmentId);
    if (!inc || !att) return null;
    return { incident: inc, attachment: att };
  }, [photoLightbox, incidents]);

  const filteredTripLogs = useMemo(() => {
    if (tripLogFilter === 'issues') {
      return tripLogs.filter(
        (l) => l.damaged_items.count > 0 || l.shortage.count > 0
      );
    }
    if (tripLogFilter === 'delayed') {
      return tripLogs.filter((l) => l.delay_minutes > 0);
    }
    return tripLogs;
  }, [tripLogs, tripLogFilter]);

  const filteredDocuments = useMemo(() => {
    if (docFilter === 'all') return documents;
    return documents.filter((d) => d.status === docFilter);
  }, [documents, docFilter]);

  const openShareFor = async (
    title: string,
    req: Parameters<typeof formatShareText>[0]
  ) => {
    const res = await formatShareText(req);
    setShareModalState({
      open: true,
      title,
      text: res.formattedText,
      hint: res.channelHint,
    });
  };

  const openCustomerDraftEditor = async (params: {
    truckId: string;
    truckNumber?: string;
    incidentId?: string;
    language: Language;
  }) => {
    setCreatingCustomerDraft(true);
    try {
      const draft = await createCustomerDelayNotice({
        truckId: params.truckId,
        truckNumber: params.truckNumber,
        incidentId: params.incidentId,
        language: params.language,
      });
      setCustomerDraftModal({
        draft,
        text: draft.message,
        truckId: params.truckId,
        incidentId: params.incidentId,
      });
    } finally {
      setCreatingCustomerDraft(false);
    }
  };

  const toggleBriefingSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (briefingSpeaking) {
      window.speechSynthesis.cancel();
      setBriefingSpeaking(false);
      return;
    }
    if (!dailyBriefing) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(dailyBriefing.summaryText);
      u.lang = SPEECH_LOCALE[briefingLang] ?? 'en-IN';
      u.rate = 0.96;
      u.onend = () => setBriefingSpeaking(false);
      u.onerror = () => setBriefingSpeaking(false);
      setBriefingSpeaking(true);
      window.speechSynthesis.speak(u);
    } catch {
      setBriefingSpeaking(false);
    }
  };

  const tabs: Array<{ id: ManagerTab; label: string }> = [
    { id: 'map', label: 'Live Map' },
    { id: 'incidents', label: `Incidents (${activeIncidents.length})` },
    { id: 'callbacks', label: `Callbacks (${pendingCallbacksCount})` },
    { id: 'fleet', label: `Fleet Table (${trucks.length})` },
    { id: 'trip_logs', label: `Trip Logs (${tripLogs.length})` },
    {
      id: 'documents',
      label: `Documents (${docStats.expiringSoon + docStats.expired} alert)`,
    },
    { id: 'scorecard', label: 'Support Insights' },
    { id: 'audit', label: `Audit Trail (${audit.length})` },
    { id: 'records', label: 'Records (CSV)' },
  ];

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {(session?.user.name || profile?.name) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm sm:text-base font-semibold text-zinc-800 dark:text-zinc-200">
            Namaste,{' '}
            <span className="text-amber-600 dark:text-amber-400">
              {session?.user.name ?? profile?.name}
            </span>
            {session?.user.role === 'corporate'
              ? ` · Company Corporate${session.user.companyName ? ` (${session.user.companyName})` : ''}`
              : session?.user.companyName
                ? ` · ${session.user.companyName}`
                : ''}
            {(session?.user.truckCount ?? profile?.truckCount)
              ? ` · Managing ${session?.user.truckCount ?? profile?.truckCount} trucks`
              : ''}
          </p>
          <span className="text-xs font-mono text-teal-700 dark:text-teal-400">
            Role-Locked: Manager / Corporate Workspace
          </span>
        </div>
      )}

      {/* Manager / Corporate Voice AI Agent */}
      <VoiceAgentPanel role={session?.user.role ?? 'fleet_manager'} />

      {/* Mandatory Red Escalation Banner */}
      <AnimatePresence>
        {escalatedIncidents.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            role="alert"
            className="rounded-2xl bg-red-600 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md"
          >
            <div className="flex items-start gap-3">
              <AlertOctagon className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold text-sm sm:text-base">
                  Immediate Human Attention Required ({escalatedIncidents.length})
                </p>
                <p className="text-xs sm:text-sm text-red-100 mt-0.5">
                  {escalatedIncidents[0].truckNumber} · {escalatedIncidents[0].summary_english}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setManagerTab('map');
                  setSelectedIncidentId(escalatedIncidents[0].id);
                  triggerFlyToTruck(escalatedIncidents[0].truckId);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-red-700 font-bold text-xs sm:text-sm whitespace-nowrap hover:bg-red-50 transition-colors"
              >
                Inspect Case
              </button>
              <button
                type="button"
                onClick={() => resolveIncident(escalatedIncidents[0].id)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-white/40 text-white font-semibold text-xs sm:text-sm whitespace-nowrap hover:bg-red-700 transition-colors"
              >
                Mark Handled
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Metrics Strip */}
      <section
        aria-label="Fleet live metrics"
        className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4"
      >
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Incidents Today
          </span>
          <div className="mt-1.5 text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            <AnimatedCounter value={metrics.incidentsToday} />
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Avg Resolution Time
          </span>
          <div className="mt-1.5 text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            <AnimatedCounter value={metrics.avgResolutionMinutes} suffix="m" />
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Manager Mins Saved
          </span>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 dark:text-teal-400">
            <AnimatedCounter value={metrics.managerMinutesSaved} suffix="m" />
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Open Critical Cases
          </span>
          <div
            className={`mt-1.5 text-2xl font-bold ${
              metrics.openCriticalIncidents > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-zinc-900 dark:text-zinc-50'
            }`}
          >
            <AnimatedCounter value={metrics.openCriticalIncidents} />
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Fleet Status (24)
          </span>
          <div className="mt-2 flex items-center gap-2.5 text-xs font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
            <span className="text-teal-700 dark:text-teal-400 font-semibold">
              {metrics.trucksMoving} moving
            </span>
            <span aria-hidden="true">·</span>
            <span>{metrics.trucksIdle} idle</span>
            <span aria-hidden="true">·</span>
            <span className="text-orange-600 dark:text-orange-400">
              {metrics.trucksDelayed} delay
            </span>
          </div>
        </div>
      </section>

      {/* Manager Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
        <div role="tablist" aria-label="Manager sections" className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const active = managerTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setManagerTab(tab.id)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-stone-200/70 dark:hover:bg-zinc-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void downloadRecordsCsv()}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-xs sm:text-sm font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
      </div>

      {/* TAB 1: LIVE MAP + DAILY BRIEFING + DOC ALERTS + INCIDENT FEED */}
      {managerTab === 'map' && (
        <div className="space-y-6">
          {/* Good Morning Daily Briefing + Document Expiry Alert Strip */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <section className="xl:col-span-8 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <SunMedium className="w-5 h-5 text-amber-500 shrink-0" />
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                      Good Morning · Daily Fleet Briefing
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Computed live from today&apos;s incidents, trip logs, and document expiry checks
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg bg-stone-100 dark:bg-[#14181C] p-0.5 border border-stone-200 dark:border-zinc-800">
                    {(['en', 'hi', 'kn'] as const).map((lng) => (
                      <button
                        key={lng}
                        type="button"
                        onClick={() => setBriefingLang(lng)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold uppercase ${
                          briefingLang === lng
                            ? 'bg-amber-500 text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {lng}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={toggleBriefingSpeech}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    {briefingSpeaking ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>{briefingSpeaking ? 'Pause Audio' : 'Play Briefing'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void openShareFor('Share Daily Fleet Briefing', {
                        kind: 'briefing',
                        language: briefingLang,
                      })
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800"
                  >
                    <Share2 className="w-3.5 h-3.5 text-amber-500" />
                    <span>Share briefing</span>
                  </button>
                </div>
              </div>

              <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed bg-stone-50 dark:bg-[#14181C] rounded-xl p-3.5 border border-stone-200 dark:border-zinc-800">
                {dailyBriefing?.summaryText ?? 'Loading daily briefing summary...'}
              </p>
            </section>

            {/* Expiring Documents Strip */}
            <section className="xl:col-span-4 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 sm:p-5 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileWarning className="w-5 h-5 text-orange-500 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                    Document Expiry Alerts
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setManagerTab('documents')}
                  className="text-xs font-bold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Open Documents
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setDocFilter('expired');
                    setManagerTab('documents');
                  }}
                  className="rounded-xl border border-red-500/40 bg-red-600/10 p-3 hover:bg-red-600/15 transition-colors"
                >
                  <span className="block font-mono text-2xl font-black text-red-600 dark:text-red-400 tabular-nums">
                    {docStats.expired}
                  </span>
                  <span className="text-xs font-semibold text-red-700 dark:text-red-300">
                    Expired
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocFilter('expiring_soon');
                    setManagerTab('documents');
                  }}
                  className="rounded-xl border border-orange-500/40 bg-orange-500/10 p-3 hover:bg-orange-500/15 transition-colors"
                >
                  <span className="block font-mono text-2xl font-black text-orange-600 dark:text-orange-400 tabular-nums">
                    {docStats.expiringSoon}
                  </span>
                  <span className="text-xs font-semibold text-orange-700 dark:text-orange-300">
                    Expiring &le;30d
                  </span>
                </button>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Hero Map Column */}
            <div className="xl:col-span-8 space-y-4">
              {loading ? (
                <div className="h-[460px] rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] flex items-center justify-center p-6">
                  <TruckProgressLoader label="Loading 24-truck South India corridor map..." />
                </div>
              ) : (
                <FleetMap />
              )}

              {/* Truck Side / Detail Panel when clicked */}
              <AnimatePresence>
                {selectedTruck && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="font-mono font-bold text-base text-zinc-900 dark:text-zinc-50">
                            {selectedTruck.number}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedTruck.type}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">
                            {selectedTruck.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
                          {selectedTruck.trip
                            ? `${selectedTruck.trip.origin} → ${selectedTruck.trip.destination} · Cargo: ${selectedTruck.trip.cargo} · ETA ${selectedTruck.trip.etaMinutes}m`
                            : 'Idle at hub'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTruckId(null)}
                        aria-label="Close truck details"
                        className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="mt-4 pt-4 border-t border-stone-200 dark:border-zinc-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 block mb-1">
                          Assigned Driver
                        </span>
                        {selectedTruckDriver ? (
                          <p className="text-zinc-900 dark:text-zinc-100">
                            {selectedTruckDriver.name} ·{' '}
                            <span className="font-mono text-xs">
                              {selectedTruckDriver.phone}
                            </span>{' '}
                            · {selectedTruckDriver.hoursDrivenToday}h driven
                          </p>
                        ) : (
                          <p className="text-zinc-500">Unassigned / Standby</p>
                        )}
                      </div>

                      <div>
                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 block mb-1">
                          Truck Incident History ({selectedTruckIncidents.length})
                        </span>
                        {selectedTruckIncidents.length === 0 ? (
                          <p className="text-zinc-500">No incidents recorded today.</p>
                        ) : (
                          <ul className="space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                            {selectedTruckIncidents.slice(0, 3).map((inc) => (
                              <li key={inc.id}>
                                <span className="font-semibold">
                                  {ISSUE_DISPLAY[inc.issue_type]}
                                </span>{' '}
                                — {inc.location} ({inc.status.replace(/_/g, ' ')})
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Column: Live Incident Feed + Replacement Panel */}
            <div className="xl:col-span-4 space-y-5">
              {/* Live Outreach Status Toast/Bar */}
              {outreachBanner && (
                <div
                  role="status"
                  className={`rounded-2xl border p-4 text-sm font-semibold space-y-2.5 ${
                    outreachBanner.state === 'calling'
                      ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : outreachBanner.state === 'accepted'
                        ? 'border-green-600 bg-green-600/15 text-green-700 dark:text-green-300'
                        : 'border-orange-500 bg-orange-500/15 text-orange-700 dark:text-orange-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <PhoneCall className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{outreachBanner.message}</span>
                  </div>
                  {outreachBanner.state === 'calling' && (
                    <TruckProgressLoader compact label="Connecting driver outreach..." />
                  )}
                </div>
              )}

              {/* Active Incident Feed */}
              <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                    Active Incident Feed
                  </h2>
                  <span className="text-xs font-mono text-zinc-500 tabular-nums">
                    {activeIncidents.length} open
                  </span>
                </div>

                {activeIncidents.length === 0 ? (
                  <p className="text-sm text-zinc-500 py-6 text-center">
                    All incidents resolved. All corridors running smoothly.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                    {activeIncidents.map((inc) => {
                      const u = URGENCY_STYLES[inc.urgency];
                      const isSelected = selectedIncident?.id === inc.id;
                      const drvPhone = getDriverPhone(
                        inc.driverId,
                        inc.driverName,
                        inc.truckId
                      );
                      const photoCount = inc.attachments?.length ?? 0;
                      return (
                        <motion.div
                          key={inc.id}
                          role="button"
                          tabIndex={0}
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          onClick={() => {
                            setSelectedIncidentId(inc.id);
                            triggerFlyToTruck(inc.truckId);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedIncidentId(inc.id);
                              triggerFlyToTruck(inc.truckId);
                            }
                          }}
                          className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-amber-500 bg-amber-500/5'
                              : 'border-stone-200 dark:border-zinc-800 hover:border-stone-300 dark:hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                              {inc.incidentNumber ? `#${inc.incidentNumber} · ` : ''}
                              {inc.truckNumber}
                            </span>
                            <span className={`font-semibold ${u.text}`}>
                              {u.label} · {ISSUE_DISPLAY[inc.issue_type]}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm text-zinc-800 dark:text-zinc-200 leading-snug">
                            {inc.summary_english}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span>{inc.driverName}</span>
                              {inc.tripSummary && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate max-w-[180px]">
                                    {inc.tripSummary}
                                  </span>
                                </>
                              )}
                              {photoCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[11px] font-semibold">
                                  <Camera className="w-3 h-3" />
                                  {photoCount}
                                </span>
                              )}
                            </div>
                            {drvPhone && (
                              <a
                                href={`tel:${drvPhone.replace(/\s+/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-700/15 text-teal-800 dark:text-teal-300 font-semibold hover:bg-teal-700/25 shrink-0"
                              >
                                <PhoneCall className="w-3 h-3" />
                                <span>Call driver ({drvPhone})</span>
                              </a>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Ranked Replacement Drivers Panel */}
              {selectedIncident && (() => {
                const selectedDriverPhone = getDriverPhone(
                  selectedIncident.driverId,
                  selectedIncident.driverName,
                  selectedIncident.truckId
                );
                return (
                <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                        Replacement Coordination
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {selectedIncident.truckNumber} · {selectedIncident.location}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 justify-end">
                      {selectedDriverPhone && (
                        <a
                          href={`tel:${selectedDriverPhone.replace(/\s+/g, '')}`}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>Call driver ({selectedDriverPhone})</span>
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={requestingPhotosId === selectedIncident.id}
                        onClick={async () => {
                          setRequestingPhotosId(selectedIncident.id);
                          try {
                            await requestMoreIncidentPhotos(selectedIncident.id);
                          } finally {
                            setRequestingPhotosId(null);
                          }
                        }}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-500/20 flex items-center gap-1"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Request more photos</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void openShareFor(
                            `Share Incident · ${selectedIncident.truckNumber}`,
                            { kind: 'incident', incidentId: selectedIncident.id }
                          )
                        }
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center gap-1"
                      >
                        <Share2 className="w-3.5 h-3.5 text-amber-500" />
                        <span>Share</span>
                      </button>
                      {(selectedIncident.issue_type === 'delay' ||
                        selectedIncident.issue_type === 'breakdown') && (
                        <button
                          type="button"
                          disabled={creatingCustomerDraft}
                          onClick={() =>
                            void openCustomerDraftEditor({
                              truckId: selectedIncident.truckId,
                              truckNumber: selectedIncident.truckNumber,
                              incidentId: selectedIncident.id,
                              language: briefingLang,
                            })
                          }
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 flex items-center gap-1"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Draft customer update</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => resolveIncident(selectedIncident.id)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-zinc-800"
                      >
                        Resolve
                      </button>
                    </div>
                  </div>

                  {/* Attached Driver Photos Strip */}
                  {selectedIncident.attachments &&
                    selectedIncident.attachments.length > 0 && (
                      <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                            <Camera className="w-3.5 h-3.5 text-amber-500" />
                            <span>
                              Driver Photos ({selectedIncident.attachments.length})
                            </span>
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            Tap photo to open lightbox
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {selectedIncident.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() =>
                                setPhotoLightbox({
                                  incidentId: selectedIncident.id,
                                  attachmentId: att.id,
                                })
                              }
                              className="w-16 h-16 rounded-lg overflow-hidden border border-stone-300 dark:border-zinc-700 hover:border-amber-500 transition-colors"
                              aria-label={`Inspect photo ${att.caption || att.fileName}`}
                            >
                              <ProtectedMedia
                                src={`/api/attachments/${att.id}/file`}
                                mimeType={att.mimeType}
                                alt={att.caption || att.fileName}
                                className="w-16 h-16 object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Suggested Next Steps */}
                  {selectedIncident.suggestedSteps.length > 0 && (
                    <div className="rounded-xl bg-stone-50 dark:bg-[#14181C] p-3.5 text-xs space-y-1.5">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300 block">
                        Suggested Next Steps
                      </span>
                      <ul className="list-disc pl-4 space-y-1 text-zinc-600 dark:text-zinc-400">
                        {selectedIncident.suggestedSteps.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Breakdown Roadside Support (Nearest Fuel, Hotel/Dhaba, Hospital) */}
                  {selectedIncident.issue_type === 'breakdown' &&
                    breakdownSupportStops.length > 0 && (
                      <div className="rounded-xl border border-amber-500/35 bg-amber-500/8 p-3.5 text-xs space-y-2">
                        <span className="font-bold text-amber-800 dark:text-amber-300 block">
                          Nearest Fuel, Rest &amp; Medical Stops
                        </span>
                        <div className="space-y-2">
                          {breakdownSupportStops.map((stop) => {
                            const Icon =
                              stop.category === 'fuel'
                                ? Fuel
                                : stop.category === 'hotel'
                                  ? UtensilsCrossed
                                  : Cross;
                            return (
                              <div
                                key={stop.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-[#14181C] px-2.5 py-2 border border-stone-200 dark:border-zinc-800"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Icon
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      stop.category === 'hospital'
                                        ? 'text-red-600'
                                        : stop.category === 'hotel'
                                          ? 'text-teal-700 dark:text-teal-400'
                                          : 'text-amber-600'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                      {stop.name}
                                    </p>
                                    <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                                      {stop.distanceKm} km
                                      {stop.phone ? ` · ${stop.phone}` : ''}
                                    </p>
                                  </div>
                                </div>
                                <a
                                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${stop.lat},${stop.lng}`)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-amber-500 text-white dark:text-zinc-950 font-bold text-[11px] flex items-center gap-1 shrink-0"
                                >
                                  <span>Maps</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  {selectedIncident.needs_human ? (
                    <div className="rounded-xl border border-red-500/50 bg-red-600/10 p-4 text-sm">
                      <p className="font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                        <span>Safety Hold — Human Approval Required</span>
                      </p>
                      <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
                        {selectedIncident.escalation_reason}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                        <span>Top 3 Ranked Relief Drivers</span>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={simulateDeclineNext}
                            onChange={(e) =>
                              setSimulateDeclineNext(e.target.checked)
                            }
                            className="accent-amber-500"
                          />
                          <span>Simulate decline</span>
                        </label>
                      </div>

                      {candidates.length === 0 ? (
                        <p className="text-xs text-zinc-500 py-3">
                          No remaining standby candidates — escalate to hub supervisor.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {candidates.map((c, idx) => (
                            <div
                              key={c.driver.id}
                              className="rounded-xl border border-stone-200 dark:border-zinc-800 p-3.5 space-y-2.5"
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                                    {c.driver.name}
                                  </span>
                                </div>
                                <span className="font-mono text-xs text-zinc-500 tabular-nums">
                                  Score {c.score}
                                </span>
                              </div>
                              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                                {c.reason}
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    approveReplacement(
                                      selectedIncident.id,
                                      c.driver.id,
                                      simulateDeclineNext
                                    )
                                  }
                                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    rejectCandidate(
                                      selectedIncident.id,
                                      c.driver.id
                                    )
                                  }
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-zinc-800"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    escalateIncident(
                                      selectedIncident.id,
                                      'Manager escalated during replacement selection.'
                                    )
                                  }
                                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-red-500/50 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-500/10"
                                >
                                  Escalate
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
                );
              })()}
            </div>
          </div>

          {/* Coming Soon Cards — Greyed out, Zero Fake Data */}
          <section
            aria-label="Upcoming integrations"
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div
              aria-disabled="true"
              className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-stone-100/80 dark:bg-zinc-900/50 p-5 opacity-60 select-none flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-stone-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500">
                  <Fuel className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
                    Fuel Monitoring
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-0.5">
                    Requires fleet fuel-card / tank sensor integration.
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium text-zinc-500 flex items-center gap-1 whitespace-nowrap">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Coming soon
              </span>
            </div>

            <div
              aria-disabled="true"
              className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-stone-100/80 dark:bg-zinc-900/50 p-5 opacity-60 select-none flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-stone-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-500">
                  <Ticket className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
                    FASTag Toll Sync
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-500 mt-0.5">
                    Requires NPCI NETC toll plaza feed onboarding.
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium text-zinc-500 flex items-center gap-1 whitespace-nowrap">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Coming soon
              </span>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: INCIDENTS */}
      {managerTab === 'incidents' && (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
          <div className="p-5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
            <h2 className="text-base font-bold">All Shift Incidents</h2>
            <span className="text-xs font-mono text-zinc-500 tabular-nums">
              {incidents.length} total
            </span>
          </div>
          <div className="divide-y divide-stone-200 dark:divide-zinc-800">
            {incidents.map((inc) => {
              const u = URGENCY_STYLES[inc.urgency];
              const incPhone = getDriverPhone(
                inc.driverId,
                inc.driverName,
                inc.truckId
              );
              return (
                <div
                  key={inc.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-sm text-zinc-900 dark:text-zinc-100">
                        {inc.incidentNumber ? `#${inc.incidentNumber} · ` : ''}
                        {inc.truckNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${u.text}`}>
                        {u.label} {ISSUE_DISPLAY[inc.issue_type]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-zinc-500">{inc.location}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-zinc-500">
                        {new Date(inc.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-800 dark:text-zinc-200">
                      {inc.summary_english}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Transcript ({inc.language.toUpperCase()}): “{inc.transcript}”
                      {inc.assignedReplacementDriverName &&
                        ` · Replacement: ${inc.assignedReplacementDriverName}`}
                    </p>
                    {inc.attachments && inc.attachments.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {inc.attachments.map((att) => (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() =>
                              setPhotoLightbox({
                                incidentId: inc.id,
                                attachmentId: att.id,
                              })
                            }
                            className="w-14 h-14 rounded-lg overflow-hidden border border-stone-300 dark:border-zinc-700 hover:border-amber-500"
                            aria-label={`View photo ${att.caption || att.fileName}`}
                          >
                            <ProtectedMedia
                              src={`/api/attachments/${att.id}/file`}
                              mimeType={att.mimeType}
                              alt={att.caption || att.fileName}
                              className="w-14 h-14 object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {incPhone && (
                      <a
                        href={`tel:${incPhone.replace(/\s+/g, '')}`}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call driver ({incPhone})</span>
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={requestingPhotosId === inc.id}
                      onClick={async () => {
                        setRequestingPhotosId(inc.id);
                        try {
                          await requestMoreIncidentPhotos(inc.id);
                        } finally {
                          setRequestingPhotosId(null);
                        }
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-500/20"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Request more photos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void openShareFor(`Share Incident · ${inc.truckNumber}`, {
                          kind: 'incident',
                          incidentId: inc.id,
                        })
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800"
                    >
                      <Share2 className="w-3.5 h-3.5 text-amber-500" />
                      <span>Share</span>
                    </button>
                    {(inc.issue_type === 'delay' || inc.issue_type === 'breakdown') && (
                      <button
                        type="button"
                        disabled={creatingCustomerDraft}
                        onClick={() =>
                          void openCustomerDraftEditor({
                            truckId: inc.truckId,
                            truckNumber: inc.truckNumber,
                            incidentId: inc.id,
                            language: briefingLang,
                          })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Draft customer update</span>
                      </button>
                    )}
                    {inc.status === 'resolved' ? (
                      <span className="text-xs font-semibold text-green-600 dark:text-green-400 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        Resolved
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIncidentId(inc.id);
                            setManagerTab('map');
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold"
                        >
                          Manage
                        </button>
                        <button
                          type="button"
                          onClick={() => resolveIncident(inc.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold"
                        >
                          Resolve
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2B: DRIVER CALLBACK REQUESTS */}
      {managerTab === 'callbacks' && (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <PhoneCall className="w-5 h-5 text-amber-500" />
              <div>
                <h2 className="text-base font-bold">
                  Driver Callback Requests ({pendingCallbacksCount} pending)
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  One-tap call links with visible phone numbers for desktop and mobile.
                </p>
              </div>
            </div>
          </div>

          {callbacks.length === 0 ? (
            <p className="p-6 text-sm text-zinc-500 text-center">
              No driver callback requests yet.
            </p>
          ) : (
            <div className="divide-y divide-stone-100 dark:divide-zinc-800">
              {callbacks.map((cb) => (
                <div
                  key={cb.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                        {cb.driverName}
                      </span>
                      <span className="font-mono px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 font-semibold">
                        {cb.truckNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          cb.status === 'done'
                            ? 'bg-green-600/15 text-green-700 dark:text-green-400'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {cb.status === 'done' ? 'Done' : `Preferred: ${cb.preferredTime}`}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-800 dark:text-zinc-200">
                      {cb.reason}
                      {cb.note ? ` — ${cb.note}` : ''}
                    </p>
                    <p className="text-xs font-mono text-zinc-500">
                      Phone: {cb.phone} · Requested{' '}
                      {new Date(cb.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={`tel:${cb.phone.replace(/\s+/g, '')}`}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call driver ({cb.phone})</span>
                    </a>
                    {cb.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void markCallbackDone(cb.id)}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Mark done</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FLEET TABLE */}
      {managerTab === 'fleet' && (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
          <div className="p-4 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold">24-Truck Corridor Fleet</h2>
            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                placeholder="Search truck, city, cargo..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-3 px-4 font-semibold">Truck</th>
                  <th className="py-3 px-4 font-semibold">Type</th>
                  <th className="py-3 px-4 font-semibold">Driver</th>
                  <th className="py-3 px-4 font-semibold">Route</th>
                  <th className="py-3 px-4 font-semibold">Cargo</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">ETA / Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {filteredTrucks.map((truck) => {
                  const drv = drivers.find((d) => d.id === truck.driverId);
                  return (
                    <tr
                      key={truck.id}
                      onClick={() => {
                        setSelectedTruckId(truck.id);
                        setManagerTab('map');
                      }}
                      className="hover:bg-stone-50 dark:hover:bg-zinc-800/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono font-semibold">
                        {truck.number}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-300">
                        {truck.type}
                      </td>
                      <td className="py-3 px-4">{drv?.name ?? 'Standby'}</td>
                      <td className="py-3 px-4">
                        {truck.trip
                          ? `${truck.trip.origin} → ${truck.trip.destination}`
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-300">
                        {truck.trip?.cargo ?? '—'}
                      </td>
                      <td className="py-3 px-4 capitalize">
                        {truck.status.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <span>
                            {truck.trip?.etaMinutes ? `${truck.trip.etaMinutes}m` : '—'}
                          </span>
                          {drv?.phone && (
                            <a
                              href={`tel:${drv.phone.replace(/\s+/g, '')}`}
                              onClick={(e) => e.stopPropagation()}
                              className="px-2.5 py-1 rounded-lg bg-teal-700/15 text-teal-800 dark:text-teal-300 font-sans text-xs font-semibold inline-flex items-center gap-1 hover:bg-teal-700/25"
                            >
                              <PhoneCall className="w-3 h-3" />
                              <span>Call driver ({drv.phone})</span>
                            </a>
                          )}
                          {(truck.status === 'delayed' || truck.status === 'breakdown') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void openCustomerDraftEditor({
                                  truckId: truck.id,
                                  truckNumber: truck.number,
                                  language: briefingLang,
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-sans text-xs font-semibold hover:bg-amber-500/20"
                            >
                              Draft customer update
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3B: TRIP COMPLETION LOGS */}
      {managerTab === 'trip_logs' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <h2 className="text-base font-bold">
                  Completed Trip Voice Logs ({filteredTripLogs.length})
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All trips' },
                    { id: 'issues', label: 'Damaged or Short' },
                    { id: 'delayed', label: 'Delayed' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTripLogFilter(f.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                      tripLogFilter === f.id
                        ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                        : 'border border-stone-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-200 dark:border-zinc-800 text-xs text-zinc-500">
                  <tr>
                    <th className="py-3 px-4">Truck</th>
                    <th className="py-3 px-4">Driver</th>
                    <th className="py-3 px-4">Route</th>
                    <th className="py-3 px-4">Damaged / Short</th>
                    <th className="py-3 px-4">Fuel / Odo</th>
                    <th className="py-3 px-4">Delay</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                  {filteredTripLogs.map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedTripLog(log)}
                      className="hover:bg-stone-50 dark:hover:bg-zinc-800/40 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono font-bold">{log.truckNumber}</td>
                      <td className="py-3 px-4">{log.driverName}</td>
                      <td className="py-3 px-4 text-xs">{log.routeLabel}</td>
                      <td className="py-3 px-4 font-mono text-xs">
                        <span
                          className={
                            log.damaged_items.count > 0 || log.shortage.count > 0
                              ? 'text-orange-600 dark:text-orange-400 font-bold'
                              : 'text-green-700 dark:text-green-400'
                          }
                        >
                          {log.damaged_items.count} dmg · {log.shortage.count} short
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">
                        {log.fuel_litres ?? '—'} L · {log.odometer_km ?? '—'} km
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">
                        {log.delay_minutes > 0 ? `${log.delay_minutes}m` : 'On time'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {(() => {
                            const tripPhone = getDriverPhone(
                              log.driverId,
                              log.driverName,
                              log.truckId
                            );
                            return tripPhone ? (
                              <a
                                href={`tel:${tripPhone.replace(/\s+/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                className="min-h-[34px] px-2.5 rounded-lg bg-teal-700/15 text-teal-800 dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1 hover:bg-teal-700/25"
                              >
                                <PhoneCall className="w-3 h-3" />
                                <span>Call driver ({tripPhone})</span>
                              </a>
                            ) : null;
                          })()}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openShareFor(`Share Trip Log · ${log.truckNumber}`, {
                                kind: 'trip_log',
                                tripReportId: log.id,
                              });
                            }}
                            className="min-h-[34px] px-3 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Share2 className="w-3.5 h-3.5 text-amber-500" />
                            <span>Share</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {selectedTripLog && (
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold">
                    Trip Log Detail · {selectedTripLog.truckNumber} ({selectedTripLog.routeLabel})
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Driver: {selectedTripLog.driverName} · Cargo: {selectedTripLog.cargo} · Spoken ({selectedTripLog.language.toUpperCase()})
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {(() => {
                    const detailPhone = getDriverPhone(
                      selectedTripLog.driverId,
                      selectedTripLog.driverName,
                      selectedTripLog.truckId
                    );
                    return detailPhone ? (
                      <a
                        href={`tel:${detailPhone.replace(/\s+/g, '')}`}
                        className="min-h-[36px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call driver ({detailPhone})</span>
                      </a>
                    ) : null;
                  })()}
                  <button
                    type="button"
                    onClick={() => setSelectedTripLog(null)}
                    className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-sm rounded-xl bg-stone-50 dark:bg-[#14181C] p-3 border border-stone-200 dark:border-zinc-800">
                Transcript: “{selectedTripLog.transcript}”
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                Damaged note: {selectedTripLog.damaged_items.note} · Shortage note:{' '}
                {selectedTripLog.shortage.note}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3C: FLEET & DRIVER DOCUMENTS */}
      {managerTab === 'documents' && (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">
                Truck Permits, Insurance, Fitness, PUC &amp; Driver Licences
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Expiring within 30 days flagged orange; expired flagged red. Renewal reminders are drafts for review only.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${documents.length})` },
                  { id: 'expired', label: `Expired (${docStats.expired})` },
                  { id: 'expiring_soon', label: `Expiring ≤30d (${docStats.expiringSoon})` },
                  { id: 'missing', label: `Missing (${docStats.missing})` },
                  { id: 'valid', label: 'Valid' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDocFilter(f.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold ${
                    docFilter === f.id
                      ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                      : 'border border-stone-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-stone-100 dark:divide-zinc-800">
            {filteredDocuments.map((doc) => {
              const badgeCls =
                doc.status === 'expired'
                  ? 'bg-red-600/15 text-red-700 dark:text-red-400 border-red-500/40'
                  : doc.status === 'expiring_soon'
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40'
                    : doc.status === 'missing'
                      ? 'bg-stone-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-stone-300 dark:border-zinc-700'
                      : 'bg-green-600/15 text-green-700 dark:text-green-400 border-green-500/40';
              const statusText =
                doc.status === 'expired'
                  ? `Expired (${Math.abs(doc.daysRemaining)}d ago)`
                  : doc.status === 'expiring_soon'
                    ? `Expiring in ${doc.daysRemaining}d`
                    : doc.status === 'missing'
                      ? 'Missing'
                      : `Valid (${doc.daysRemaining}d left)`;

              const verStatus = doc.verificationStatus;
              return (
                <div
                  key={doc.id}
                  className="p-4 flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-sm text-zinc-900 dark:text-zinc-100">
                          {doc.ownerName}
                        </span>
                        <span className="uppercase font-mono px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 font-semibold">
                          {doc.docType}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${badgeCls}`}
                        >
                          {statusText}
                        </span>
                        {verStatus && (
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              verStatus === 'verified'
                                ? 'bg-teal-700/15 text-teal-800 dark:text-teal-300'
                                : verStatus === 'rejected'
                                  ? 'bg-red-600/15 text-red-700 dark:text-red-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {verStatus === 'verified'
                              ? 'Verified'
                              : verStatus === 'rejected'
                                ? `Rejected${doc.verificationReason ? `: ${doc.verificationReason}` : ''}`
                                : 'Pending check'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 font-mono">
                        Doc #: {doc.docNumber} · Expires: {doc.expiryDate}
                        {doc.uploadedAt
                          ? ` · Uploaded ${new Date(doc.uploadedAt).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {doc.hasFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setDocViewerZoom(1);
                            setDocViewerModal(doc);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-800 text-white text-xs font-bold flex items-center gap-1.5 hover:opacity-90"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-400" />
                          <span>View</span>
                        </button>
                      )}
                      {doc.hasFile && verStatus !== 'verified' && (
                        <button
                          type="button"
                          onClick={() => void reviewDocument(doc.id, 'verified')}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Verify</span>
                        </button>
                      )}
                      {doc.hasFile && verStatus !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingDocId(doc.id);
                            setRejectReason('');
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-red-500/50 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-500/10"
                        >
                          Reject
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const draft = await createDocumentReminderDraft(
                            doc.id,
                            briefingLang
                          );
                          setDocReminderModal({
                            draft,
                            text: draft.message,
                            doc,
                          });
                        }}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-stone-300 dark:border-zinc-700 hover:border-amber-500 text-xs font-bold flex items-center gap-1.5"
                      >
                        <BellRing className="w-3.5 h-3.5 text-amber-500" />
                        <span>Send reminder (Draft)</span>
                      </button>
                    </div>
                  </div>

                  {rejectingDocId === doc.id && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (rejectReason.trim().length < 2) return;
                        await reviewDocument(doc.id, 'rejected', rejectReason.trim());
                        setRejectingDocId(null);
                        setRejectReason('');
                      }}
                      className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-stone-200 dark:border-zinc-800"
                    >
                      <input
                        type="text"
                        required
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Rejection reason for driver (e.g. Blur image or wrong expiry date)..."
                        className="flex-1 min-h-[40px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-3 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={rejectReason.trim().length < 2}
                        className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectingDocId(null)}
                        className="min-h-[40px] px-3 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3D: DRIVER SUPPORT INSIGHTS (Non-Punitive, No Rankings/Leaderboard) */}
      {managerTab === 'scorecard' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-teal-700/40 bg-teal-700/10 p-4 sm:p-5 flex items-start gap-3">
            <HeartHandshake className="w-6 h-6 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50">
                Driver support insights
              </h2>
              <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 mt-0.5">
                For driver coaching, document compliance readiness, and fair workload planning only — not a ranking, leaderboard, or punitive performance score.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {scorecard.map((item) => (
              <div
                key={item.driverId}
                className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                      {item.driverName}
                    </h3>
                    <p className="text-xs font-mono text-zinc-500">
                      {item.homeCity}
                    </p>
                  </div>
                  <Award className="w-5 h-5 text-amber-500 shrink-0" />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                    <span className="text-zinc-500 block">Trips Completed</span>
                    <span className="font-mono font-bold text-sm tabular-nums">
                      {item.tripsCompleted}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                    <span className="text-zinc-500 block">On-Time Rate</span>
                    <span className="font-mono font-bold text-sm text-teal-700 dark:text-teal-400 tabular-nums">
                      {item.onTimeRatePct}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                    <span className="text-zinc-500 block">Incidents Reported</span>
                    <span className="font-mono font-bold text-sm tabular-nums">
                      {item.incidentsReported}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                    <span className="text-zinc-500 block">Avg Handling</span>
                    <span className="font-mono font-bold text-sm tabular-nums">
                      {item.avgIncidentHandlingMinutes}m
                    </span>
                  </div>
                </div>

                <div className="text-xs text-zinc-600 dark:text-zinc-400">
                  Docs: <span className="font-semibold text-green-700 dark:text-green-400">{item.documentsStatus.valid} valid</span>
                  {item.documentsStatus.expiringSoon > 0 && (
                    <span className="text-orange-600 dark:text-orange-400 font-semibold">
                      {' '}· {item.documentsStatus.expiringSoon} expiring soon
                    </span>
                  )}
                  {item.documentsStatus.expired > 0 && (
                    <span className="text-red-600 dark:text-red-400 font-semibold">
                      {' '}· {item.documentsStatus.expired} expired
                    </span>
                  )}
                </div>

                <p className="text-xs text-zinc-700 dark:text-zinc-300 rounded-xl bg-stone-50 dark:bg-[#14181C] p-3 border border-stone-200 dark:border-zinc-800">
                  {item.supportNote}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: AUDIT TRAIL */}
      {managerTab === 'audit' && (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] overflow-hidden">
          <div className="p-5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
            <h2 className="text-base font-bold">Immutable Action Audit Log</h2>
            <span className="text-xs font-mono text-zinc-500 tabular-nums">
              {audit.length} entries
            </span>
          </div>
          <div className="divide-y divide-stone-100 dark:divide-zinc-800">
            {audit.map((entry) => {
              const isVoice = entry.source === 'voice' || entry.category === 'voice';
              return (
                <div
                  key={entry.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {isVoice && (
                        <span
                          title="Triggered by voice command"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono text-[11px] font-semibold"
                        >
                          <Mic className="w-3 h-3" aria-hidden="true" />
                          <span>Voice</span>
                        </span>
                      )}
                      <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
                        {entry.action}
                      </span>
                      <span className="text-zinc-400">·</span>
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {entry.actor}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {entry.details}
                    </p>
                    {entry.transcript && (
                      <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        Transcript: “{entry.transcript}”
                        {entry.parsedIntent ? ` · Intent: ${entry.parsedIntent}` : ''}
                        {entry.outcome ? ` · Outcome: ${entry.outcome}` : ''}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-xs text-zinc-500 tabular-nums shrink-0">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: RECORDS CSV */}
      {managerTab === 'records' && (
        <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <FileSpreadsheet
                className="w-7 h-7 text-teal-700 dark:text-teal-400"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold">
                  Shift Incident &amp; Dispatch Records
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Export full incident telemetry, voice transcripts, safety flags, and replacement assignments as CSV.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void downloadRecordsCsv()}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download records.csv</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-stone-200 dark:border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 dark:bg-[#14181C] text-zinc-500 border-b border-stone-200 dark:border-zinc-800">
                <tr>
                  <th className="py-2.5 px-3">Truck</th>
                  <th className="py-2.5 px-3">Driver</th>
                  <th className="py-2.5 px-3">Issue</th>
                  <th className="py-2.5 px-3">Location</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Replacement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800">
                {incidents.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold">
                      {i.truckNumber}
                    </td>
                    <td className="py-2.5 px-3">{i.driverName}</td>
                    <td className="py-2.5 px-3">{ISSUE_DISPLAY[i.issue_type]}</td>
                    <td className="py-2.5 px-3">{i.location}</td>
                    <td className="py-2.5 px-3">{i.status.replace(/_/g, ' ')}</td>
                    <td className="py-2.5 px-3">
                      {i.assignedReplacementDriverName ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Saathi Floating Manager Voice Assistant */}
      <SaathiAssistant />

      {/* Full-Screen SOS Emergency Alert Overlay */}
      <ManagerSosOverlay />

      {/* WhatsApp & Share Preview Modal */}
      <ShareModal
        open={shareModalState.open}
        title={shareModalState.title}
        initialText={shareModalState.text}
        channelHint={shareModalState.hint}
        onClose={() => setShareModalState((s) => ({ ...s, open: false }))}
      />

      {/* Editable Customer Delay Notice Modal (Never Auto-Sent) */}
      {customerDraftModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customer Delay Notice Draft"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold">
                  Customer Delay Update · {customerDraftModal.draft.truckNumber}
                </h2>
                <p className="text-xs text-zinc-500">
                  Draft for review only — never auto-sent. Switch language or edit before sharing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomerDraftModal(null)}
                aria-label="Close customer draft modal"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-stone-200/70 dark:bg-[#14181C] p-0.5">
                {(['en', 'hi', 'kn'] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    onClick={() =>
                      void openCustomerDraftEditor({
                        truckId: customerDraftModal.truckId,
                        truckNumber: customerDraftModal.draft.truckNumber,
                        incidentId: customerDraftModal.incidentId,
                        language: lng,
                      })
                    }
                    className={`px-3 py-1 rounded-md text-xs font-bold uppercase ${
                      customerDraftModal.draft.language === lng
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {lng}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                DRAFT ONLY · NOT SENT
              </span>
            </div>

            <textarea
              rows={6}
              value={customerDraftModal.text}
              onChange={(e) =>
                setCustomerDraftModal((prev) =>
                  prev ? { ...prev, text: e.target.value } : null
                )
              }
              className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] p-3.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
            />

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(customerDraftModal.text);
                  showToast('success', 'Customer delay notice copied to clipboard.');
                }}
                className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center gap-2 flex-1 justify-center"
              >
                <ClipboardCopy className="w-4 h-4" />
                <span>Copy Draft</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const text = customerDraftModal.text;
                  setCustomerDraftModal(null);
                  void openShareFor(
                    `Share Customer Update · ${customerDraftModal.draft.truckNumber}`,
                    {
                      kind: 'customer_draft',
                      customText: text,
                      truckNumber: customerDraftModal.draft.truckNumber,
                    }
                  );
                }}
                className="min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-sm flex items-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                <span>Open Share Preview</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Editable Document Renewal Reminder Modal (Never Auto-Sent) */}
      {docReminderModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Document Renewal Reminder Draft"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold">
                  Renewal Reminder · {docReminderModal.doc.ownerName} (
                  {docReminderModal.doc.docType.toUpperCase()})
                </h2>
                <p className="text-xs text-zinc-500">
                  Editable reminder draft — review and copy manually.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocReminderModal(null)}
                aria-label="Close reminder draft modal"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="inline-flex rounded-lg bg-stone-200/70 dark:bg-[#14181C] p-0.5">
              {(['en', 'hi', 'kn'] as const).map((lng) => (
                <button
                  key={lng}
                  type="button"
                  onClick={async () => {
                    const next = await createDocumentReminderDraft(
                      docReminderModal.doc.id,
                      lng
                    );
                    setDocReminderModal({
                      draft: next,
                      text: next.message,
                      doc: docReminderModal.doc,
                    });
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-bold uppercase ${
                    docReminderModal.draft.language === lng
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {lng}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={docReminderModal.text}
              onChange={(e) =>
                setDocReminderModal((prev) =>
                  prev ? { ...prev, text: e.target.value } : null
                )
              }
              className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] p-3.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
            />

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(docReminderModal.text);
                  showToast('success', 'Renewal reminder copied to clipboard.');
                }}
                className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center gap-2 flex-1 justify-center"
              >
                <Check className="w-4 h-4" />
                <span>Copy Reminder</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(docReminderModal.text)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-sm flex items-center gap-2"
              >
                <span>Open WhatsApp</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Manager Document File Viewer + Verify/Reject Modal */}
      {docViewerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect uploaded document"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold">
                  {docViewerModal.ownerName} · {docViewerModal.docType.toUpperCase()}
                </h2>
                <p className="text-xs font-mono text-zinc-500">
                  Doc #: {docViewerModal.docNumber} · Expires: {docViewerModal.expiryDate}
                  {docViewerModal.uploadedAt
                    ? ` · Uploaded ${new Date(docViewerModal.uploadedAt).toLocaleString()}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {!docViewerModal.mimeType?.includes('pdf') && (
                  <div className="inline-flex items-center gap-1 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-1.5 py-1">
                    <button
                      type="button"
                      onClick={() =>
                        setDocViewerZoom((z) =>
                          z === 2 ? 1.5 : z === 1.5 ? 1.25 : 1
                        )
                      }
                      aria-label="Zoom out"
                      className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocViewerZoom(1)}
                      className="px-2 text-xs font-mono font-bold"
                    >
                      {Math.round(docViewerZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDocViewerZoom((z) =>
                          z === 1 ? 1.25 : z === 1.25 ? 1.5 : 2
                        )
                      }
                      aria-label="Zoom in"
                      className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setDocViewerModal(null)}
                  aria-label="Close document viewer"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <ProtectedMedia
              src={`/api/documents/${docViewerModal.id}/file`}
              mimeType={docViewerModal.mimeType}
              alt={`${docViewerModal.ownerName} ${docViewerModal.docType}`}
              viewerMode
              zoom={docViewerZoom}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const updated = await reviewDocument(docViewerModal.id, 'verified');
                    setDocViewerModal(updated);
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Verify Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRejectingDocId(docViewerModal.id);
                    setRejectReason('');
                    setDocViewerModal(null);
                  }}
                  className="min-h-[42px] px-4 rounded-xl border border-red-500/50 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-500/10"
                >
                  Reject with Reason
                </button>
              </div>
              <span className="text-xs font-mono text-zinc-500">
                Status: {docViewerModal.verificationStatus ?? 'pending'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Incident Photo Lightbox Modal */}
      {activeLightboxContext && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Incident photo lightbox"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold">
                  {activeLightboxContext.incident.truckNumber} ·{' '}
                  {ISSUE_DISPLAY[activeLightboxContext.incident.issue_type]}
                </h2>
                <p className="text-xs text-zinc-500 font-mono">
                  {new Date(activeLightboxContext.attachment.createdAt).toLocaleString()}
                  {activeLightboxContext.attachment.location
                    ? ` · GPS ${activeLightboxContext.attachment.location.lat.toFixed(4)}, ${activeLightboxContext.attachment.location.lng.toFixed(4)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoLightbox(null)}
                aria-label="Close photo lightbox"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ProtectedMedia
              src={`/api/attachments/${activeLightboxContext.attachment.id}/file`}
              mimeType={activeLightboxContext.attachment.mimeType}
              alt={
                activeLightboxContext.attachment.caption ||
                activeLightboxContext.attachment.fileName
              }
              viewerMode
            />

            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#14181C] p-3.5 space-y-2 text-xs">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Driver caption:{' '}
                {activeLightboxContext.attachment.caption || 'No caption provided'}
              </p>

              {activeLightboxContext.attachment.aiCaption && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1">
                  <span className="inline-block font-mono text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                    AI suggestion, check the photo
                  </span>
                  <p className="text-xs text-zinc-800 dark:text-zinc-200">
                    {activeLightboxContext.attachment.aiCaption}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {geminiEnabled && (
                <button
                  type="button"
                  disabled={
                    describingPhotoId === activeLightboxContext.attachment.id
                  }
                  onClick={async () => {
                    setDescribingPhotoId(activeLightboxContext.attachment.id);
                    try {
                      await describeIncidentPhoto(
                        activeLightboxContext.attachment.id
                      );
                    } finally {
                      setDescribingPhotoId(null);
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {describingPhotoId === activeLightboxContext.attachment.id
                      ? 'Describing...'
                      : 'Describe this photo'}
                  </span>
                </button>
              )}

              <div className="flex items-center gap-2 flex-1 justify-end">
                <input
                  type="text"
                  value={photoReqNote}
                  onChange={(e) => setPhotoReqNote(e.target.value)}
                  placeholder="Optional note (e.g. show axle closer)..."
                  className="min-h-[42px] flex-1 max-w-xs rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 text-xs"
                />
                <button
                  type="button"
                  disabled={
                    requestingPhotosId === activeLightboxContext.incident.id
                  }
                  onClick={async () => {
                    setRequestingPhotosId(activeLightboxContext.incident.id);
                    try {
                      await requestMoreIncidentPhotos(
                        activeLightboxContext.incident.id,
                        photoReqNote.trim() || undefined
                      );
                      setPhotoReqNote('');
                    } finally {
                      setRequestingPhotosId(null);
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Camera className="w-4 h-4" />
                  <span>Request more photos</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
