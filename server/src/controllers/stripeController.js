import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Stripe from 'stripe';
import pool from '../db.js';
import {
  sendBookingConfirmation,
  sendBookingNotification
} from '../services/emailService.js';
import { httpError } from '../utils/httpError.js';
import {
  STRIPE_LOG_FILE_PATH,
  appendStripeLog,
  readRecentStripeLogs
} from '../utils/stripeLogger.js';
import { getConfiguredTestSecretKey, getStripeClient } from '../services/stripeService.js';
import { expireUnpaidCounterReservations } from '../services/counterReservations.js';
import {
  createBookingReference,
  ensureBookingSchema,
  resolveOrCreateScreening
} from './bookingController.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENV_FILE_PATH = resolve(__dirname, '../../.env');

function maskKey(key) {
  if (!key) return null;
  return `${key.slice(0, 8)}••••••••${key.slice(-4)}`;
}

export async function getStripeStatus(_req, res) {
  let key = null;
  try {
    key = getConfiguredTestSecretKey();
  } catch {
    key = null;
  }
  return res.json({
    stripeConfigured: Boolean(key),
    mode: key ? 'stripe_test_api' : 'local_sandbox',
    maskedKey: maskKey(key),
    logFilePath: STRIPE_LOG_FILE_PATH
  });
}

export async function configureStripeTestKey(req, res) {
  if (process.env.NODE_ENV === 'production') {
    throw httpError(403, 'Runtime key configuration is disabled in production.');
  }

  const rawKey = String(req.body?.secretKey || '').trim();
  if (rawKey.startsWith('sk_live_') || rawKey.startsWith('rk_live_')) {
    throw httpError(
      400,
      'Do NOT use a live key! Turn ON "Test mode" in dashboard.stripe.com and copy the key starting with sk_test_.'
    );
  }
  if (!rawKey.startsWith('sk_test_') && !rawKey.startsWith('rk_test_')) {
    throw httpError(
      400,
      'Please enter a valid Stripe Test Secret Key starting with sk_test_ (from Stripe Dashboard → Developers → API keys).'
    );
  }

  // Verify the test key directly against Stripe's official API (logs GET /v1/balance in Stripe Developers -> Logs)
  let testClient;
  try {
    testClient = new Stripe(rawKey);
    await testClient.balance.retrieve();
  } catch (err) {
    appendStripeLog('STRIPE_KEY_VALIDATION_FAILED', {
      maskedKey: maskKey(rawKey),
      error: err.message
    });
    throw httpError(400, `Stripe rejected this test key: ${err.message}`);
  }

  process.env.STRIPE_SECRET_KEY = rawKey;

  try {
    const currentEnv = existsSync(ENV_FILE_PATH) ? readFileSync(ENV_FILE_PATH, 'utf8') : '';
    const lines = currentEnv
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('STRIPE_SECRET_KEY='));
    lines.push(`STRIPE_SECRET_KEY=${rawKey}`);
    writeFileSync(ENV_FILE_PATH, `${lines.filter(Boolean).join('\n')}\n`, 'utf8');
  } catch (err) {
    console.error('Could not persist STRIPE_SECRET_KEY to .env:', err);
  }

  appendStripeLog('STRIPE_TEST_API_CONNECTED', {
    maskedKey: maskKey(rawKey),
    note: 'Verified with Stripe API (GET /v1/balance -> 200 OK). Real Stripe Hosted Checkout is active.'
  });

  return res.json({
    stripeConfigured: true,
    mode: 'stripe_test_api',
    maskedKey: maskKey(rawKey),
    logFilePath: STRIPE_LOG_FILE_PATH,
    message: 'Connected to your Stripe Test Dashboard! Payments and API logs will now appear in dashboard.stripe.com.'
  });
}

export async function createCheckoutSession(req, res) {
  await ensureBookingSchema();
  const stripe = getStripeClient();
  if (!stripe) {
    throw httpError(
      503,
      'STRIPE_SECRET_KEY (sk_test_...) is not configured in server/.env yet. Add your sk_test_... key to launch real Stripe Hosted Checkout.'
    );
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const customerName = String(body.name || '').trim();
  const customerEmail = String(body.email || '').trim().toLowerCase();
  const screeningId = Number(body.screeningId);
  const seats = [
    ...new Set(
      (Array.isArray(body.seats) ? body.seats : []).map((seat) => String(seat).trim().toUpperCase())
    )
  ];
  const displaySeatsLabel = String(body.displaySeats || seats.join(', '));
  const customTotalPrice = Number(body.totalPrice);

  if (
    !customerName ||
    customerName.length > 120 ||
    customerEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)
  ) {
    throw httpError(400, 'A name and valid email address are required.');
  }
  if (seats.length === 0 || seats.length > 6 || seats.some((seat) => !/^[A-Z]\d{1,2}$/.test(seat))) {
    throw httpError(
      400,
      'Maximum 6 tickets are allowed per payment. To buy more than 6 tickets, please complete a second booking and payment.'
    );
  }
  if (seats.includes('A1')) {
    throw httpError(400, 'Seat 1 (A1) is reserved exclusively for theater staff and cannot be booked.');
  }

  const client = await pool.connect();
  let booking;
  let screening;
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    screening = await resolveOrCreateScreening(client, {
      screeningId,
      movieInput: body.movie,
      screeningInput: body.screening
    });
    await expireUnpaidCounterReservations(client);

    if (!screening || screening.status !== 'scheduled' || new Date(screening.starts_at) <= new Date()) {
      throw httpError(409, 'This screening is no longer available.');
    }

    const maxRowIndex = Math.max(Number(screening.seat_rows) || 10, 21);
    const maxColIndex = Math.max(Number(screening.seat_columns) || 10, 12);
    const validSeats = new Set(['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10']);
    for (let row = 0; row < maxRowIndex; row += 1) {
      for (let col = 1; col <= maxColIndex; col += 1) {
        validSeats.add(`${String.fromCharCode(65 + row)}${col}`);
      }
    }
    if (seats.some((seat) => !validSeats.has(seat))) {
      throw httpError(400, 'One or more selected seats do not exist.');
    }

    const { rows: occupiedRows } = await client.query(
      `SELECT bs.seat_label FROM booking_seats bs
       JOIN bookings b ON b.id = bs.booking_id
       WHERE bs.screening_id = $1 AND b.status = 'confirmed' AND bs.seat_label = ANY($2)`,
      [screening.id, seats]
    );
    if (occupiedRows.length) {
      throw httpError(
        409,
        `These seats are no longer available: ${occupiedRows.map((row) => row.seat_label).join(', ')}.`
      );
    }

    const totalPriceEur =
      Number.isFinite(customTotalPrice) && customTotalPrice > 0
        ? customTotalPrice.toFixed(2)
        : (Number(screening.base_price) * seats.length).toFixed(2);
    const unitSeatPrice = (Number(totalPriceEur) / seats.length).toFixed(2);
    const bookingRef = createBookingReference();

    const { rows: bookingRows } = await client.query(
      `INSERT INTO bookings (booking_ref, customer_name, customer_email, screening_id, total_price, status, payment_status)
       VALUES ($1, $2, $3, $4, $5, 'confirmed', 'pending_payment')
       RETURNING id, booking_ref, customer_name, customer_email, screening_id, total_price, status, payment_status, created_at`,
      [bookingRef, customerName, customerEmail, screening.id, totalPriceEur]
    );
    booking = bookingRows[0];

    for (const seat of seats) {
      await client.query(
        'INSERT INTO booking_seats (booking_id, screening_id, seat_label, price) VALUES ($1, $2, $3, $4)',
        [booking.id, screening.id, seat, unitSeatPrice]
      );
    }

    const rawOrigin = String(
      body.clientOrigin || req.headers.origin || process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173'
    ).replace(/\/+$/, '');
    const unitAmountCents = Math.max(50, Math.round(Number(totalPriceEur) * 100));

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: customerEmail,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'eur',
            unit_amount: unitAmountCents,
            product_data: {
              name: `FlimHall Cinema — ${screening.movie_title}`,
              description: `${screening.auditorium} · ${displaySeatsLabel}`
            }
          }
        }
      ],
      metadata: {
        booking_id: String(booking.id),
        booking_ref: booking.booking_ref,
        movie_title: screening.movie_title,
        auditorium: screening.auditorium,
        seats: seats.join(',')
      },
      payment_intent_data: {
        metadata: {
          booking_ref: booking.booking_ref,
          movie_title: screening.movie_title,
          seats: seats.join(',')
        }
      },
      success_url: `${rawOrigin}/?stripe_success=1&session_id={CHECKOUT_SESSION_ID}&booking_ref=${encodeURIComponent(booking.booking_ref)}`,
      cancel_url: `${rawOrigin}/?stripe_cancelled=1&booking_ref=${encodeURIComponent(booking.booking_ref)}`
    });

    await client.query(
      `UPDATE bookings
       SET stripe_session_id = $1, transaction_id = $1
       WHERE id = $2`,
      [session.id, booking.id]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    appendStripeLog('STRIPE_CHECKOUT_SESSION_CREATED', {
      httpCall: 'POST https://api.stripe.com/v1/checkout/sessions -> 200 OK',
      bookingRef: booking.booking_ref,
      stripeSessionId: session.id,
      customerEmail,
      movieTitle: screening.movie_title,
      auditorium: screening.auditorium,
      seats,
      amountEur: Number(totalPriceEur),
      unitAmountCents,
      paymentStatus: 'pending_payment'
    });

    return res.status(201).json({
      url: session.url,
      sessionId: session.id,
      bookingRef: booking.booking_ref,
      paymentStatus: 'pending_payment'
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Stripe checkout rollback failed:', rollbackError);
      }
    }
    appendStripeLog('STRIPE_CHECKOUT_SESSION_ERROR', {
      customerEmail,
      error: error.message
    });
    throw error;
  } finally {
    client.release();
  }
}

export async function verifyCheckoutSession(req, res) {
  await ensureBookingSchema();
  const stripe = getStripeClient();
  if (!stripe) {
    throw httpError(503, 'Stripe Test API key is not configured on the server.');
  }

  const sessionId = String(req.body?.sessionId || '').trim();
  const bookingRefInput = String(req.body?.bookingRef || '').trim().toUpperCase();
  if (!sessionId.startsWith('cs_')) {
    throw httpError(400, 'Invalid Stripe Checkout Session ID.');
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['payment_intent']
  });

  const resolvedBookingRef =
    String(session.metadata?.booking_ref || bookingRefInput || '').trim().toUpperCase();
  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || session.id;

  if (session.payment_status !== 'paid') {
    appendStripeLog('STRIPE_SESSION_VERIFY_UNPAID', {
      httpCall: `GET https://api.stripe.com/v1/checkout/sessions/${sessionId}`,
      bookingRef: resolvedBookingRef,
      stripeSessionId: session.id,
      stripePaymentStatus: session.payment_status
    });
    throw httpError(
      402,
      `Stripe session ${session.id} is not paid yet (current status: ${session.payment_status}).`
    );
  }

  const { rows } = await pool.query(
    `UPDATE bookings
     SET payment_status = 'paid',
         transaction_id = $1,
         stripe_session_id = $2
     WHERE booking_ref = $3 OR stripe_session_id = $2
     RETURNING id, booking_ref, customer_name, customer_email, screening_id, total_price, status, payment_status, transaction_id, stripe_session_id, created_at`,
    [paymentIntentId, session.id, resolvedBookingRef]
  );

  const updatedBooking = rows[0];
  if (!updatedBooking) {
    throw httpError(404, `Booking ${resolvedBookingRef} could not be found in database.`);
  }

  const { rows: detailsRows } = await pool.query(
    `SELECT m.title AS movie_title, s.starts_at, a.name AS auditorium,
            COALESCE(array_agg(bs.seat_label ORDER BY bs.seat_label), ARRAY[]::TEXT[]) AS seats
     FROM screenings s
     JOIN movies m ON m.id = s.movie_id
     JOIN auditoriums a ON a.id = s.auditorium_id
     LEFT JOIN booking_seats bs ON bs.booking_id = $1
     WHERE s.id = $2
     GROUP BY m.title, s.starts_at, a.name`,
    [updatedBooking.id, updatedBooking.screening_id]
  );

  const extra = detailsRows[0] || {
    movie_title: session.metadata?.movie_title || 'Movie Ticket',
    starts_at: new Date().toISOString(),
    auditorium: session.metadata?.auditorium || 'FlimHall Auditorium',
    seats: (session.metadata?.seats || '').split(',').filter(Boolean)
  };

  const responseBooking = {
    ...updatedBooking,
    movie_title: extra.movie_title,
    starts_at: extra.starts_at,
    auditorium: extra.auditorium,
    seats: extra.seats,
    total_price: Number(updatedBooking.total_price)
  };

  appendStripeLog('STRIPE_PAYMENT_SUCCEEDED', {
    httpCall: `GET https://api.stripe.com/v1/checkout/sessions/${sessionId} -> 200 OK (paid)`,
    bookingRef: responseBooking.booking_ref,
    stripeSessionId: session.id,
    paymentIntentId,
    customerEmail: responseBooking.customer_email,
    movieTitle: responseBooking.movie_title,
    seats: responseBooking.seats,
    amountEur: responseBooking.total_price,
    paymentStatus: 'paid'
  });

  let emailStatus = 'sent';
  try {
    await sendBookingConfirmation(responseBooking);
  } catch (error) {
    console.error(`Booking email failed for ${responseBooking.booking_ref}:`, error);
    emailStatus = process.env.BREVO_API_KEY || process.env.SMTP_HOST ? 'failed' : 'not_configured';
  }

  try {
    await sendBookingNotification(responseBooking);
  } catch (error) {
    console.error(`Admin notification failed for ${responseBooking.booking_ref}:`, error);
  }

  return res.json({
    booking: responseBooking,
    stripeSessionId: session.id,
    transactionId: paymentIntentId,
    paymentStatus: 'paid',
    emailStatus
  });
}

export async function cancelCheckoutSession(req, res) {
  await ensureBookingSchema();
  const bookingRef = String(req.body?.bookingRef || '').trim().toUpperCase();
  if (!bookingRef) {
    return res.json({ cancelled: false });
  }

  const { rows } = await pool.query(
    `UPDATE bookings
     SET status = 'cancelled',
         payment_status = 'cancelled'
     WHERE booking_ref = $1 AND payment_status = 'pending_payment'
     RETURNING booking_ref, stripe_session_id, customer_email, total_price`,
    [bookingRef]
  );

  if (rows[0]) {
    appendStripeLog('STRIPE_CHECKOUT_CANCELLED', {
      bookingRef: rows[0].booking_ref,
      stripeSessionId: rows[0].stripe_session_id,
      customerEmail: rows[0].customer_email,
      amountEur: Number(rows[0].total_price),
      paymentStatus: 'cancelled',
      note: 'Customer clicked Back/Cancel on Stripe Hosted Checkout; held seats released.'
    });
  }

  return res.json({
    cancelled: Boolean(rows[0]),
    bookingRef
  });
}

export async function logSandboxStripeEvent(req, res) {
  const eventName = String(req.body?.event || 'STRIPE_SANDBOX_EVENT').trim();
  const details = req.body?.details && typeof req.body.details === 'object' ? req.body.details : {};
  const saved = appendStripeLog(eventName, details);
  return res.status(201).json({ logged: Boolean(saved), logFilePath: STRIPE_LOG_FILE_PATH });
}

export async function getStripeLogs(_req, res) {
  return res.json({
    logFilePath: STRIPE_LOG_FILE_PATH,
    logs: readRecentStripeLogs(60)
  });
}

export async function handleStripeWebhook(req, res) {
  await ensureBookingSchema();
  const stripe = getStripeClient();
  const webhookSecret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const signature = req.headers['stripe-signature'];

  let event;
  let signatureVerified = false;
  try {
    if (stripe && webhookSecret && signature) {
      event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
      signatureVerified = true;
    } else {
      const rawText = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);
      event = JSON.parse(rawText);
    }
  } catch (err) {
    appendStripeLog('STRIPE_WEBHOOK_SIGNATURE_ERROR', { error: err.message });
    return res.status(400).json({ error: `Webhook signature verification failed: ${err.message}` });
  }

  const session = event?.data?.object || {};
  const bookingRef = String(session.metadata?.booking_ref || '').trim().toUpperCase();

  if (event.type === 'checkout.session.completed') {
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id || session.id;

    await pool.query(
      `UPDATE bookings
       SET payment_status = 'paid',
           transaction_id = $1,
           stripe_session_id = $2
       WHERE booking_ref = $3 OR stripe_session_id = $2`,
      [paymentIntentId, session.id, bookingRef]
    );

    appendStripeLog('STRIPE_WEBHOOK_CHECKOUT_COMPLETED', {
      webhookEventId: event.id,
      bookingRef,
      stripeSessionId: session.id,
      paymentIntentId,
      paymentStatus: 'paid'
    });
  } else if (event.type === 'checkout.session.expired') {
    await pool.query(
      `UPDATE bookings
       SET status = 'cancelled',
           payment_status = 'expired'
       WHERE (booking_ref = $1 OR stripe_session_id = $2) AND payment_status = 'pending_payment'`,
      [bookingRef, session.id]
    );

    appendStripeLog('STRIPE_WEBHOOK_SESSION_EXPIRED', {
      webhookEventId: event.id,
      bookingRef,
      stripeSessionId: session.id,
      paymentStatus: 'expired'
    });
  } else if (event.type === 'payment_intent.payment_failed') {
    appendStripeLog('STRIPE_WEBHOOK_PAYMENT_FAILED', {
      webhookEventId: event.id,
      paymentIntentId: session.id,
      declineReason: session.last_payment_error?.message || 'Card declined'
    });
  } else if (event.type === 'refund.created' || event.type === 'refund.updated') {
    if (!signatureVerified) {
      return res.status(401).json({ error: 'Refund webhooks must have a verified Stripe signature.' });
    }

    const refundStatus = session.status === 'succeeded'
      ? 'refunded'
      : ['failed', 'canceled'].includes(session.status) ? 'failed' : 'pending';
    const paymentIntentId = typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id;
    await pool.query(
      `UPDATE bookings
       SET refund_status = $1,
           refund_id = $2,
           status = CASE WHEN $1 = 'refunded' THEN 'cancelled' ELSE status END,
           payment_status = CASE WHEN $1 = 'refunded' THEN 'refunded' ELSE payment_status END
       WHERE booking_ref = $3 AND transaction_id = $4
         AND status IN ('confirmed', 'cancelled')`,
      [
        refundStatus,
        session.id,
        String(session.metadata?.booking_ref || '').trim().toUpperCase(),
        paymentIntentId
      ]
    );
    appendStripeLog('STRIPE_WEBHOOK_REFUND_UPDATED', {
      webhookEventId: event.id,
      bookingRef: session.metadata?.booking_ref,
      refundId: session.id,
      refundStatus
    });
  }

  return res.json({ received: true });
}
