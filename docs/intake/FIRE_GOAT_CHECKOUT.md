# Fire Goat Simplified checkout

The **2027 Annual Outlook, Simplified Edition** Stripe product has separate one-time Payment Links for **SGD 38** and **SGD 58**, both for quantity 1. Keep each amount fixed in SGD so the server can validate the link and its exact amount together. Use immediate payment methods, without promotion codes, variable quantity or added tax. Both links redirect to:

```
https://www.jeffseah.rocks/fire-goat-next?session_id={CHECKOUT_SESSION_ID}
```

Vercel’s `STRIPE_FIRE_GOAT_PAYMENT_LINK_ID` and `FIRE_GOAT_CHECKOUT_URL` are the promotional link. The regular public link URL and ID are in `lib/fire-goat-order.mjs`. New orders from the sales page go through the server redirect, which selects the promotion up to midnight at the start of 7 December 2026 Singapore time, then selects the regular link. The countdown and display share that deadline. Both link and amount pairs remain valid for verifying completed purchases. Previously shared direct Stripe URLs bypass the website redirect.

The existing Stripe key must be able to retrieve Checkout Sessions or set `STRIPE_FIRE_GOAT_READ_KEY` as a restricted key with Checkout Sessions read access. Set `POWER_CALENDAR_TRIAL_INTAKE_SECRET` to the protected value also held by the intake Apps Script. The Sheet accepts the Fire Goat paid marker only from the verified server handoff.

The confirmation page checks the Checkout Session with Stripe before opening intake or emitting a purchase event with the verified amount. Checkout attribution still requires the OpenAI pixel context to persist from the landing page. Test sessions can verify the confirmation screen but never forward intake or send the purchase event. The signed webhook keeps both links outside the full-edition Encharge purchase flows.

The intake Apps Script change appends `orderOffer` by header, preserves existing rows and skips the full-edition CRM intake flow for the Simplified offer. Without the latest Apps Script deployed, classify orders against the Stripe Payment Link ID using `stripeSessionId` in the existing intake row before publishing the Simplified edition. The previous Apps Script still sends its generic intake CRM event. Confirm whether the payer already has a full-edition buyer tag before relying on that older deployment. Operator notes from the optional Olares watcher report the new marker after the watcher is updated. Only deliver the Simplified edition for this order.

2026-11-29: Added the verified success route, server checks and regression coverage for the SGD 38 offer.

### Separate no-card Power Calendar trial

Both Fire Goat acquisition buttons open /power-calendar-trial. Local and Vercel previews do not submit data. Before enabling the production funnel, deploy the updated Apps Script and set the same POWER_CALENDAR_TRIAL_INTAKE_SECRET in the Apps Script properties and Vercel. Verify one operator-approved synthetic submission end to end. Check the private power-calendar-trial-leads intake tab. No lead goes to the annual buyer CRM flow.

For the initial cohort, grant access to the fixed Geng Zi calendar. Prepare from the existing generic calendar and add personal scores and Qimen days. See the Fire Goat and Geng Zi email drafts for the cohort dates and continuation plan. The form records no consent for general marketing. Keep birth details in the private intake tab. Any SGD17 monthly subscription requires a separate live Stripe link and an explicit checkout by the customer.

### Stripe continuation checkout staging

The live catalog contains Power Calendar Monthly (Singapore), product prod_ViTEP54QlrMtyD, recurring SGD17 price price_1Uh2HwRmcvZfydHfRoUWPH6Q. The advance Checkout code is staged and requires GENG_ZI_CHECKOUT_KEY (restricted Stripe access to read Prices and read/create Checkout Sessions), GENG_ZI_MONTHLY_PRICE_ID and GENG_ZI_INVITE_SECRET (at least 32 random characters) in Vercel. Keep sandbox and live credentials separate. Verify the live product tax category before using automatic tax. Do not substitute a regular Payment Link.

Send a per-trial /power-calendar-continue#invite=… link. Only the operator with the secret may issue it using continuationInvite(trialId, customerId, secret) from lib/geng-zi-continuation.mjs. Use one verified Stripe customer ID consistently per trial. Keep signed invite links private. Before live rollout, test the hosted payment page with a sandbox price, confirm a payment method is collected and nothing is due today, and verify the subscription's billing cycle anchor. The production gate opens 29 December SGT. New sessions close slightly before the end because Stripe requires a minimum session lifetime. Existing sessions can remain open until the anchor. After the advance window, assist the buyer separately.

For the pilot, set `GENG_ZI_HANDOFF_ENABLED=enabled` in Vercel after verifying the Apps Script bridge. The verified Stripe completed session is the work signal. The webhook retrieves the matching subscription, verifies the fixed first invoice date and price, and records the confirmation against the saved trial UUID and Stripe customer ID. In the Sheet, record the verified customer ID before issuing that person's invitation. One confirmation queues one next-calendar task. Verify the first paid invoice separately before granting paid entitlement.

### Pilot email handoffs

Set `GENG_ZI_EMAIL_CHANNEL=transactional`, `GENG_ZI_EMAIL_ENABLED=enabled` and `GENG_ZI_PUBLIC_EMAILS=enabled` for automatic operational emails to people who sign up. A participant list is optional and only applies when public email is disabled. The Apps Script MailApp sender uses `coaching@jeffseah.rocks` for replies. Intake receipts are limited to one per address, with a ceiling of 40 attempts per Singapore day and a reserve of 10 MailApp recipients for other messages. Requests above the limit are saved with `Deferred (daily limit)`. Replay those rows with `syncGengZiPilotHandoffs` after the next quota reset. A `Sending` status means the run recorded its intent before sending and did not finish recording the result. Verify the mailbox before permitting a manual retry. `Accepted` records a successful provider call. It does not confirm receipt.

The operator-only Encharge test used `geng-zi-intake-received` (T1). The alternate Encharge lane also defines `geng-zi-portal-ready` (T2) and `geng-zi-continuation-confirmed` (T6). Transactional mode sends those three emails directly. It does not add Encharge tags. Use the saved Stripe continuation status to suppress reminders until a separate opted-in Encharge reminder flow is configured.

Use `syncGengZiPilotHandoffs` from the Apps Script editor to retry eligible pending rows. C4, C5 and T5 require the private per-person link and a current confirmation check immediately before each send.

### Fire Goat transactional emails

New confirmed payments also send Jeff a separate `New paid Fire Goat order` email. This payment alert does not wait for the intake form. The annual intake email follows when the buyer's form is saved. The required `employmentStatus` and `careerFocus` fields are stored with the verified intake and used by the annual workflow. The Olares watcher files a Fire Goat-specific handoff from that intake row and keeps profile creation and draft preparation behind Jeff's approval.

After a signed, live Stripe event confirms the exact SGD38 paid Fire Goat Checkout session, Apps Script saves the buyer and checkout ID to `fire-goat-fulfilment`. It sends a one-time intake email with the verified checkout's return link. If verified intake is already saved when the webhook arrives, the ledger shows `Already submitted`. Stripe retries transient handoff failures. The shared Apps Script sender uses `coaching@jeffseah.rocks` for replies.

When the Simplified reader is approved and published in the buyer's Reports collection, open [Fire Goat delivery](https://reports.jeffseah.rocks/members/fire-goat-delivery/). Enter the checkout ID, the buyer's portal email and the exact report URL. Open the buyer's preview and confirm approval and access. The portal rechecks membership, live access and the report checksum before sending. Apps Script also checks the paid record and saved intake. This handoff does not grant portal access. If the buyer needs an account, enroll the buyer and publish their approved report before using the delivery screen. Keep the intake link private.

One checkout can produce one intake email and one ready email. `Accepted` records that the sender accepted the message. `Needs retry` can be retried by replaying the Stripe checkout event or re-confirming the same report. `Sending` requires checking mail activity before resetting the status. Fire Goat never enters the legacy Outlook delivery flow. For a verified checkout from before this handoff, use Stripe to replay the signed payment event and confirm the ledger record before delivery.
