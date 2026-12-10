import pool from '../db.js';

export async function expireUnpaidCounterReservations(db = pool) {
  const { rows } = await db.query(
    `UPDATE bookings b
     SET status = 'cancelled',
         payment_status = 'expired'
     FROM screenings s
     WHERE s.id = b.screening_id
       AND b.status = 'confirmed'
       AND b.payment_status = 'PAY_AT_COUNTER'
       AND s.status = 'scheduled'
       AND s.starts_at <= now() + interval '2 hours'
     RETURNING b.booking_ref, b.customer_email`
  );
  return rows;
}
