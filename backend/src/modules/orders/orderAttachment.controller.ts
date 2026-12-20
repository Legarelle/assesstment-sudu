import type { RequestHandler } from 'express';
import { UnsupportedMediaTypeError, ValidationError } from '../../errors.js';
import { ACCEPTED_DOCUMENT_MIME_TYPES, type AcceptedDocumentMimeType } from './documentTypes.js';
import { attachmentResponseHeaders, normalizeAttachmentFileName } from './orderAttachment.http.js';
import type { OrderAttachmentService } from './orderAttachment.service.js';

function normalizedContentType(value: string | undefined): string {
  return (value ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

function orderIdFrom(req: { params: Record<string, string | string[] | undefined> }): string {
  const rawId = req.params.id;
  return Array.isArray(rawId) ? (rawId[0] ?? '') : (rawId ?? '');
}

function requestedFileName(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.find((item): item is string => typeof item === 'string') ?? null;
  }
  return null;
}

export interface OrderAttachmentController {
  upload: RequestHandler;
  download: RequestHandler;
  remove: RequestHandler;
}

export function createOrderAttachmentController(dependencies: {
  service: OrderAttachmentService;
  maxUploadBytes: number;
}): OrderAttachmentController {
  return {
    upload: async (req, res) => {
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

      const fileName = normalizeAttachmentFileName(
        requestedFileName(req.query.fileName),
        mimeType as AcceptedDocumentMimeType,
      );
      const order = await dependencies.service.attachDocument(orderIdFrom(req), {
        bytes,
        mimeType: mimeType as AcceptedDocumentMimeType,
        fileName,
      });
      res.status(200).json({ data: order });
    },

    download: async (req, res) => {
      const document = await dependencies.service.getDocument(orderIdFrom(req));
      const headers = attachmentResponseHeaders(
        document.fileName,
        document.mimeType,
        document.bytes.byteLength,
      );
      res.status(200);
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      res.send(document.bytes);
    },

    remove: async (req, res) => {
      const order = await dependencies.service.removeDocument(orderIdFrom(req));
      res.status(200).json({ data: order });
    },
  };
}
