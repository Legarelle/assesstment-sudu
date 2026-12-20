import type { AcceptedDocumentMimeType } from './documentTypes.js';

const DEFAULT_FILE_NAMES: Record<AcceptedDocumentMimeType, string> = {
  'application/pdf': 'document.pdf',
  'image/png': 'document.png',
  'image/jpeg': 'document.jpg',
  'image/webp': 'document.webp',
};

const MAX_FILE_NAME_LENGTH = 200;

function stripControlCharacters(value: string): string {
  let result = '';
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code > 0x1f && code !== 0x7f) result += character;
  }
  return result;
}

export function normalizeAttachmentFileName(
  raw: string | null | undefined,
  mimeType: AcceptedDocumentMimeType,
): string {
  if (typeof raw !== 'string') return DEFAULT_FILE_NAMES[mimeType];
  const withoutPath = raw.replace(/^.*[\\/]/, '');
  // Control characters would allow header injection in Content-Disposition.
  const cleaned = stripControlCharacters(withoutPath).trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return DEFAULT_FILE_NAMES[mimeType];
  return cleaned.slice(0, MAX_FILE_NAME_LENGTH);
}

function asciiFallbackFileName(fileName: string): string {
  const fallback = fileName
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_')
    .trim();
  return fallback || 'document';
}

export function attachmentResponseHeaders(
  fileName: string,
  mimeType: AcceptedDocumentMimeType,
  sizeBytes: number,
): Record<string, string> {
  return {
    'Content-Type': mimeType,
    'Content-Length': String(sizeBytes),
    'Content-Disposition': `inline; filename="${asciiFallbackFileName(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}
