export const FIRE_GOAT_AMOUNT = 3800;
export const FIRE_GOAT_OFFER = 'fire-goat-simplified';

export function isFireGoatLink(session, linkId) {
  return /^plink_[A-Za-z0-9]+$/.test(linkId || '') && session?.payment_link === linkId;
}

export function isPaidFireGoatOrder(session, linkId) {
  return isFireGoatLink(session, linkId) &&
    session.mode === 'payment' &&
    session.status === 'complete' &&
    session.payment_status === 'paid' &&
    session.currency === 'sgd' &&
    session.amount_total === FIRE_GOAT_AMOUNT;
}

export async function readFireGoatOrder(id, {apiKey, linkId, fetchImpl = fetch} = {}) {
  if (typeof id !== 'string' || !/^cs_(?:live|test)_[A-Za-z0-9]{12,200}$/.test(id)) return null;
  if (!apiKey || !/^plink_[A-Za-z0-9]+$/.test(linkId || '')) throw Error('Fire Goat checkout is not configured');
  const response = await fetchImpl(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`, {
    headers: {Authorization: `Bearer ${apiKey}`},
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw Error('Stripe checkout verification unavailable');
  const session = await response.json();
  return session.id === id && isPaidFireGoatOrder(session, linkId) ? session : null;
}
