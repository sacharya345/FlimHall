import Stripe from 'stripe';
import { httpError } from '../utils/httpError.js';

export function getConfiguredTestSecretKey() {
  const key = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key) return null;
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) {
    throw httpError(
      400,
      'Safety block: Live Stripe keys (sk_live_) are prohibited in course Test Mode. Use a Test Secret Key starting with sk_test_.'
    );
  }
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return key;
  return null;
}

export function getStripeClient() {
  const secretKey = getConfiguredTestSecretKey();
  return secretKey ? new Stripe(secretKey) : null;
}

export async function refundStripePaymentIntent(
  paymentIntentId,
  bookingRef,
  { stripe = getStripeClient() } = {}
) {
  if (!stripe) {
    throw httpError(503, 'Stripe Test API key is not configured on the server.');
  }
  if (!String(paymentIntentId || '').startsWith('pi_')) {
    throw httpError(409, 'This paid booking has no valid Stripe PaymentIntent to refund.');
  }

  return stripe.refunds.create(
    {
      payment_intent: paymentIntentId,
      metadata: { booking_ref: bookingRef }
    },
    { idempotencyKey: `flimhall-booking-refund-${bookingRef}` }
  );
}
