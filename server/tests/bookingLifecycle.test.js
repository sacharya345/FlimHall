import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelBooking } from '../src/services/bookingCancellation.js';
import { expireUnpaidCounterReservations } from '../src/services/counterReservations.js';

function createBookingDb(paymentStatus) {
  const booking = {
    id: 17,
    booking_ref: 'FH-TEST12345',
    customer_name: 'Test Customer',
    customer_email: 'customer@example.com',
    total_price: '28.00',
    status: 'confirmed',
    payment_status: paymentStatus,
    transaction_id: paymentStatus === 'paid' ? 'pi_test123' : null,
    refund_status: 'not_required',
    refund_id: null,
    created_at: new Date(),
    screening_id: 8,
    movie_title: 'Test Movie',
    starts_at: new Date(Date.now() + 4 * 60 * 60 * 1000),
    screening_status: 'scheduled',
    cancellation_open: true,
    auditorium: 'Auditorium 1'
  };
  let releaseCount = 0;
  const normalize = (sql) => sql.replace(/\s+/g, ' ').trim();
  const client = {
    async query(sql) {
      const statement = normalize(sql);
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) return { rows: [] };
      if (statement.startsWith('SELECT b.id')) return { rows: [{ ...booking }] };
      if (statement.startsWith('SELECT seat_label')) return { rows: [{ seat_label: 'B1' }] };
      if (statement.includes("SET refund_status = 'pending'")) {
        booking.refund_status = 'pending';
        return { rows: [] };
      }
      if (statement.includes("SET status = 'cancelled', refund_status = 'manual_required'")) {
        booking.status = 'cancelled';
        booking.refund_status = 'manual_required';
        return { rows: [{ ...booking }] };
      }
      if (statement.includes("SET status = 'cancelled', payment_status = 'cancelled'")) {
        booking.status = 'cancelled';
        booking.payment_status = 'cancelled';
        return { rows: [{ ...booking }] };
      }
      throw new Error(`Unexpected client query: ${statement}`);
    },
    release() {
      releaseCount += 1;
    }
  };
  const db = {
    async connect() {
      return client;
    },
    async query(sql) {
      const statement = normalize(sql);
      if (statement.includes("SET status = 'cancelled', payment_status = 'refunded'")) {
        booking.status = 'cancelled';
        booking.payment_status = 'refunded';
        booking.refund_status = 'refunded';
        booking.refund_id = 're_test123';
        return { rows: [{ ...booking }] };
      }
      if (statement.includes("SET refund_status = 'failed'")) {
        booking.refund_status = 'failed';
        return { rows: [] };
      }
      throw new Error(`Unexpected pool query: ${statement}`);
    },
    booking,
    get releaseCount() {
      return releaseCount;
    }
  };
  return db;
}

test('cancelling an unpaid counter reservation releases its seats', async () => {
  const db = createBookingDb('PAY_AT_COUNTER');
  const result = await cancelBooking({
    bookingRef: db.booking.booking_ref,
    email: db.booking.customer_email,
    db
  });

  assert.equal(result.booking.status, 'cancelled');
  assert.equal(result.booking.payment_status, 'cancelled');
  assert.match(result.message, /seats released/i);
});

test('cancelling a counter-paid booking flags a manual refund for staff', async () => {
  const db = createBookingDb('paid_at_counter');
  const result = await cancelBooking({
    bookingRef: db.booking.booking_ref,
    email: db.booking.customer_email,
    db
  });

  assert.equal(result.booking.status, 'cancelled');
  assert.equal(result.booking.refund_status, 'manual_required');
  assert.match(result.message, /staff must issue the counter-payment refund/i);
});

test('cancelling a Stripe-paid booking issues an idempotent refund before releasing seats', async () => {
  const db = createBookingDb('paid');
  const refundCalls = [];
  const result = await cancelBooking({
    bookingRef: db.booking.booking_ref,
    email: db.booking.customer_email,
    db,
    refundPayment: async (...args) => {
      refundCalls.push(args);
      return { id: 're_test123', status: 'succeeded' };
    }
  });

  assert.equal(refundCalls.length, 1);
  assert.deepEqual(refundCalls[0], ['pi_test123', 'FH-TEST12345']);
  assert.equal(result.booking.status, 'cancelled');
  assert.equal(result.booking.payment_status, 'refunded');
  assert.equal(result.booking.refund_status, 'refunded');
  assert.equal(db.releaseCount, 1);
});

test('a failed Stripe refund keeps the booking active', async () => {
  const db = createBookingDb('paid');

  await assert.rejects(
    cancelBooking({
      bookingRef: db.booking.booking_ref,
      email: db.booking.customer_email,
      db,
      refundPayment: async () => {
        throw new Error('Stripe unavailable');
      }
    }),
    /Stripe could not issue the refund/
  );
  assert.equal(db.booking.status, 'confirmed');
  assert.equal(db.booking.refund_status, 'failed');
});

test('counter expiry releases only the unpaid reservations at the two-hour deadline', async () => {
  let statement = '';
  const expired = [{ booking_ref: 'FH-EXPIRED', customer_email: 'customer@example.com' }];
  const result = await expireUnpaidCounterReservations({
    async query(sql) {
      statement = sql.replace(/\s+/g, ' ');
      return { rows: expired };
    }
  });

  assert.deepEqual(result, expired);
  assert.match(statement, /payment_status = 'PAY_AT_COUNTER'/);
  assert.match(statement, /starts_at <= now\(\) \+ interval '2 hours'/);
});
