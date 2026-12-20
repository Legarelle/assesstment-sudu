import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestContext, type TestContext } from './helpers.js';

const authConfig = {
  username: 'manager',
  passwordHash: bcrypt.hashSync('manager123', 4),
  jwtSecret: 'test-jwt-secret-that-is-at-least-32-chars-long',
  tokenTtlSeconds: 3600,
  passwordSaltRounds: 4,
};

const geminiConfig = {
  apiKey: 'test-gemini-key',
  model: 'gemini-3.5-flash-lite',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function geminiOrders(orders: Array<Partial<Record<string, string>>>): Response {
  const complete = orders.map((fields) => ({
    productName: '',
    quantity: '',
    unit: '',
    dueDate: '',
    ...fields,
  }));
  return jsonResponse({
    candidates: [
      {
        content: { role: 'model', parts: [{ text: JSON.stringify({ orders: complete }) }] },
        finishReason: 'STOP',
      },
    ],
  });
}

describe('POST /api/orders/extract', () => {
  let ctx: TestContext | null = null;

  afterEach(() => {
    ctx?.close();
    ctx = null;
  });

  it('requires authentication when auth is enabled', async () => {
    const geminiFetch = vi.fn();
    ctx = createTestContext({
      auth: authConfig,
      documentExtraction: { gemini: geminiConfig },
      geminiFetch,
    });

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(geminiFetch).not.toHaveBeenCalled();
  });

  it('explains when Gemini is not configured', async () => {
    ctx = createTestContext();

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('EXTRACTION_UNAVAILABLE');
    expect(response.body.error.message).toContain('GEMINI_API_KEY');
  });

  it('rejects unsupported file types and empty uploads', async () => {
    ctx = createTestContext({ documentExtraction: { gemini: geminiConfig } });

    const unsupported = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'text/plain')
      .send('not a pdf');

    expect(unsupported.status).toBe(415);
    expect(unsupported.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(unsupported.body.error.message).toBe('Upload a PDF, PNG, JPG, or WebP file.');

    const empty = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.alloc(0));

    expect(empty.status).toBe(422);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(empty.body.error.details).toEqual([
      { field: 'file', message: 'Upload a PDF or image file.' },
    ]);
  });

  it('extracts orders through Gemini and does not create an order', async () => {
    const geminiFetch = vi.fn(async (_url: string, _init: RequestInit) =>
      geminiOrders([
        {
          productName: 'Hydraulic Valve Assembly',
          quantity: '80',
          unit: 'boxes',
          dueDate: '2026-05-20',
        },
      ]),
    );
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch,
    });
    const fileBytes = Buffer.from('%PDF-1.4 sample production order');

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(fileBytes);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: {
        orders: [
          {
            productName: 'Hydraulic Valve Assembly',
            quantity: 80,
            unit: 'boxes',
            dueDate: '2026-05-20',
          },
        ],
      },
    });

    expect(geminiFetch).toHaveBeenCalledTimes(1);
    const call = geminiFetch.mock.calls[0];
    if (!call) throw new Error('Expected a Gemini fetch call.');
    const [url, init] = call;
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'test-gemini-key',
    });
    const requestBody = JSON.parse(String(init.body)) as {
      contents: Array<{
        parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }>;
      }>;
      generationConfig: {
        temperature: number;
        responseMimeType: string;
        responseSchema: {
          required: string[];
          properties: {
            orders: {
              items: {
                required: string[];
                properties: { unit: { description: string; enum?: string[] } };
              };
            };
          };
        };
      };
    };
    expect(requestBody.contents[0]?.parts[0]?.inlineData).toEqual({
      mimeType: 'application/pdf',
      data: fileBytes.toString('base64'),
    });
    expect(requestBody.contents[0]?.parts[1]?.text).toContain('dueDate');
    expect(requestBody.generationConfig.temperature).toBe(0);
    expect(requestBody.generationConfig.responseMimeType).toBe('application/json');
    expect(requestBody.generationConfig.responseSchema.required).toEqual(['orders']);
    expect(requestBody.generationConfig.responseSchema.properties.orders.items.required).toEqual([
      'productName',
      'quantity',
      'unit',
      'dueDate',
    ]);
    // Gemini rejects empty strings in responseSchema enums, so the allowed units stay in the prompt.
    expect(
      requestBody.generationConfig.responseSchema.properties.orders.items.properties.unit.enum,
    ).toBeUndefined();

    const orders = await request(ctx.app).get('/api/orders');
    expect(orders.body.meta.total).toBe(0);
  });

  it('extracts multiple orders from the same document in document order', async () => {
    const geminiFetch = vi.fn(async () =>
      geminiOrders([
        {
          productName: 'Anodized Aluminum Mounting Bracket Assembly',
          quantity: '500',
          unit: 'pcs',
          dueDate: '2026-12-24',
        },
        {
          productName: 'Hydraulic Valve Assembly',
          quantity: '80',
          unit: 'boxes',
          dueDate: '2026-12-28',
        },
        {
          productName: 'Safety Guard Panel',
          quantity: '160',
          unit: 'sheets',
          dueDate: '2027-01-05',
        },
      ]),
    );
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch,
    });

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4 multi-order'));

    expect(response.status).toBe(200);
    expect(response.body.data.orders).toEqual([
      {
        productName: 'Anodized Aluminum Mounting Bracket Assembly',
        quantity: 500,
        unit: 'pcs',
        dueDate: '2026-12-24',
      },
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        dueDate: '2026-12-28',
      },
      {
        productName: 'Safety Guard Panel',
        quantity: 160,
        unit: 'sheets',
        dueDate: '2027-01-05',
      },
    ]);

    const orders = await request(ctx.app).get('/api/orders');
    expect(orders.body.meta.total).toBe(0);
  });

  it('retries once when Gemini is temporarily unavailable', async () => {
    const geminiFetch = vi
      .fn(async (_url: string, _init: RequestInit) => geminiOrders([]))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 503 } }, 503))
      .mockResolvedValueOnce(
        geminiOrders([
          {
            productName: 'Hydraulic Valve Assembly',
            quantity: '80',
            unit: 'boxes',
            dueDate: '2026-05-20',
          },
        ]),
      );
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch,
    });

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4 retry'));

    expect(response.status).toBe(200);
    expect(response.body.data.orders).toHaveLength(1);
    expect(geminiFetch).toHaveBeenCalledTimes(2);
  });

  it('normalizes loose AI values into valid form values', async () => {
    const geminiFetch = vi.fn(async () =>
      geminiOrders([
        {
          productName: '  Hydraulic Valve Assembly  ',
          quantity: '1,250',
          unit: 'Pieces',
          dueDate: '2026-05-20T00:00:00.000Z',
        },
      ]),
    );
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch,
    });

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'image/png')
      .send(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    expect(response.status).toBe(200);
    expect(response.body.data.orders).toEqual([
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 1250,
        unit: 'pcs',
        dueDate: '2026-05-20',
      },
    ]);
  });

  it('returns null instead of guessing invalid or missing fields and drops empty orders', async () => {
    const geminiFetch = vi.fn(async () =>
      geminiOrders([
        {
          productName: '   ',
          quantity: '12.5',
          unit: 'lightyears',
          dueDate: '2026-02-30',
        },
        {
          productName: 'Safety Guard Panel',
          quantity: '',
          unit: '',
          dueDate: '',
        },
      ]),
    );
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch,
    });

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from([0xff, 0xd8, 0xff]));

    expect(response.status).toBe(200);
    expect(response.body.data.orders).toEqual([
      {
        productName: 'Safety Guard Panel',
        quantity: null,
        unit: null,
        dueDate: null,
      },
    ]);
  });

  it('maps Gemini failures to a clear 502 error', async () => {
    const unauthorized = vi.fn(async () => jsonResponse({ error: 'bad key' }, 401));
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch: unauthorized,
    });
    const rejected = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));
    expect(rejected.status).toBe(502);
    expect(rejected.body.error.code).toBe('EXTRACTION_FAILED');
    expect(rejected.body.error.message).toContain('GEMINI_API_KEY');
    ctx.close();

    const unreachable = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch: unreachable,
    });
    const network = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));
    expect(network.status).toBe(502);
    expect(network.body.error.message).toContain('Could not reach the AI service');
    ctx.close();

    const unreadable = vi.fn(async () =>
      jsonResponse({
        candidates: [{ content: { parts: [{ text: 'not json' }] }, finishReason: 'STOP' }],
      }),
    );
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig },
      geminiFetch: unreadable,
    });
    const malformed = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));
    expect(malformed.status).toBe(502);
    expect(malformed.body.error.code).toBe('EXTRACTION_FAILED');
    expect(malformed.body.error.message).toContain('unreadable response');
  });

  it('rejects uploads above the configured byte limit', async () => {
    ctx = createTestContext({
      documentExtraction: { gemini: geminiConfig, maxUploadBytes: 8 },
      geminiFetch: vi.fn(),
    });

    const response = await request(ctx.app)
      .post('/api/orders/extract')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4 this body is larger than eight bytes'));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
    expect(response.body.error.message).toBe('Request body is too large.');
  });
});
