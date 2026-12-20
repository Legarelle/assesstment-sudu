import { NotFoundError, OrderDroppedError } from '../../errors.js';
import type { AcceptedDocumentMimeType } from './documentTypes.js';
import type { OrderAttachmentRepository } from './orderAttachment.repository.js';
import type { OrderRepository } from './order.repository.js';
import type { Order } from './order.schema.js';

export interface AttachmentUploadInput {
  bytes: Buffer;
  mimeType: AcceptedDocumentMimeType;
  fileName: string;
}

export interface OrderAttachmentDocument {
  fileName: string;
  mimeType: AcceptedDocumentMimeType;
  bytes: Buffer;
}

export interface OrderAttachmentService {
  attachDocument(orderId: string, input: AttachmentUploadInput): Promise<Order>;
  getDocument(orderId: string): Promise<OrderAttachmentDocument>;
  removeDocument(orderId: string): Promise<Order>;
}

export function createOrderAttachmentService(dependencies: {
  orders: OrderRepository;
  attachments: OrderAttachmentRepository;
  clock: () => Date;
}): OrderAttachmentService {
  const { orders, attachments, clock } = dependencies;

  async function requireOrder(orderId: string): Promise<Order> {
    const order = await orders.findById(orderId);
    if (!order) throw new NotFoundError(`Order ${orderId} was not found.`);
    return order;
  }

  return {
    async attachDocument(orderId, input) {
      const order = await requireOrder(orderId);
      if (order.droppedAt) throw new OrderDroppedError(orderId);

      const timestamp = clock().toISOString();
      await attachments.save({
        orderId,
        fileName: input.fileName,
        mimeType: input.mimeType,
        bytes: input.bytes,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      return await requireOrder(orderId);
    },

    async getDocument(orderId) {
      await requireOrder(orderId);
      const stored = await attachments.find(orderId);
      if (!stored) throw new NotFoundError(`Order ${orderId} has no attached document.`);
      return {
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        bytes: stored.bytes,
      };
    },

    async removeDocument(orderId) {
      const order = await requireOrder(orderId);
      if (order.droppedAt) throw new OrderDroppedError(orderId);
      await attachments.remove(orderId);
      return await requireOrder(orderId);
    },
  };
}
