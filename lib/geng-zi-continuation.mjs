import { createHmac, timingSafeEqual } from 'node:crypto';

export const INVITES_OPEN = Date.parse('2026-12-29T00:00:00+08:00') / 1000;
export const FIRST_BILL = Date.parse('2027-01-05T22:05:00+08:00') / 1000;
export const GENG_ZI_CONTINUATION_OFFER = 'geng-zi-calendar-sgd17';
const OFFER = GENG_ZI_CONTINUATION_OFFER;
const SITE = 'https://www.jeffseah.rocks';
const STRIPE = 'https://api.stripe.com/v1';
const trialIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function continuationInvite(trialId, customerId, secret) {
  if (!trialIdPattern.test(trialId) || !/^cus_[a-z0-9]+$/i.test(customerId) || !secret || secret.length < 32) {
    throw Error('Invalid calendar invite configuration');
  }
  const payload = Buffer.from(JSON.stringify([OFFER, trialId, customerId])).toString('base64url');
  return payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');
}

export function readContinuationInvite(invite, secret) {
  if (typeof invite !== 'string' || invite.length > 400 || !secret || secret.length < 32) return null;
  const parts = invite.split('.');
  if (parts.length !== 2 || !parts.every(part => /^[\w-]+$/.test(part))) return null;
  const [payload, signature] = parts;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const provided = Buffer.from(signature, 'base64url');
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
  try {
    const [offer, trialId, customerId] = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (offer === OFFER && trialIdPattern.test(trialId) && /^cus_[a-z0-9]+$/i.test(customerId)) {
      return { trialId, customerId };
    }
  } catch {
    return null;
  }
  return null;
}

export function checkoutWindow(now) {
  if (now < INVITES_OPEN) return 'not-open';
  if (now >= FIRST_BILL) return 'closed';
  return 'open';
}

function latestSession(sessions, trialId) {
  const relevant = sessions.filter(session => session.client_reference_id === trialId && session.metadata?.offer === OFFER);
  return relevant.sort((a, b) => b.created - a.created)[0];
}

export function continuationForm({ trialId, customerId, priceId, expiresAt }) {
  return new URLSearchParams({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: trialId,
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    'allowed_payment_method_types[0]': 'card',
    payment_method_collection: 'always',
    'subscription_data[billing_cycle_anchor]': String(FIRST_BILL),
    'subscription_data[proration_behavior]': 'none',
    'subscription_data[metadata][offer]': OFFER,
    'subscription_data[metadata][trial_id]': trialId,
    'metadata[offer]': OFFER,
    expires_at: String(expiresAt),
    success_url: SITE + '/power-calendar-continue?returned=1',
    cancel_url: SITE + '/power-calendar-continue',
  });
}

function checkoutUrl(session) {
  const url = typeof session.url === 'string' ? new URL(session.url) : null;
  if (!url || url.origin !== 'https://checkout.stripe.com') throw Error('Unexpected Stripe Checkout destination');
  return url.href;
}

export async function openContinuation({ trialId, customerId, priceId, apiKey, now, fetchImpl = fetch }) {
  const window = checkoutWindow(now);
  if (window !== 'open') return { status: window };
  if (!apiKey || !/^price_[a-z0-9]+$/i.test(priceId || '')) throw Error('Calendar Checkout is not configured');
  const headers = { Authorization: 'Bearer ' + apiKey, 'Stripe-Version': '2026-09-30.endive' };
  async function stripe(path, options = {}) {
    const response = await fetchImpl(STRIPE + path, {
      ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Stripe request could not be verified');
    return response.json();
  }
  const query = new URLSearchParams({ customer: customerId, 'created[gte]': String(INVITES_OPEN), limit: '100' });
  const result = await stripe('/checkout/sessions?' + query);
  if (result.has_more || !Array.isArray(result.data)) throw Error('Checkout history is incomplete');

  const matching = result.data.filter(s => s.client_reference_id === trialId && s.metadata?.offer === OFFER);
  if (matching.some(s => s.status === 'complete')) return { status: 'confirmed' };
  const previous = latestSession(matching, trialId);
  if (previous?.status === 'open' && previous.expires_at > now && previous.expires_at <= FIRST_BILL) {
    return { status: 'checkout', url: checkoutUrl(previous) };
  }
  if (previous && previous.status !== 'expired') throw Error('Previous Checkout status is unresolved');

  // Stripe requires the expiration to be at least 30 minutes after creation.
  // Keep a minute for transit and never allow checkout to extend beyond the first bill.
  const expiresAt = Math.min(FIRST_BILL, (Math.floor(now / 3600) + 23) * 3600);
  if (expiresAt - now < 31 * 60) return { status: 'last-minute' };

  const price = await stripe('/prices/' + encodeURIComponent(priceId));
  if (price.id !== priceId || price.active !== true || price.currency !== 'sgd' || price.unit_amount !== 1700 ||
      price.recurring?.interval !== 'month' || price.recurring.interval_count !== 1) {
    throw Error('Unexpected calendar price');
  }

  const session = await stripe('/checkout/sessions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': OFFER + ':' + trialId + ':' + (previous?.id || 'initial'),
    },
    body: continuationForm({ trialId, customerId, priceId, expiresAt }),
  });
  if (session.status !== 'open' || session.client_reference_id !== trialId || session.metadata?.offer !== OFFER ||
      session.expires_at !== expiresAt || session.amount_total !== 0 || session.currency !== 'sgd' ||
      !session.payment_method_types?.includes('card')) {
    throw Error('Stripe did not return the expected no-charge Checkout');
  }
  return { status: 'checkout', url: checkoutUrl(session) };
}
