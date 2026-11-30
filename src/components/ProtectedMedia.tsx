import { AlertCircle, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFleetStore } from '../store/useFleetStore';

interface ProtectedMediaProps {
  src: string;
  mimeType?: string;
  alt: string;
  className?: string;
  zoom?: 1 | 1.25 | 1.5 | 2;
  viewerMode?: boolean;
}

export function ProtectedMedia({
  src,
  mimeType,
  alt,
  className = '',
  zoom = 1,
  viewerMode = false,
}: ProtectedMediaProps) {
  const token = useFleetStore(
    (s) =>
      s.session?.token ??
      s.demoTokens.managerToken ??
      s.demoTokens.driverToken ??
      null
  );

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>(mimeType ?? '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (!src) {
      setLoading(false);
      setError('No file available.');
      return;
    }
    if (!token) {
      setLoading(false);
      setError('Sign in required to view file.');
      return;
    }

    setLoading(true);
    setError(null);

    fetch(src, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          let message = 'Unable to load protected file.';
          try {
            const errJson = await res.json();
            if (errJson?.error?.message) message = errJson.error.message;
          } catch {
            // ignore non-json error body
          }
          throw new Error(message);
        }
        const ct = res.headers.get('content-type') ?? mimeType ?? '';
        const blob = await res.blob();
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setResolvedMime(ct || blob.type);
        setBlobUrl(createdUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load file.');
        setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src, token, mimeType]);

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl bg-stone-100 dark:bg-[#14181C] text-xs text-zinc-500 ${
          viewerMode ? 'h-64 w-full' : className || 'h-20 w-20'
        }`}
      >
        Loading...
      </div>
    );
  }

  if (error || !blobUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-100 dark:bg-[#14181C] p-2 text-center text-[11px] text-zinc-600 dark:text-zinc-400 ${
          viewerMode ? 'h-56 w-full' : className || 'h-20 w-20'
        }`}
      >
        <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
        <span className="line-clamp-2">{error ?? 'Unavailable'}</span>
      </div>
    );
  }

  if (resolvedMime.includes('pdf')) {
    if (!viewerMode) {
      return (
        <div
          className={`flex flex-col items-center justify-center gap-1 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-zinc-700 dark:text-zinc-300 ${
            className || 'h-20 w-20'
          }`}
        >
          <FileText className="w-6 h-6 text-teal-600 dark:text-teal-400" />
          <span className="text-[10px] font-mono font-bold">PDF</span>
        </div>
      );
    }
    return (
      <iframe
        src={blobUrl}
        title={alt}
        className={`w-full h-[65vh] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white ${className}`}
      />
    );
  }

  const zoomWidthClass =
    zoom === 2
      ? 'w-[200%] max-w-none'
      : zoom === 1.5
        ? 'w-[150%] max-w-none'
        : zoom === 1.25
          ? 'w-[125%] max-w-none'
          : viewerMode
            ? 'max-h-[65vh] max-w-full object-contain mx-auto'
            : className || 'w-full h-full object-cover';

  if (viewerMode) {
    return (
      <div className="w-full max-h-[68vh] overflow-auto rounded-xl bg-stone-100 dark:bg-[#14181C] border border-stone-200 dark:border-zinc-800 p-2 flex items-start justify-center">
        <img src={blobUrl} alt={alt} className={`rounded-lg ${zoomWidthClass}`} />
      </div>
    );
  }

  return <img src={blobUrl} alt={alt} className={zoomWidthClass} />;
}
