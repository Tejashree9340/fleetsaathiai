import { Language } from '../../shared/types';

export const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_IMAGE_DIMENSION = 1600;

export type ClientAllowedMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf';

export async function detectClientFileSignature(
  file: Blob
): Promise<ClientAllowedMime | null> {
  const buf = await file.slice(0, 16).arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length < 8) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 12) {
    const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (riff === 'RIFF' && webp === 'WEBP') {
      return 'image/webp';
    }
  }
  const head = Array.from(bytes.slice(0, 12))
    .map((b) => String.fromCharCode(b))
    .join('');
  if (head.includes('%PDF-')) {
    return 'application/pdf';
  }
  return null;
}

export function getClientUploadError(
  code: 'INVALID_TYPE' | 'DOC_TOO_LARGE' | 'IMAGE_TOO_LARGE' | 'MAX_PHOTOS',
  lang: Language = 'en'
): string {
  const key = lang === 'hi' || lang === 'kn' ? lang : 'en';
  const map: Record<typeof code, Record<'en' | 'hi' | 'kn', string>> = {
    INVALID_TYPE: {
      en: 'Unsupported file format. Allowed: PDF, JPEG, PNG, or WebP (max 5 MB docs, 3 MB photos).',
      hi: 'यह फ़ाइल प्रकार मान्य नहीं है। केवल PDF, JPEG, PNG या WebP अपलोड करें (दस्तावेज़ 5 MB, फोटो 3 MB अधिकतम)।',
      kn: 'ಈ ಫೈಲ್ ಪ್ರಕಾರಕ್ಕೆ ಅನುಮತಿಯಿಲ್ಲ. ಕೇವಲ PDF, JPEG, PNG ಅಥವಾ WebP ಅನುಮತಿಸಲಾಗಿದೆ (ದಾಖಲೆ 5 MB, ಫೋಟೋ 3 MB).',
    },
    DOC_TOO_LARGE: {
      en: 'File exceeds the 5 MB document limit. Please select a smaller file.',
      hi: 'फ़ाइल 5 MB दस्तावेज़ सीमा से बड़ी है। कृपया छोटी फ़ाइल चुनें।',
      kn: 'ಫೈಲ್ 5 MB ದಾಖಲೆ ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಚಿಕ್ಕ ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ.',
    },
    IMAGE_TOO_LARGE: {
      en: 'Photo exceeds 3 MB even after compression. Please try another photo.',
      hi: 'संपीड़न के बाद भी फोटो 3 MB से बड़ा है। कृपया दूसरा फोटो चुनें।',
      kn: 'ಸಂಕುಚಿತಗೊಳಿಸಿದ ನಂತರವೂ ಫೋಟೋ 3 MB ಗಿಂತ ದೊಡ್ಡದಾಗಿದೆ. ದಯವಿಟ್ಟು ಬೇರೆ ಫೋಟೋ ಪ್ರಯತ್ನಿಸಿ.',
    },
    MAX_PHOTOS: {
      en: 'Maximum 4 photos allowed per incident.',
      hi: 'प्रत्येक घटना के लिए अधिकतम 4 फोटो जोड़े जा सकते हैं।',
      kn: 'ಪ್ರತಿ ಘಟನೆಗೆ ಗರಿಷ್ಠ 4 ಫೋಟೋಗಳನ್ನು ಮಾತ್ರ ಸೇರಿಸಬಹುದು.',
    },
  };
  return map[code][key];
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(srcUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid image data'));
    img.src = srcUrl;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

/**
 * Compresses & re-encodes an image via canvas (1600px longest side, JPEG 0.8)
 * which naturally strips EXIF/GPS metadata client-side before upload.
 */
export async function compressImageForUpload(
  file: File,
  lang: Language = 'en'
): Promise<{
  file: File;
  mimeType: 'image/jpeg';
  dataUrl: string;
}> {
  const sig = await detectClientFileSignature(file);
  if (!sig || sig === 'application/pdf') {
    throw new Error(getClientUploadError('INVALID_TYPE', lang));
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const longest = Math.max(img.width, img.height);
    const scale = longest > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longest : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas compression unavailable');
    }
    ctx.drawImage(img, 0, 0, width, height);

    let blob = await canvasToJpegBlob(canvas, 0.8);
    if (blob && blob.size > MAX_IMAGE_BYTES) {
      blob = await canvasToJpegBlob(canvas, 0.6);
    }
    if (!blob) {
      throw new Error(getClientUploadError('IMAGE_TOO_LARGE', lang));
    }
    if (blob.size > MAX_IMAGE_BYTES) {
      throw new Error(getClientUploadError('IMAGE_TOO_LARGE', lang));
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
    });
    const dataUrl = await fileToDataUrl(blob);
    return {
      file: compressedFile,
      mimeType: 'image/jpeg',
      dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareDocumentForUpload(
  file: File,
  lang: Language = 'en'
): Promise<{
  file: File;
  mimeType: ClientAllowedMime;
  dataUrl: string;
}> {
  const sig = await detectClientFileSignature(file);
  if (!sig) {
    throw new Error(getClientUploadError('INVALID_TYPE', lang));
  }
  if (sig === 'application/pdf') {
    if (file.size > MAX_DOC_BYTES) {
      throw new Error(getClientUploadError('DOC_TOO_LARGE', lang));
    }
    const dataUrl = await fileToDataUrl(file);
    return { file, mimeType: 'application/pdf', dataUrl };
  }
  return compressImageForUpload(file, lang);
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  जनवरी: 1,
  feb: 2,
  february: 2,
  फरवरी: 2,
  mar: 3,
  march: 3,
  मार्च: 3,
  apr: 4,
  april: 4,
  अप्रैल: 4,
  may: 5,
  मई: 5,
  jun: 6,
  june: 6,
  जून: 6,
  jul: 7,
  july: 7,
  जुलाई: 7,
  aug: 8,
  august: 8,
  अगस्त: 8,
  sep: 9,
  sept: 9,
  september: 9,
  सितंबर: 9,
  oct: 10,
  october: 10,
  अक्टूबर: 10,
  nov: 11,
  november: 11,
  नवंबर: 11,
  dec: 12,
  december: 12,
  दिसंबर: 12,
};

export function parseSpokenDateToIso(raw: string): string | null {
  const clean = raw.trim();
  const isoMatch = clean.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const dmyMatch = clean.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const lower = clean.toLowerCase();
  const words = lower.replace(/,/g, ' ').split(/\s+/);
  let foundMonth: number | null = null;
  const nums: number[] = [];
  for (const w of words) {
    if (MONTH_MAP[w]) foundMonth = MONTH_MAP[w];
    const n = Number(w.replace(/(st|nd|rd|th)$/i, ''));
    if (Number.isInteger(n) && n > 0) nums.push(n);
  }
  const year = nums.find((n) => n >= 2020 && n <= 2045);
  const day = nums.find((n) => n >= 1 && n <= 31);
  if (year && foundMonth && day) {
    return `${year}-${String(foundMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return null;
}
