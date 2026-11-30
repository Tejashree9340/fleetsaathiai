import {
  Camera,
  CheckCircle2,
  Mic,
  MicOff,
  ShieldAlert,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Language } from '../../shared/types';
import { SPEECH_LOCALE } from '../i18n/driverStrings';
import {
  compressImageForUpload,
  formatFileSize,
  getClientUploadError,
} from '../lib/mediaUpload';
import { useFleetStore } from '../store/useFleetStore';
import { TruckProgressLoader } from './TruckAnimations';

export interface StagedPhoto {
  id: string;
  file: File;
  dataUrl: string;
  caption: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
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

interface IncidentPhotoPickerProps {
  incidentId?: string;
  existingCount?: number;
  language: Language;
  lat?: number;
  lng?: number;
  stagedPhotos?: StagedPhoto[];
  onChangeStagedPhotos?: (photos: StagedPhoto[]) => void;
  onUploaded?: (result: { queuedOffline: boolean; count: number }) => void;
  title?: string;
  compact?: boolean;
}

export function IncidentPhotoPicker({
  incidentId,
  existingCount = 0,
  language,
  lat,
  lng,
  stagedPhotos,
  onChangeStagedPhotos,
  onUploaded,
  title,
  compact = false,
}: IncidentPhotoPickerProps) {
  const attachIncidentPhotos = useFleetStore((s) => s.attachIncidentPhotos);
  const wifiOnlyUploads = useFleetStore((s) => s.wifiOnlyUploads);
  const setWifiOnlyUploads = useFleetStore((s) => s.setWifiOnlyUploads);
  const showToast = useFleetStore((s) => s.showToast);

  const [localPhotos, setLocalPhotos] = useState<StagedPhoto[]>([]);
  const photos = stagedPhotos ?? localPhotos;
  const setPhotos = onChangeStagedPhotos ?? setLocalPhotos;

  const [compressing, setCompressing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [listeningPhotoId, setListeningPhotoId] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const remainingSlots = Math.max(0, 4 - existingCount - photos.length);

  const copy =
    language === 'hi'
      ? {
          heading: title ?? 'फोटो जोड़ें (अधिकतम 4)',
          privacy:
            'केवल वही अपलोड करें जिसकी मैनेजर को आवश्यकता है। आधार या बैंक विवरण अपलोड न करें।',
          takePhoto: 'कैमरा से फोटो लें',
          chooseFiles: 'गैलरी / ड्रॉप फ़ाइल',
          wifiOnly: 'केवल Wi-Fi पर अपलोड करें (डेटा बचाएं)',
          dataNote: 'अपलोड से पहले फोटो ≤3 MB में संपीड़ित होते हैं (EXIF लोकेशन हटाया जाता है)।',
          attachBtn: 'फोटो भेजें',
          captionPlaceholder: 'वैकल्पिक कैप्शन लिखें या बोलें...',
        }
      : language === 'kn'
        ? {
            heading: title ?? 'ಫೋಟೋಗಳನ್ನು ಸೇರಿಸಿ (ಗರಿಷ್ಠ 4)',
            privacy:
              'ನಿಮ್ಮ ಮ್ಯಾನೇಜರ್‌ಗೆ ಅಗತ್ಯವಿರುವುದನ್ನು ಮಾತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಆಧಾರ್ ಅಥವಾ ಬ್ಯಾಂಕ್ ವಿವರಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಬೇಡಿ.',
            takePhoto: 'ಕ್ಯಾಮರಾ ಫೋಟೋ',
            chooseFiles: 'ಗ್ಯಾಲರಿ / ಫೈಲ್ ಆಯ್ಕೆ',
            wifiOnly: 'Wi-Fi ನಲ್ಲಿ ಮಾತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
            dataNote: 'ಅಪ್‌ಲೋಡ್ ಮೊದಲು ಫೋಟೋ ≤3 MB ಗೆ ಸಂಕುಚಿತವಾಗುತ್ತದೆ (EXIF ತೆಗೆಯಲಾಗುತ್ತದೆ).',
            attachBtn: 'ಫೋಟೋ ಕಳುಹಿಸಿ',
            captionPlaceholder: 'ಐಚ್ಛಿಕ ವಿವರಣೆ ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮಾತನಾಡಿ...',
          }
        : {
            heading: title ?? 'Attach Incident Photos (Max 4)',
            privacy:
              'Upload only what your manager needs. Do not upload Aadhaar or bank details.',
            takePhoto: 'Take Photo',
            chooseFiles: 'Gallery / Drop Photos',
            wifiOnly: 'Upload on Wi-Fi only (save mobile data)',
            dataNote:
              'Photos are compressed to ≤3 MB before upload and EXIF location metadata is stripped.',
            attachBtn: 'Attach Photos',
            captionPlaceholder: 'Optional short caption (type or speak)...',
          };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    setStatusBanner(null);

    const incoming = Array.from(fileList);
    if (existingCount + photos.length + incoming.length > 4) {
      setErrorMsg(getClientUploadError('MAX_PHOTOS', language));
    }
    const allowedCount = Math.max(0, 4 - existingCount - photos.length);
    if (allowedCount <= 0) return;

    const batch = incoming.slice(0, allowedCount);
    setCompressing(true);
    try {
      const processed: StagedPhoto[] = [];
      for (const f of batch) {
        const compressed = await compressImageForUpload(f, language);
        processed.push({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file: compressed.file,
          dataUrl: compressed.dataUrl,
          caption: '',
        });
      }
      setPhotos([...photos, ...processed]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : getClientUploadError('INVALID_TYPE', language)
      );
    } finally {
      setCompressing(false);
    }
  };

  const speakCaptionForPhoto = (photoId: string) => {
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
      showToast('info', 'Use Chrome and allow the microphone to speak a caption.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALE[language] ?? 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const text = ev.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (text) {
          setPhotos(
            photos.map((p) => (p.id === photoId ? { ...p, caption: text } : p))
          );
        }
      };
      rec.onerror = () => setListeningPhotoId(null);
      rec.onend = () => setListeningPhotoId(null);
      setListeningPhotoId(photoId);
      rec.start();
    } catch {
      setListeningPhotoId(null);
    }
  };

  const handleUploadSubmit = async () => {
    if (!incidentId || photos.length === 0 || uploading) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const res = await attachIncidentPhotos({
        incidentId,
        photos: photos.map((p) => ({
          file: p.file,
          dataUrl: p.dataUrl,
          caption: p.caption,
        })),
        lat,
        lng,
        language,
      });
      const count = photos.length;
      setPhotos([]);
      setStatusBanner(
        res.queuedOffline
          ? `${count} photo(s) queued offline — will upload automatically on reconnect / Wi-Fi.`
          : `${count} photo(s) attached to incident (EXIF stripped).`
      );
      showToast(
        res.queuedOffline ? 'info' : 'success',
        res.queuedOffline
          ? 'Incident photos queued for sync.'
          : 'Incident photos uploaded.'
      );
      onUploaded?.({ queuedOffline: res.queuedOffline, count });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            {copy.heading}
          </h3>
        </div>
        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
          {existingCount + photos.length}/4 photos
        </span>
      </div>

      {/* Pre-upload Privacy Note */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <span>{copy.privacy}</span>
      </div>

      {/* Camera / Gallery & Drop Zone */}
      {remainingSlots > 0 && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
            dragging
              ? 'border-amber-500 bg-amber-500/10'
              : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228]'
          }`}
        >
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={compressing || uploading}
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4" />
              <span>{copy.takePhoto}</span>
            </button>
            <button
              type="button"
              disabled={compressing || uploading}
              onClick={() => galleryInputRef.current?.click()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5 hover:border-amber-500"
            >
              <Upload className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>{copy.chooseFiles}</span>
            </button>
          </div>
          <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            {copy.dataNote}
          </p>
        </div>
      )}

      {/* Wi-Fi only mobile data toggle */}
      <label className="flex items-center justify-between gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
        <span className="flex items-center gap-1.5">
          <Wifi className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>{copy.wifiOnly}</span>
        </span>
        <input
          type="checkbox"
          checked={wifiOnlyUploads}
          onChange={(e) => setWifiOnlyUploads(e.target.checked)}
          className="accent-teal-700 w-4 h-4"
        />
      </label>

      {compressing && (
        <TruckProgressLoader compact label="Compressing photo & stripping EXIF..." />
      )}
      {uploading && (
        <TruckProgressLoader compact label="Uploading incident photos..." />
      )}

      {errorMsg && (
        <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
          {errorMsg}
        </p>
      )}

      {statusBanner && (
        <div
          role="status"
          className="rounded-xl border border-green-600/40 bg-green-600/10 px-3 py-2 text-xs font-semibold text-green-800 dark:text-green-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Staged Thumbnail Strip with Caption + Remove */}
      {photos.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {photos.map((photo) => (
              <div
                key={photo.id}
                className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-2.5 flex gap-2.5 items-start"
              >
                <div className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0 border border-stone-200 dark:border-zinc-700">
                  <img
                    src={photo.dataUrl}
                    alt={photo.file.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPhotos(photos.filter((p) => p.id !== photo.id))
                    }
                    aria-label="Remove photo"
                    className="absolute top-0.5 right-0.5 w-6 h-6 rounded-full bg-zinc-950/80 text-white flex items-center justify-center hover:bg-red-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <span className="text-[10px] font-mono text-zinc-500 block truncate">
                    {formatFileSize(photo.file.size)} · EXIF cleared
                  </span>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={photo.caption}
                      onChange={(e) =>
                        setPhotos(
                          photos.map((p) =>
                            p.id === photo.id
                              ? { ...p, caption: e.target.value }
                              : p
                          )
                        )
                      }
                      placeholder={copy.captionPlaceholder}
                      className="flex-1 min-w-0 min-h-[34px] rounded-lg border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-[#14181C] px-2 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => speakCaptionForPhoto(photo.id)}
                      aria-label="Speak photo caption"
                      className={`min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center ${
                        listeningPhotoId === photo.id
                          ? 'bg-red-600 text-white'
                          : 'border border-stone-300 dark:border-zinc-700 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {listeningPhotoId === photo.id ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {incidentId && (
            <button
              type="button"
              disabled={uploading || compressing}
              onClick={() => void handleUploadSubmit()}
              className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>
                {copy.attachBtn} ({photos.length})
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
