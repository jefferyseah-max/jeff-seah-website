import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutWindow, continuationInvite, FIRST_BILL, INVITES_OPEN, openContinuation, readContinuationInvite } from '../lib/geng-zi-continuation.mjs';

const secret = 'fictional-checkout-secret-for-tests-only';
const trialId = 'aabbccdd-1234-4abc-8123-123456789abc';
const customerId = 'cus_test';
const priceId = 'price_test';
const context = { trialId, customerId, priceId, apiKey: 'fixture-only', now: INVITES_OPEN + 60 };
const url = 'https://checkout.stripe.com/c/pay/test';

test('signed invitations bind a trial and Stripe customer, and the opening and cutoff use Singapore time', () => {
  const invite = continuationInvite(trialId, customerId, secret);
  assert.deepEqual(readContinuationInvite(invite, secret), { trialId, customerId });
  assert.equal(readContinuationInvite('x' + invite, secret), null);
  assert.equal(checkoutWindow(INVITES_OPEN - 1), 'not-open');
  assert.equal(checkoutWindow(INVITES_OPEN), 'open');
  assert.equal(checkoutWindow(FIRST_BILL), 'closed');
  assert.equal(new Date(FIRST_BILL * 1000).toISOString(), '2027-01-05T14:05:00.000Z');
});

test('Checkout requests a fixed first bill and declines an unverified charge or price', async () => {
  let sessionTotal = 0;
  let currency = 'sgd';
  const fetchImpl = async (path, request) => {
    if (path.includes('/checkout/sessions?')) return Response.json({ data: [] });
    if (path.includes('/prices/')) return Response.json({ id: priceId, active: true, unit_amount: 1700, currency, recurring: { interval: 'month', interval_count: 1 } });
    assert.equal(request.method, 'POST');
    assert.equal(request.body.get('subscription_data[billing_cycle_anchor]'), String(FIRST_BILL));
    assert.equal(request.body.get('subscription_data[proration_behavior]'), 'none');
    assert.equal(request.body.get('payment_method_collection'), 'always');
    assert.equal(request.body.get('allowed_payment_method_types[0]'), 'card');
    assert.equal(request.headers['Stripe-Version'], '2026-09-30.endive');
    assert.equal(request.body.get('line_items[0][price]'), priceId);
    assert.equal(request.body.get('customer'), customerId);
    assert.ok(Number(request.body.get('expires_at')) <= FIRST_BILL);
    return Response.json({
      status: 'open', client_reference_id: trialId, metadata: { offer: 'geng-zi-calendar-sgd17' },
      expires_at: Number(request.body.get('expires_at')), amount_total: sessionTotal,
      currency: 'sgd', payment_method_types: ['card'], url,
    });
  };
  assert.deepEqual(await openContinuation({ ...context, fetchImpl }), { status: 'checkout', url });
  sessionTotal = 1700;
  await assert.rejects(openContinuation({ ...context, fetchImpl }), /expected no-charge/);
  currency = 'usd';
  await assert.rejects(openContinuation({ ...context, fetchImpl }), /Unexpected calendar price/);
});

test('open and confirmed checkouts cannot create a duplicate subscription', async () => {
  const previous = {
    id: 'cs_test_fixture', status: 'open', client_reference_id: trialId,
    metadata: { offer: 'geng-zi-calendar-sgd17' }, expires_at: FIRST_BILL, url,
  };
  const fetchImpl = async (path, request) => {
    assert.notEqual(request.method, 'POST');
    return Response.json({ data: [previous] });
  };
  assert.deepEqual(await openContinuation({ ...context, fetchImpl }), { status: 'checkout', url });
  previous.status = 'complete';
  assert.deepEqual(await openContinuation({ ...context, fetchImpl }), { status: 'confirmed' });
  previous.status = 'expired';
  assert.deepEqual(await openContinuation({ ...context, now: FIRST_BILL - 10, fetchImpl }), { status: 'last-minute' });
});
