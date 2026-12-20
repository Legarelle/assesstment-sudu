INSERT OR IGNORE INTO orders
  (id, product_name, quantity, unit, status, due_date, created_at, updated_at, created_by, started_by, completed_by)
VALUES
  ('PO-0001', 'Standard Components', 250, 'pcs', 'Pending',
   date('now', '-2 days'), datetime('now', '-12 days'), datetime('now', '-12 days'), 'system', NULL, NULL),
  ('PO-0002', 'Assembly Kits', 80, 'boxes', 'In Progress',
   date('now'), datetime('now', '-6 days'), datetime('now', '-5 days'), 'system', 'system', NULL),
  ('PO-0003', 'Packaging Supplies', 120, 'pcs', 'Pending',
   date('now', '+2 days'), datetime('now', '-4 days'), datetime('now', '-4 days'), 'system', NULL, NULL),
  ('PO-0004', 'Control Units', 50, 'pcs', 'In Progress',
   date('now', '+5 days'), datetime('now', '-5 days'), datetime('now', '-4 days'), 'system', 'system', NULL),
  ('PO-0005', 'Replacement Parts', 100, 'sets', 'Completed',
   date('now', '-4 days'), datetime('now', '-10 days'), datetime('now', '-8 days'), 'system', 'system', 'system');

UPDATE sequences
SET value = MAX(value, 5)
WHERE name = 'orders';
