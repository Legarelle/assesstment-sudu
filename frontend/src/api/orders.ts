import type {
  CreateOrderPayload,
  ExtractedOrderDocument,
  ExtractedOrderFields,
  Order,
  OrderListResponse,
  OrderResponse,
  OrderStatus,
} from '../types/order';
import { apiRequest, apiUpload } from './client';

export async function fetchOrders(): Promise<Order[]> {
  const response = await apiRequest<OrderListResponse>('/api/orders');
  return response.data;
}

export async function fetchOrderHistory(): Promise<Order[]> {
  const response = await apiRequest<OrderListResponse>('/api/orders/history');
  return response.data;
}

export async function createOrder(payload: CreateOrderPayload): Promise<Order> {
  const response = await apiRequest<OrderResponse>('/api/orders', {
    method: 'POST',
    body: payload,
  });
  return response.data;
}

export async function updateOrderStatus(id: string, status: OrderStatus): Promise<Order> {
  const response = await apiRequest<OrderResponse>(`/api/orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status },
  });
  return response.data;
}

export async function dropOrder(id: string): Promise<Order> {
  const response = await apiRequest<OrderResponse>(`/api/orders/${encodeURIComponent(id)}/drop`, {
    method: 'POST',
  });
  return response.data;
}

export async function extractOrderDocument(
  file: File,
  signal?: AbortSignal,
): Promise<ExtractedOrderFields[]> {
  const response = await apiUpload<{ data: ExtractedOrderDocument }>('/api/orders/extract', file, {
    signal,
  });
  return response.data.orders;
}
