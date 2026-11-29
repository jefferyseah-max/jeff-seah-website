import assert from 'node:assert/strict';
import test from 'node:test';
import { FIRST_BILL, GENG_ZI_CONTINUATION_OFFER as offer } from '../lib/geng-zi-continuation.mjs';
import { relayGengZiConfirmation } from '../lib/geng-zi-handoff.mjs';

const trial = 'aabbccdd-1234-4abc-8123-123456789abc';
const event = {
  type: 'checkout.session.completed', livemode: true, data: { object: {
    metadata: { offer }, status: 'complete', mode: 'subscription', payment_status: 'no_payment_required',
    currency: 'sgd', amount_total: 0, client_reference_id: trial, id: 'cs_live_example',
    customer: 'cus_example', subscription: 'sub_example',
  } },
};
const sub = { id: 'sub_example', livemode: true, customer: 'cus_example', billing_cycle_anchor: FIRST_BILL,
  metadata: { offer, trial_id: trial }, items: { data: [{ price: { id: 'price_example' }, quantity: 1 }] } };

test('a verified zero-dollar checkout relays only matching IDs and requires durable acknowledgement', async () => {
  const options = { apiKey: 'key', priceId: 'price_example', secret: 'secret' };
  const calls = [];
  options.fetchImpl = async (url, request) => {
    calls.push(url);
    if (calls.length === 1) return Response.json(sub);
    assert.deepEqual(JSON.parse(request.body), { type: 'geng-zi-continuation', secret: 'secret', requestId: trial,
      customerId: 'cus_example', sessionId: 'cs_live_example', subscriptionId: 'sub_example' });
    return Response.json({ saved: true, requestId: trial });
  };
  assert.equal(await relayGengZiConfirmation(event, options), true);
  assert.equal(calls.length, 2);
  const rejectedReceipt = async url => Response.json(url.includes('api.stripe.com') ? sub : { saved: true, requestId: 'wrong' });
  await assert.rejects(relayGengZiConfirmation(event, { ...options, fetchImpl: rejectedReceipt }), /not recorded/);
  const wrongOffer = async () => Response.json({ ...sub, billing_cycle_anchor: FIRST_BILL + 1 });
  await assert.rejects(relayGengZiConfirmation(event, { ...options, fetchImpl: wrongOffer }), /reconciliation/);
  const mustNotFetch = async () => assert.fail('Ineligible events must not reach Stripe or the intake');
  assert.equal(await relayGengZiConfirmation({ ...event, livemode: false }, { ...options, fetchImpl: mustNotFetch }), false);
  assert.equal(await relayGengZiConfirmation({ ...event, type: 'invoice.paid' }, { ...options, fetchImpl: mustNotFetch }), false);
});
