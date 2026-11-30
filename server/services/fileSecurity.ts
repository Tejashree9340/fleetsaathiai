import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Language } from '../../shared/types.js';

export type AllowedMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'server/uploads');
export const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_DISK_BYTES = 100 * 1024 * 1024; // 100 MB cap
export const MAX_FILES_PER_DOC_TYPE = 3;
export const MAX_FILES_PER_DRIVER = 30;
export const MAX_INCIDENT_PHOTOS = 4;

export function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function resolveSafeUploadPath(storedKey: string): string {
  const cleanKey = path.basename(storedKey);
  if (!cleanKey || cleanKey !== storedKey || cleanKey.includes('..')) {
    throw new Error('Unsafe upload storage key');
  }
  const resolved = path.resolve(UPLOADS_DIR, cleanKey);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Upload path escaped storage root');
  }
  return resolved;
}

export function getDiskUsageBytes(): number {
  ensureUploadsDir();
  let total = 0;
  for (const entry of fs.readdirSync(UPLOADS_DIR, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    try {
      const stat = fs.statSync(path.join(UPLOADS_DIR, entry.name));
      total += stat.size;
    } catch {
      // ignore concurrent unlink
    }
  }
  return total;
}

export function detectFileSignature(buffer: Buffer): AllowedMimeType | null {
  if (!buffer || buffer.length < 8) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // PDF: %PDF- (within first 8 bytes)
  const head = buffer.subarray(0, Math.min(12, buffer.length)).toString('ascii');
  if (head.includes('%PDF-')) {
    return 'application/pdf';
  }

  return null;
}

export function mimeToExtension(mime: AllowedMimeType): string {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
  }
}

export function sanitizeFilename(originalName: string, mime: AllowedMimeType): string {
  const ext = mimeToExtension(mime);
  const base = path
    .basename(originalName || 'document', path.extname(originalName || ''))
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${base || 'fleetsaathi_file'}${ext}`;
}

function stripJpegExif(buffer: Buffer): { cleanBuffer: Buffer; stripped: boolean } {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return { cleanBuffer: buffer, stripped: false };
  }
  const out: Buffer[] = [buffer.subarray(0, 2)]; // SOI
  let pos = 2;
  let stripped = false;

  while (pos < buffer.length) {
    if (buffer[pos] !== 0xff) {
      // Unexpected byte; append remaining safely
      out.push(buffer.subarray(pos));
      break;
    }
    // Skip fill FF bytes
    while (pos < buffer.length && buffer[pos] === 0xff) {
      pos++;
    }
    if (pos >= buffer.length) break;

    const marker = buffer[pos];
    pos++;

    // Start of Scan (0xDA) or EOI (0xD9): copy rest verbatim
    if (marker === 0xda || marker === 0xd9) {
      out.push(Buffer.from([0xff, marker]));
      out.push(buffer.subarray(pos));
      break;
    }

    // Standalone markers (RSTn 0xD0-0xD7, TEM 0x01)
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0x00) {
      out.push(Buffer.from([0xff, marker]));
      continue;
    }

    if (pos + 2 > buffer.length) {
      out.push(Buffer.from([0xff, marker]));
      out.push(buffer.subarray(pos));
      break;
    }

    const segLen = buffer.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buffer.length) {
      out.push(Buffer.from([0xff, marker]));
      out.push(buffer.subarray(pos));
      break;
    }

    // Strip APP1 (EXIF/XMP = 0xE1), APP13 (IPTC = 0xED), COM (0xFE)
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) {
      stripped = true;
      pos += segLen;
      continue;
    }

    out.push(Buffer.from([0xff, marker]));
    out.push(buffer.subarray(pos, pos + segLen));
    pos += segLen;
  }

  return { cleanBuffer: Buffer.concat(out), stripped };
}

function stripPngExif(buffer: Buffer): { cleanBuffer: Buffer; stripped: boolean } {
  if (buffer.length < 8) return { cleanBuffer: buffer, stripped: false };
  const out: Buffer[] = [buffer.subarray(0, 8)];
  let pos = 8;
  let stripped = false;
  const dropTypes = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);

  while (pos + 12 <= buffer.length) {
    const dataLen = buffer.readUInt32BE(pos);
    const chunkType = buffer.subarray(pos + 4, pos + 8).toString('ascii');
    const totalChunkLen = 12 + dataLen;
    if (pos + totalChunkLen > buffer.length) {
      out.push(buffer.subarray(pos));
      break;
    }
    if (dropTypes.has(chunkType)) {
      stripped = true;
      pos += totalChunkLen;
      continue;
    }
    out.push(buffer.subarray(pos, pos + totalChunkLen));
    pos += totalChunkLen;
  }

  return { cleanBuffer: Buffer.concat(out), stripped };
}

function stripWebpExif(buffer: Buffer): { cleanBuffer: Buffer; stripped: boolean } {
  if (buffer.length < 12) return { cleanBuffer: buffer, stripped: false };
  const chunks: Buffer[] = [];
  let pos = 12;
  let stripped = false;

  while (pos + 8 <= buffer.length) {
    const fourCC = buffer.subarray(pos, pos + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(pos + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const end = pos + 8 + paddedSize;
    if (end > buffer.length) {
      chunks.push(buffer.subarray(pos));
      break;
    }
    if (fourCC === 'EXIF' || fourCC === 'XMP ') {
      stripped = true;
      pos = end;
      continue;
    }
    if (fourCC === 'VP8X' && chunkSize >= 1) {
      const copy = Buffer.from(buffer.subarray(pos, end));
      // Clear EXIF (0x08) and XMP (0x04) metadata flags
      copy[8] = copy[8] & ~0x0c;
      chunks.push(copy);
    } else {
      chunks.push(buffer.subarray(pos, end));
    }
    pos = end;
  }

  const body = Buffer.concat(chunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 'ascii');
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write('WEBP', 8, 'ascii');
  return { cleanBuffer: Buffer.concat([riffHeader, body]), stripped };
}

export function stripExifFromImage(
  buffer: Buffer,
  mime: AllowedMimeType
): { cleanBuffer: Buffer; stripped: boolean } {
  if (mime === 'image/jpeg') return stripJpegExif(buffer);
  if (mime === 'image/png') return stripPngExif(buffer);
  if (mime === 'image/webp') return stripWebpExif(buffer);
  return { cleanBuffer: buffer, stripped: false };
}

export function saveSanitizedUploadBuffer(
  buffer: Buffer,
  mime: AllowedMimeType
): {
  storageKey: string;
  fileSize: number;
  exifStripped: boolean;
} {
  ensureUploadsDir();
  const { cleanBuffer, stripped } = stripExifFromImage(buffer, mime);
  const currentDisk = getDiskUsageBytes();
  if (currentDisk + cleanBuffer.length > MAX_DISK_BYTES) {
    const err = new Error('Server upload disk quota exceeded.');
    (err as Error & { code?: string }).code = 'DISK_QUOTA_EXCEEDED';
    throw err;
  }
  const storageKey = `${crypto.randomUUID()}${mimeToExtension(mime)}`;
  const targetPath = resolveSafeUploadPath(storageKey);
  fs.writeFileSync(targetPath, cleanBuffer);
  return {
    storageKey,
    fileSize: cleanBuffer.length,
    exifStripped: stripped,
  };
}

export function deleteStoredUploadFile(storageKey?: string): void {
  if (!storageKey) return;
  try {
    const target = resolveSafeUploadPath(storageKey);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  } catch {
    // ignore missing or unsafe paths during cleanup
  }
}

export function getUploadErrorMessage(
  code:
    | 'INVALID_TYPE'
    | 'DOC_TOO_LARGE'
    | 'IMAGE_TOO_LARGE'
    | 'MAX_PER_TYPE'
    | 'MAX_PER_DRIVER'
    | 'MAX_INCIDENT_PHOTOS'
    | 'DISK_FULL'
    | 'NO_FILE',
  lang: Language = 'en'
): string {
  const map: Record<typeof code, Record<'en' | 'hi' | 'kn', string>> = {
    NO_FILE: {
      en: 'Please select or capture a file before uploading (PDF, JPEG, PNG, or WebP).',
      hi: 'अपलोड करने से पहले कृपया फ़ाइल चुनें या फोटो लें (PDF, JPEG, PNG या WebP)।',
      kn: 'ಅಪ್‌ಲೋಡ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ (PDF, JPEG, PNG ಅಥವಾ WebP).',
    },
    INVALID_TYPE: {
      en: 'Unsupported file format. Only PDF, JPEG, PNG, and WebP files verified by content signature are allowed (max 5 MB docs, 3 MB images).',
      hi: 'फ़ाइल प्रकार मान्य नहीं है। केवल PDF, JPEG, PNG और WebP फ़ाइलें ही अपलोड की जा सकती हैं (दस्तावेज़ अधिकतम 5 MB, फोटो 3 MB)।',
      kn: 'ಈ ಫೈಲ್ ಪ್ರಕಾರಕ್ಕೆ ಅನುಮತಿಯಿಲ್ಲ. ಕೇವಲ PDF, JPEG, PNG ಮತ್ತು WebP ಫೈಲ್‌ಗಳು ಮಾತ್ರ ಮಾನ್ಯವಾಗಿವೆ (ದಾಖಲೆ 5 MB, ಫೋಟೋ 3 MB ಗರಿಷ್ಠ).',
    },
    DOC_TOO_LARGE: {
      en: 'File is too large. Documents must be 5 MB or smaller (images max 3 MB).',
      hi: 'फ़ाइल बहुत बड़ी है। दस्तावेज़ 5 MB से कम होना चाहिए (फोटो अधिकतम 3 MB)।',
      kn: 'ಫೈಲ್ ತುಂಬಾ ದೊಡ್ಡದಾಗಿದೆ. ದಾಖಲೆಗಳು 5 MB ಅಥವಾ ಕಡಿಮೆ ಇರಬೇಕು (ಫೋಟೋ 3 MB ಗರಿಷ್ಠ).',
    },
    IMAGE_TOO_LARGE: {
      en: 'Image is too large. Photos must be 3 MB or smaller after compression.',
      hi: 'फोटो बहुत बड़ा है। संपीड़न के बाद फोटो 3 MB से कम होना चाहिए।',
      kn: 'ಫೋಟೋ ತುಂಬಾ ದೊಡ್ಡದಾಗಿದೆ. ಫೋಟೋ ಗಾತ್ರ 3 MB ಗಿಂತ ಕಡಿಮೆ ಇರಬೇಕು.',
    },
    MAX_PER_TYPE: {
      en: `Maximum ${MAX_FILES_PER_DOC_TYPE} files allowed per document type. Please delete an older file first.`,
      hi: `प्रत्येक दस्तावेज़ प्रकार के लिए अधिकतम ${MAX_FILES_PER_DOC_TYPE} फ़ाइलें अनुमत हैं। कृपया पहले पुरानी फ़ाइल हटाएं।`,
      kn: `ಪ್ರತಿ ದಾಖಲೆ ಪ್ರಕಾರಕ್ಕೆ ಗರಿಷ್ಠ ${MAX_FILES_PER_DOC_TYPE} ಫೈಲ್‌ಗಳಿಗೆ ಮಾತ್ರ ಅವಕಾಶವಿದೆ. ದಯವಿಟ್ಟು ಹಳೆಯ ಫೈಲ್ ಅಳಿಸಿ.`,
    },
    MAX_PER_DRIVER: {
      en: `Upload limit reached (${MAX_FILES_PER_DRIVER} files per driver). Use "Delete my files" or remove older files.`,
      hi: `प्रति ड्राइवर ${MAX_FILES_PER_DRIVER} फ़ाइलों की सीमा पूरी हो गई है। पुरानी फ़ाइल हटाएं।`,
      kn: `ಪ್ರತಿ ಚಾಲಕರಿಗೆ ${MAX_FILES_PER_DRIVER} ಫೈಲ್‌ಗಳ ಮಿತಿ ತಲುಪಿದೆ. ಹಳೆಯ ಫೈಲ್‌ಗಳನ್ನು ಅಳಿಸಿ.`,
    },
    MAX_INCIDENT_PHOTOS: {
      en: `You can attach up to ${MAX_INCIDENT_PHOTOS} photos per incident.`,
      hi: `प्रत्येक घटना में अधिकतम ${MAX_INCIDENT_PHOTOS} फोटो जोड़े जा सकते हैं।`,
      kn: `ಪ್ರತಿ ಘಟನೆಗೆ ಗರಿಷ್ಠ ${MAX_INCIDENT_PHOTOS} ಫೋಟೋಗಳನ್ನು ಮಾತ್ರ ಸೇರಿಸಬಹುದು.`,
    },
    DISK_FULL: {
      en: 'Demo upload storage is full. Please delete older uploads and try again.',
      hi: 'स्टोरेज सीमा पूरी हो गई है। कृपया पुरानी फ़ाइलें हटाकर पुनः प्रयास करें।',
      kn: 'ಅಪ್‌ಲೋಡ್ ಸಂಗ್ರಹಣೆ ತುಂಬಿದೆ. ದಯವಿಟ್ಟು ಹಳೆಯ ಫೈಲ್‌ಗಳನ್ನು ಅಳಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    },
  };
  const key = lang === 'hi' || lang === 'kn' ? lang : 'en';
  return map[code][key];
}

// --- Pure-JS Sample Placeholder Generator (Zero PII) ---
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function createPlaceholderPngBuffer(accentRgb: [number, number, number]): Buffer {
  const width = 180;
  const height = 110;
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0; // filter none
    const isBorder = y < 8 || y >= height - 8;
    const isStripe = y >= 24 && y <= 34;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 3;
      const sideBorder = x < 8 || x >= width - 8;
      if (isBorder || sideBorder) {
        raw[idx] = 20;
        raw[idx + 1] = 24;
        raw[idx + 2] = 28;
      } else if (isStripe) {
        raw[idx] = accentRgb[0];
        raw[idx + 1] = accentRgb[1];
        raw[idx + 2] = accentRgb[2];
      } else if (y > 48 && y < 84 && x > 20 && x < 160 && (y % 12 < 5)) {
        // Stylized placeholder text lines (non-PII)
        raw[idx] = 75;
        raw[idx + 1] = 85;
        raw[idx + 2] = 99;
      } else {
        raw[idx] = 246;
        raw[idx + 1] = 244;
        raw[idx + 2] = 239;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function createPlaceholderPdfBuffer(titleText: string): Buffer {
  const safe = titleText.replace(/[()\\]/g, ' ');
  const contentStream = `BT /F1 14 Tf 40 720 Td (${safe}) Tj 0 -24 Td (FleetSaathi AI Demo Sample Document - Placeholder Only, No Real PII) Tj ET`;
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(contentStream, 'ascii')} >> stream\n${contentStream}\nendstream endobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(body, 'ascii'));
    body += obj;
  }
  const xrefPos = Buffer.byteLength(body, 'ascii');
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, 'ascii');
}

export function ensureSampleSeedAssets(): {
  sampleDlKey: string;
  samplePermitKey: string;
  sampleInsuranceKey: string;
} {
  ensureUploadsDir();
  const sampleDlKey = 'sample-dl-placeholder.png';
  const samplePermitKey = 'sample-permit-placeholder.pdf';
  const sampleInsuranceKey = 'sample-insurance-placeholder.png';

  const dlPath = resolveSafeUploadPath(sampleDlKey);
  if (!fs.existsSync(dlPath)) {
    fs.writeFileSync(dlPath, createPlaceholderPngBuffer([245, 158, 11]));
  }
  const permitPath = resolveSafeUploadPath(samplePermitKey);
  if (!fs.existsSync(permitPath)) {
    fs.writeFileSync(
      permitPath,
      createPlaceholderPdfBuffer('FleetSaathi National Permit Sample (NP-KA-1234-10)')
    );
  }
  const insPath = resolveSafeUploadPath(sampleInsuranceKey);
  if (!fs.existsSync(insPath)) {
    fs.writeFileSync(insPath, createPlaceholderPngBuffer([15, 118, 110]));
  }

  return { sampleDlKey, samplePermitKey, sampleInsuranceKey };
}
