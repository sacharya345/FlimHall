ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS customer_id BIGINT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS counter_paid_at TIMESTAMPTZ;

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS refund_status TEXT NOT NULL DEFAULT 'not_required'
  CHECK (refund_status IN ('not_required', 'pending', 'refunded', 'failed', 'manual_required'));

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS refund_id TEXT;

CREATE INDEX IF NOT EXISTS bookings_customer_id_idx ON bookings (customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_refund_id_idx
  ON bookings (refund_id) WHERE refund_id IS NOT NULL;
