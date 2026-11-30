import { Check, ClipboardCopy, ExternalLink, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFleetStore } from '../store/useFleetStore';

interface ShareModalProps {
  open: boolean;
  title: string;
  initialText: string;
  channelHint?: string;
  onClose: () => void;
}

export function ShareModal({
  open,
  title,
  initialText,
  channelHint,
  onClose,
}: ShareModalProps) {
  const showToast = useFleetStore((s) => s.showToast);
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setText(initialText);
    setCopied(false);
  }, [initialText, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const canWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('success', 'Summary copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('warning', 'Copy failed — please select and copy the text manually.');
    }
  };

  const handleWebShare = async () => {
    if (!canWebShare) return;
    try {
      await navigator.share({
        title,
        text,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] shadow-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50">
              {title}
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              {channelHint || 'Nothing is auto-sent — review and edit before sharing.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share preview"
            className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
              WhatsApp &amp; Message Preview (phone numbers scrubbed)
            </span>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
              REVIEW BEFORE SENDING
            </span>
          </div>
          <textarea
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Editable share message preview"
            className="w-full rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] p-3.5 text-sm font-mono text-zinc-900 dark:text-zinc-100 leading-relaxed focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm flex items-center justify-center gap-2 flex-1 transition-colors"
          >
            {copied ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy text'}</span>
          </button>

          {canWebShare && (
            <button
              type="button"
              onClick={() => void handleWebShare()}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] hover:bg-stone-100 dark:hover:bg-zinc-800 text-zinc-900 dark:text-zinc-100 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-4 h-4 text-amber-500" />
              <span>Share</span>
            </button>
          )}

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <span>Open WhatsApp</span>
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>
    </div>
  );
}
