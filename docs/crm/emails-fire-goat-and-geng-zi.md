# Fire Goat email drafts

Review copy for two new Encharge sequences. Existing Outlook and calendar flows stay separate.

## SGD38 Simplified Outlook

### 1. Payment confirmed

**Subject:** Your 2027 Outlook: one step left

Hi [first name],

Thanks for ordering your 2027 Outlook. Send me your birth details and one question or decision you’d like the report to focus on. If you don’t know your birth time, the form has an option for that.

[Send my report details]

Jeff

### 2. After 48 hours, if the details are still missing

**Subject:** Still need to send your Outlook details?

Hi [first name],

I have your order. I’m waiting for your birth details and the one question you’d like me to cover.

[Send my report details]

If the form gives you trouble, reply and I’ll help.

Jeff

### 3. Intake received

**Subject:** I’ve received your Outlook details

Hi [first name],

I have your birth details and your focus question. I’ll use them to prepare your Simplified Outlook and email you a private link when it’s ready.

Jeff

### 4. Report ready

**Subject:** Your Simplified 2027 Outlook is here

Hi [first name],

Your personal Outlook is ready.

[Open my 2027 Outlook]

Start with the year overview. Then open the month that matters most for the decision you sent me.

Jeff

### 5. Three days after delivery

**Subject:** One way to use your 2027 Outlook

Hi [first name],

Pick one decision you already know is coming. Open the relevant month in your Outlook and write down one thing to do, one thing to prepare, and one thing that can wait. Then set a date to revisit that decision.

[Open my Outlook]

Jeff

## Geng Zi Power Calendar promotional cohort

### 1. Birth details received

**Subject:** I’ve received your Power Calendar request

Hi [first name],

I have your birth details. I’ll prepare your personal Power Calendar for Geng Zi, which runs from 7 December to 5 January. I’ll email you when it’s ready to open.

There’s no card to put on file and nothing to cancel at the end.

Jeff

### 2. Calendar ready

**Subject:** Your Geng Zi Power Calendar is ready

Hi [first name],

Your Geng Zi calendar is ready. Open it and choose a date you already have plans for. Start with your personal score, then check whether there’s a Qimen timing note for that day.

[Open my Power Calendar]

Your free Geng Zi access ends at 10:05 pm Singapore time on 5 January 2027.

Jeff

### 3. Seven days before expiry · 29 December

**Subject:** Want me to prepare your next Power Calendar?

Hi [first name],

Your free Geng Zi calendar ends on 5 January. If you’d like the next month’s calendar, you can confirm now. This gives me time to prepare your personal dates before the new month starts.

[Continue for SGD17 per month]

You’ll enter your payment details at Stripe. The first SGD17 charge is scheduled for 5 January at 10:05 pm Singapore time. Your free access continues until then.

Jeff

### 4. Two days before expiry · 3 January

**Subject:** Two days left on your Geng Zi calendar

Hi [first name],

Your free calendar is available until 10:05 pm Singapore time on 5 January. If you want me to prepare your next calendar, you can confirm your subscription now.

[Continue for SGD17 per month]

The first charge is scheduled for the start of the next solar month on 5 January at 10:05 pm Singapore time.

Jeff

### 5. Final day · 5 January, in the morning SGT

**Subject:** Your Geng Zi calendar ends tonight

Hi [first name],

Your free Geng Zi calendar ends at 10:05 pm Singapore time tonight. If you want to continue, you can subscribe below. I’ll let you know when your next personal calendar is ready.

[Continue for SGD17 per month]

If you prefer to stop here, there’s nothing you need to do.

Jeff

### 6. Continuation confirmed

**Subject:** I’ll prepare your next Power Calendar

Hi [first name],

Your continuation is confirmed. I can now start preparing your next personal calendar. The first SGD17 charge is scheduled for 5 January at 10:05 pm Singapore time. I’ll email you when the next calendar is ready to open.

Jeff

## Setup and send rules

- Route SGD38 messages by the Simplified product and the specific paid order. Share order-specific, expiring intake links. A report from a previous purchase cannot close the new order’s reminders. Only send the report link after the correct edition is available.
- For this cohort, use the existing generic Geng Zi calendar and add each participant’s personal scores and Qimen days. Prepare ahead of the solar-month start where possible. Store birth details in the private intake system. Encharge needs only the contact details and trial or order states relevant to the emails.
- Use a continuation page that creates a Stripe Checkout Session for the separate recurring SGD17 price. Set the first billing anchor to 5 January 2027 at 10:05 pm Singapore time, with proration disabled. Before showing these live emails, verify Stripe displays no charge today and the correct first full charge date. Expire the advance checkout at the anchor and handle any later checkout separately.
- A verified completed Stripe Checkout for the correct trial marks the participant confirmed for preparation and suppresses further reminders. The first paid invoice switches on the paid entitlement. Test authentication failures, retries, older purchases under the same email address, late payments and expiry before activation.
- Stripe will normally renew a monthly subscription on the billing anniversary. The first charge aligns with this solar-month boundary. Keeping future billing aligned to changing solar boundaries would require a separate design.
- Proposed dates apply only to the initial Geng Zi cohort. Add the actual secure intake, report, portal and continuation links before enabling either sequence.
