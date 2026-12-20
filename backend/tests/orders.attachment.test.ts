import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { FIXED_NOW, createTestContext, type TestContext } from './helpers.js';

const authConfig = {
  username: 'manager',
  passwordHash: bcrypt.hashSync('manager123', 4),
  jwtSecret: 'test-jwt-secret-that-is-at-least-32-chars-long',
  tokenTtlSeconds: 3600,
  passwordSaltRounds: 4,
};

async function createOrder(ctx: TestContext, productName = 'Widget A'): Promise<string> {
  const response = await request(ctx.app)
    .post('/api/orders')
    .send({ productName, quantity: 10, dueDate: '2026-05-20' });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}

function patternBytes(length: number): Buffer {
  const bytes = Buffer.alloc(length);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = (index * 31) % 256;
  }
  return bytes;
}

describe('Order document attachments', () => {
  const contexts: TestContext[] = [];

  afterEach(() => {
    for (const ctx of contexts.splice(0)) ctx.close();
  });

  function setup(options: Parameters<typeof createTestContext>[0] = {}): TestContext {
    const ctx = createTestContext({ now: FIXED_NOW, ...options });
    contexts.push(ctx);
    return ctx;
  }

  it('attaches a PDF to an order and serves it inline with matching metadata', async () => {
    const ctx = setup();
    await createOrder(ctx);
    const bytes = Buffer.from('%PDF-1.4 factory production order');

    const upload = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: 'Factory Production Order.pdf' })
      .set('Content-Type', 'application/pdf')
      .send(bytes);

    expect(upload.status).toBe(200);
    expect(upload.body.data).toMatchObject({
      id: 'PO-0001',
      attachment: {
        fileName: 'Factory Production Order.pdf',
        mimeType: 'application/pdf',
        sizeBytes: bytes.byteLength,
        updatedAt: FIXED_NOW,
      },
    });

    const listed = await request(ctx.app).get('/api/orders');
    expect(listed.body.data[0].attachment).toEqual({
      fileName: 'Factory Production Order.pdf',
      mimeType: 'application/pdf',
      sizeBytes: bytes.byteLength,
      updatedAt: FIXED_NOW,
    });

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toMatch(/^application\/pdf/);
    expect(download.headers['content-disposition']).toBe(
      `inline; filename="Factory Production Order.pdf"; filename*=UTF-8''Factory%20Production%20Order.pdf`,
    );
    expect(download.headers['cache-control']).toBe('private, no-store');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.headers['content-length']).toBe(String(bytes.byteLength));
    expect(Buffer.compare(download.body, bytes)).toBe(0);
  });

  it('replaces an existing attachment when a new image is uploaded', async () => {
    const ctx = setup();
    await createOrder(ctx);
    const firstBytes = Buffer.from('%PDF-1.4 first version');
    const secondBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

    await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: 'first.pdf' })
      .set('Content-Type', 'application/pdf')
      .send(firstBytes);
    ctx.setNow('2026-05-01T10:15:00.000Z');

    const replacement = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: 'photo.png' })
      .set('Content-Type', 'image/png')
      .send(secondBytes);

    expect(replacement.status).toBe(200);
    expect(replacement.body.data.attachment).toEqual({
      fileName: 'photo.png',
      mimeType: 'image/png',
      sizeBytes: secondBytes.byteLength,
      updatedAt: '2026-05-01T10:15:00.000Z',
    });

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toMatch(/^image\/png/);
    expect(Buffer.compare(download.body, secondBytes)).toBe(0);

    const rows = ctx.db
      .prepare('SELECT COUNT(*) AS count FROM order_attachments WHERE order_id = ?')
      .get('PO-0001') as { count: number };
    expect(rows.count).toBe(1);
  });

  it('links the same document to multiple orders independently', async () => {
    const ctx = setup();
    await createOrder(ctx, 'First extracted order');
    await createOrder(ctx, 'Second extracted order');
    await createOrder(ctx, 'Unrelated order');
    const bytes = Buffer.from('%PDF-1.4 multi-order document');

    for (const id of ['PO-0001', 'PO-0002']) {
      const upload = await request(ctx.app)
        .post(`/api/orders/${id}/attachment`)
        .query({ fileName: 'multi-order.pdf' })
        .set('Content-Type', 'application/pdf')
        .send(bytes);
      expect(upload.status).toBe(200);
      expect(upload.body.data.attachment).toMatchObject({ fileName: 'multi-order.pdf' });
    }

    const listed = await request(ctx.app).get('/api/orders');
    const attachments = listed.body.data.map(
      (order: { id: string; attachment: { fileName: string } | null }) => [
        order.id,
        order.attachment?.fileName ?? null,
      ],
    );
    expect(attachments).toEqual([
      ['PO-0001', 'multi-order.pdf'],
      ['PO-0002', 'multi-order.pdf'],
      ['PO-0003', null],
    ]);

    for (const id of ['PO-0001', 'PO-0002']) {
      const download = await request(ctx.app).get(`/api/orders/${id}/attachment`);
      expect(download.status).toBe(200);
      expect(Buffer.compare(download.body, bytes)).toBe(0);
    }
  });

  it('round-trips a document larger than one storage chunk', async () => {
    const ctx = setup();
    await createOrder(ctx);
    const bytes = patternBytes(600 * 1024);

    const upload = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: 'large-scan.jpg' })
      .set('Content-Type', 'image/jpeg')
      .send(bytes);
    expect(upload.status).toBe(200);
    expect(upload.body.data.attachment.sizeBytes).toBe(bytes.byteLength);

    const chunks = ctx.db
      .prepare('SELECT COUNT(*) AS count FROM order_attachment_chunks WHERE order_id = ?')
      .get('PO-0001') as { count: number };
    expect(chunks.count).toBeGreaterThan(1);

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.status).toBe(200);
    expect(download.body.byteLength).toBe(bytes.byteLength);
    expect(Buffer.compare(download.body, bytes)).toBe(0);
  });

  it('removes an attachment and reports when none is present', async () => {
    const ctx = setup();
    await createOrder(ctx);
    await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: 'order.pdf' })
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));

    const removed = await request(ctx.app).delete('/api/orders/PO-0001/attachment');
    expect(removed.status).toBe(200);
    expect(removed.body.data.attachment).toBeNull();

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.status).toBe(404);
    expect(download.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Order PO-0001 has no attached document.' },
    });

    const rows = ctx.db
      .prepare('SELECT COUNT(*) AS count FROM order_attachment_chunks WHERE order_id = ?')
      .get('PO-0001') as { count: number };
    expect(rows.count).toBe(0);
  });

  it('sanitizes supplied file names and falls back to a type-based default', async () => {
    const ctx = setup();
    await createOrder(ctx);

    const sanitized = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: '..\\..\\evil\r\nX-Injected: 1.pdf' })
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));
    expect(sanitized.status).toBe(200);
    expect(sanitized.body.data.attachment.fileName).toBe('evilX-Injected: 1.pdf');

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.headers['content-disposition']).not.toMatch(/[\r\n]/);
    expect(download.headers['x-injected']).toBeUndefined();

    const fallback = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .set('Content-Type', 'image/webp')
      .send(Buffer.from('RIFF....WEBP'));
    expect(fallback.status).toBe(200);
    expect(fallback.body.data.attachment.fileName).toBe('document.webp');
  });

  it('validates media type, emptiness, size, and unknown orders', async () => {
    const ctx = setup({ documentExtraction: { maxUploadBytes: 16 } });
    await createOrder(ctx);

    const unsupported = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .set('Content-Type', 'text/plain')
      .send('plain text');
    expect(unsupported.status).toBe(415);
    expect(unsupported.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(unsupported.body.error.message).toBe('Upload a PDF, PNG, JPG, or WebP file.');

    const empty = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.alloc(0));
    expect(empty.status).toBe(422);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(empty.body.error.details).toEqual([
      { field: 'file', message: 'Upload a PDF or image file.' },
    ]);

    const tooLarge = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4 this body is larger than sixteen bytes'));
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe('BAD_REQUEST');
    expect(tooLarge.body.error.message).toBe('Request body is too large.');

    const missingOrder = await request(ctx.app)
      .post('/api/orders/PO-9999/attachment')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF'));
    expect(missingOrder.status).toBe(404);
    expect(missingOrder.body.error.message).toBe('Order PO-9999 was not found.');

    const missingDocument = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(missingDocument.status).toBe(404);
    expect(missingDocument.body.error.message).toBe('Order PO-0001 has no attached document.');
  });

  it('keeps dropped orders read-only while still allowing their document to be viewed', async () => {
    const ctx = setup();
    await createOrder(ctx);
    const bytes = Buffer.from('%PDF-1.4 attached before drop');
    await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .query({ fileName: 'before-drop.pdf' })
      .set('Content-Type', 'application/pdf')
      .send(bytes);
    await request(ctx.app).post('/api/orders/PO-0001/drop');

    const replace = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4 replacement'));
    expect(replace.status).toBe(409);
    expect(replace.body.error.code).toBe('ORDER_DROPPED');

    const remove = await request(ctx.app).delete('/api/orders/PO-0001/attachment');
    expect(remove.status).toBe(409);
    expect(remove.body.error.code).toBe('ORDER_DROPPED');

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.status).toBe(200);
    expect(Buffer.compare(download.body, bytes)).toBe(0);
  });

  it('requires authentication when auth is enabled', async () => {
    const ctx = setup({ auth: authConfig });

    const upload = await request(ctx.app)
      .post('/api/orders/PO-0001/attachment')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF'));
    expect(upload.status).toBe(401);

    const download = await request(ctx.app).get('/api/orders/PO-0001/attachment');
    expect(download.status).toBe(401);

    const remove = await request(ctx.app).delete('/api/orders/PO-0001/attachment');
    expect(remove.status).toBe(401);
  });
});
