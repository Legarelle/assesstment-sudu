import type Database from 'better-sqlite3';
import type { AcceptedDocumentMimeType } from './documentTypes.js';
import type { Awaitable } from './order.repository.js';

export const ATTACHMENT_CHUNK_BYTES = 512 * 1024;

export interface StoredOrderAttachment {
  fileName: string;
  mimeType: AcceptedDocumentMimeType;
  bytes: Buffer;
  updatedAt: string;
}

export interface SaveOrderAttachmentRecord {
  orderId: string;
  fileName: string;
  mimeType: AcceptedDocumentMimeType;
  bytes: Buffer;
  createdAt: string;
  updatedAt: string;
}

export interface OrderAttachmentRepository {
  find(orderId: string): Awaitable<StoredOrderAttachment | undefined>;
  save(record: SaveOrderAttachmentRecord): Awaitable<void>;
  remove(orderId: string): Awaitable<void>;
}

/** Chunks stay base64-encoded so the same rows fit within D1's per-row size limit. */
export function encodeAttachmentChunks(bytes: Buffer): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += ATTACHMENT_CHUNK_BYTES) {
    chunks.push(bytes.subarray(offset, offset + ATTACHMENT_CHUNK_BYTES).toString('base64'));
  }
  return chunks;
}

export function decodeAttachmentChunks(chunks: readonly string[]): Buffer {
  // Decode each chunk separately because every base64 chunk carries its own padding.
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, 'base64')));
}

interface AttachmentMetaRow {
  file_name: string;
  mime_type: AcceptedDocumentMimeType;
  updated_at: string;
}

interface AttachmentChunkRow {
  data: string;
}

export function createOrderAttachmentRepository(db: Database.Database): OrderAttachmentRepository {
  const findMetaStatement = db.prepare(
    `SELECT file_name, mime_type, updated_at FROM order_attachments WHERE order_id = ?`,
  );
  const findChunksStatement = db.prepare(
    `SELECT data FROM order_attachment_chunks WHERE order_id = ? ORDER BY chunk_index ASC`,
  );
  const deleteChunksStatement = db.prepare(
    `DELETE FROM order_attachment_chunks WHERE order_id = ?`,
  );
  const deleteAttachmentStatement = db.prepare(`DELETE FROM order_attachments WHERE order_id = ?`);
  const insertAttachmentStatement = db.prepare(
    `INSERT INTO order_attachments (order_id, file_name, mime_type, size_bytes, created_at, updated_at)
     VALUES (@orderId, @fileName, @mimeType, @sizeBytes, @createdAt, @updatedAt)`,
  );
  const insertChunkStatement = db.prepare(
    `INSERT INTO order_attachment_chunks (order_id, chunk_index, data)
     VALUES (?, ?, ?)`,
  );

  const saveTransaction = db.transaction((record: SaveOrderAttachmentRecord) => {
    deleteChunksStatement.run(record.orderId);
    deleteAttachmentStatement.run(record.orderId);
    insertAttachmentStatement.run({
      orderId: record.orderId,
      fileName: record.fileName,
      mimeType: record.mimeType,
      sizeBytes: record.bytes.byteLength,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
    encodeAttachmentChunks(record.bytes).forEach((data, index) => {
      insertChunkStatement.run(record.orderId, index, data);
    });
  });

  const removeTransaction = db.transaction((orderId: string) => {
    deleteChunksStatement.run(orderId);
    deleteAttachmentStatement.run(orderId);
  });

  return {
    find(orderId) {
      const meta = findMetaStatement.get(orderId) as AttachmentMetaRow | undefined;
      if (!meta) return undefined;
      const chunks = findChunksStatement.all(orderId) as AttachmentChunkRow[];
      return {
        fileName: meta.file_name,
        mimeType: meta.mime_type,
        bytes: decodeAttachmentChunks(chunks.map((chunk) => chunk.data)),
        updatedAt: meta.updated_at,
      };
    },
    save(record) {
      saveTransaction(record);
    },
    remove(orderId) {
      removeTransaction(orderId);
    },
  };
}
