CREATE TABLE IF NOT EXISTS order_attachments (
  order_id   TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  file_name  TEXT NOT NULL CHECK (length(trim(file_name)) > 0),
  mime_type  TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_attachment_chunks (
  order_id    TEXT NOT NULL REFERENCES order_attachments(order_id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  data        TEXT NOT NULL,
  PRIMARY KEY (order_id, chunk_index)
);
