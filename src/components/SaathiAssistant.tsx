import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  History,
  Mic,
  MicOff,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  AssistantCommandResponse,
  CustomerDraft,
  Language,
} from '../../shared/types';
import { SPEECH_LOCALE } from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';
import { TruckProgressLoader } from './TruckAnimations';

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

const SUGGESTED_COMMANDS = [
  'Brief me',
  'Which documents are expiring?',
  'Show all delayed trucks',
  'Where is truck KA01AB1234?',
  "Summarise today's incidents",
  'Who is available near Tumakuru?',
  'Zoom to Chennai',
  'Approve Ramesh as replacement for incident 3',
  'Send a delay update to the customer for truck KA01AB1234',
];

export function SaathiAssistant() {
  const prefersReduced = useReducedMotion();
  const driverLang = useFleetStore((s) => s.driverLang);
  const session = useFleetStore((s) => s.session);
  const showToast = useFleetStore((s) => s.showToast);
  const runSaathiCommand = useFleetStore((s) => s.runSaathiCommand);
  const confirmSaathiAction = useFleetStore((s) => s.confirmSaathiAction);
  const cancelSaathiAction = useFleetStore((s) => s.cancelSaathiAction);
  const undoSaathiAction = useFleetStore((s) => s.undoSaathiAction);

  const primaryLang: Language =
    session?.user.languages?.[0] ?? driverLang ?? 'en';

  const [open, setOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [response, setResponse] = useState<AssistantCommandResponse | null>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [confirmExpiresAt, setConfirmExpiresAt] = useState<number | null>(null);
  const [confirmSecondsLeft, setConfirmSecondsLeft] = useState<number>(0);

  const [undoToken, setUndoToken] = useState<string | null>(null);
  const [undoExpiresAt, setUndoExpiresAt] = useState<number | null>(null);
  const [undoSecondsLeft, setUndoSecondsLeft] = useState<number>(0);

  const [draftEditor, setDraftEditor] = useState<CustomerDraft | null>(null);
  const [draftText, setDraftText] = useState('');
  const [chipHistory, setChipHistory] = useState<string[]>([]);
  const [waveBars, setWaveBars] = useState<number[]>(Array(16).fill(20));

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptRef = useRef('');
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  // Animated listening waveform bars
  useEffect(() => {
    if (!isListening || prefersReduced) {
      setWaveBars(Array(16).fill(18));
      return;
    }
    const id = window.setInterval(() => {
      setWaveBars(
        Array.from({ length: 16 }, () => Math.round(24 + Math.random() * 74))
      );
    }, 105);
    return () => window.clearInterval(id);
  }, [isListening, prefersReduced]);

  // 10-second confirmation countdown
  useEffect(() => {
    if (!pendingToken || !confirmExpiresAt) {
      setConfirmSecondsLeft(0);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((confirmExpiresAt - Date.now()) / 1000));
      setConfirmSecondsLeft(rem);
      if (rem === 0) {
        setPendingToken(null);
        setConfirmExpiresAt(null);
      }
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [pendingToken, confirmExpiresAt]);

  // 30-second undo countdown
  useEffect(() => {
    if (!undoToken || !undoExpiresAt) {
      setUndoSecondsLeft(0);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((undoExpiresAt - Date.now()) / 1000));
      setUndoSecondsLeft(rem);
      if (rem === 0) {
        setUndoToken(null);
        setUndoExpiresAt(null);
      }
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [undoToken, undoExpiresAt]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  const speakReply = (text: string, lang: Language = primaryLang) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = SPEECH_LOCALE[lang] ?? 'en-IN';
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore TTS errors
    }
  };

  const applyAssistantResult = (res: AssistantCommandResponse) => {
    setResponse(res);
    speakReply(res.reply_text, res.spoken_language ?? primaryLang);

    if (res.requires_confirmation && res.confirmation_token && res.expires_at) {
      setPendingToken(res.confirmation_token);
      setConfirmExpiresAt(res.expires_at);
    } else {
      setPendingToken(null);
      setConfirmExpiresAt(null);
    }

    if (res.undo_token && res.undo_expires_at) {
      setUndoToken(res.undo_token);
      setUndoExpiresAt(res.undo_expires_at);
    }

    if (res.customer_draft) {
      setDraftEditor(res.customer_draft);
      setDraftText(res.customer_draft.message);
    }

    if (
      res.executed &&
      res.client_effect?.type === 'call_driver' &&
      res.client_effect.payload?.phone
    ) {
      const tel = `tel:${String(res.client_effect.payload.phone).replace(/\s+/g, '')}`;
      const a = document.createElement('a');
      a.href = tel;
      a.className = 'hidden';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  const sendTranscript = async (raw: string) => {
    const clean = raw.trim();
    if (!clean || busy) return;
    setBusy(true);
    setTranscript(clean);
    try {
      const res = await runSaathiCommand(
        clean,
        primaryLang,
        pendingToken ?? undefined
      );
      applyAssistantResult(res);
      setChipHistory((prev) =>
        [clean, ...prev.filter((c) => c !== clean)].slice(0, 6)
      );
    } catch (err) {
      showToast(
        'warning',
        err instanceof Error ? err.message : 'Saathi could not process command.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmClick = async () => {
    if (!pendingToken || busy) return;
    setBusy(true);
    try {
      const res = await confirmSaathiAction(pendingToken, primaryLang);
      applyAssistantResult(res);
    } catch (err) {
      showToast('warning', err instanceof Error ? err.message : 'Confirm failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelClick = async () => {
    if (!pendingToken || busy) return;
    setBusy(true);
    try {
      const res = await cancelSaathiAction(pendingToken, primaryLang);
      applyAssistantResult(res);
    } finally {
      setBusy(false);
    }
  };

  const handleUndoClick = async () => {
    if (!undoToken || busy) return;
    setBusy(true);
    try {
      const res = await undoSaathiAction(undoToken, primaryLang);
      setUndoToken(null);
      setUndoExpiresAt(null);
      if (res.params?.revertedKind === 'draft_customer_delay') {
        setDraftEditor(null);
      }
      applyAssistantResult(res);
      showToast('info', 'Last action undone.');
    } catch (err) {
      showToast('warning', err instanceof Error ? err.message : 'Undo failed');
    } finally {
      setBusy(false);
    }
  };

  const startPushToTalk = () => {
    if (!open) setOpen(true);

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
      showToast(
        'info',
        'Use Chrome and allow the microphone, or type a command below.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALE[primaryLang] ?? 'en-IN';
      rec.continuous = false; // Push-to-talk only; never listen continuously
      rec.interimResults = true;
      let captured = '';

      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i++) {
          combined += ev.results[i][0]?.transcript ?? '';
          if (ev.results[i].isFinal) captured = combined;
        }
        setTranscript(combined);
        transcriptRef.current = combined;
      };

      rec.onerror = () => setIsListening(false);
      rec.onend = () => {
        setIsListening(false);
        const finalText = (captured || transcriptRef.current).trim();
        if (finalText.length >= 1) {
          void sendTranscript(finalText);
        }
      };

      recognitionRef.current = rec;
      setTranscript('');
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const stopPushToTalk = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      setIsListening(false);
    }
  };

  // Keyboard shortcut: Space while focused on the panel (never inside text inputs)
  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (isListening) {
        stopPushToTalk();
      } else {
        startPushToTalk();
      }
    }
  };

  return (
    <>
      {/* Floating Push-to-Talk Mic Button (Bottom-Right on every Manager screen) */}
      <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5">
        {!open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="hidden sm:flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white/95 dark:bg-[#1C2228]/95 text-xs font-bold text-zinc-900 dark:text-zinc-100 shadow-lg hover:border-amber-500 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            <span>Ask Saathi</span>
          </button>
        )}

        <div className="relative">
          {isListening && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-red-500/35 animate-mic-ring"
            />
          )}
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            onClick={() => {
              if (!open) {
                setOpen(true);
                setTimeout(() => panelRef.current?.focus(), 60);
                return;
              }
              if (isListening) {
                stopPushToTalk();
              } else {
                startPushToTalk();
              }
            }}
            aria-label={
              open
                ? isListening
                  ? 'Stop listening to Saathi'
                  : 'Push to talk to Saathi'
                : 'Open Saathi Manager Voice Assistant'
            }
            className={`relative z-10 w-14 h-14 rounded-full shadow-xl flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 ${
              isListening
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
            }`}
          >
            {isListening ? (
              <MicOff className="w-6 h-6" aria-hidden="true" />
            ) : (
              <Mic className="w-6 h-6" aria-hidden="true" />
            )}
          </motion.button>
        </div>
      </div>

      {/* Slide-Up Saathi Assistant Panel */}
      <AnimatePresence>
        {open && (
          <motion.section
            ref={panelRef}
            tabIndex={-1}
            onKeyDown={handlePanelKeyDown}
            role="dialog"
            aria-label="Saathi Manager Voice Assistant"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-22 right-4 sm:right-5 z-40 w-[calc(100vw-2rem)] sm:w-[460px] max-h-[82vh] overflow-y-auto rounded-2xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] shadow-2xl p-4 sm:p-5 space-y-4 focus:outline-none"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-600 inline-block" />
                  <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                    Saathi · Manager Voice Assistant
                  </h2>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Push-to-talk ({SPEECH_LOCALE[primaryLang]}) · Press <kbd className="px-1 py-0.5 rounded bg-stone-200 dark:bg-zinc-800 font-mono text-[10px]">Space</kbd> when panel focused
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute Saathi voice' : 'Mute Saathi voice'}
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-stone-300 dark:border-zinc-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-zinc-800"
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-zinc-500" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-amber-500" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isListening) stopPushToTalk();
                    setOpen(false);
                  }}
                  aria-label="Close Saathi assistant"
                  className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Push-to-talk control + animated waveform */}
            <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={isListening ? stopPushToTalk : startPushToTalk}
                  className={`min-h-[44px] px-4 py-2 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors ${
                    isListening
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                  <span>{isListening ? 'Release / Stop' : 'Hold / Tap to Speak'}</span>
                </button>

                {/* Waveform */}
                <div
                  aria-hidden="true"
                  className="flex-1 h-8 flex items-center justify-end gap-1"
                >
                  {waveBars.map((h, i) => (
                    <span
                      key={i}
                      className={`w-1 rounded-full transition-all duration-100 ${
                        isListening
                          ? 'bg-amber-500'
                          : 'bg-stone-300 dark:bg-zinc-700'
                      }`}
                      style={{ height: `${isListening ? h : 18}%` }}
                    />
                  ))}
                </div>
              </div>

              {transcript && (
                <div className="text-xs text-zinc-700 dark:text-zinc-200 border-t border-stone-200 dark:border-zinc-800 pt-2">
                  <span className="font-mono text-[10px] uppercase text-zinc-500 block">
                    Live Transcript
                  </span>
                  “{transcript}”
                </div>
              )}

              {/* Type Instead Fallback */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!typeInput.trim()) return;
                  const val = typeInput;
                  setTypeInput('');
                  void sendTranscript(val);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={typeInput}
                  onChange={(e) => setTypeInput(e.target.value)}
                  placeholder="Type instead (e.g. Show delayed trucks)..."
                  className="flex-1 min-h-[40px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] px-3 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={busy || !typeInput.trim()}
                  aria-label="Send command to Saathi"
                  className="min-h-[40px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>

            {/* Loading Truck Progress Track */}
            {busy && (
              <div className="flex justify-center py-1">
                <TruckProgressLoader
                  compact
                  label="Saathi is checking live fleet telemetry..."
                />
              </div>
            )}

            {/* 10-Second Confirmation Preview Card */}
            {pendingToken && response?.requires_confirmation && response.action_preview && (
              <div
                role="alertdialog"
                aria-label="Confirm action"
                className="rounded-xl border-2 border-amber-500 bg-amber-500/10 p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-bold text-zinc-900 dark:text-zinc-50">
                        {response.action_preview.title}
                      </p>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 mt-0.5">
                        {response.action_preview.description}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                    {confirmSecondsLeft}s
                  </span>
                </div>

                {/* Countdown bar */}
                <div className="h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-200"
                    style={{ width: `${Math.min(100, (confirmSecondsLeft / 10) * 100)}%` }}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmClick()}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirm ({confirmSecondsLeft}s)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCancelClick()}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Assistant Spoken Reply Card */}
            {response && !busy && (
              <div
                role="status"
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  response.intent === 'refuse_safety'
                    ? 'border-red-500/70 bg-red-600/10'
                    : 'border-teal-700/40 bg-teal-700/8 dark:bg-teal-950/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[10px] font-bold uppercase flex items-center gap-1 ${
                      response.intent === 'refuse_safety'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-teal-700 dark:text-teal-400'
                    }`}
                  >
                    {response.intent === 'refuse_safety' ? (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {response.intent.replace(/_/g, ' ')} · {response.source}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      speakReply(response.reply_text, response.spoken_language)
                    }
                    className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Replay</span>
                  </button>
                </div>

                <p className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed">
                  {response.reply_text}
                </p>

                {/* Direct tel: Call button when call_driver completes */}
                {response.client_effect?.type === 'call_driver' &&
                  response.client_effect.payload?.phone && (
                    <div className="pt-2 border-t border-stone-200 dark:border-zinc-800">
                      <a
                        href={`tel:${String(response.client_effect.payload.phone).replace(/\s+/g, '')}`}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center gap-2"
                      >
                        <PhoneCall className="w-4 h-4" />
                        <span>
                          Call {String(response.client_effect.payload.driverName ?? 'Driver')} (
                          {String(response.client_effect.payload.phone)})
                        </span>
                      </a>
                    </div>
                  )}

                {/* Available drivers list if returned */}
                {response.available_drivers && response.available_drivers.length > 0 && (
                  <ul className="space-y-1.5 pt-2 border-t border-stone-200 dark:border-zinc-800 text-xs">
                    {response.available_drivers.map((cand, idx) => (
                      <li
                        key={cand.driver.id}
                        className="rounded-lg bg-white dark:bg-[#14181C] px-2.5 py-2 border border-stone-200 dark:border-zinc-800"
                      >
                        <span className="font-bold text-amber-600 dark:text-amber-400 font-mono mr-1.5">
                          #{idx + 1}
                        </span>
                        <span className="font-semibold">{cand.driver.name}</span> —{' '}
                        <span className="text-zinc-600 dark:text-zinc-400">
                          {cand.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* 30-Second Undo Bar */}
            {undoToken && undoSecondsLeft > 0 && (
              <div className="rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-600 dark:text-zinc-300">
                  Last action applied · Undo window{' '}
                  <span className="font-mono font-bold tabular-nums">
                    {undoSecondsLeft}s
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUndoClick()}
                  className="min-h-[32px] px-3 rounded-lg bg-zinc-900 dark:bg-amber-500 text-white dark:text-zinc-950 font-bold flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Undo</span>
                </button>
              </div>
            )}

            {/* Customer Delay Update Review Draft Card (Never Auto-Sent) */}
            {draftEditor && (
              <div className="rounded-xl border border-amber-500/60 bg-stone-50 dark:bg-[#14181C] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-50">
                    Customer Delay Draft · {draftEditor.truckNumber}
                  </span>
                  <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    DRAFT ONLY · NOT SENT
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  aria-label="Editable customer delay draft message"
                  className="w-full rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] p-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(draftText);
                      showToast('success', 'Customer delay draft copied to clipboard.');
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Copy Draft to Send Manually</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftEditor(null)}
                    className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Command Chip History + Quick Prompts */}
            <div className="space-y-2 pt-1 border-t border-stone-200 dark:border-zinc-800">
              {chipHistory.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-zinc-500 flex items-center gap-1">
                    <History className="w-3 h-3" />
                    Recent Commands
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {chipHistory.map((cmd) => (
                      <button
                        key={cmd}
                        type="button"
                        disabled={busy}
                        onClick={() => void sendTranscript(cmd)}
                        className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 text-left"
                      >
                        {cmd}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-zinc-500 block">
                  Try asking Saathi:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_COMMANDS.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      disabled={busy}
                      onClick={() => void sendTranscript(cmd)}
                      className="px-2.5 py-1 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-amber-500 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 text-left transition-colors"
                    >
                      “{cmd}”
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
