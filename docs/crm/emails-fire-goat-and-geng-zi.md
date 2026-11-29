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

### 3. C4 replacement · Seven days before expiry · 29 December

**Subject:** Shall I prepare your next Power Calendar?

Hi [first name],

If you’ve been using your personal dates to plan your week, you can keep that guidance going for SGD17 per month. Confirm now so I have time to prepare your next calendar before the new solar month starts.

[Continue for SGD17 per month]

SGD0 is due when you confirm. Your first SGD17 payment is scheduled for 5 January 2027 at 10:05 pm Singapore time, when your free Geng Zi access ends.

Jeff

### 4. C5 replacement · Two days before expiry · 3 January

**Subject:** Two days left to keep your personal calendar going

Hi [first name],

Your Geng Zi trial ends on 5 January at 10:05 pm Singapore time. If you’d like me to prepare next month’s personal dates and Qimen guidance, confirm today so I can get started.

[Continue for SGD17 per month]

You’ll pay SGD0 today. The first SGD17 payment is scheduled for 5 January at 10:05 pm Singapore time. If you stop after the trial, your personalised calendar access ends automatically.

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
- Use the C4 and C5 replacements above only for participants with a confirmed Geng Zi trial and a personal continuation link. These are the 29 December and 3 January reminders for either entry path. A report buyer with no Geng Zi trial is ineligible for continuation reminders. Use one continuation series per participant. The older half-price emails belong to the existing offer.
- Stripe will normally renew a monthly subscription on the billing anniversary. The first charge aligns with this solar-month boundary. Keeping future billing aligned to changing solar boundaries would require a separate design.
- Proposed dates apply only to the initial Geng Zi cohort. Add the actual secure intake, report, portal and continuation links before enabling either sequence.
