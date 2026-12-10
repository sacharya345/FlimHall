import assert from 'node:assert/strict';
import test from 'node:test';
import { refundStripePaymentIntent } from '../src/services/stripeService.js';

test('Stripe refunds use the booking payment intent, metadata, and stable idempotency key', async () => {
  let received;
  const stripe = {
    refunds: {
      async create(params, options) {
        received = { params, options };
        return { id: 're_test123', status: 'succeeded' };
      }
    }
  };

  const result = await refundStripePaymentIntent('pi_test123', 'FH-TEST12345', { stripe });

  assert.equal(result.status, 'succeeded');
  assert.deepEqual(received, {
    params: {
      payment_intent: 'pi_test123',
      metadata: { booking_ref: 'FH-TEST12345' }
    },
    options: { idempotencyKey: 'flimhall-booking-refund-FH-TEST12345' }
  });
});

test('Stripe refunds reject invalid payment intents and missing Stripe configuration', async () => {
  const stripe = { refunds: { create: async () => assert.fail('Refund should not be called') } };

  await assert.rejects(
    refundStripePaymentIntent('cs_test123', 'FH-TEST12345', { stripe }),
    (error) => error.status === 409
  );
  await assert.rejects(
    refundStripePaymentIntent('pi_test123', 'FH-TEST12345', { stripe: null }),
    (error) => error.status === 503
  );
});
