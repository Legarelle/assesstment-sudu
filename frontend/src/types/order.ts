// Mirrors backend/src/modules/orders/order.schema.ts. Types only — no business rules are duplicated here.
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

export const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;
export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];

export interface OrderAttachment {
  fileName: string;
  mimeType: DocumentMimeType;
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

export interface CreateOrderPayload {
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

export interface OrderListResponse {
  data: Order[];
  meta: { total: number };
}

export interface OrderResponse {
  data: Order;
}

export interface ErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
}

export interface LoginResponse {
  data: {
    token: string;
    tokenType: 'Bearer';
    expiresIn: number;
  };
}
