import { z } from 'zod';
import { isValidCalendarDate } from '../../lib/calendarDate.js';
import type { ErrorDetail } from '../../errors.js';
import type { AcceptedDocumentMimeType } from './documentTypes.js';

export const ORDER_STATUSES = ['Pending', 'In Progress', 'Completed'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_UNITS = [
  'pcs',
  'boxes',
  'packs',
  'pallets',
  'sets',
  'pairs',
  'kg',
  'g',
  'L',
  'mL',
  'm',
  'cm',
  'rolls',
  'sheets',
  'bags',
  'drums',
] as const;
export type OrderUnit = (typeof ORDER_UNITS)[number];
export const DEFAULT_ORDER_UNIT: OrderUnit = 'pcs';

export const PRODUCT_NAME_MAX_LENGTH = 120;
export const MAX_QUANTITY = 1_000_000;

export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export const OrderUnitSchema = z.enum(ORDER_UNITS);

export interface OrderAttachment {
  fileName: string;
  mimeType: AcceptedDocumentMimeType;
  sizeBytes: number;
  updatedAt: string;
}

export interface OrderProgressUpdate {
  id: number;
  quantityCompleted: number;
  completedQuantity: number;
  remainingQuantity: number;
  createdAt: string;
  createdBy: string;
}

export interface Order {
  id: string;
  productName: string;
  quantity: number;
  completedQuantity: number;
  remainingQuantity: number;
  progressUpdates: OrderProgressUpdate[];
  unit: OrderUnit;
  status: OrderStatus;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  startedBy: string | null;
  completedBy: string | null;
  droppedBy: string | null;
  droppedAt: string | null;
  attachment: OrderAttachment | null;
}

export interface CreateOrderInput {
  productName: string;
  quantity: number;
  unit: OrderUnit;
  dueDate: string;
}

export interface ExtractedOrderFields {
  productName: string | null;
  quantity: number | null;
  unit: OrderUnit | null;
  dueDate: string | null;
}

export interface ExtractedOrderDocument {
  orders: ExtractedOrderFields[];
}

export const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const createOrderSchema = z.object({
  productName: z
    .string()
    .trim()
    .min(1, { message: 'Product name is required.' })
    .max(PRODUCT_NAME_MAX_LENGTH, {
      message: `Product name must be ${PRODUCT_NAME_MAX_LENGTH} characters or fewer.`,
    }),
  quantity: z
    .number({ message: 'Quantity must be a positive whole number.' })
    .int({ message: 'Quantity must be a positive whole number.' })
    .positive({ message: 'Quantity must be a positive whole number.' })
    .max(MAX_QUANTITY, {
      message: `Quantity must be ${MAX_QUANTITY.toLocaleString('en-US')} or less.`,
    }),
  unit: OrderUnitSchema.default(DEFAULT_ORDER_UNIT),
  dueDate: z
    .string({ message: 'Due date is required.' })
    .regex(CALENDAR_DATE_PATTERN, {
      message: 'Due date must be a valid calendar date in YYYY-MM-DD format.',
    })
    .refine(isValidCalendarDate, {
      message: 'Due date must be a real calendar date in YYYY-MM-DD format.',
    }),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES, {
    message: `Status must be one of: ${ORDER_STATUSES.join(', ')}.`,
  }),
});

export const recordOrderProgressSchema = z.object({
  quantityCompleted: z
    .number({ message: 'Quantity completed must be a positive whole number.' })
    .int({ message: 'Quantity completed must be a positive whole number.' })
    .positive({ message: 'Quantity completed must be a positive whole number.' })
    .max(MAX_QUANTITY, {
      message: `Quantity completed must be ${MAX_QUANTITY.toLocaleString('en-US')} or less.`,
    }),
});

function fieldFromIssue(issue: z.core.$ZodIssue): string {
  const first = issue.path[0];
  return first === undefined ? 'body' : String(first);
}

function friendlyMessage(field: string, issue: z.core.$ZodIssue): string {
  switch (field) {
    case 'productName':
      if (issue.code === 'invalid_type') return 'Product name is required.';
      if (issue.code === 'too_big') {
        return `Product name must be ${PRODUCT_NAME_MAX_LENGTH} characters or fewer.`;
      }
      return 'Product name must not be empty.';
    case 'quantity':
      if (issue.code === 'too_big') {
        return `Quantity must be ${MAX_QUANTITY.toLocaleString('en-US')} or less.`;
      }
      return 'Quantity must be a positive whole number.';
    case 'quantityCompleted':
      if (issue.code === 'too_big') {
        return `Quantity completed must be ${MAX_QUANTITY.toLocaleString('en-US')} or less.`;
      }
      return 'Quantity completed must be a positive whole number.';
    case 'unit':
      return `Unit must be one of: ${ORDER_UNITS.join(', ')}.`;
    case 'dueDate':
      if (issue.code === 'invalid_type') return 'Due date is required.';
      return 'Due date must be a valid calendar date in YYYY-MM-DD format.';
    case 'status':
      if (issue.code === 'invalid_type') return 'Status is required.';
      return `Status must be one of: ${ORDER_STATUSES.join(', ')}.`;
    case 'body':
      return 'Request body must be a JSON object.';
    default:
      return issue.message;
  }
}

export function toValidationDetails(error: z.ZodError): ErrorDetail[] {
  const seen = new Set<string>();
  const details: ErrorDetail[] = [];
  for (const issue of error.issues) {
    const field = fieldFromIssue(issue);
    if (seen.has(field)) continue;
    seen.add(field);
    details.push({ field, message: friendlyMessage(field, issue) });
  }
  return details;
}
