import type { RequestHandler } from 'express';
import { UnsupportedMediaTypeError, ValidationError } from '../../errors.js';
import {
  ACCEPTED_DOCUMENT_MIME_TYPES,
  type AcceptedDocumentMimeType,
  type DocumentExtractionService,
} from './documentExtraction.service.js';

function normalizedContentType(value: string | undefined): string {
  return (value ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

export function createDocumentExtractionController(dependencies: {
  service: DocumentExtractionService;
  maxUploadBytes: number;
}): { extract: RequestHandler } {
  return {
    extract: async (req, res) => {
      const mimeType = normalizedContentType(req.headers['content-type']);
      if (!ACCEPTED_DOCUMENT_MIME_TYPES.includes(mimeType as AcceptedDocumentMimeType)) {
        throw new UnsupportedMediaTypeError('Upload a PDF, PNG, JPG, or WebP file.');
      }

      const bytes: unknown = req.body;
      if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
        throw new ValidationError([{ field: 'file', message: 'Upload a PDF or image file.' }]);
      }
      if (bytes.length > dependencies.maxUploadBytes) {
        throw new ValidationError([{ field: 'file', message: 'The uploaded file is too large.' }]);
      }

      const orders = await dependencies.service.extractDocument({
        bytes,
        mimeType: mimeType as AcceptedDocumentMimeType,
      });
      res.status(200).json({ data: { orders } });
    },
  };
}
