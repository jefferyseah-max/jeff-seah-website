// Stripe webhook: https://www.jeffseah.rocks/api/stripe-webhook
// customer.subscription.created: preserves Calendar-only billing; anchors report plans to the 15th, then emails Jeff
//   about the new subscriber (lib/signup-alert.mjs).
// customer.subscription.deleted / .updated: tags a cancelling subscriber monthly-cancelled in Encharge.
// checkout.session.completed: tells Encharge who bought what, which starts the client email flows
//   (lib/encharge.mjs, docs/crm/ENCHARGE_CRM.md).
// Setup and switch-on steps: BILLING_ANCHOR_SETUP.md. Logic and tests: lib/ and tests/.
//
// Failure policy: any error returns 500, so Stripe retries for up to three days and emails the
// account owner if the endpoint keeps failing. Nothing is swallowed. A retry re-sends the anchor
// update with the same idempotency key, so it is safe.

import { verifyStripeSignature, handleStripeEvent } from '../lib/billing-anchor.mjs';
import { checkoutSource, sendSignupAlert } from '../lib/signup-alert.mjs';
import { checkoutEvents, subscriptionEvents, sendToEncharge } from '../lib/encharge.mjs';
import {relayTrialSignup} from '../lib/trial-order.mjs';
import {fireGoatLinks, isFireGoatLink, isPaidFireGoatOrder} from '../lib/fire-goat-order.mjs';
import { GENG_ZI_CONTINUATION_OFFER } from '../lib/geng-zi-continuation.mjs';
import { relayGengZiConfirmation } from '../lib/geng-zi-handoff.mjs';
import { INTAKE_ENDPOINT } from '../lib/signup-alert.mjs';

export async function POST(request) {
  const apiKey = process.env.STRIPE_API_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!apiKey || !secret) {
    console.error('stripe-webhook: STRIPE_API_KEY or STRIPE_WEBHOOK_SECRET is not set');
    return new Response('not configured', { status: 503 });
  }

  const raw = await request.text();
  if (!(await verifyStripeSignature(raw, request.headers.get('stripe-signature'), secret))) {
    return new Response('bad signature', { status: 400 });
  }

  try {
    const event = JSON.parse(raw);
    // This cohort remains separate from legacy billing, trial provisioning and CRM flows.
    if (event.data?.object?.metadata?.offer === GENG_ZI_CONTINUATION_OFFER) {
      if (process.env.GENG_ZI_HANDOFF_ENABLED === 'enabled' && await relayGengZiConfirmation(event, {
        apiKey, priceId: process.env.GENG_ZI_MONTHLY_PRICE_ID, secret: process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET,
      })) return Response.json({ action: 'geng-zi-confirmed' });
      return Response.json({ action: 'ignored', reason: 'Geng Zi continuation' });
    }
    // Registration is idempotent and happens before existing CRM side effects.
    // A receipt failure returns 500, allowing Stripe to retry the same signed fact.
    const trialPreparation=process.env.TRIAL_ORDER_AUTOSTART_ENABLED==='enabled'
      ?await relayTrialSignup(event,{secret:process.env.PORTAL_TRIAL_SIGNUP_SECRET}):null;
    let result;
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
      const checkout = event.data.object;
      const fireGoatLinkIds = fireGoatLinks();
      if (isFireGoatLink(checkout, fireGoatLinkIds)) {
        // Keep the Simplified offer out of the full-edition Encharge flows.
        if (event.livemode !== true || !isPaidFireGoatOrder(checkout, fireGoatLinkIds)) return Response.json({action: 'ignored'});
        const relaySecret = process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET;
        const email = (checkout.customer_details?.email || checkout.customer_email || '').trim().toLowerCase();
        if (!relaySecret || !/^cs_live_[A-Za-z0-9]{12,200}$/.test(checkout.id || '') || !email) throw Error('Fire Goat payment handoff is incomplete');
        const receipt = await fetch(INTAKE_ENDPOINT, {
          method: 'POST', headers: {'Content-Type': 'text/plain;charset=UTF-8'}, signal: AbortSignal.timeout(25000),
          body: JSON.stringify({type: 'fire-goat-paid', secret: relaySecret, sessionId: checkout.id, email}),
        });
        if (!receipt.ok) throw Error('Fire Goat payment handoff unavailable');
        const saved = await receipt.json();
        if (saved.saved !== true || !['Accepted', 'Already submitted'].includes(saved.emailStatus)) throw Error('Fire Goat intake email needs attention');
        if (!['Accepted', 'Existing order'].includes(saved.operatorEmailStatus)) throw Error('Fire Goat operator email needs attention');
        return Response.json({action: 'fire-goat-payment-confirmed'});
      }
      if (event.type !== 'checkout.session.completed') return Response.json({action: 'ignored'});
      const events = checkoutEvents(checkout);
      if (!events.length) {
        result = { action: 'ignored', reason: 'not a known product' };
      } else {
        const writeKey = process.env.ENCHARGE_WRITE_KEY;
        if (!writeKey) throw new Error('ENCHARGE_WRITE_KEY is not set');
        result = { action: 'crm', ...(await sendToEncharge(events, { writeKey })) };
      }
    } else if (event.type === 'customer.subscription.deleted' || event.type === 'customer.subscription.updated') {
      const events = subscriptionEvents(event);
      if (!events.length) {
        result = { action: 'ignored', reason: 'no cancellation change' };
      } else {
        const writeKey = process.env.ENCHARGE_WRITE_KEY;
        if (!writeKey) throw new Error('ENCHARGE_WRITE_KEY is not set');
        result = { action: 'crm', ...(await sendToEncharge(events, { writeKey })) };
      }
    } else {
      result = await handleStripeEvent(event, { apiKey });
      if (['anchored', 'calendar-preserved'].includes(result.action)) {
        const source = await checkoutSource(event.data.object.id, { apiKey });
        Object.assign(result, { source }, await sendSignupAlert(event.data.object, result.anchor, { source }));
      }
    }
    if(trialPreparation)result.trialPreparation=trialPreparation;
    console.log('stripe-webhook:', JSON.stringify(result));
    return Response.json(result);
  } catch (err) {
    console.error('stripe-webhook: failed', err);
    return new Response('error', { status: 500 });
  }
}
