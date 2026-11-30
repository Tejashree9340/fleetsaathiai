import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Headphones,
  Keyboard,
  MapPin,
  Mic,
  MicOff,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Settings2,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DriverAssistantResponse,
  Incident,
  Language,
  TripReport,
  VoiceParseResult,
} from '../../shared/types';
import { CallbackRequestModal } from './CallbackRequestModal';
import { DriverDocumentsPanel } from './DriverDocumentsPanel';
import { DriverTripMap } from './DriverTripMap';
import { HandsFreeDriverMode } from './HandsFreeDriverMode';
import { IncidentPhotoPicker, StagedPhoto } from './IncidentPhotoPicker';
import {
  SosConfirmationCard,
  SosHoldButton,
  SosSpokenCountdownModal,
} from './SosControl';
import {
  ALL_LANGUAGES,
  getDriverStrings,
  getSamplePhrases,
  ISSUE_DISPLAY,
  SPEECH_LOCALE,
} from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';
import { TruckProgressLoader } from './TruckAnimations';
import { VoiceAgentPanel } from './VoiceAgentPanel';

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<{
    isFinal: boolean;
    [index: number]: { transcript: string };
  }>;
}

export function DriverView() {
  const driverLang = useFleetStore((s) => s.driverLang);
  const setDriverLang = useFleetStore((s) => s.setDriverLang);
  const driverTab = useFleetStore((s) => s.driverTab);
  const setDriverTab = useFleetStore((s) => s.setDriverTab);
  const profile = useFleetStore((s) => s.profile);
  const setView = useFleetStore((s) => s.setView);
  const parseVoice = useFleetStore((s) => s.parseVoice);
  const submitIncident = useFleetStore((s) => s.submitIncident);
  const attachIncidentPhotos = useFleetStore((s) => s.attachIncidentPhotos);
  const incidents = useFleetStore((s) => s.incidents);
  const trucks = useFleetStore((s) => s.trucks);
  const drivers = useFleetStore((s) => s.drivers);
  const routeGraph = useFleetStore((s) => s.routeGraph);
  const session = useFleetStore((s) => s.session);
  const offline = useFleetStore((s) => s.offline);
  const simulateOffline = useFleetStore((s) => s.simulateOffline);
  const setSimulateOffline = useFleetStore((s) => s.setSimulateOffline);
  const offlineQueue = useFleetStore((s) => s.offlineQueue);
  const syncingOfflineQueue = useFleetStore((s) => s.syncingOfflineQueue);
  const flushOfflineQueue = useFleetStore((s) => s.flushOfflineQueue);
  const submitTripReport = useFleetStore((s) => s.submitTripReport);
  const triggerSos = useFleetStore((s) => s.triggerSos);
  const runDriverAssistantCommand = useFleetStore(
    (s) => s.runDriverAssistantCommand
  );
  const documents = useFleetStore((s) => s.documents);
  const fetchDocuments = useFleetStore((s) => s.fetchDocuments);
  const driverNotifications = useFleetStore((s) => s.driverNotifications);
  const fetchNotifications = useFleetStore((s) => s.fetchNotifications);
  const dismissNotification = useFleetStore((s) => s.dismissNotification);

  const [showAllLangs, setShowAllLangs] = useState(false);
  const [handsFreeOpen, setHandsFreeOpen] = useState(false);
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [callbackModalOpen, setCallbackModalOpen] = useState(false);
  const [reportPhotoMode, setReportPhotoMode] = useState(false);
  const [stagedReportPhotos, setStagedReportPhotos] = useState<StagedPhoto[]>([]);
  const [sosCountdownOpen, setSosCountdownOpen] = useState(false);
  const [sosConfirmed, setSosConfirmed] = useState<{
    queuedOffline: boolean;
    incidentId?: string;
  } | null>(null);

  const [tripPanelOpen, setTripPanelOpen] = useState(false);
  const [tripTranscript, setTripTranscript] = useState('');
  const [tripListening, setTripListening] = useState(false);
  const [tripParsing, setTripParsing] = useState(false);
  const [tripSaving, setTripSaving] = useState(false);
  const [tripPreview, setTripPreview] = useState<TripReport | null>(null);
  const [tripSavedResult, setTripSavedResult] = useState<{
    report: TripReport;
    queuedOffline: boolean;
  } | null>(null);
  const tripRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const tripTranscriptRef = useRef('');

  const [docReply, setDocReply] = useState<string | null>(null);
  const [docBusy, setDocBusy] = useState(false);

  const assignedDriver = useMemo(() => {
    const activeName = (session?.user.name ?? profile?.name ?? '').trim().toLowerCase();
    if (activeName) {
      const exact = drivers.find((d) => d.name.toLowerCase() === activeName);
      if (exact) return exact;
      const first = activeName.split(' ')[0];
      const byFirst = drivers.find((d) => d.name.toLowerCase().includes(first));
      if (byFirst) return byFirst;
    }
    return drivers.find((d) => d.truckId) ?? drivers[0] ?? null;
  }, [drivers, session, profile]);

  const assignedTruck = useMemo(() => {
    if (assignedDriver?.truckId) {
      const matched = trucks.find((tk) => tk.id === assignedDriver.truckId);
      if (matched) return matched;
    }
    return trucks.find((tk) => tk.trip) ?? trucks[0] ?? null;
  }, [trucks, assignedDriver]);

  // Switcher shows user's chosen languages (up to 3) by default, or hi/kn/en if none saved
  const quickLanguages = useMemo(() => {
    if (showAllLangs) return ALL_LANGUAGES;
    const chosenCodes: Language[] =
      profile?.languages && profile.languages.length > 0
        ? profile.languages
        : ['hi', 'kn', 'en'];
    const base = ALL_LANGUAGES.filter((l) => chosenCodes.includes(l.code));
    if (!chosenCodes.includes(driverLang)) {
      const activeMeta = ALL_LANGUAGES.find((l) => l.code === driverLang);
      if (activeMeta) base.push(activeMeta);
    }
    return base;
  }, [profile, driverLang, showAllLangs]);

  const t = getDriverStrings(driverLang);
  const samples = getSamplePhrases(driverLang);

  const [isListening, setIsListening] = useState(false);
  const [typeMode, setTypeMode] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [spokenLang, setSpokenLang] = useState<Language>(driverLang);
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [parsedResult, setParsedResult] = useState<VoiceParseResult | null>(null);
  const [loggedIncidentId, setLoggedIncidentId] = useState<string | null>(null);
  const [micError, setMicError] = useState<'denied' | 'unsupported' | null>(null);
  const [waveBars, setWaveBars] = useState<number[]>(Array(18).fill(20));

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptRef = useRef('');

  const liveLoggedIncident: Incident | undefined = loggedIncidentId
    ? incidents.find((i) => i.id === loggedIncidentId)
    : undefined;

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    if (!isListening) {
      setWaveBars(Array(18).fill(18));
      return;
    }
    const id = window.setInterval(() => {
      setWaveBars(
        Array.from({ length: 18 }, () => Math.round(22 + Math.random() * 76))
      );
    }, 110);
    return () => window.clearInterval(id);
  }, [isListening]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    tripTranscriptRef.current = tripTranscript;
  }, [tripTranscript]);

  useEffect(() => {
    if (offline || simulateOffline) {
      setTypeMode(true);
    }
  }, [offline, simulateOffline]);

  useEffect(() => {
    void fetchDocuments();
    void fetchNotifications();
  }, [fetchDocuments, fetchNotifications]);

  const speakText = (text: string, lang: Language) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = SPEECH_LOCALE[lang] ?? 'en-IN';
      utter.rate = 0.96;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore synthesis errors
    }
  };

  const executeSosAlert = async () => {
    setSosCountdownOpen(false);
    const res = await triggerSos({
      truckId: assignedTruck?.id,
      truckNumber: assignedTruck?.number,
      driverId: assignedDriver?.id,
      driverName: session?.user.name ?? assignedDriver?.name ?? 'Driver',
      language: driverLang,
      lat: assignedTruck?.position.lat,
      lng: assignedTruck?.position.lng,
      note: 'Driver triggered SOS emergency alert',
    });
    setSosConfirmed({
      queuedOffline: res.queuedOffline,
      incidentId: res.incident?.id,
    });
    speakText(
      res.queuedOffline
        ? 'Alert saved, not yet delivered. Call your manager or 112 directly.'
        : 'Your manager has been alerted. Stay where you are if it is safe.',
      driverLang
    );
  };

  const runParse = async (text: string, langOverride?: Language) => {
    const clean = text.trim();
    if (clean.length < 2) return;
    if (/^(help|sos|emergency)[.! ]*$|\b(sos|bachao|madad|sahaya|बचाओ|मदद|ಸಹಾಯ)\b/i.test(clean)) {
      setSosCountdownOpen(true);
      return;
    }
    const activeLang = langOverride ?? driverLang;
    setSpokenLang(activeLang);
    setParsing(true);
    try {
      const result = await parseVoice(clean, activeLang);
      setParsedResult(result);
      speakText(result.readback_text, result.readback_language);
    } catch {
      // ignore
    } finally {
      setParsing(false);
    }
  };

  const previewTripReport = async (text: string) => {
    const clean = text.trim();
    if (clean.length < 2) return;
    setTripParsing(true);
    setTripSavedResult(null);
    try {
      const res = await submitTripReport({
        tripId: assignedTruck?.trip?.id ?? `trip-${assignedTruck?.id ?? 'trk-1'}`,
        truckId: assignedTruck?.id ?? 'trk-1',
        driverId: assignedDriver?.id,
        driverName: session?.user.name ?? assignedDriver?.name ?? 'Driver',
        transcript: clean,
        language: driverLang,
        confirm: false,
      });
      setTripPreview(res.report);
      const toSpeak =
        res.report.needs_clarification && res.report.clarifying_question
          ? res.report.clarifying_question
          : res.report.readback_text;
      speakText(toSpeak, driverLang);
    } finally {
      setTripParsing(false);
    }
  };

  const confirmTripReport = async () => {
    if (!tripPreview || tripSaving) return;
    setTripSaving(true);
    try {
      const res = await submitTripReport({
        tripId: assignedTruck?.trip?.id ?? `trip-${assignedTruck?.id ?? 'trk-1'}`,
        truckId: assignedTruck?.id ?? 'trk-1',
        driverId: assignedDriver?.id,
        driverName: session?.user.name ?? assignedDriver?.name ?? 'Driver',
        transcript: tripPreview.transcript,
        language: driverLang,
        confirm: true,
      });
      setTripSavedResult({
        report: res.report,
        queuedOffline: Boolean(res.queuedOffline),
      });
      setTripPreview(null);
      speakText(
        res.queuedOffline
          ? 'Trip report saved offline and will sync when signal returns.'
          : 'Trip report saved and truck marked available.',
        driverLang
      );
    } finally {
      setTripSaving(false);
    }
  };

  const startTripVoiceMic = () => {
    const Ctor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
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
        setTripTranscript(combined);
        tripTranscriptRef.current = combined;
      };
      rec.onerror = () => setTripListening(false);
      rec.onend = () => {
        setTripListening(false);
        const spoken = (captured || tripTranscriptRef.current).trim();
        if (spoken.length >= 2) {
          void previewTripReport(spoken);
        }
      };

      tripRecRef.current = rec;
      setTripTranscript('');
      setTripListening(true);
      rec.start();
    } catch {
      setTripListening(false);
    }
  };

  const checkMyDocuments = async () => {
    setDocBusy(true);
    try {
      const query =
        driverLang === 'hi'
          ? 'क्या मेरा परमिट और लाइसेंस वैध है?'
          : driverLang === 'kn'
            ? 'ನನ್ನ ಪರ್ಮಿಟ್ ಮತ್ತು ದಾಖಲೆಗಳು ಮಾನ್ಯವಾಗಿದೆಯೇ?'
            : 'Check my permit, licence and truck documents';
      const res = await runDriverAssistantCommand({
        transcript: query,
        language: driverLang,
        lat: assignedTruck?.position.lat ?? 12.9716,
        lng: assignedTruck?.position.lng ?? 77.5946,
        driverId: assignedDriver?.id,
        truckId: assignedTruck?.id,
      });
      setDocReply(res.reply_text);
      speakText(res.reply_text, res.spoken_language);
    } catch {
      const exp = documents.filter((d) => d.status !== 'valid');
      setDocReply(
        exp.length > 0
          ? `${exp.length} document(s) need renewal (${exp[0].docType.toUpperCase()}).`
          : 'All visible documents are valid.'
      );
    } finally {
      setDocBusy(false);
    }
  };

  const startListening = () => {
    setMicError(null);
    setParsedResult(null);
    setLoggedIncidentId(null);

    const SpeechRecCtor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setMicError('unsupported');
      setTypeMode(true);
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      const activeLang = driverLang;
      rec.lang = SPEECH_LOCALE[activeLang] ?? 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;

      let finalCaptured = '';

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          combined += item[0]?.transcript ?? '';
          if (item.isFinal) {
            finalCaptured = combined;
          }
        }
        setTranscript(combined);
        transcriptRef.current = combined;
      };

      rec.onerror = (ev) => {
        setIsListening(false);
        if (
          ev.error === 'not-allowed' ||
          ev.error === 'service-not-allowed'
        ) {
          setMicError('denied');
          setTypeMode(true);
        }
      };

      rec.onend = () => {
        setIsListening(false);
        const spoken = (finalCaptured || transcriptRef.current).trim();
        if (spoken.length >= 2) {
          void runParse(spoken, activeLang);
        }
      };

      recognitionRef.current = rec;
      setTranscript('');
      setSpokenLang(activeLang);
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
      setMicError('denied');
      setTypeMode(true);
    }
  };

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      setIsListening(false);
    }
  };

  const handleConfirmYes = async () => {
    if (!parsedResult || submitting) return;
    setSubmitting(true);
    try {
      const confirmLang = parsedResult.readback_language ?? spokenLang;
      const confirmStrings = getDriverStrings(confirmLang);
      const incident = await submitIncident(
        parsedResult,
        transcript,
        confirmLang
      );
      setLoggedIncidentId(incident.id);
      if (stagedReportPhotos.length > 0) {
        void attachIncidentPhotos({
          incidentId: incident.id,
          photos: stagedReportPhotos.map((p) => ({
            file: p.file,
            dataUrl: p.dataUrl,
            caption: p.caption,
          })),
          lat: assignedTruck?.position.lat,
          lng: assignedTruck?.position.lng,
          language: confirmLang,
        });
        setStagedReportPhotos([]);
        setReportPhotoMode(false);
      }
      if (incident.needs_human) {
        speakText(confirmStrings.statusEscalation, confirmLang);
      } else {
        speakText(confirmStrings.statusNotified, confirmLang);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetFlow = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTranscript('');
    setParsedResult(null);
    setLoggedIncidentId(null);
  };

  const handleHospitalAlertFromMap = (
    payload: NonNullable<DriverAssistantResponse['pending_alert_payload']>
  ) => {
    if (!assignedTruck) return;
    const placeLat = payload.place?.lat ?? assignedTruck.position.lat;
    const placeLng = payload.place?.lng ?? assignedTruck.position.lng;
    const syntheticParse: VoiceParseResult = {
      driver: assignedDriver,
      truck: assignedTruck,
      trip: assignedTruck.trip,
      location: payload.location,
      locationCoords: {
        lat: placeLat,
        lng: placeLng,
        x: assignedTruck.position.x,
        y: assignedTruck.position.y,
      },
      issue_type: payload.issue_type,
      urgency: payload.urgency,
      summary_english: payload.summary_english,
      needs_human: false,
      confidence: 0.94,
      readback_text: payload.readback_text,
      readback_language: driverLang,
      parser_source: 'rules',
    };
    setTranscript(payload.summary_english);
    setLoggedIncidentId(null);
    setParsedResult(syntheticParse);
    setDriverTab('voice');
    speakText(payload.readback_text, driverLang);
  };

  const activeLocaleStrings = getDriverStrings(
    parsedResult?.readback_language ?? driverLang
  );

  return (
    <main className="max-w-[1120px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Top driver bar: Back + Personalized Greeting + Language Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('landing')}
            aria-label="Back to home"
            className="min-h-[48px] min-w-[48px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] flex items-center justify-center hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div>
            {profile?.name && (
              <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Namaste, {profile.name}
              </p>
            )}
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-50">
              {t.title}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              {t.subtitle}
            </p>
          </div>
        </div>

        {/* Driver Language Switcher (Chosen languages + optional More) */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Select driver speech language"
            className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-stone-200/80 dark:bg-zinc-800"
          >
            {quickLanguages.map((l) => {
              const active = driverLang === l.code;
              return (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setDriverLang(l.code)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-500 text-zinc-950 shadow-sm'
                      : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  {l.nativeLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowAllLangs((v) => !v)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            {showAllLangs ? 'My languages' : 'All 10'}
          </button>
        </div>
      </div>

      {/* Offline Status Banner & Offline Queue Strip */}
      {(offline || simulateOffline) && (
        <div
          role="status"
          className="mt-4 rounded-2xl border border-amber-500/60 bg-amber-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          <div className="flex items-center gap-2.5 text-zinc-900 dark:text-amber-100 font-semibold">
            <WifiOff className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              No signal. Your report is saved and will send when you are back online. (Voice mic may require signal — Type instead is open.)
            </span>
          </div>
        </div>
      )}

      {offlineQueue.length > 0 && (
        <div className="mt-3 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-zinc-800 dark:text-zinc-200">
              Offline Sync Queue ({offlineQueue.length}):
            </span>
            {offlineQueue.slice(0, 4).map((q) => (
              <span
                key={q.clientMutationId}
                className={`px-2 py-0.5 rounded-md font-mono font-semibold ${
                  q.status === 'sent'
                    ? 'bg-green-600/15 text-green-700 dark:text-green-400'
                    : q.status === 'syncing'
                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                }`}
              >
                {q.label} · {q.status === 'queued' ? 'Queued' : q.status === 'syncing' ? 'Syncing' : 'Sent'}
              </span>
            ))}
          </div>
          {offlineQueue.some((q) => q.status !== 'sent') && !offline && !simulateOffline && (
            <button
              type="button"
              disabled={syncingOfflineQueue}
              onClick={() => void flushOfflineQueue(true)}
              className="min-h-[36px] px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingOfflineQueue ? 'animate-spin' : ''}`} />
              <span>Retry Sync</span>
            </button>
          )}
        </div>
      )}

      {driverNotifications.length > 0 && (
        <div className="mt-3 space-y-2">
          {driverNotifications.slice(0, 3).map((notif) => (
            <div
              key={notif.id}
              role="status"
              className="rounded-2xl border border-amber-500/50 bg-amber-500/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
            >
              <div className="flex items-start gap-2.5 text-zinc-900 dark:text-amber-100">
                <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">{notif.title}: </span>
                  <span>{notif.message}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                {notif.kind === 'photo_requested' && notif.incidentId && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoggedIncidentId(notif.incidentId ?? null);
                      setDriverTab('voice');
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-500 text-zinc-950 font-bold text-xs"
                  >
                    Add Photos
                  </button>
                )}
                {(notif.kind === 'document_verified' || notif.kind === 'document_rejected') && (
                  <button
                    type="button"
                    onClick={() => setDriverTab('documents')}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-teal-700 text-white font-bold text-xs"
                  >
                    Open My Documents
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissNotification(notif.id)}
                  aria-label="Dismiss notification"
                  className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-amber-500/20 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Primary Action Strip: Hands-Free Mode, Trip-End Report, Persistent SOS, Developer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setHandsFreeOpen(true)}
            className="min-h-[56px] px-5 py-2.5 rounded-xl bg-zinc-900 dark:bg-amber-500 hover:opacity-95 text-white dark:text-zinc-950 font-extrabold text-sm sm:text-base flex items-center gap-2.5 shadow-md"
          >
            <Headphones className="w-5 h-5" />
            <span>Hey Saathi · Hands-Free Mode</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDriverTab('voice');
              setTripPanelOpen((v) => !v);
            }}
            className={`min-h-[52px] px-4 py-2 rounded-xl border font-bold text-sm flex items-center gap-2 transition-colors ${
              tripPanelOpen
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-zinc-900 dark:text-zinc-100 hover:border-teal-600'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Complete Trip (Voice Report)</span>
          </button>

          <button
            type="button"
            disabled={docBusy}
            onClick={() => void checkMyDocuments()}
            className="min-h-[52px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-amber-500 text-zinc-900 dark:text-zinc-100 font-semibold text-sm flex items-center gap-2"
          >
            <FileText className="w-4 h-4 text-amber-500" />
            <span>{docBusy ? 'Checking...' : 'Check My Documents'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5 ml-auto relative">
          <SosHoldButton
            language={driverLang}
            onTrigger={() => void executeSosAlert()}
          />

          <button
            type="button"
            onClick={() => setDevMenuOpen((v) => !v)}
            aria-label="Developer offline controls"
            className="min-h-[48px] px-3 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
          >
            <Settings2 className="w-4 h-4" />
            <span className="hidden sm:inline">Developer</span>
          </button>

          {devMenuOpen && (
            <div className="absolute right-0 top-14 z-30 w-64 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] p-3 shadow-xl space-y-2 text-xs">
              <p className="font-bold text-zinc-800 dark:text-zinc-200">
                Offline Testing Controls
              </p>
              <label className="flex items-center justify-between gap-2 cursor-pointer py-1">
                <span className="text-zinc-700 dark:text-zinc-300">Simulate offline</span>
                <input
                  type="checkbox"
                  checked={simulateOffline}
                  onChange={(e) => setSimulateOffline(e.target.checked)}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Quick One-Tap Calling & Callback Bar (Desktop & Mobile tel: links) */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="tel:+918041209900"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-bold flex items-center gap-2"
          >
            <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Call Manager (+91 80 4120 9900)</span>
          </a>
          <a
            href="tel:112"
            className="min-h-[44px] px-4 py-2 rounded-xl border border-red-500/50 bg-red-600/10 hover:bg-red-600/20 text-red-700 dark:text-red-300 text-xs sm:text-sm font-bold flex items-center gap-2"
          >
            <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Call 112 (Emergency)</span>
          </a>
        </div>
        <button
          type="button"
          onClick={() => setCallbackModalOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-amber-500/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-bold flex items-center gap-2"
        >
          <PhoneCall className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>Request Callback</span>
        </button>
      </div>

      {sosConfirmed && (
        <div className="mt-4 space-y-3">
          <SosConfirmationCard
            queuedOffline={sosConfirmed.queuedOffline}
            onDismiss={() => setSosConfirmed(null)}
          />
          {sosConfirmed.incidentId && (
            <IncidentPhotoPicker
              incidentId={sosConfirmed.incidentId}
              language={driverLang}
              lat={assignedTruck?.position.lat}
              lng={assignedTruck?.position.lng}
              compact
              title="Post-SOS Scene Photos (Optional · Never delays SOS)"
            />
          )}
        </div>
      )}

      {docReply && (
        <div
          role="status"
          className="mt-4 rounded-2xl border border-teal-600/40 bg-white dark:bg-[#1C2228] p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
            <FileText className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>{docReply}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => speakText(docReply, driverLang)}
              className="min-h-[36px] px-3 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1"
            >
              <Volume2 className="w-3.5 h-3.5 text-amber-500" />
              <span>Play</span>
            </button>
            <button
              type="button"
              onClick={() => setDocReply(null)}
              aria-label="Close document reply"
              className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Driver Sub-Tabs: Voice Report | My Trip Map | My Documents */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Driver sections"
          className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-stone-200/80 dark:bg-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={driverTab === 'voice'}
            onClick={() => setDriverTab('voice')}
            className={`min-h-[48px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors ${
              driverTab === 'voice'
                ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Mic className="w-4 h-4" aria-hidden="true" />
            <span>Voice Report</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={driverTab === 'trip_map'}
            onClick={() => setDriverTab('trip_map')}
            className={`min-h-[48px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors ${
              driverTab === 'trip_map'
                ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <MapPin className="w-4 h-4" aria-hidden="true" />
            <span>My Trip Map</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={driverTab === 'documents'}
            onClick={() => setDriverTab('documents')}
            className={`min-h-[48px] px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors ${
              driverTab === 'documents'
                ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>My Documents</span>
          </button>
        </div>

        {assignedTruck && (
          <div className="text-xs font-mono text-zinc-600 dark:text-zinc-400">
            Assigned Truck: <span className="font-bold text-zinc-900 dark:text-zinc-100">{assignedTruck.number}</span>
            {assignedTruck.trip ? ` · ${assignedTruck.trip.origin} → ${assignedTruck.trip.destination}` : ''}
          </div>
        )}
      </div>

      {/* Trip-End Voice Completion Drawer */}
      {tripPanelOpen && driverTab === 'voice' && (
        <section className="mt-5 rounded-2xl border-2 border-teal-700/60 bg-white dark:bg-[#1C2228] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                Trip-End Voice Completion Report
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Speak damaged goods, shortage, diesel fuel litres, odometer, or delay. Read-back confirmation required before saving.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTripPanelOpen(false)}
              aria-label="Close trip report panel"
              className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                tripListening ? tripRecRef.current?.stop() : startTripVoiceMic()
              }
              className={`min-h-[48px] px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-2 ${
                tripListening
                  ? 'bg-red-600 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>{tripListening ? 'Listening... Tap to stop' : 'Speak Trip Summary'}</span>
            </button>

            {[
              {
                label: 'EN: 2 bags damaged, 85L fuel',
                text: 'Trip complete, 2 bags damaged, 85 litres fuel, odometer 42500',
              },
              {
                label: 'HI: दो बोरी खराब, पचासी लीटर डीजल',
                text: 'ट्रिप पूरी हो गई, दो बोरी खराब, पचासी लीटर डीजल',
              },
              {
                label: 'KN: ಎರಡು ಚೀಲ ಹಾಳಾಗಿದೆ, 85 ಲೀಟರ್',
                text: 'ಟ್ರಿಪ್ ಮುಗಿದಿದೆ, ಎರಡು ಚೀಲ ಹಾಳಾಗಿದೆ, 85 ಲೀಟರ್ ಡೀಸೆಲ್',
              },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setTripTranscript(chip.text);
                  void previewTripReport(chip.text);
                }}
                className="min-h-[44px] px-3 py-1.5 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-teal-600 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
              >
                {chip.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void previewTripReport(tripTranscript);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={tripTranscript}
              onChange={(e) => setTripTranscript(e.target.value)}
              placeholder="Or type trip completion details (e.g. Trip complete, no damage, 90 litres diesel)..."
              className="flex-1 min-h-[48px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-4 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={tripParsing || tripTranscript.trim().length < 2}
              className="min-h-[48px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm"
            >
              {tripParsing ? 'Parsing...' : 'Preview Read-Back'}
            </button>
          </form>

          {tripPreview && (
            <div className="rounded-xl border border-amber-500/60 bg-stone-50 dark:bg-[#14181C] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase text-amber-600 dark:text-amber-400 font-mono">
                  Confirm Trip Log ({Math.round(tripPreview.confidence * 100)}% confidence)
                </span>
                <button
                  type="button"
                  onClick={() => speakText(tripPreview.readback_text, driverLang)}
                  className="text-xs font-semibold flex items-center gap-1 text-zinc-700 dark:text-zinc-300"
                >
                  <Volume2 className="w-3.5 h-3.5 text-amber-500" />
                  <span>Replay</span>
                </button>
              </div>
              <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                “{tripPreview.readback_text}”
              </p>
              {tripPreview.needs_clarification && tripPreview.clarifying_question && (
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  Clarification needed: {tripPreview.clarifying_question}
                </p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2228] border border-stone-200 dark:border-zinc-800">
                  <span className="text-zinc-500 block">Damaged</span>
                  <span className="font-mono font-bold">{tripPreview.damaged_items.count}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2228] border border-stone-200 dark:border-zinc-800">
                  <span className="text-zinc-500 block">Shortage</span>
                  <span className="font-mono font-bold">{tripPreview.shortage.count}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2228] border border-stone-200 dark:border-zinc-800">
                  <span className="text-zinc-500 block">Fuel</span>
                  <span className="font-mono font-bold">
                    {tripPreview.fuel_litres !== null ? `${tripPreview.fuel_litres} L` : '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2228] border border-stone-200 dark:border-zinc-800">
                  <span className="text-zinc-500 block">Odometer</span>
                  <span className="font-mono font-bold">
                    {tripPreview.odometer_km !== null ? `${tripPreview.odometer_km} km` : '—'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={tripSaving}
                  onClick={() => void confirmTripReport()}
                  className="min-h-[48px] px-5 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>Yes, Save Trip Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTripPreview(null)}
                  className="min-h-[48px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-semibold"
                >
                  No, Retry
                </button>
              </div>
            </div>
          )}

          {tripSavedResult && (
            <div className="rounded-xl border border-green-600/50 bg-green-600/10 p-4 flex items-center gap-3 text-sm font-semibold text-green-800 dark:text-green-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                {tripSavedResult.queuedOffline
                  ? 'Trip report queued offline — will sync automatically when online.'
                  : `Trip report saved for ${tripSavedResult.report.truckNumber}. Truck marked available.`}
              </span>
            </div>
          )}
        </section>
      )}

      {driverTab === 'documents' ? (
        <div className="mt-6">
          <DriverDocumentsPanel
            language={driverLang}
            truckNumber={assignedTruck?.number}
          />
        </div>
      ) : driverTab === 'trip_map' ? (
        <div className="mt-6">
          {assignedTruck && routeGraph ? (
            <DriverTripMap
              truck={assignedTruck}
              routeGraph={routeGraph}
              driverId={assignedDriver?.id}
              driverName={session?.user.name ?? profile?.name ?? assignedDriver?.name ?? 'Driver'}
              driverLang={driverLang}
              onRequestHospitalAlert={handleHospitalAlertFromMap}
            />
          ) : (
            <div className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-8 flex justify-center">
              <TruckProgressLoader label="Loading your assigned trip route..." />
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Main 2-column responsive layout */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Voice Microphone Capture + Samples */}
        <section className="lg:col-span-6 rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-5 sm:p-7 flex flex-col items-center">
          <div className="w-full mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t.micHint} ({SPEECH_LOCALE[driverLang]})
            </p>
            <button
              type="button"
              onClick={() => setDriverTab('trip_map')}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>My Trip Map</span>
            </button>
          </div>

          {micError && (
            <div
              role="alert"
              className="w-full mb-5 rounded-xl border border-orange-500/40 bg-orange-500/10 p-4 text-left"
            >
              <div className="flex items-start gap-2.5">
                <MicOff
                  className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {micError === 'denied'
                      ? t.micDeniedTitle
                      : t.speechUnsupported}
                  </p>
                  {micError === 'denied' && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1">
                      {t.micDeniedDesc}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Huge Microphone Button with Pulsing Ring */}
          <div className="relative flex items-center justify-center my-2">
            {isListening && (
              <span
                aria-hidden="true"
                className="absolute w-36 h-36 rounded-full bg-red-500/25 animate-mic-ring"
              />
            )}
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={isListening ? stopListening : startListening}
              aria-label={isListening ? t.tapToStop : t.tapToSpeak}
              className={`relative z-10 w-32 h-32 rounded-full flex flex-col items-center justify-center gap-1.5 font-bold text-sm shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-500 ${
                isListening
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
              }`}
            >
              <Mic className="w-10 h-10" aria-hidden="true" />
              <span className="text-xs px-2 text-center leading-tight">
                {isListening ? t.tapToStop : t.tapToSpeak}
              </span>
            </motion.button>
          </div>

          <div className="mt-4 min-h-[28px] flex items-center justify-center w-full">
            {isListening ? (
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {t.listening}
              </p>
            ) : parsing ? (
              <TruckProgressLoader
                compact
                label="Understanding your voice report..."
              />
            ) : null}
          </div>

          {/* Live Waveform */}
          <div
            aria-hidden="true"
            className="mt-2 h-10 flex items-center justify-center gap-1.5 w-full max-w-[260px]"
          >
            {waveBars.map((h, idx) => (
              <span
                key={idx}
                className={`w-1.5 rounded-full transition-all duration-100 ${
                  isListening
                    ? 'bg-amber-500'
                    : 'bg-stone-300 dark:bg-zinc-700'
                }`}
                style={{ height: `${isListening ? h : 16}%` }}
              />
            ))}
          </div>

          {/* Toggle Type Instead & Optional Report With Photos */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setTypeMode((v) => !v)}
              className="min-h-[48px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center gap-2 transition-colors"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              <span>{typeMode ? t.useVoice : t.typeInstead}</span>
            </button>
            <button
              type="button"
              onClick={() => setReportPhotoMode((v) => !v)}
              className={`min-h-[48px] px-4 py-2 rounded-xl border text-sm font-semibold flex items-center gap-2 transition-colors ${
                reportPhotoMode || stagedReportPhotos.length > 0
                  ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'border-stone-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>
                Report with photos
                {stagedReportPhotos.length > 0 ? ` (${stagedReportPhotos.length})` : ''}
              </span>
            </button>
          </div>

          {reportPhotoMode && (
            <div className="w-full mt-4">
              <IncidentPhotoPicker
                stagedPhotos={stagedReportPhotos}
                onChangeStagedPhotos={setStagedReportPhotos}
                language={driverLang}
                compact
                title="Optional Incident Photos (Max 4)"
              />
            </div>
          )}

          {typeMode && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runParse(transcript, driverLang);
              }}
              className="w-full mt-4 space-y-3"
            >
              <textarea
                rows={3}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={t.placeholder}
                className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-4 py-3 text-base text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={parsing || transcript.trim().length < 2}
                className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-semibold text-base transition-colors"
              >
                {t.sendReport}
              </button>
            </form>
          )}

          {/* Live Transcript Display */}
          {transcript && (
            <div className="w-full mt-5 rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-4">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {t.transcriptLabel}
              </p>
              <p className="mt-1 text-base text-zinc-900 dark:text-zinc-100 leading-relaxed">
                {transcript}
              </p>
            </div>
          )}

          {/* Sample Phrases */}
          <div className="w-full mt-6 pt-5 border-t border-stone-200 dark:border-zinc-800">
            <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-3">
              {t.samplesHeading}
            </p>
            <div className="flex flex-wrap gap-2">
              {samples.map((s) => (
                <button
                  key={s.issue}
                  type="button"
                  onClick={() => {
                    setTranscript(s.transcript);
                    setLoggedIncidentId(null);
                    void runParse(s.transcript, driverLang);
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-amber-500 text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 text-left transition-colors active:scale-[0.98]"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Read-back Confirmation & Driver Status Tracker */}
        <section className="lg:col-span-6 space-y-5">
          {!parsedResult && !liveLoggedIncident && (
            <div className="rounded-2xl border border-dashed border-stone-300 dark:border-zinc-700 bg-white/60 dark:bg-[#1C2228]/60 p-8 text-center">
              <p className="text-base font-semibold text-zinc-800 dark:text-zinc-200">
                {t.readbackTitle}
              </p>
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                Tap the microphone or pick one of the sample driver phrases to hear the read-back confirmation before notifying your manager.
              </p>
            </div>
          )}

          {parsedResult && !liveLoggedIncident && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`rounded-2xl border p-6 bg-white dark:bg-[#1C2228] ${
                parsedResult.needs_human
                  ? 'border-red-500/70'
                  : 'border-amber-500/60'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {activeLocaleStrings.readbackTitle}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    speakText(
                      parsedResult.readback_text,
                      parsedResult.readback_language
                    )
                  }
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800"
                >
                  <Volume2 className="w-4 h-4 text-amber-500" aria-hidden="true" />
                  <span>{activeLocaleStrings.playAudio}</span>
                </button>
              </div>

              <p className="mt-4 text-lg sm:text-xl font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed bg-stone-50 dark:bg-[#14181C] rounded-xl p-4 border border-stone-200 dark:border-zinc-800">
                “{parsedResult.readback_text}”
              </p>

              {/* Extracted Structured Details */}
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                    {activeLocaleStrings.truckLabel}
                  </span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {parsedResult.truck?.number ?? 'KA01AB1234'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                    {activeLocaleStrings.locationLabel}
                  </span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {parsedResult.location}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                    {activeLocaleStrings.issueLabel}
                  </span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {ISSUE_DISPLAY[parsedResult.issue_type]} ({parsedResult.urgency})
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#14181C]">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                    {activeLocaleStrings.confidenceLabel}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {Math.round(parsedResult.confidence * 100)}% · {parsedResult.parser_source}
                  </span>
                </div>
              </div>

              {/* Big Yes / No Buttons */}
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmYes}
                  className="min-h-[56px] px-5 py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
                >
                  <Check className="w-5 h-5" aria-hidden="true" />
                  <span>{activeLocaleStrings.yesLog}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetFlow}
                  className="min-h-[56px] px-5 py-3 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] hover:bg-stone-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-semibold text-base flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                  <span>{activeLocaleStrings.noRetry}</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* Status Updates after Yes */}
          {liveLoggedIncident && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`rounded-2xl border p-6 ${
                liveLoggedIncident.needs_human
                  ? 'border-red-600 bg-red-600/10 dark:bg-red-950/40'
                  : 'border-teal-600/60 bg-white dark:bg-[#1C2228]'
              }`}
            >
              {liveLoggedIncident.needs_human ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      className="w-8 h-8 text-red-600 dark:text-red-400 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-mono font-semibold text-red-600 dark:text-red-400">
                        PRIORITY HUMAN ESCALATION · {liveLoggedIncident.truckNumber}
                      </p>
                      <h2 className="text-xl font-bold text-zinc-900 dark:text-white mt-1">
                        {getDriverStrings(liveLoggedIncident.language).statusEscalation}
                      </h2>
                      <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-1">
                        {liveLoggedIncident.escalation_reason}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-red-600 text-white p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <PhoneCall className="w-5 h-5" aria-hidden="true" />
                      <span className="font-semibold text-sm sm:text-base">
                        Fleet Control Desk · +91 80 4120 9900
                      </span>
                    </div>
                    <span className="font-mono text-xs uppercase">Direct Bridge</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                    {liveLoggedIncident.truckNumber} · {liveLoggedIncident.location}
                  </h2>

                  <ol className="space-y-3">
                    <li className="flex items-center gap-3 text-sm sm:text-base font-semibold text-green-700 dark:text-green-400">
                      <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>
                        {getDriverStrings(liveLoggedIncident.language).statusUnderstood}
                      </span>
                    </li>
                    <li className="flex items-center gap-3 text-sm sm:text-base font-semibold text-green-700 dark:text-green-400">
                      <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>
                        {getDriverStrings(liveLoggedIncident.language).statusNotified}
                      </span>
                    </li>
                    <li
                      className={`flex items-center gap-3 text-sm sm:text-base font-semibold ${
                        liveLoggedIncident.status === 'replacement_confirmed'
                          ? 'text-green-700 dark:text-green-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>
                        {liveLoggedIncident.status === 'replacement_confirmed'
                          ? `Replacement confirmed: ${liveLoggedIncident.assignedReplacementDriverName}`
                          : getDriverStrings(liveLoggedIncident.language)
                              .statusReplacement}
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              <div className="mt-4">
                <IncidentPhotoPicker
                  incidentId={liveLoggedIncident.id}
                  existingCount={liveLoggedIncident.attachments?.length ?? 0}
                  language={driverLang}
                  lat={liveLoggedIncident.locationCoords?.lat}
                  lng={liveLoggedIncident.locationCoords?.lng}
                  compact
                  title="Attach Scene / Part Photos (Optional · Max 4)"
                />
              </div>

              <div className="mt-6 pt-4 border-t border-stone-200 dark:border-zinc-800 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleResetFlow}
                  className="min-h-[48px] px-4 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-semibold flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>{t.reportAnother}</span>
                </button>
                {session?.user.role !== 'driver' && (
                  <button
                    type="button"
                    onClick={() => setView('manager')}
                    className="min-h-[48px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                  >
                    Open Manager Console
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </section>
      </div>

      {/* Driver Voice AI Agent (Trip ETA, Replacement Tracking, Manager Contact) */}
      <div className="mt-6">
        <VoiceAgentPanel role="driver" />
      </div>
      </>
      )}

      <HandsFreeDriverMode
        open={handsFreeOpen}
        onClose={() => setHandsFreeOpen(false)}
        driverLang={driverLang}
        assignedTruck={assignedTruck}
        driverId={assignedDriver?.id}
        driverName={session?.user.name ?? profile?.name ?? assignedDriver?.name ?? 'Driver'}
      />

      <SosSpokenCountdownModal
        open={sosCountdownOpen}
        language={driverLang}
        onConfirmNow={() => void executeSosAlert()}
        onCancel={() => setSosCountdownOpen(false)}
      />

      <CallbackRequestModal
        open={callbackModalOpen}
        onClose={() => setCallbackModalOpen(false)}
        truckNumber={assignedTruck?.number}
        defaultPhone={assignedDriver?.phone ?? session?.user.phone}
        language={driverLang}
      />
    </main>
  );
}
