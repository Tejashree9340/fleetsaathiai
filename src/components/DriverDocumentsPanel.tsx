import {
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  Mic,
  MicOff,
  ShieldAlert,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { DocumentType, FleetDocument, Language } from '../../shared/types';
import { SPEECH_LOCALE } from '../i18n/driverStrings';
import {
  formatFileSize,
  parseSpokenDateToIso,
  prepareDocumentForUpload,
} from '../lib/mediaUpload';
import { useFleetStore } from '../store/useFleetStore';
import { ProtectedMedia } from './ProtectedMedia';
import { TruckProgressLoader } from './TruckAnimations';

const DOC_CATEGORIES: Array<{
  type: DocumentType;
  label: string;
  hiLabel: string;
  knLabel: string;
}> = [
  { type: 'driving_licence', label: 'Driving Licence', hiLabel: 'ड्राइविंग लाइसेंस', knLabel: 'ಡ್ರೈವಿಂಗ್ ಲೈಸೆನ್ಸ್' },
  { type: 'rc', label: 'Registration Certificate (RC)', hiLabel: 'आरसी (RC)', knLabel: 'ಆರ್‌ಸಿ (RC)' },
  { type: 'insurance', label: 'Vehicle Insurance', hiLabel: 'वाहन बीमा', knLabel: 'ವಾಹನ ವಿಮೆ' },
  { type: 'permit', label: 'National / State Permit', hiLabel: 'परमिट', knLabel: 'ಪರ್ಮಿಟ್' },
  { type: 'fitness_certificate', label: 'Fitness Certificate (FC)', hiLabel: 'फिटनेस सर्टिफिकेट', knLabel: 'ಫಿಟ್ನೆಸ್ ಪ್ರಮಾಣಪತ್ರ' },
  { type: 'puc', label: 'Pollution Under Control (PUC)', hiLabel: 'पीयूसी (PUC)', knLabel: 'ಪಿಯುಸಿ (PUC)' },
  { type: 'other', label: 'Other Compliance Doc', hiLabel: 'अन्य दस्तावेज़', knLabel: 'ಇತರೆ ದಾಖಲೆ' },
];

interface SpeechRecLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult:
    | ((ev: {
        results: ArrayLike<{ isFinal: boolean; [i: number]: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface DriverDocumentsPanelProps {
  language: Language;
  truckNumber?: string;
}

export function DriverDocumentsPanel({
  language,
  truckNumber,
}: DriverDocumentsPanelProps) {
  const documents = useFleetStore((s) => s.documents);
  const wifiOnlyUploads = useFleetStore((s) => s.wifiOnlyUploads);
  const setWifiOnlyUploads = useFleetStore((s) => s.setWifiOnlyUploads);
  const uploadDocument = useFleetStore((s) => s.uploadDocument);
  const deleteDocument = useFleetStore((s) => s.deleteDocument);
  const deleteMyFiles = useFleetStore((s) => s.deleteMyFiles);
  const showToast = useFleetStore((s) => s.showToast);

  const [uploadTarget, setUploadTarget] = useState<{
    docType: DocumentType;
    replaceDocId?: string;
  } | null>(null);
  const [expiryDate, setExpiryDate] = useState('2027-06-15');
  const [docNumber, setDocNumber] = useState('');
  const [prepared, setPrepared] = useState<{
    file: File;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [speakingDate, setSpeakingDate] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<FleetDocument | null>(null);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const getCategoryTitle = (type: DocumentType) => {
    const meta = DOC_CATEGORIES.find((c) => c.type === type);
    if (!meta) return type;
    if (language === 'hi') return `${meta.hiLabel} (${meta.label})`;
    if (language === 'kn') return `${meta.knLabel} (${meta.label})`;
    return meta.label;
  };

  // Group docs by category & show missing categories cleanly
  const rowsByCategory = useMemo(() => {
    return DOC_CATEGORIES.map((cat) => {
      const matches = documents.filter((d) => d.docType === cat.type);
      return {
        category: cat,
        docs: matches,
      };
    });
  }, [documents]);

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setPreparing(true);
    try {
      const ready = await prepareDocumentForUpload(file, language);
      setPrepared(ready);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Invalid file');
      setPrepared(null);
    } finally {
      setPreparing(false);
    }
  };

  const speakExpiryDate = () => {
    const Ctor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecLike;
          webkitSpeechRecognition?: new () => SpeechRecLike;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecLike;
        }
      ).webkitSpeechRecognition;

    if (!Ctor) {
      showToast('info', 'Use Chrome with mic allowed, or enter YYYY-MM-DD directly.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALE[language] ?? 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript ?? '';
        const parsedIso = parseSpokenDateToIso(spoken);
        if (parsedIso) {
          setExpiryDate(parsedIso);
          showToast('success', `Expiry set to ${parsedIso}`);
        } else {
          showToast(
            'warning',
            `Heard "${spoken}". Please speak day, month, and year (e.g. 15 June 2027).`
          );
        }
      };
      rec.onerror = () => setSpeakingDate(false);
      rec.onend = () => setSpeakingDate(false);
      setSpeakingDate(true);
      rec.start();
    } catch {
      setSpeakingDate(false);
    }
  };

  const handleSaveUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget || !prepared || uploading) return;
    setUploadError(null);
    setUploading(true);
    try {
      const res = await uploadDocument({
        docType: uploadTarget.docType,
        expiryDate,
        docNumber: docNumber.trim() || undefined,
        replaceDocId: uploadTarget.replaceDocId,
        file: prepared.file,
        dataUrl: prepared.dataUrl,
        language,
      });
      showToast(
        res.queuedOffline ? 'info' : 'success',
        res.queuedOffline
          ? 'Document queued offline — will upload automatically when signal / Wi-Fi returns.'
          : 'Document uploaded safely (EXIF stripped) & sent to Manager for review.'
      );
      setUploadTarget(null);
      setPrepared(null);
      setDocNumber('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteMyFiles = async () => {
    setDeletingAll(true);
    try {
      const count = await deleteMyFiles();
      setConfirmDeleteAll(false);
      showToast(
        'info',
        count > 0
          ? `Deleted ${count} uploaded file(s) from FleetSaathi.`
          : 'No personal uploaded files found to delete.'
      );
    } catch (err) {
      showToast('warning', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Privacy Note + Wi-Fi & Delete Controls */}
      <section className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
              My Documents {truckNumber ? `· ${truckNumber}` : ''}
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              PDF, JPEG, PNG or WebP · Max 5 MB documents, 3 MB photos (auto-compressed &amp; EXIF GPS stripped).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setUploadTarget({ docType: 'permit' });
                setPrepared(null);
                setUploadError(null);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Document</span>
            </button>

            {!confirmDeleteAll ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-600/10 text-xs font-bold flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete my files</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 rounded-xl border border-red-500 bg-red-600/10 px-2.5 py-1">
                <span className="text-xs font-bold text-red-700 dark:text-red-300">
                  Delete all your uploads?
                </span>
                <button
                  type="button"
                  disabled={deletingAll}
                  onClick={() => void handleDeleteMyFiles()}
                  className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                >
                  {deletingAll ? '...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(false)}
                  className="px-2 py-1 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Mandatory Pre-upload Privacy Note */}
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            Upload only what your manager needs. Do not upload Aadhaar or bank details.
          </span>
        </div>

        <label className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer pt-1">
          <span className="flex items-center gap-2">
            <Wifi className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>
              Upload on Wi-Fi only (queues uploads on mobile data until Wi-Fi or manual Retry Sync)
            </span>
          </span>
          <input
            type="checkbox"
            checked={wifiOnlyUploads}
            onChange={(e) => setWifiOnlyUploads(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>
      </section>

      {/* Document Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rowsByCategory.map(({ category, docs }) => {
          const hasDocs = docs.length > 0;
          return (
            <section
              key={category.type}
              className="rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1C2228] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
                    {getCategoryTitle(category.type)}
                  </h3>
                  {!hasDocs && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded border border-orange-500/40 bg-orange-500/10 text-[11px] font-bold text-orange-700 dark:text-orange-300">
                      Missing — Upload required
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUploadTarget({ docType: category.type });
                    setPrepared(null);
                    setUploadError(null);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{hasDocs ? 'Add / Upload' : 'Upload'}</span>
                </button>
              </div>

              {hasDocs && (
                <div className="space-y-2">
                  {docs.map((doc) => {
                    const statusBadge =
                      doc.status === 'expired'
                        ? 'bg-red-600/15 text-red-700 dark:text-red-400 border-red-500/40'
                        : doc.status === 'expiring_soon'
                          ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/40'
                          : doc.status === 'missing'
                            ? 'bg-stone-200 text-zinc-700 border-stone-300'
                            : 'bg-green-600/15 text-green-700 dark:text-green-400 border-green-500/40';
                    const verifyBadge =
                      doc.verificationStatus === 'verified'
                        ? 'bg-teal-700/15 text-teal-800 dark:text-teal-300 border-teal-600/40'
                        : doc.verificationStatus === 'rejected'
                          ? 'bg-red-600/15 text-red-700 dark:text-red-400 border-red-500/40'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';

                    return (
                      <div
                        key={doc.id}
                        className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#14181C] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded border font-bold ${statusBadge}`}>
                              {doc.status === 'expired'
                                ? `Expired (${Math.abs(doc.daysRemaining)}d ago)`
                                : doc.status === 'expiring_soon'
                                  ? `Expiring in ${doc.daysRemaining}d`
                                  : `Valid (${doc.daysRemaining}d)`}
                            </span>
                            {doc.verificationStatus && (
                              <span className={`px-2 py-0.5 rounded border font-bold capitalize ${verifyBadge}`}>
                                {doc.verificationStatus}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-zinc-500">
                            Exp: {doc.expiryDate}
                          </span>
                        </div>

                        <p className="text-xs font-mono text-zinc-700 dark:text-zinc-300">
                          {doc.ownerName} · #{doc.docNumber}
                          {doc.fileName ? ` · ${doc.fileName} (${formatFileSize(doc.fileSize)})` : ''}
                        </p>

                        {doc.verificationStatus === 'rejected' && doc.verificationReason && (
                          <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                            Manager note: {doc.verificationReason}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {doc.hasFile && (
                            <button
                              type="button"
                              onClick={() => setViewerDoc(doc)}
                              className="min-h-[36px] px-3 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#1C2228] text-xs font-semibold flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                              <span>View</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setUploadTarget({
                                docType: doc.docType,
                                replaceDocId: doc.id,
                              });
                              setExpiryDate(doc.expiryDate);
                              setDocNumber(doc.docNumber);
                              setPrepared(null);
                              setUploadError(null);
                            }}
                            className="min-h-[36px] px-3 rounded-lg border border-amber-500/50 bg-amber-500/10 text-xs font-bold text-amber-800 dark:text-amber-300"
                          >
                            Replace
                          </button>
                          {doc.hasFile && !doc.isSample && (
                            <button
                              type="button"
                              onClick={() => void deleteDocument(doc.id)}
                              className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-600/10 flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Upload / Replace Document Modal */}
      {uploadTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Upload fleet document"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
                  {uploadTarget.replaceDocId ? 'Replace Document' : 'Upload Document'}
                </h3>
                <p className="text-xs text-zinc-500">
                  PDF (max 5 MB) or JPEG/PNG/WebP photo (compressed ≤3 MB, EXIF stripped).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                aria-label="Close document upload"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Upload only what your manager needs. Do not upload Aadhaar or bank details.
              </span>
            </div>

            <form onSubmit={(e) => void handleSaveUpload(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Document Category
                  </label>
                  <select
                    value={uploadTarget.docType}
                    onChange={(e) =>
                      setUploadTarget({
                        ...uploadTarget,
                        docType: e.target.value as DocumentType,
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 text-sm"
                  >
                    {DOC_CATEGORIES.map((c) => (
                      <option key={c.type} value={c.type}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Document Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={docNumber}
                    onChange={(e) => setDocNumber(e.target.value)}
                    placeholder="e.g. KA-NP-44821"
                    className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Expiry Date (Type or Speak)
                </label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="flex-1 min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C] px-3 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={speakExpiryDate}
                    className={`min-h-[44px] px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 ${
                      speakingDate
                        ? 'bg-red-600 text-white'
                        : 'bg-amber-500 hover:bg-amber-600 text-zinc-950'
                    }`}
                  >
                    {speakingDate ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                    <span>{speakingDate ? 'Listening...' : 'Speak Date'}</span>
                  </button>
                </div>
              </div>

              {/* Camera / Gallery / Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void handleSelectFile(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-xl border-2 border-dashed p-4 text-center space-y-3 ${
                  dragging
                    ? 'border-amber-500 bg-amber-500/10'
                    : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-[#14181C]'
                }`}
              >
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    void handleSelectFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleSelectFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => cameraRef.current?.click()}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="min-h-[44px] px-4 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Upload className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>Choose PDF / Image</span>
                  </button>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Or drag and drop a PDF, JPEG, PNG, or WebP file here
                </p>
              </div>

              {preparing && (
                <TruckProgressLoader compact label="Checking & compressing file..." />
              )}
              {uploading && (
                <TruckProgressLoader compact label="Uploading document safely..." />
              )}
              {uploadError && (
                <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
                  {uploadError}
                </p>
              )}

              {/* Preview before saving */}
              {prepared && (
                <div className="rounded-xl border border-teal-600/40 bg-white dark:bg-[#14181C] p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-teal-700 dark:text-teal-400 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      Ready to save
                    </span>
                    <span className="font-mono text-zinc-500">
                      {prepared.file.name} ({formatFileSize(prepared.file.size)})
                    </span>
                  </div>
                  {prepared.mimeType === 'application/pdf' ? (
                    <div className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 p-2 rounded-lg bg-stone-100 dark:bg-zinc-900">
                      <FileText className="w-5 h-5 text-teal-600" />
                      <span>PDF validated via file signature</span>
                    </div>
                  ) : (
                    <img
                      src={prepared.dataUrl}
                      alt="Document preview"
                      className="max-h-44 mx-auto rounded-lg border border-stone-200 dark:border-zinc-800 object-contain"
                    />
                  )}
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={!prepared || preparing || uploading}
                  className="flex-1 min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold text-sm"
                >
                  {uploading ? 'Saving...' : 'Save & Upload Document'}
                </button>
                <button
                  type="button"
                  onClick={() => setUploadTarget(null)}
                  className="min-h-[48px] px-4 rounded-xl border border-stone-300 dark:border-zinc-700 text-sm font-semibold"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Driver Document Viewer Modal */}
      {viewerDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Document preview"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl rounded-2xl border border-stone-300 dark:border-zinc-700 bg-[#F6F4EF] dark:bg-[#1C2228] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  {getCategoryTitle(viewerDoc.docType)} · {viewerDoc.docNumber}
                </h3>
                <p className="text-xs font-mono text-zinc-500">
                  {viewerDoc.fileName} · Expires {viewerDoc.expiryDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewerDoc(null)}
                aria-label="Close document preview"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-stone-200 dark:hover:bg-zinc-800 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ProtectedMedia
              src={`/api/documents/${encodeURIComponent(viewerDoc.id)}/file`}
              mimeType={viewerDoc.mimeType}
              alt={`${viewerDoc.ownerName} ${viewerDoc.docType}`}
              viewerMode
            />
          </div>
        </div>
      )}
    </div>
  );
}
