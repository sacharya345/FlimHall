import pool from '../db.js';
import { refundStripePaymentIntent } from './stripeService.js';
import { httpError } from '../utils/httpError.js';

export async function cancelBooking({
  bookingId,
  bookingRef,
  email,
  db = pool,
  refundPayment = refundStripePaymentIntent
}) {
  const client = await db.connect();
  let transactionStarted = false;
  let clientReleased = false;
  let booking;

  try {
    await client.query('BEGIN');
    transactionStarted = true;
    const isStaffCancellation = bookingId !== undefined;
    const { rows } = await client.query(
      `SELECT b.id, b.booking_ref, b.customer_name, b.customer_email, b.total_price,
              b.status, b.payment_status, b.transaction_id, b.refund_status, b.refund_id,
              b.created_at, b.screening_id, m.title AS movie_title, s.starts_at,
              s.status AS screening_status, s.starts_at > now() + interval '2 hours' AS cancellation_open,
              a.name AS auditorium
       FROM bookings b
       JOIN screenings s ON s.id = b.screening_id
       JOIN movies m ON m.id = s.movie_id
       JOIN auditoriums a ON a.id = s.auditorium_id
       WHERE ${isStaffCancellation
         ? 'b.id = $1'
         : 'b.booking_ref = $1 AND lower(b.customer_email) = $2'}
       FOR UPDATE OF b`,
      isStaffCancellation ? [bookingId] : [bookingRef, email]
    );
    booking = rows[0];
    if (!booking) throw httpError(404, 'No booking matched that reference and email.');
    const { rows: seatRows } = await client.query(
      'SELECT seat_label FROM booking_seats WHERE booking_id = $1 ORDER BY seat_label',
      [booking.id]
    );
    booking.seats = seatRows.map((row) => row.seat_label);
    if (booking.status !== 'confirmed') throw httpError(409, 'This booking has already been cancelled.');
    if (booking.screening_status !== 'scheduled' || !booking.cancellation_open) {
      throw httpError(409, 'Bookings can only be cancelled at least two hours before showtime.');
    }

    if (booking.payment_status === 'paid' && booking.refund_status === 'refunded') {
      const { rows: cancelledRows } = await client.query(
        `UPDATE bookings
         SET status = 'cancelled', payment_status = 'refunded'
         WHERE id = $1 AND status = 'confirmed'
         RETURNING id, booking_ref, status, payment_status, refund_status, refund_id`,
        [booking.id]
      );
      await client.query('COMMIT');
      transactionStarted = false;
      return {
        booking: { ...booking, ...cancelledRows[0] },
        message: `Booking ${booking.booking_ref} cancelled; the Stripe refund is already complete.`,
        statusCode: 200
      };
    }

    if (booking.payment_status === 'paid') {
      if (!booking.transaction_id) {
        throw httpError(409, 'This paid booking has no Stripe transaction available to refund.');
      }
      await client.query(
        `UPDATE bookings SET refund_status = 'pending'
         WHERE id = $1 AND status = 'confirmed'`,
        [booking.id]
      );
      await client.query('COMMIT');
      transactionStarted = false;
      client.release();
      clientReleased = true;

      let refund;
      try {
        refund = await refundPayment(booking.transaction_id, booking.booking_ref);
      } catch (error) {
        await db.query(
          `UPDATE bookings SET refund_status = 'failed'
           WHERE id = $1 AND status = 'confirmed' AND refund_status = 'pending'`,
          [booking.id]
        );
        if (error.status) throw error;
        console.error(`Stripe refund failed for booking ${booking.booking_ref}:`, error);
        throw httpError(502, 'Stripe could not issue the refund. The booking remains active; please try again or contact staff.');
      }

      if (refund.status === 'succeeded') {
        const { rows: cancelledRows } = await db.query(
          `UPDATE bookings
           SET status = 'cancelled', payment_status = 'refunded',
               refund_status = 'refunded', refund_id = $1
           WHERE id = $2 AND status = 'confirmed'
           RETURNING id, booking_ref, status, payment_status, refund_status, refund_id`,
          [refund.id, booking.id]
        );
        const cancelled = cancelledRows[0] || await getCurrentBooking(db, booking.id);
        if (cancelled?.status !== 'cancelled') {
          throw httpError(409, 'The refund succeeded, but the booking status could not be updated. Contact staff.');
        }
        return {
          booking: { ...booking, ...cancelled },
          message: `Booking ${booking.booking_ref} cancelled and its Stripe refund was issued.`,
          statusCode: 200
        };
      }

      if (refund.status === 'pending') {
        const { rows: pendingRows } = await db.query(
          `UPDATE bookings SET refund_status = 'pending', refund_id = $1
           WHERE id = $2 AND status = 'confirmed'
           RETURNING id, booking_ref, status, payment_status, refund_status, refund_id`,
          [refund.id, booking.id]
        );
        const pending = pendingRows[0] || await getCurrentBooking(db, booking.id);
        return {
          booking: { ...booking, ...pending },
          message: 'Your refund is processing. The booking will be cancelled and seats released when Stripe confirms it.',
          statusCode: 202
        };
      }

      await db.query(
        `UPDATE bookings SET refund_status = 'failed'
         WHERE id = $1 AND status = 'confirmed'`,
        [booking.id]
      );
      throw httpError(502, 'Stripe did not complete the refund. The booking remains active; please try again or contact staff.');
    }

    if (booking.payment_status === 'paid_at_counter') {
      const { rows: cancelledRows } = await client.query(
        `UPDATE bookings
         SET status = 'cancelled', refund_status = 'manual_required'
         WHERE id = $1 AND status = 'confirmed'
         RETURNING id, booking_ref, status, payment_status, refund_status`,
        [booking.id]
      );
      await client.query('COMMIT');
      transactionStarted = false;
      return {
        booking: { ...booking, ...cancelledRows[0] },
        message: `Booking ${booking.booking_ref} cancelled and seats released. Staff must issue the counter-payment refund.`,
        statusCode: 200
      };
    }

    if (!['PAY_AT_COUNTER', 'pending_payment'].includes(booking.payment_status)) {
      throw httpError(409, 'This booking has an unsupported payment status and cannot be cancelled online.');
    }
    const { rows: cancelledRows } = await client.query(
      `UPDATE bookings
       SET status = 'cancelled', payment_status = 'cancelled'
       WHERE id = $1 AND status = 'confirmed'
       RETURNING id, booking_ref, status, payment_status, refund_status`,
      [booking.id]
    );
    await client.query('COMMIT');
    transactionStarted = false;
    return {
      booking: { ...booking, ...cancelledRows[0] },
      message: `Booking ${booking.booking_ref} cancelled and seats released.`,
      statusCode: 200
    };
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Booking cancellation rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    if (!clientReleased) client.release();
  }
}

async function getCurrentBooking(db, bookingId) {
  const { rows } = await db.query(
    `SELECT id, booking_ref, status, payment_status, refund_status, refund_id
     FROM bookings WHERE id = $1`,
    [bookingId]
  );
  return rows[0];
}
