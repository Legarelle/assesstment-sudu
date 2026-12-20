import type { D1Database } from './d1.types.js';
import type { AcceptedDocumentMimeType } from '../modules/orders/documentTypes.js';
import {
  decodeAttachmentChunks,
  encodeAttachmentChunks,
  type OrderAttachmentRepository,
} from '../modules/orders/orderAttachment.repository.js';

interface AttachmentMetaRow {
  file_name: string;
  mime_type: AcceptedDocumentMimeType;
  updated_at: string;
}

interface AttachmentChunkRow {
  data: string;
}

export function createD1OrderAttachmentRepository(db: D1Database): OrderAttachmentRepository {
  return {
    async find(orderId) {
      const meta = await db
        .prepare(
          `SELECT file_name, mime_type, updated_at FROM order_attachments WHERE order_id = ?`,
        )
        .bind(orderId)
        .first<AttachmentMetaRow>();
      if (!meta) return undefined;

      const chunkResult = await db
        .prepare(
          `SELECT data FROM order_attachment_chunks WHERE order_id = ? ORDER BY chunk_index ASC`,
        )
        .bind(orderId)
        .all<AttachmentChunkRow>();
      if (!chunkResult.success) {
        throw new Error(chunkResult.error ?? 'Could not read the order document.');
      }

      return {
        fileName: meta.file_name,
        mimeType: meta.mime_type,
        bytes: decodeAttachmentChunks((chunkResult.results ?? []).map((chunk) => chunk.data)),
        updatedAt: meta.updated_at,
      };
    },

    async save(record) {
      const statements = [
        db.prepare('DELETE FROM order_attachment_chunks WHERE order_id = ?').bind(record.orderId),
        db.prepare('DELETE FROM order_attachments WHERE order_id = ?').bind(record.orderId),
        db
          .prepare(
            `INSERT INTO order_attachments (order_id, file_name, mime_type, size_bytes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            record.orderId,
            record.fileName,
            record.mimeType,
            record.bytes.byteLength,
            record.createdAt,
            record.updatedAt,
          ),
        ...encodeAttachmentChunks(record.bytes).map((data, index) =>
          db
            .prepare(
              `INSERT INTO order_attachment_chunks (order_id, chunk_index, data) VALUES (?, ?, ?)`,
            )
            .bind(record.orderId, index, data),
        ),
      ];
      const results = await db.batch(statements);
      const failed = results.find((result) => !result.success);
      if (failed) throw new Error(failed.error ?? 'Could not save the order document.');
    },

    async remove(orderId) {
      const results = await db.batch([
        db.prepare('DELETE FROM order_attachment_chunks WHERE order_id = ?').bind(orderId),
        db.prepare('DELETE FROM order_attachments WHERE order_id = ?').bind(orderId),
      ]);
      const failed = results.find((result) => !result.success);
      if (failed) throw new Error(failed.error ?? 'Could not remove the order document.');
    },
  };
}
