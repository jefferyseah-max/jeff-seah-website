import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../js/measure.js', import.meta.url), 'utf8');

function startMeasurement(pathname, search) {
  const calls = [];
  const data = new Map();
  let checkoutListener;
  const document = {
    cookie: '',
    createElement: () => ({}),
    head: { appendChild() {} },
    addEventListener(type, listener) {
      if (type === 'click') checkoutListener = listener;
    },
  };
  const context = {
    document,
    location: { pathname, search },
    localStorage: { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) },
    oaiq: (...args) => calls.push(args),
    URL,
    URLSearchParams,
  };
  context.window = context;
  runInNewContext(source, context);
  return { calls, click: anchor => checkoutListener({ target: { closest: () => anchor } }) };
}

test('Fire Goat checkout reports the Simplified product and SGD 38', () => {
  const measurement = startMeasurement('/fire-goat', '?oppref=click&' +
    'utm_source=chatgpt&utm_campaign=fire_goat');
  const anchor = {
    href: 'https://buy.stripe.com/example',
    querySelector: () => ({textContent: 'S$38'}),
    getAttribute: name => name === 'data-outlook-tier' ? 'simplified' : null,
  };
  measurement.click(anchor);
  const checkout = measurement.calls.find(args => args[1] === 'checkout_started');
  assert.equal(checkout[2].amount, 3800);
  assert.equal(checkout[2].currency, 'SGD');
  assert.equal(checkout[2].contents[0].id, 'outlook-2027-simplified');
  assert.equal(new URL(anchor.href).searchParams.get('client_reference_id'), 'chatgpt_fire_goat');
});

test('the legacy purchase query only applies on the legacy confirmation route', () => {
  const query = '?oppref=click&paid=1&session_id=cs_example';
  for (const route of ['/fire-goat', '/fire-goat-next']) {
    assert.equal(startMeasurement(route, query).calls.some(args => args[1] === 'order_created'), false);
  }
  const purchase = startMeasurement('/2027-next', query).calls.find(args => args[1] === 'order_created');
  assert.equal(purchase[2].currency, 'USD');
  assert.equal(Object.hasOwn(purchase[2], 'amount'), false);
});

test('the Fire Goat regular-price redirect reports the SGD 58 checkout and preserves attribution', () => {
  const measurement = startMeasurement('/fire-goat', '?oppref=click&utm_source=chatgpt&utm_campaign=fire_goat');
  const anchor = {
    href: 'https://www.jeffseah.rocks/api/fire-goat-intake?checkout=1',
    getAttribute: name => name === 'data-outlook-tier' ? 'simplified' : null,
    querySelector: () => ({textContent: 'S$58'}),
  };
  measurement.click(anchor);
  const checkout = measurement.calls.find(args => args[1] === 'checkout_started');
  assert.equal(checkout[2].amount, 5800);
  assert.equal(checkout[2].currency, 'SGD');
  const destination = new URL(anchor.href);
  assert.equal(destination.searchParams.get('checkout'), '1');
  assert.equal(destination.searchParams.get('client_reference_id'), 'chatgpt_fire_goat');
});
