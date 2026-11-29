# Fire Goat Simplified checkout

Create a separate one-time Stripe product and Payment Link for **2027 Annual Outlook, Simplified Edition** at **SGD 38**, quantity 1. Keep the amount fixed in SGD so the server can validate the exact amount and currency. Use immediate payment methods, without promotion codes, variable quantity or added tax on this link. After payment, redirect to:

```
https://www.jeffseah.rocks/fire-goat-next?session_id={CHECKOUT_SESSION_ID}
```

Set `STRIPE_FIRE_GOAT_PAYMENT_LINK_ID` in Vercel to the new link's `plink_...` ID and use its public `https://buy.stripe.com/...` URL for the Simplified sales page. The existing Stripe key must be able to retrieve Checkout Sessions or set `STRIPE_FIRE_GOAT_READ_KEY` as a restricted key with Checkout Sessions read access. Enter restricted keys only in the Vercel secret manager.

The confirmation page checks the Checkout Session with Stripe before opening intake or emitting a SGD 38 purchase event. Checkout attribution still requires the OpenAI pixel context to persist from the landing page. Test sessions can verify the confirmation screen but never forward intake or send the purchase event. The signed webhook keeps this link outside the full-edition Encharge purchase flows.

The intake Apps Script change appends `orderOffer` by header, preserves existing rows and skips the full-edition CRM intake flow for the Simplified offer. Without the latest Apps Script deployed, classify orders against the Stripe Payment Link ID using `stripeSessionId` in the existing intake row before publishing the Simplified edition. The previous Apps Script still sends its generic intake CRM event. Confirm whether the payer already has a full-edition buyer tag before relying on that older deployment. Operator notes from the optional Olares watcher report the new marker after the watcher is updated. Only deliver the Simplified edition for this order.

2026-11-29: Added the verified success route, server checks and regression coverage for the SGD 38 offer.

### Separate no-card Power Calendar trial

Both Fire Goat acquisition buttons open /power-calendar-trial. Local and Vercel previews do not submit data. Before enabling the production funnel, deploy the updated Apps Script and set the same POWER_CALENDAR_TRIAL_INTAKE_SECRET in the Apps Script properties and Vercel. Verify one operator-approved synthetic submission end to end. Check the private power-calendar-trial-leads intake tab. No lead goes to the annual buyer CRM flow.

For the initial cohort, grant access to the fixed Geng Zi calendar. Prepare from the existing generic calendar and add personal scores and Qimen days. See the Fire Goat and Geng Zi email drafts for the cohort dates and continuation plan. The form records no consent for general marketing. Keep birth details in the private intake tab. Any SGD17 monthly subscription requires a separate live Stripe link and an explicit checkout by the customer.
