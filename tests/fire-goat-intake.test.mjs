import assert from 'node:assert/strict';
import test from 'node:test';
import {POST} from '../api/fire-goat-intake.mjs';
import {localClockIntake} from './fixtures/annual-intake.mjs';

test('Simplified intake checks Stripe payment and email before routing, and blocks sandbox side effects', async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.STRIPE_FIRE_GOAT_READ_KEY;
  const savedLink = process.env.STRIPE_FIRE_GOAT_PAYMENT_LINK_ID;
  const savedRelay = process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET;
  const id = 'cs_live_synthetic123456789';
  process.env.STRIPE_FIRE_GOAT_READ_KEY = 'test-only';
  process.env.STRIPE_FIRE_GOAT_PAYMENT_LINK_ID = 'plink_synthetic';
  process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET = 'relay-test-only';
  const payment = {id, mode: 'payment', status: 'complete', payment_status: 'paid', payment_link: 'plink_synthetic',
    amount_total: 3800, currency: 'sgd', livemode: true, customer_details: {email: localClockIntake.email}};
  const submissions = [];
  globalThis.fetch = async (url, options) => {
    if (url.startsWith('https://api.stripe.com/')) return Response.json(payment);
    const intake = JSON.parse(options.body);
    submissions.push(intake);
    return Response.json({result: 'success', saved: true, intakeId: intake.intakeId, intakeSchemaVersion: 2});
  };
  const call = (action, intake, sessionId = id) => POST(new Request('https://www.jeffseah.rocks/api/fire-goat-intake', {
    method: 'POST', body: JSON.stringify({action, intake, sessionId}),
  }));
  try {
    assert.equal((await call('verify', undefined, 'cs_invalid')).status, 404);
    payment.payment_status = 'unpaid';
    assert.equal((await call('verify')).status, 404);
    payment.payment_status = 'paid';
    payment.payment_link = 'plink_other';
    assert.equal((await call('verify')).status, 404);
    payment.payment_link = 'plink_synthetic';
    payment.amount_total = 8800;
    assert.equal((await call('verify')).status, 404);
    payment.amount_total = 3800;
    payment.currency = 'usd';
    assert.equal((await call('verify')).status, 404);
    payment.currency = 'sgd';
    assert.deepEqual(await (await call('verify')).json(), {verified: true, amount: 3800, currency: 'SGD', live: true});
    assert.equal((await call('submit', {...localClockIntake, email: 'incorrect@example.invalid'})).status, 400);
    payment.livemode = false;
    assert.equal((await call('submit', localClockIntake)).status, 403);
    assert.equal(submissions.length, 0);
    payment.livemode = true;
    assert.equal((await call('submit', {...localClockIntake, edition: 'advanced', type: 'report-delivered'})).status, 200);
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].edition, 'simplified');
    assert.equal(submissions[0].orderOffer, 'fire-goat-simplified');
    assert.equal(submissions[0].stripeSessionId, id);
    assert.equal(submissions[0].paid, true);
    assert.equal(submissions[0].orderVerificationSecret, 'relay-test-only');
    assert.equal('type' in submissions[0], false);
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.STRIPE_FIRE_GOAT_READ_KEY;
    else process.env.STRIPE_FIRE_GOAT_READ_KEY = savedKey;
    if (savedLink === undefined) delete process.env.STRIPE_FIRE_GOAT_PAYMENT_LINK_ID;
    else process.env.STRIPE_FIRE_GOAT_PAYMENT_LINK_ID = savedLink;
    if (savedRelay === undefined) delete process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET;
    else process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET = savedRelay;
  }
});
