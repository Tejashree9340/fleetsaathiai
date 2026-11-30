import {
  AlertTriangle,
  Check,
  Mic,
  MicOff,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Language, TripReport, Truck, VoiceParseResult } from '../../shared/types';
import { SPEECH_LOCALE } from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';
import {
  SosConfirmationCard,
  SosHoldButton,
  SosSpokenCountdownModal,
} from './SosControl';

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult:
    | ((ev: {
        results: ArrayLike<{
          isFinal: boolean;
          [i: number]: { transcript: string };
        }>;
      }) => void)
    | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface HandsFreeDriverModeProps {
  open: boolean;
  onClose: () => void;
  driverLang: Language;
  assignedTruck: Truck | null;
  driverId?: string;
  driverName: string;
}

type VoiceLoopState = 'ready' | 'listening' | 'thinking' | 'speaking';

type PendingConfirmation =
  | { kind: 'incident'; parsed: VoiceParseResult; transcript: string }
  | { kind: 'trip_report'; report: TripReport; transcript: string }
  | null;

const STOP_PATTERN =
  /^(stop|bas|nillisu|quit|exit|band karo|रुको|बस|बंद करो|ನಿಲ್ಲಿಸು|ಸಾಕು)[.! ]*$/i;
const YES_PATTERN =
  /^(yes|yeah|yep|ok|okay|confirm|haan|ha|ji|हाँ|हां|ಹೌದು|ಸರಿ)[.! ]*$/i;
const NO_PATTERN =
  /^(no|nope|cancel|nahi|mat|नहीं|ಬೇಡ|ಇಲ್ಲ)[.! ]*$/i;
const SOS_PATTERN =
  /^(help|sos|emergency)[.! ]*$|\b(sos|bachao|madad|sahaya|बचाओ|मदद|ಸಹಾಯ)\b/i;
const TRIP_END_PATTERN =
  /(trip complete|trip end|trip finished|reached drop|unloaded|delivered|fuel.*lit|diesel.*lit|litres|liters|odometer|damaged|shortage|bags|ट्रिप पूरी|ट्रिप खत्म|माल उतर|डीजल|लीटर|ಟ್ರಿಪ್ ಮುಗಿದಿದೆ|ಡೀಸೆಲ್|ಲೀಟರ್)/i;
const MAP_OR_DOC_PATTERN =
  /(petrol|diesel bunk|fuel bunk|pump|hospital|clinic|doctor|hotel|dhaba|parking|pickup|drop|how far|distance|eta|navigate|permit|insurance|licen[cs]e|fitness|puc|rc|document|documents|paper|papers|कागज|परमिट|बीमा|अस्पताल|पेट्रोल|ढाबा|ಹತ್ತಿರದ|ಪೆಟ್ರೋಲ್|ಆಸ್ಪತ್ರೆ|ದಾಖಲೆ|ಪರ್ಮಿಟ್|ವಿಮೆ)/i;

export function HandsFreeDriverMode({
  open,
  onClose,
  driverLang,
  assignedTruck,
  driverId,
  driverName,
}: HandsFreeDriverModeProps) {
  const prefersReduced = useReducedMotion();
  const offline = useFleetStore((s) => s.offline);
  const parseVoice = useFleetStore((s) => s.parseVoice);
  const submitIncident = useFleetStore((s) => s.submitIncident);
  const submitTripReport = useFleetStore((s) => s.submitTripReport);
  const runDriverAssistantCommand = useFleetStore(
    (s) => s.runDriverAssistantCommand
  );
  const triggerSos = useFleetStore((s) => s.triggerSos);

  const [loopState, setLoopState] = useState<VoiceLoopState>('ready');
  const [heardText, setHeardText] = useState('');
  const [replyText, setReplyText] = useState('');
  const [typeCommand, setTypeCommand] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation>(null);
  const [sosCountdownOpen, setSosCountdownOpen] = useState(false);
  const [sosSentStatus, setSosSentStatus] = useState<{
    sent: boolean;
    queuedOffline: boolean;
  } | null>(null);
  const [waveBars, setWaveBars] = useState<number[]>(Array(14).fill(22));
  const [micUnavailable, setMicUnavailable] = useState(false);

  const activeRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const transcriptRef = useRef('');

  const safetyDisclaimer =
    driverLang === 'hi'
      ? 'सुरक्षित रूप से पार्क होने या माउंट पर होने पर ही हैंड्स-फ़्री उपयोग करें।'
      : driverLang === 'kn'
        ? 'ಸುರಕ್ಷಿತವಾಗಿ ನಿಲ್ಲಿಸಿದಾಗ ಅಥವಾ ಮೌಂಟ್ ಇದ್ದಾಗ ಮಾತ್ರ ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ಬಳಸಿ.'
        : 'Use hands-free only when safely parked or with a mount.';

  const clearTimersAndSpeech = () => {
    activeRef.current = false;
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    if (!open) {
      clearTimersAndSpeech();
      setLoopState('ready');
      setPendingConfirm(null);
      setSosCountdownOpen(false);
    }
    return () => {
      clearTimersAndSpeech();
    };
  }, [open]);

  useEffect(() => {
    if (loopState !== 'listening' || prefersReduced) {
      setWaveBars(Array(14).fill(24));
      return;
    }
    const id = window.setInterval(() => {
      setWaveBars(
        Array.from({ length: 14 }, () => Math.round(25 + Math.random() * 75))
      );
    }, 105);
    return () => window.clearInterval(id);
  }, [loopState, prefersReduced]);

  const speakAndThen = (text: string, lang: Language, after?: () => void) => {
    setReplyText(text);
    setLoopState('speaking');
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      globalThis.setTimeout(() => {
        if (after) after();
        else setLoopState('ready');
      }, 900);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = SPEECH_LOCALE[lang] ?? 'en-IN';
      u.rate = 0.96;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        if (after) after();
        else setLoopState('ready');
      };
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
      // Fallback guard in case speechSynthesis onend doesn't fire in headless browsers
      window.setTimeout(done, Math.min(8000, Math.max(2200, text.length * 65)));
    } catch {
      if (after) after();
      else setLoopState('ready');
    }
  };

  const listenOnce = () => {
    if (!activeRef.current) {
      setLoopState('ready');
      return;
    }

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
      setMicUnavailable(true);
      setLoopState('ready');
      activeRef.current = false;
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALE[driverLang] ?? 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;
      let captured = '';
      transcriptRef.current = '';

      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
      }
      // 20-second silence auto-stop
      silenceTimerRef.current = window.setTimeout(() => {
        activeRef.current = false;
        try {
          rec.stop();
        } catch {
          // ignore
        }
        setLoopState('ready');
        setReplyText(
          driverLang === 'hi'
            ? '20 सेकंड की चुप्पी के बाद सुनाई बंद कर दी गई।'
            : driverLang === 'kn'
              ? '20 ಸೆಕೆಂಡು ಮೌನದ ನಂತರ ಕೇಳುವುದನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ.'
              : 'Stopped listening after 20 seconds of silence.'
        );
      }, 20_000);

      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i++) {
          combined += ev.results[i][0]?.transcript ?? '';
          if (ev.results[i].isFinal) captured = combined;
        }
        setHeardText(combined);
        transcriptRef.current = combined;
      };

      rec.onerror = (ev) => {
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setMicUnavailable(true);
          activeRef.current = false;
          setLoopState('ready');
        }
      };

      rec.onend = () => {
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        const spoken = (captured || transcriptRef.current).trim();
        if (!activeRef.current) {
          setLoopState('ready');
          return;
        }
        if (spoken.length >= 2) {
          void processSpokenUtterance(spoken);
        } else {
          setLoopState('ready');
          activeRef.current = false;
        }
      };

      recognitionRef.current = rec;
      setHeardText('');
      setLoopState('listening');
      rec.start();
    } catch {
      setMicUnavailable(true);
      activeRef.current = false;
      setLoopState('ready');
    }
  };

  const executeSos = async () => {
    setSosCountdownOpen(false);
    activeRef.current = false;
    const res = await triggerSos({
      truckId: assignedTruck?.id,
      truckNumber: assignedTruck?.number,
      driverId,
      driverName,
      language: driverLang,
      lat: assignedTruck?.position.lat,
      lng: assignedTruck?.position.lng,
      note: 'SOS triggered from Hands-Free Driver Mode',
    });
    setSosSentStatus({ sent: true, queuedOffline: res.queuedOffline });
    const msg = res.queuedOffline
      ? 'Alert saved, not yet delivered. Call your manager or 112 directly.'
      : 'Your manager has been alerted. Stay where you are if it is safe.';
    speakAndThen(msg, driverLang);
  };

  const processSpokenUtterance = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setHeardText(clean);

    // 1. Stop words
    if (STOP_PATTERN.test(clean)) {
      activeRef.current = false;
      const bye =
        driverLang === 'hi'
          ? 'ठीक है, सुरक्षित ड्राइव करें।'
          : driverLang === 'kn'
            ? 'ಸರಿ, ಸುರಕ್ಷಿತವಾಗಿ ಚಾಲನೆ ಮಾಡಿ.'
            : 'Okay, stopping hands-free mode. Drive safely.';
      speakAndThen(bye, driverLang);
      return;
    }

    // 2. Spoken SOS trigger
    if (SOS_PATTERN.test(clean)) {
      activeRef.current = false;
      setSosCountdownOpen(true);
      const sosPrompt =
        driverLang === 'hi'
          ? '5 सेकंड में SOS अलर्ट भेजा जाएगा। रोकने के लिए Cancel दबाएं।'
          : driverLang === 'kn'
            ? '5 ಸೆಕೆಂಡುಗಳಲ್ಲಿ SOS ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.'
            : 'Sending SOS emergency alert in 5 seconds. Tap Cancel to stop.';
      speakAndThen(sosPrompt, driverLang);
      return;
    }

    setLoopState('thinking');

    // 3. Pending confirmation (Yes / No)
    if (pendingConfirm && YES_PATTERN.test(clean)) {
      if (pendingConfirm.kind === 'incident') {
        const inc = await submitIncident(
          pendingConfirm.parsed,
          pendingConfirm.transcript,
          pendingConfirm.parsed.readback_language ?? driverLang
        );
        setPendingConfirm(null);
        const msg = offline
          ? 'Saved offline. Your report will send when signal returns.'
          : inc.needs_human
            ? 'Priority escalation sent to your fleet manager.'
            : 'Incident logged and your manager has been notified.';
        speakAndThen(msg, driverLang, () => {
          if (activeRef.current) listenOnce();
        });
        return;
      }
      if (pendingConfirm.kind === 'trip_report') {
        const savedRes = await submitTripReport({
          tripId: assignedTruck?.trip?.id ?? `trip-${assignedTruck?.id ?? 'trk-1'}`,
          truckId: assignedTruck?.id ?? 'trk-1',
          driverId,
          driverName,
          transcript: pendingConfirm.transcript,
          language: driverLang,
          confirm: true,
        });
        setPendingConfirm(null);
        const msg = savedRes.queuedOffline
          ? 'Trip report saved offline and will sync when signal returns.'
          : 'Trip report saved. Your truck is now marked available.';
        speakAndThen(msg, driverLang, () => {
          if (activeRef.current) listenOnce();
        });
        return;
      }
    }

    if (pendingConfirm && NO_PATTERN.test(clean)) {
      setPendingConfirm(null);
      const cancelMsg =
        driverLang === 'hi'
          ? 'ठीक है, रद्द किया गया। कुछ और बताएं।'
          : driverLang === 'kn'
            ? 'ಸರಿ, ರದ್ದುಮಾಡಲಾಗಿದೆ. ಮತ್ತೇನಾದರೂ ಹೇಳಿ.'
            : 'Okay, cancelled. What else can I help with?';
      speakAndThen(cancelMsg, driverLang, () => {
        if (activeRef.current) listenOnce();
      });
      return;
    }

    // 4. Trip completion voice report
    if (TRIP_END_PATTERN.test(clean)) {
      try {
        const preview = await submitTripReport({
          tripId: assignedTruck?.trip?.id ?? `trip-${assignedTruck?.id ?? 'trk-1'}`,
          truckId: assignedTruck?.id ?? 'trk-1',
          driverId,
          driverName,
          transcript: clean,
          language: driverLang,
          confirm: false,
        });
        setPendingConfirm({
          kind: 'trip_report',
          report: preview.report,
          transcript: clean,
        });
        const ask = preview.report.needs_clarification && preview.report.clarifying_question
          ? preview.report.clarifying_question
          : preview.report.readback_text;
        speakAndThen(ask, driverLang, () => {
          if (activeRef.current) listenOnce();
        });
      } catch {
        speakAndThen('Could not parse trip report. Please try again.', driverLang);
      }
      return;
    }

    // 5. Map, stops, distance, or document queries
    if (MAP_OR_DOC_PATTERN.test(clean)) {
      try {
        const res = await runDriverAssistantCommand({
          transcript: clean,
          language: driverLang,
          lat: assignedTruck?.position.lat ?? 12.9716,
          lng: assignedTruck?.position.lng ?? 77.5946,
          radiusKm: 10,
          truckNumber: assignedTruck?.number ?? 'KA01AB1234',
          pickupName: assignedTruck?.trip?.origin,
          dropName: assignedTruck?.trip?.destination,
          etaMinutes: assignedTruck?.trip?.etaMinutes,
          driverId,
          truckId: assignedTruck?.id,
        });
        speakAndThen(res.reply_text, res.spoken_language, () => {
          if (activeRef.current) listenOnce();
        });
      } catch {
        speakAndThen('Could not look up route or documents right now.', driverLang);
      }
      return;
    }

    // 6. Standard incident report
    const parsed = await parseVoice(clean, driverLang, driverId);
    setPendingConfirm({
      kind: 'incident',
      parsed,
      transcript: clean,
    });
    speakAndThen(parsed.readback_text, parsed.readback_language, () => {
      if (activeRef.current) listenOnce();
    });
  };

  const handleStartHandsFree = () => {
    setSosSentStatus(null);
    activeRef.current = true;
    listenOnce();
  };

  const handleStopHandsFree = () => {
    clearTimersAndSpeech();
    setLoopState('ready');
  };

  if (!open) return null;

  const stateTitle =
    loopState === 'listening'
      ? driverLang === 'hi'
        ? 'सुन रहा हूँ...'
        : driverLang === 'kn'
          ? 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ...'
          : 'Listening...'
      : loopState === 'thinking'
        ? driverLang === 'hi'
          ? 'समझ रहा हूँ...'
          : driverLang === 'kn'
            ? 'ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ...'
            : 'Thinking...'
        : loopState === 'speaking'
          ? driverLang === 'hi'
            ? 'बोल रहा हूँ...'
            : driverLang === 'kn'
              ? 'ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ...'
              : 'Speaking...'
          : 'Tap Start to Speak';

  const truckMoving = loopState === 'listening' || loopState === 'thinking';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hands-free Driver Mode"
      className="fixed inset-0 z-50 bg-[#14181C] text-[#F6F4EF] flex flex-col justify-between p-4 sm:p-8 overflow-y-auto"
    >
      {/* Top Bar: Safety Banner + SOS + Close */}
      <div className="max-w-3xl w-full mx-auto space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm sm:text-base">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{safetyDisclaimer}</span>
          </div>
          <div className="flex items-center gap-2.5 ml-auto">
            <SosHoldButton
              compact
              language={driverLang}
              onTrigger={() => void executeSos()}
            />
            <button
              type="button"
              onClick={() => {
                handleStopHandsFree();
                onClose();
              }}
              aria-label="Exit hands-free mode"
              className="min-h-[48px] min-w-[48px] px-4 rounded-xl border border-zinc-700 bg-[#1C2228] hover:bg-zinc-800 text-white font-bold flex items-center gap-2"
            >
              <X className="w-5 h-5" />
              <span>Exit</span>
            </button>
          </div>
        </div>

        {/* Road strip with SVG truck as state indicator */}
        <div className="rounded-2xl border border-zinc-800 bg-[#1C2228] px-4 py-3 overflow-hidden">
          <div className="flex items-center justify-between text-xs font-mono text-zinc-400 mb-2">
            <span>{assignedTruck?.number ?? 'TRUCK'} · HANDS-FREE</span>
            <span className="uppercase text-amber-400 font-bold">{loopState}</span>
          </div>
          <div className="relative h-10 bg-[#14181C] rounded-xl border border-zinc-800 flex items-center px-3 overflow-hidden">
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-zinc-700" />
            <motion.div
              animate={
                prefersReduced
                  ? { x: 0 }
                  : truckMoving
                    ? { x: [0, 120, 220, 120, 0] }
                    : { x: 16 }
              }
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
              className="relative z-10 flex items-center gap-1.5 bg-amber-500 text-zinc-950 px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold shadow"
            >
              <span>SAATHI</span>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Center Huge Status, Waveform & Spoken Reply */}
      <div className="max-w-3xl w-full mx-auto my-6 flex-1 flex flex-col items-center justify-center text-center space-y-6">
        <h1 className="text-[32px] sm:text-5xl font-black tracking-tight text-white leading-tight">
          {stateTitle}
        </h1>

        {/* High-contrast waveform */}
        <div
          aria-hidden="true"
          className="h-14 flex items-center justify-center gap-2"
        >
          {waveBars.map((h, i) => (
            <span
              key={i}
              className={`w-2.5 rounded-full transition-all duration-100 ${
                loopState === 'listening'
                  ? 'bg-red-500'
                  : loopState === 'speaking'
                    ? 'bg-teal-500'
                    : loopState === 'thinking'
                      ? 'bg-amber-500'
                      : 'bg-zinc-700'
              }`}
              style={{
                height: `${loopState === 'listening' || loopState === 'speaking' ? h : 28}%`,
              }}
            />
          ))}
        </div>

        {heardText && (
          <p className="text-xl sm:text-2xl font-semibold text-amber-300 max-w-2xl">
            “{heardText}”
          </p>
        )}

        {replyText && (
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-700 bg-[#1C2228] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-center gap-2 text-xs font-mono uppercase text-teal-400">
              <Volume2 className="w-4 h-4" />
              <span>Saathi Voice</span>
            </div>
            <p className="text-[28px] sm:text-3xl font-bold text-white leading-snug">
              {replyText}
            </p>
            {pendingConfirm && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void processSpokenUtterance('yes')}
                  className="min-h-[72px] rounded-2xl bg-green-600 hover:bg-green-700 text-white text-2xl font-black flex items-center justify-center gap-2"
                >
                  <Check className="w-7 h-7" />
                  <span>YES</span>
                </button>
                <button
                  type="button"
                  onClick={() => void processSpokenUtterance('no')}
                  className="min-h-[72px] rounded-2xl border-2 border-zinc-600 bg-[#14181C] hover:bg-zinc-800 text-white text-2xl font-black flex items-center justify-center gap-2"
                >
                  <X className="w-7 h-7" />
                  <span>NO</span>
                </button>
              </div>
            )}
          </div>
        )}

        {sosSentStatus?.sent && (
          <div className="w-full max-w-2xl text-left">
            <SosConfirmationCard
              queuedOffline={sosSentStatus.queuedOffline}
              onDismiss={() => setSosSentStatus(null)}
            />
          </div>
        )}

        {micUnavailable && (
          <p className="text-sm text-amber-300">
            Microphone unavailable — use Chrome and allow mic, or type a command below.
          </p>
        )}
      </div>

      {/* Bottom Huge Primary Controls (min 72px height) */}
      <div className="max-w-3xl w-full mx-auto space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={handleStartHandsFree}
            disabled={loopState === 'listening' || loopState === 'thinking'}
            className="min-h-[76px] rounded-2xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-zinc-950 font-black text-2xl flex items-center justify-center gap-3 shadow-xl"
          >
            <Mic className="w-8 h-8" />
            <span>{loopState === 'listening' ? 'Listening...' : 'Start Voice'}</span>
          </button>

          <button
            type="button"
            onClick={handleStopHandsFree}
            className="min-h-[76px] rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-2xl flex items-center justify-center gap-3 shadow-xl"
          >
            <MicOff className="w-8 h-8" />
            <span>Stop</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!typeCommand.trim()) return;
            const val = typeCommand;
            setTypeCommand('');
            activeRef.current = false;
            void processSpokenUtterance(val);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={typeCommand}
            onChange={(e) => setTypeCommand(e.target.value)}
            placeholder='Speak or type: "Nearest petrol bunk", "Is my permit valid?", "Trip complete 80 litres diesel", or "Stop"'
            className="flex-1 min-h-[52px] rounded-xl border border-zinc-700 bg-[#1C2228] px-4 text-base text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="min-h-[52px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </div>

      <SosSpokenCountdownModal
        open={sosCountdownOpen}
        language={driverLang}
        onConfirmNow={() => void executeSos()}
        onCancel={() => {
          setSosCountdownOpen(false);
          setReplyText('SOS cancelled.');
        }}
      />
    </div>
  );
}
