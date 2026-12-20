import { afterEach, describe, expect, it } from 'vitest';
import { createOrderRepository } from '../src/modules/orders/order.repository.js';
import { seedDemoData } from '../src/db/seed.js';
import { FIXED_NOW, createTestContext, type TestContext } from './helpers.js';

describe('seedDemoData', () => {
  let ctx: TestContext | undefined;

  afterEach(() => {
    ctx?.close();
    ctx = undefined;
  });

  it('records full progress before completing the completed demo order', async () => {
    ctx = createTestContext({ now: FIXED_NOW });

    await seedDemoData(ctx.db, { now: new Date(FIXED_NOW) });

    const orders = await createOrderRepository(ctx.db).listAll();
    const completed = orders.find((order) => order.status === 'Completed');

    expect(completed).toMatchObject({
      quantity: 100,
      completedQuantity: 100,
      remainingQuantity: 0,
    });
    expect(completed?.progressUpdates).toHaveLength(1);
  });
});
