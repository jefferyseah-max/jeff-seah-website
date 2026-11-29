import { FIRST_BILL, GENG_ZI_CONTINUATION_OFFER } from './geng-zi-continuation.mjs';
import { INTAKE_ENDPOINT } from './signup-alert.mjs';

const TRIAL_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function relayGengZiConfirmation(event, { apiKey, priceId, secret, fetchImpl = fetch }) {
  const checkout = event.data?.object;
  if (event.type !== 'checkout.session.completed' || event.livemode !== true ||
      checkout?.metadata?.offer !== GENG_ZI_CONTINUATION_OFFER || checkout.status !== 'complete' ||
      checkout.mode !== 'subscription' || checkout.amount_total !== 0 || checkout.currency !== 'sgd' ||
      checkout.payment_status !== 'no_payment_required' || !TRIAL_ID.test(checkout.client_reference_id || '') ||
      !/^cs_live_[a-z0-9]+$/i.test(checkout.id || '') || !/^cus_[a-z0-9]+$/i.test(checkout.customer || '') ||
      !/^sub_[a-z0-9]+$/i.test(checkout.subscription || '')) return false;
  if (!apiKey || !priceId || !secret) throw Error('Geng Zi workflow configuration is incomplete');

  const response = await fetchImpl(`https://api.stripe.com/v1/subscriptions/${checkout.subscription}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('Could not verify Geng Zi subscription');
  const subscription = await response.json();
  const items = subscription.items?.data;
  if (subscription.id !== checkout.subscription || subscription.livemode !== true ||
      subscription.customer !== checkout.customer || subscription.billing_cycle_anchor !== FIRST_BILL ||
      subscription.metadata?.offer !== GENG_ZI_CONTINUATION_OFFER ||
      subscription.metadata.trial_id !== checkout.client_reference_id || items?.length !== 1 ||
      items[0].price?.id !== priceId || items[0].quantity !== 1) {
    throw Error('Geng Zi continuation requires subscription reconciliation');
  }

  const receipt = await fetchImpl(INTAKE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({
      type: 'geng-zi-continuation', secret, requestId: checkout.client_reference_id,
      customerId: checkout.customer, sessionId: checkout.id, subscriptionId: checkout.subscription,
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!receipt.ok) throw Error('Geng Zi continuation intake unavailable');
  const saved = await receipt.json();
  if (saved.saved !== true || saved.requestId !== checkout.client_reference_id) throw Error('Geng Zi continuation was not recorded');
  return true;
}
