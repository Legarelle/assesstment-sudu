import type { RequestHandler, Response } from 'express';
import type { OrderService } from './order.service.js';

export interface OrderController {
  list: RequestHandler;
  listHistory: RequestHandler;
  create: RequestHandler;
  updateStatus: RequestHandler;
  addProgress: RequestHandler;
  drop: RequestHandler;
}

function actorFrom(res: Response): string {
  const value: unknown = res.locals.authUser;
  return typeof value === 'string' && value.trim().length > 0 ? value : 'local';
}

function orderIdFrom(req: { params: Record<string, string | string[] | undefined> }): string {
  const rawId = req.params.id;
  return Array.isArray(rawId) ? (rawId[0] ?? '') : (rawId ?? '');
}

export function createOrderController(service: OrderService): OrderController {
  return {
    list: async (_req, res) => {
      const orders = await service.listOrders();
      res.status(200).json({ data: orders, meta: { total: orders.length } });
    },

    listHistory: async (_req, res) => {
      const orders = await service.listHistory();
      res.status(200).json({ data: orders, meta: { total: orders.length } });
    },

    create: async (req, res) => {
      const order = await service.createOrder(req.body as unknown, actorFrom(res));
      res.status(201).location(`/api/orders/${order.id}`).json({ data: order });
    },

    updateStatus: async (req, res) => {
      const order = await service.updateOrderStatus(
        orderIdFrom(req),
        req.body as unknown,
        actorFrom(res),
      );
      res.status(200).json({ data: order });
    },

    addProgress: async (req, res) => {
      const order = await service.addOrderProgress(
        orderIdFrom(req),
        req.body as unknown,
        actorFrom(res),
      );
      res.status(200).json({ data: order });
    },

    drop: async (req, res) => {
      const order = await service.dropOrder(orderIdFrom(req), actorFrom(res));
      res.status(200).json({ data: order });
    },
  };
}
