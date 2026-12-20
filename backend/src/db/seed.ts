import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { loadConfig, loadDotEnv } from '../config.js';
import { addCalendarDays, toUtcCalendarDate } from '../lib/calendarDate.js';
import { createLogger } from '../logger.js';
import { createOrderRepository } from '../modules/orders/order.repository.js';
import type { OrderUnit } from '../modules/orders/order.schema.js';
import { createOrderService } from '../modules/orders/order.service.js';
import { openDatabase } from './connection.js';
import { runMigrations } from './migrate.js';

interface DemoOrder {
  productName: string;
  quantity: number;
  unit: OrderUnit;
  dueOffsetDays: number;
  createdDaysAgo: number;
  progress: 'Pending' | 'In Progress' | 'Completed';
}

/** Demo-only data. Due dates are relative to the seed time. */
export const DEMO_ORDERS: readonly DemoOrder[] = [
  {
    productName: 'Standard Components',
    quantity: 250,
    unit: 'pcs',
    dueOffsetDays: -2,
    createdDaysAgo: 12,
    progress: 'Pending',
  },
  {
    productName: 'Assembly Kits',
    quantity: 80,
    unit: 'boxes',
    dueOffsetDays: 0,
    createdDaysAgo: 6,
    progress: 'In Progress',
  },
  {
    productName: 'Packaging Supplies',
    quantity: 120,
    unit: 'pcs',
    dueOffsetDays: 2,
    createdDaysAgo: 4,
    progress: 'Pending',
  },
  {
    productName: 'Control Units',
    quantity: 50,
    unit: 'pcs',
    dueOffsetDays: 5,
    createdDaysAgo: 5,
    progress: 'In Progress',
  },
  {
    productName: 'Replacement Parts',
    quantity: 100,
    unit: 'sets',
    dueOffsetDays: -4,
    createdDaysAgo: 10,
    progress: 'Completed',
  },
];

const MILLISECONDS_PER_DAY = 86_400_000;

export interface SeedResult {
  inserted: number;
  skipped: boolean;
}

export async function seedDemoData(
  db: Database.Database,
  options: { now?: Date; reset?: boolean } = {},
): Promise<SeedResult> {
  const repository = createOrderRepository(db);
  if (options.reset) await repository.resetAll();
  if ((await repository.count()) > 0) return { inserted: 0, skipped: true };

  const baseNow = options.now ?? new Date();
  const today = toUtcCalendarDate(baseNow);

  for (const demo of DEMO_ORDERS) {
    const createdTime = new Date(baseNow.getTime() - demo.createdDaysAgo * MILLISECONDS_PER_DAY);
    let clockTime = createdTime;
    const service = createOrderService({ repository, clock: () => clockTime });
    const order = await service.createOrder(
      {
        productName: demo.productName,
        quantity: demo.quantity,
        unit: demo.unit,
        dueDate: addCalendarDays(today, demo.dueOffsetDays),
      },
      'system',
    );

    if (demo.progress === 'In Progress' || demo.progress === 'Completed') {
      clockTime = new Date(createdTime.getTime() + MILLISECONDS_PER_DAY);
      await service.updateOrderStatus(order.id, { status: 'In Progress' }, 'system');
    }
    if (demo.progress === 'Completed') {
      await service.addOrderProgress(order.id, { quantityCompleted: demo.quantity }, 'system');
      clockTime = new Date(createdTime.getTime() + 2 * MILLISECONDS_PER_DAY);
      await service.updateOrderStatus(order.id, { status: 'Completed' }, 'system');
    }
  }

  return { inserted: DEMO_ORDERS.length, skipped: false };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  loadDotEnv();
  const config = loadConfig();
  const logger = createLogger();
  if (config.nodeEnv === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
    logger.error('seed.refused', {
      reason:
        'Seed data is demo-only. Set ALLOW_PRODUCTION_SEED=true to explicitly allow it in production.',
    });
    process.exit(1);
  }
  const reset = process.argv.includes('--reset');
  const db = openDatabase(config.databasePath);
  try {
    runMigrations(db);
    const result = await seedDemoData(db, { reset });
    if (result.skipped) {
      logger.info('seed.skipped', {
        reason: 'Database already contains orders. Re-run with --reset to replace them.',
        databasePath: config.databasePath,
      });
    } else {
      logger.info('seed.completed', {
        inserted: result.inserted,
        databasePath: config.databasePath,
      });
    }
  } finally {
    db.close();
  }
}
