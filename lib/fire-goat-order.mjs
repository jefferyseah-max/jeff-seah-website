import {FIRE_GOAT_PROMO_CENTS, FIRE_GOAT_REGULAR_CENTS} from '../js/fire-goat-pricing.mjs';
export const FIRE_GOAT_OFFER = 'fire-goat-simplified';
// Public Stripe link identifiers, kept server-side until the regular price opens.
export const FIRE_GOAT_REGULAR_CHECKOUT_URL = 'https://buy.stripe.com/6oUdRb62H3Ce6A29ehbwk0b';
const FIRE_GOAT_REGULAR_LINK_ID = 'plink_1Uh5jlRmcvZfydHfNLuCSTMy';

function matchesLink(session, linkId) {
  return /^plink_[A-Za-z0-9]+$/.test(linkId || '') && session?.payment_link === linkId;
}

export function isFireGoatLink(session, {promoLinkId, regularLinkId}) {
  return matchesLink(session, promoLinkId) || matchesLink(session, regularLinkId);
}

export function isPaidFireGoatOrder(session, links) {
  return isFireGoatLink(session, links) &&
    session.mode === 'payment' &&
    session.status === 'complete' &&
    session.payment_status === 'paid' &&
    session.currency === 'sgd' &&
    ((matchesLink(session, links.promoLinkId) && session.amount_total === FIRE_GOAT_PROMO_CENTS) ||
      (matchesLink(session, links.regularLinkId) && session.amount_total === FIRE_GOAT_REGULAR_CENTS));
}

export function fireGoatLinks(env = process.env) {
  return {
    promoLinkId: env.STRIPE_FIRE_GOAT_PAYMENT_LINK_ID,
    regularLinkId: FIRE_GOAT_REGULAR_LINK_ID,
  };
}

export async function readFireGoatOrder(id, {apiKey, links, fetchImpl = fetch} = {}) {
  if (typeof id !== 'string' || !/^cs_(?:live|test)_[A-Za-z0-9]{12,200}$/.test(id)) return null;
  if (!apiKey || !Object.values(links || {}).some(link => /^plink_[A-Za-z0-9]+$/.test(link || ''))) throw Error('Fire Goat checkout is not configured');
  const response = await fetchImpl(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`, {
    headers: {Authorization: `Bearer ${apiKey}`},
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw Error('Stripe checkout verification unavailable');
  const session = await response.json();
  return session.id === id && isPaidFireGoatOrder(session, links) ? session : null;
}
