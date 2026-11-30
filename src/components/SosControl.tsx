import { AlertOctagon, CheckCircle2, PhoneCall, ShieldAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Language } from '../../shared/types';

interface SosHoldButtonProps {
  onTrigger: () => void;
  disabled?: boolean;
  compact?: boolean;
  language?: Language;
}

const HOLD_DURATION_MS = 3000;

export function SosHoldButton({
  onTrigger,
  disabled = false,
  compact = false,
  language = 'en',
}: SosHoldButtonProps) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [tapHint, setTapHint] = useState(false);
  const startTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const label =
    language === 'hi'
      ? 'SOS (3 सेकंड दबाए रखें)'
      : language === 'kn'
        ? 'SOS (3 ಸೆಕೆಂಡು ಒತ್ತಿ ಹಿಡಿಯಿರಿ)'
        : 'SOS · Hold 3s';

  const cancelHold = (wasShortTap: boolean) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const elapsed = startTimeRef.current ? performance.now() - startTimeRef.current : 0;
    startTimeRef.current = null;
    setHolding(false);
    setProgress(0);
    if (wasShortTap && !triggeredRef.current && elapsed > 20 && elapsed < HOLD_DURATION_MS) {
      setTapHint(true);
      setTimeout(() => setTapHint(false), 2400);
    }
    triggeredRef.current = false;
  };

  const beginHold = () => {
    if (disabled || holding) return;
    setTapHint(false);
    triggeredRef.current = false;
    startTimeRef.current = performance.now();
    setHolding(true);

    const step = (now: number) => {
      if (startTimeRef.current === null) return;
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setProgress(pct);
      if (elapsed >= HOLD_DURATION_MS) {
        triggeredRef.current = true;
        startTimeRef.current = null;
        setHolding(false);
        setProgress(0);
        rafRef.current = null;
        onTrigger();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="relative inline-flex flex-col items-stretch">
      <button
        type="button"
        disabled={disabled}
        onPointerDown={beginHold}
        onPointerUp={() => cancelHold(true)}
        onPointerLeave={() => cancelHold(false)}
        onPointerCancel={() => cancelHold(false)}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            beginHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            cancelHold(true);
          }
        }}
        aria-label="Emergency SOS. Press and hold for 3 seconds to alert your fleet manager."
        className={`relative overflow-hidden select-none touch-none rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold shadow-md transition-colors flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 ${
          compact ? 'min-h-[48px] px-4 text-sm' : 'min-h-[56px] px-5 text-base'
        }`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-red-900/75 transition-none"
          style={{ width: `${progress}%` }}
        />
        <AlertOctagon className="w-5 h-5 relative z-10 shrink-0" aria-hidden="true" />
        <span className="relative z-10 whitespace-nowrap">
          {holding ? `Hold... ${Math.ceil(((100 - progress) / 100) * 3)}s` : label}
        </span>
      </button>
      {tapHint && (
        <span
          role="status"
          className="mt-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400 text-center"
        >
          Keep holding for 3 seconds to send SOS
        </span>
      )}
    </div>
  );
}

interface SosSpokenCountdownModalProps {
  open: boolean;
  language: Language;
  onConfirmNow: () => void;
  onCancel: () => void;
}

export function SosSpokenCountdownModal({
  open,
  language,
  onConfirmNow,
  onCancel,
}: SosSpokenCountdownModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(5);

  useEffect(() => {
    if (!open) {
      setSecondsLeft(5);
      return;
    }
    setSecondsLeft(5);
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          onConfirmNow();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const heading =
    language === 'hi'
      ? `${secondsLeft} सेकंड में SOS अलर्ट भेजा जाएगा`
      : language === 'kn'
        ? `${secondsLeft} ಸೆಕೆಂಡುಗಳಲ್ಲಿ SOS ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ`
        : `Sending SOS alert in ${secondsLeft}s`;

  const sub =
    language === 'hi'
      ? 'यदि यह गलती से बोला गया था तो तुरंत Cancel दबाएं।'
      : language === 'kn'
        ? 'ತಪ್ಪಾಗಿ ಹೇಳಿದ್ದರೆ ತಕ್ಷಣ Cancel ಒತ್ತಿರಿ.'
        : 'Tap Cancel immediately if this was triggered by accident.';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="SOS emergency countdown"
      className="fixed inset-0 z-[60] bg-red-950/90 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-red-400 bg-[#14181C] text-white p-6 text-center space-y-5 shadow-2xl">
        <div className="w-16 h-16 rounded-full bg-red-600 mx-auto flex items-center justify-center font-mono text-3xl font-black">
          {secondsLeft}
        </div>
        <div>
          <h2 className="text-2xl font-extrabold text-white">{heading}</h2>
          <p className="mt-2 text-sm text-red-200">{sub}</p>
        </div>
        <div className="space-y-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="w-full min-h-[64px] rounded-2xl bg-white hover:bg-stone-100 text-zinc-950 font-extrabold text-lg flex items-center justify-center gap-2"
          >
            <X className="w-6 h-6" />
            <span>Cancel SOS</span>
          </button>
          <button
            type="button"
            onClick={onConfirmNow}
            className="w-full min-h-[52px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-base flex items-center justify-center gap-2"
          >
            <ShieldAlert className="w-5 h-5" />
            <span>Send SOS Now</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface SosConfirmationCardProps {
  queuedOffline: boolean;
  onDismiss?: () => void;
}

export function SosConfirmationCard({
  queuedOffline,
  onDismiss,
}: SosConfirmationCardProps) {
  return (
    <div
      role="alert"
      className="rounded-2xl border-2 border-red-600 bg-red-600/12 dark:bg-red-950/50 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-white">
              {queuedOffline
                ? 'Alert saved, not yet delivered. Call your manager or 112 directly.'
                : 'Your manager has been alerted. Stay where you are if it is safe.'}
            </h3>
            <p className="text-xs text-zinc-700 dark:text-zinc-300 mt-1">
              In-app FleetSaathi SOS alert — not a replacement for national emergency services.
            </p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss SOS confirmation"
            className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-red-600/15 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2.5">
        <a
          href="tel:112"
          className="min-h-[48px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-sm flex items-center gap-2"
        >
          <PhoneCall className="w-4 h-4" />
          <span>Call 112 (Emergency)</span>
        </a>
        <a
          href="tel:+918041209900"
          className="min-h-[48px] px-4 py-2.5 rounded-xl border border-red-500/50 bg-white dark:bg-[#14181C] text-zinc-900 dark:text-zinc-100 font-bold text-sm flex items-center gap-2"
        >
          <PhoneCall className="w-4 h-4 text-red-600" />
          <span>Call Manager (+91 80 4120 9900)</span>
        </a>
      </div>
    </div>
  );
}
