import type { DocumentMimeType } from '../types/order';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const DOCUMENT_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp';

export const EXTENSION_MIME_TYPES: Record<string, DocumentMimeType> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export const ACCEPTED_DOCUMENT_TYPES = new Set<string>(Object.values(EXTENSION_MIME_TYPES));

export function normalizeDocumentFile(file: File): File {
  if (file.type) return file;
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  const inferred = EXTENSION_MIME_TYPES[extension];
  return inferred ? new File([file], file.name, { type: inferred }) : file;
}

export function validateDocumentFile(file: File): string | null {
  if (!ACCEPTED_DOCUMENT_TYPES.has(file.type.toLowerCase())) {
    return 'Upload a PDF, PNG, JPG, or WebP file.';
  }
  if (file.size === 0) return 'The selected file is empty.';
  if (file.size > MAX_DOCUMENT_BYTES) return 'The file must be 10 MB or smaller.';
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}
