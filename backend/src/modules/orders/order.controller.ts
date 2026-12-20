import type { RequestHandler, Response } from 'express';
import type { OrderService } from './order.service.js';

export interface OrderController {
  list: RequestHandler;
  listHistory: RequestHandler;
  create: RequestHandler;
  updateStatus: RequestHandler;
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
    list: (_req, res) => {
      const orders = service.listOrders();
      res.status(200).json({ data: orders, meta: { total: orders.length } });
    },

    listHistory: (_req, res) => {
      const orders = service.listHistory();
      res.status(200).json({ data: orders, meta: { total: orders.length } });
    },

    create: (req, res) => {
      const order = service.createOrder(req.body as unknown, actorFrom(res));
      res.status(201).location(`/api/orders/${order.id}`).json({ data: order });
    },

    updateStatus: (req, res) => {
      const order = service.updateOrderStatus(
        orderIdFrom(req),
        req.body as unknown,
        actorFrom(res),
      );
      res.status(200).json({ data: order });
    },

    drop: (req, res) => {
      const order = service.dropOrder(orderIdFrom(req), actorFrom(res));
      res.status(200).json({ data: order });
    },
  };
}
