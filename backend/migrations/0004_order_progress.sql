CREATE TABLE IF NOT EXISTS order_progress (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id           TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  quantity_completed INTEGER NOT NULL CHECK (quantity_completed > 0),
  created_at         TEXT NOT NULL,
  created_by         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_progress_order_id_id
  ON order_progress (order_id, id);
