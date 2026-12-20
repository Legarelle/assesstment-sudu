import type { DocumentExtractionConfig } from '../../config.js';
import { ExtractionFailedError, ExtractionUnavailableError } from '../../errors.js';
import { isValidCalendarDate } from '../../lib/calendarDate.js';
import {
  CALENDAR_DATE_PATTERN,
  MAX_QUANTITY,
  ORDER_UNITS,
  type ExtractedOrderFields,
  type OrderUnit,
} from './order.schema.js';

export const ACCEPTED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type AcceptedDocumentMimeType = (typeof ACCEPTED_DOCUMENT_MIME_TYPES)[number];
export type GeminiFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface DocumentExtractionService {
  extractDocument(input: {
    bytes: Buffer;
    mimeType: AcceptedDocumentMimeType;
  }): Promise<ExtractedOrderFields[]>;
}

const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_TIMEOUT_MS = 45_000;
const GEMINI_RETRY_DELAY_MS = 400;
const RETRYABLE_GEMINI_STATUSES = new Set([500, 502, 503, 504]);
const MAX_EXTRACTED_ORDERS = 25;

const EXTRACTION_PROMPT = `You extract production orders for a manufacturing dashboard from the attached PDF or image document.

Return one JSON object containing an "orders" array. Include every distinct order entry in the document, in document order.
Each entry in "orders" must have exactly these fields:
- productName: the exact product or item name/description, trimmed. Do not include order numbers, customer names, or addresses unless they are part of the product description.
- quantity: the whole-number order quantity as digits only, with no commas or units. Return an empty string if no clear whole number is present.
- unit: the unit for that quantity, normalized to exactly one of these codes: ${ORDER_UNITS.join(', ')}. Map common synonyms (pieces/units/each -> pcs, box -> boxes, pack -> packs, kilogram -> kg, gram -> g, liter -> L, milliliter -> mL, meter -> m, centimeter -> cm, roll -> rolls, sheet -> sheets, bag -> bags, drum -> drums, pallet -> pallets, set -> sets, pair -> pairs). Return an empty string if the document does not clearly state a unit.
- dueDate: the required/delivery/due date formatted as YYYY-MM-DD. Look for labels such as "Due date", "Delivery date", "Required by", or "Ship by". Return an empty string if the date is missing, invalid, or ambiguous (for example 03/04/2026 with no day/month indication).

Rules:
- If the document contains multiple order sections, multiple order numbers, or multiple product line items, return one array entry per order/line item. Do not merge separate orders into one entry and do not duplicate entries.
- If one order block lists several product line items under a shared due date, return each line item as a separate entry using that shared due date.
- Use only information visibly present in the document.
- Never invent or guess values. Return an empty string for any field you cannot read confidently.
- Preserve the product name spelling and wording from the document.
- If no readable order is present, return { "orders": [] }.
- Return only the JSON object, with no markdown fences or commentary.`;

const EXTRACTED_ORDER_SCHEMA = {
  type: 'OBJECT',
  properties: {
    productName: {
      type: 'STRING',
      description: 'Exact product or item name, trimmed, or an empty string if not found.',
    },
    quantity: {
      type: 'STRING',
      description: 'Whole-number quantity as digits only, or an empty string if not found.',
    },
    unit: {
      type: 'STRING',
      description: `Unit code (${ORDER_UNITS.join(', ')}), or an empty string if not found.`,
    },
    dueDate: {
      type: 'STRING',
      description: 'Due date as YYYY-MM-DD, or an empty string if not found or ambiguous.',
    },
  },
  required: ['productName', 'quantity', 'unit', 'dueDate'],
} as const;

const EXTRACTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    orders: {
      type: 'ARRAY',
      description:
        'Every distinct production order entry found in the document, in document order.',
      items: EXTRACTED_ORDER_SCHEMA,
    },
  },
  required: ['orders'],
} as const;

const UNIT_ALIASES: Record<string, OrderUnit> = {
  pcs: 'pcs',
  pc: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  unit: 'pcs',
  units: 'pcs',
  each: 'pcs',
  ea: 'pcs',
  box: 'boxes',
  boxes: 'boxes',
  pack: 'packs',
  packs: 'packs',
  package: 'packs',
  packages: 'packs',
  pallet: 'pallets',
  pallets: 'pallets',
  set: 'sets',
  sets: 'sets',
  pair: 'pairs',
  pairs: 'pairs',
  kg: 'kg',
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  g: 'g',
  gram: 'g',
  grams: 'g',
  l: 'L',
  liter: 'L',
  liters: 'L',
  litre: 'L',
  litres: 'L',
  ml: 'mL',
  milliliter: 'mL',
  milliliters: 'mL',
  millilitre: 'mL',
  millilitres: 'mL',
  m: 'm',
  meter: 'm',
  meters: 'm',
  metre: 'm',
  metres: 'm',
  cm: 'cm',
  centimeter: 'cm',
  centimeters: 'cm',
  centimetre: 'cm',
  centimetres: 'cm',
  roll: 'rolls',
  rolls: 'rolls',
  sheet: 'sheets',
  sheets: 'sheets',
  bag: 'bags',
  bags: 'bags',
  drum: 'drums',
  drums: 'drums',
};

function textValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function normalizeProductName(value: unknown): string | null {
  const trimmed = textValue(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeQuantity(value: unknown): number | null {
  const compact = textValue(value).replace(/[,\s]/g, '');
  if (!/^\d+$/.test(compact)) return null;
  const quantity = Number(compact);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return null;
  return quantity;
}

function normalizeUnit(value: unknown): OrderUnit | null {
  const normalized = textValue(value).trim().toLowerCase().replace(/\./g, '');
  if (!normalized) return null;
  const alias = UNIT_ALIASES[normalized];
  if (alias) return alias;
  return ORDER_UNITS.find((unit) => unit.toLowerCase() === normalized) ?? null;
}

function normalizeDueDate(value: unknown): string | null {
  const raw = textValue(value).trim();
  if (!raw) return null;
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$/.exec(raw);
  const date = match?.[1] ?? raw;
  if (!CALENDAR_DATE_PATTERN.test(date) || !isValidCalendarDate(date)) return null;
  return date;
}

export function normalizeExtractedFields(raw: unknown): ExtractedOrderFields {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    productName: normalizeProductName(record.productName),
    quantity: normalizeQuantity(record.quantity),
    unit: normalizeUnit(record.unit),
    dueDate: normalizeDueDate(record.dueDate),
  };
}

function hasAnyExtractedField(fields: ExtractedOrderFields): boolean {
  return (
    fields.productName !== null ||
    fields.quantity !== null ||
    fields.unit !== null ||
    fields.dueDate !== null
  );
}

export function normalizeExtractedOrders(raw: unknown): ExtractedOrderFields[] {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  if (!Array.isArray(record.orders)) return [];
  return record.orders
    .map(normalizeExtractedFields)
    .filter(hasAnyExtractedField)
    .slice(0, MAX_EXTRACTED_ORDERS);
}

function providerFailure(status: number): ExtractionFailedError {
  if (status === 401 || status === 403) {
    return new ExtractionFailedError(
      'The AI service rejected the configured API key. Check GEMINI_API_KEY and restart the server.',
    );
  }
  if (status === 404) {
    return new ExtractionFailedError(
      'The configured Gemini model was not found. Check GEMINI_MODEL and restart the server.',
    );
  }
  if (status === 429) {
    return new ExtractionFailedError(
      'The AI service is busy right now. Please wait a moment and try again.',
    );
  }
  if (status === 400) {
    return new ExtractionFailedError(
      'The AI service could not read this document. Check that the file is a valid PDF or image and try again.',
    );
  }
  if (status >= 500) {
    return new ExtractionFailedError(
      'The AI service is temporarily unavailable. Please try again.',
    );
  }
  return new ExtractionFailedError(
    'The AI service could not read this document. Please try again.',
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function candidateText(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return null;
  const textParts: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate !== 'object' || candidate === null) continue;
    const content = (candidate as { content?: unknown }).content;
    if (typeof content !== 'object' || content === null) continue;
    const parts = (content as { parts?: unknown }).parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (typeof part === 'object' && part !== null) {
        const text = (part as { text?: unknown }).text;
        if (typeof text === 'string') textParts.push(text);
      }
    }
  }
  const combined = textParts.join('').trim();
  return combined.length > 0 ? combined : null;
}

function parseJsonObject(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    throw new ExtractionFailedError(
      'The AI service returned an unreadable response. Please try again.',
    );
  }
}

export function createDocumentExtractionService(dependencies: {
  config: DocumentExtractionConfig;
  fetchImpl?: GeminiFetch;
}): DocumentExtractionService {
  const { config } = dependencies;
  const fetchImpl: GeminiFetch = dependencies.fetchImpl ?? ((url, init) => fetch(url, init));

  return {
    async extractDocument({ bytes, mimeType }) {
      const gemini = config.gemini;
      if (!gemini) throw new ExtractionUnavailableError();

      const url = `${GEMINI_API_BASE_URL}/${encodeURIComponent(gemini.model)}:generateContent`;
      const body = {
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: bytes.toString('base64') } },
              { text: EXTRACTION_PROMPT },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: EXTRACTION_RESPONSE_SCHEMA,
        },
      };

      let response: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          response = await fetchImpl(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': gemini.apiKey,
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
          });
        } catch (error) {
          if (error instanceof Error && error.name === 'TimeoutError') {
            throw new ExtractionFailedError(
              'The AI service took too long to respond. Please try again.',
            );
          }
          throw new ExtractionFailedError(
            "Could not reach the AI service. Check the server's internet connection and try again.",
          );
        }
        if (response.ok || !RETRYABLE_GEMINI_STATUSES.has(response.status) || attempt === 1) break;
        await wait(GEMINI_RETRY_DELAY_MS);
      }

      if (!response) {
        throw new ExtractionFailedError('The AI service could not read this document.');
      }
      if (!response.ok) throw providerFailure(response.status);

      let payload: unknown;
      try {
        payload = (await response.json()) as unknown;
      } catch {
        throw new ExtractionFailedError(
          'The AI service returned an unreadable response. Please try again.',
        );
      }

      const text = candidateText(payload);
      if (!text) {
        throw new ExtractionFailedError(
          'The AI service did not return any readable fields. Please try again.',
        );
      }
      return normalizeExtractedOrders(parseJsonObject(text));
    },
  };
}
