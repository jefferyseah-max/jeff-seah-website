import assert from 'node:assert/strict';
import test from 'node:test';
import {GET, POST} from '../api/fire-goat-intake.mjs';
import {FIRE_GOAT_REGULAR_CHECKOUT_URL, fireGoatLinks} from '../lib/fire-goat-order.mjs';
import {FIRE_GOAT_CUTOFF} from '../js/fire-goat-pricing.mjs';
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
    payment.payment_link = fireGoatLinks().regularLinkId;
    assert.equal((await call('verify')).status, 404);
    payment.amount_total = 5800;
    assert.deepEqual(await (await call('verify')).json(), {verified: true, amount: 5800, currency: 'SGD', live: true});
    payment.payment_link = 'plink_synthetic';
    assert.equal((await call('verify')).status, 404);
    payment.amount_total = 3800;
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

test('Fire Goat switches new checkout visits at Singapore midnight and carries attribution', async t => {
  const promo = 'https://buy.stripe.com/TestPromo';
  const vars = {
    FIRE_GOAT_CHECKOUT_URL: promo,
    STRIPE_FIRE_GOAT_PAYMENT_LINK_ID: 'plink_synthetic',
    STRIPE_FIRE_GOAT_READ_KEY: 'test-only',
    POWER_CALENDAR_TRIAL_INTAKE_SECRET: 'relay-test-only',
  };
  const saved = Object.fromEntries(Object.keys(vars).map(key => [key, process.env[key]]));
  Object.assign(process.env, vars);
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(globalThis, 'fetch', async () => Response.json({authorized: true}));
  const now = t.mock.method(Date, 'now', () => FIRE_GOAT_CUTOFF - 1);
  const get = (query = '') => GET(new Request('https://www.jeffseah.rocks/api/fire-goat-intake' + query));
  const redirect = '?checkout=1&client_reference_id=chatgpt_fire_goat';
  assert.deepEqual(await (await get()).json(), {checkout: promo, amount: 3800, now: FIRE_GOAT_CUTOFF - 1});
  assert.equal((await get(redirect)).headers.get('location'), promo + '?client_reference_id=chatgpt_fire_goat');
  now.mock.mockImplementation(() => FIRE_GOAT_CUTOFF);
  assert.deepEqual(await (await get()).json(), {checkout: FIRE_GOAT_REGULAR_CHECKOUT_URL, amount: 5800, now: FIRE_GOAT_CUTOFF});
  const standard = await get(redirect);
  assert.equal(standard.status, 303);
  assert.equal(standard.headers.get('cache-control'), 'no-store');
  assert.equal(standard.headers.get('location'), FIRE_GOAT_REGULAR_CHECKOUT_URL + '?client_reference_id=chatgpt_fire_goat');
  assert.equal((await get('?checkout=1&client_reference_id=%3Cbad%3E')).headers.get('location'), FIRE_GOAT_REGULAR_CHECKOUT_URL);
});
