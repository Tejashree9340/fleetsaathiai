import {
  Bot,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { AgentCommandResponse, AuthRole } from '../../shared/types';
import { SPEECH_LOCALE } from '../i18n/driverStrings';
import { useFleetStore } from '../store/useFleetStore';

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; [i: number]: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface VoiceAgentPanelProps {
  role: AuthRole;
}

const MANAGER_PROMPTS = [
  'Give me a live fleet briefing',
  'Show breakdown trucks',
  'Focus on KA01AB1234',
  'Who is the top replacement driver?',
  'Approve the top replacement driver',
  'Fit all trucks',
];

const DRIVER_PROMPTS = [
  'What is my replacement driver status?',
  'What is my trip ETA and cargo?',
  'Connect me to my manager',
  'मेरी गाड़ी की बदली स्थिति क्या है?',
];

export function VoiceAgentPanel({ role }: VoiceAgentPanelProps) {
  const driverLang = useFleetStore((s) => s.driverLang);
  const runAgentCommand = useFleetStore((s) => s.runAgentCommand);
  const showToast = useFleetStore((s) => s.showToast);

  const [commandInput, setCommandInput] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [lastResponse, setLastResponse] =
    useState<AgentCommandResponse | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const inputRef = useRef('');

  useEffect(() => {
    inputRef.current = commandInput;
  }, [commandInput]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, []);

  const speakReply = (text: string) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = SPEECH_LOCALE[driverLang] ?? 'en-IN';
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore TTS failures
    }
  };

  const executeCommand = async (raw: string) => {
    const clean = raw.trim();
    if (clean.length < 2 || busy) return;
    setBusy(true);
    try {
      const res = await runAgentCommand(clean, driverLang);
      setLastResponse(res);
      speakReply(res.reply_text);
    } catch (err) {
      showToast(
        'warning',
        err instanceof Error ? err.message : 'Voice AI Agent could not process command.'
      );
    } finally {
      setBusy(false);
    }
  };

  const startVoiceCapture = () => {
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
        'Use Chrome for microphone voice commands, or type/tap a prompt below.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALE[driverLang] ?? 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;
      let captured = '';

      rec.onresult = (ev) => {
        let txt = '';
        for (let i = 0; i < ev.results.length; i++) {
          txt += ev.results[i][0]?.transcript ?? '';
          if (ev.results[i].isFinal) captured = txt;
        }
        setCommandInput(txt);
        inputRef.current = txt;
      };

      rec.onerror = () => setListening(false);
      rec.onend = () => {
        setListening(false);
        const finalCmd = (captured || inputRef.current).trim();
        if (finalCmd.length >= 2) {
          void executeCommand(finalCmd);
        }
      };

      recognitionRef.current = rec;
      setCommandInput('');
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const stopVoiceCapture = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      setListening(false);
    }
  };

  const prompts = role === 'driver' ? DRIVER_PROMPTS : MANAGER_PROMPTS;
  const agentTitle =
    role === 'driver'
      ? 'Driver Voice AI Agent'
      : role === 'corporate'
        ? 'Corporate Fleet Voice AI Agent'
        : 'Fleet Manager Voice AI Agent';
  const agentSubtitle =
    role === 'driver'
      ? 'Ask about your trip ETA, cargo, replacement driver status, or manager contact by voice.'
      : 'Command the live map, inspect trucks, ask for briefings, or approve top relief drivers hands-free.';

  return (
    <section
      aria-label={agentTitle}
      className="rounded-2xl border border-teal-700/40 dark:border-teal-600/40 bg-white dark:bg-[#1C2228] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-700/15 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                {agentTitle}
              </h2>
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300">
                VOICE AGENT
              </span>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {agentSubtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? 'Unmute voice agent audio' : 'Mute voice agent audio'}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 flex items-center gap-1.5"
        >
          {muted ? (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          )}
          <span>{muted ? 'Muted' : 'Spoken replies on'}</span>
        </button>
      </div>

      {/* Speak + Type Controls */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeCommand(commandInput);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={listening ? stopVoiceCapture : startVoiceCapture}
          className={`min-h-[48px] px-4 py-2 rounded-xl font-bold text-sm flex items-center justify-center gap-2 shrink-0 transition-colors ${
            listening
              ? 'bg-red-600 hover:bg-red-700 text-white'
              : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
          }`}
        >
          {listening ? (
            <MicOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Mic className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{listening ? 'Listening... Tap to stop' : 'Speak to AI Agent'}</span>
        </motion.button>

        <div className="flex-1 flex gap-2">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder={
              role === 'driver'
                ? 'Ask e.g. "What is my replacement driver status?"'
                : 'Command e.g. "Show breakdown trucks" or "Approve top replacement"'
            }
            className="flex-1 min-h-[48px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-3.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={busy || commandInput.trim().length < 2}
            aria-label="Send command to Voice AI Agent"
            className="min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-semibold text-sm flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">{busy ? 'Thinking...' : 'Ask'}</span>
          </button>
        </div>
      </form>

      {/* Clickable Sample Voice Agent Commands */}
      <div className="flex flex-wrap gap-2">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={busy}
            onClick={() => {
              setCommandInput(prompt);
              void executeCommand(prompt);
            }}
            className="min-h-[34px] px-3 py-1 rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] hover:border-amber-500 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors"
          >
            “{prompt}”
          </button>
        ))}
      </div>

      {/* Spoken Agent Reply Box */}
      {lastResponse && (
        <div
          role="status"
          className="rounded-xl border border-teal-700/40 bg-teal-700/8 dark:bg-teal-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-400">
              AI AGENT REPLY · {lastResponse.source.toUpperCase()}
              {lastResponse.action.type !== 'none'
                ? ` · ACTION: ${lastResponse.action.type.replace(/_/g, ' ').toUpperCase()}`
                : ''}
            </span>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed">
              {lastResponse.reply_text}
            </p>
          </div>
          <button
            type="button"
            onClick={() => speakReply(lastResponse.reply_text)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-xs font-semibold flex items-center gap-1.5 shrink-0 self-start sm:self-center"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            <span>Replay</span>
          </button>
        </div>
      )}
    </section>
  );
}
