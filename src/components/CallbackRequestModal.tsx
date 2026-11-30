import { CheckCircle2, Clock, PhoneCall, X } from 'lucide-react';
import { useState } from 'react';
import { Language } from '../../shared/types';
import { useFleetStore } from '../store/useFleetStore';

interface CallbackRequestModalProps {
  open: boolean;
  onClose: () => void;
  truckNumber?: string;
  defaultPhone?: string;
  language: Language;
}

const REASONS = [
  'Breakdown / Mechanical help',
  'Route / Permit issue',
  'Medical / Relief driver needed',
  'Loading / Delivery delay',
  'Fuel / Toll advance query',
];

const PREFERRED_TIMES = [
  'ASAP / Now',
  'In 15 mins',
  'In 30 mins',
  'After unloading',
];

export function CallbackRequestModal({
  open,
  onClose,
  truckNumber,
  defaultPhone,
  language,
}: CallbackRequestModalProps) {
  const createCallbackRequest = useFleetStore((s) => s.createCallbackRequest);
  const showToast = useFleetStore((s) => s.showToast);

  const [reason, setReason] = useState(REASONS[0]);
  const [preferredTime, setPreferredTime] = useState(PREFERRED_TIMES[0]);
  const [phone, setPhone] = useState(defaultPhone ?? '+91 98450 11223');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  if (!open) return null;

  const title =
    language === 'hi'
      ? 'मैनेजर कॉलबैक का अनुरोध करें'
      : language === 'kn'
        ? 'ಮ್ಯಾನೇಜರ್ ಕಾಲ್‌ಬ್ಯಾಕ್ ವಿನಂತಿಸಿ'
        : 'Request Manager Callback';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 2 || submitting) return;
    setSubmitting(true);
    try {
      await createCallbackRequest({
        reason: reason.trim(),
        preferredTime,
        note: note.trim() || undefined,
        truckNumber,
        phone: phone.trim() || undefined,
      });
      setSent(true);
      showToast('success', 'Callback request sent to Fleet Manager.');
    } catch (err) {
      showToast(
        'warning',
        err instanceof Error ? err.message : 'Could not send callback request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Request Manager Callback"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
              {title}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Your manager sees this in the Callbacks list immediately. For urgent help, call directly below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              onClose();
            }}
            aria-label="Close callback request modal"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {sent ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-green-600/40 bg-green-600/10 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-bold text-zinc-900 dark:text-zinc-100">
                  Callback request logged ({preferredTime})
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1">
                  Reason: {reason} · Callback number: <span className="font-mono">{phone}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a
                href="tel:+918041209900"
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Call Manager (+91 80 4120 9900)</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setSent(false);
                  onClose();
                }}
                className="min-h-[48px] px-5 rounded-xl border border-stone-300 dark:border-zinc-700 font-semibold text-sm"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-2">
                Reason
              </span>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      reason === r
                        ? 'bg-amber-500 text-zinc-950 border-amber-500'
                        : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe reason..."
                className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 text-sm"
              />
            </div>

            <div>
              <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5 mb-2">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                <span>When should manager call?</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PREFERRED_TIMES.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setPreferredTime(pt)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition-colors ${
                      preferredTime === pt
                        ? 'bg-zinc-900 text-white dark:bg-teal-700 border-transparent'
                        : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Your Callback Phone
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Optional Note
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Highway km marker / gate..."
                  className="w-full min-h-[42px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting || reason.trim().length < 2}
                className="flex-1 min-h-[48px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-zinc-950 font-bold text-sm"
              >
                {submitting ? 'Sending...' : 'Send Callback Request'}
              </button>
              <a
                href="tel:+918041209900"
                className="min-h-[48px] px-4 rounded-xl border border-teal-700 bg-teal-700/10 text-teal-800 dark:text-teal-300 font-bold text-sm flex items-center gap-1.5"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Call +91 80 4120 9900</span>
              </a>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
