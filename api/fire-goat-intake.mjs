import {submitAnnualIntake} from './annual-intake.mjs';
import {validateAnnualIntake} from '../js/annual-intake.mjs';
import {FIRE_GOAT_OFFER, readFireGoatOrder} from '../lib/fire-goat-order.mjs';
import {liveIntakeReady} from '../lib/launch-intake.mjs';

const reply = (data, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});

export async function GET() {
  const { FIRE_GOAT_CHECKOUT_URL: checkout, STRIPE_FIRE_GOAT_PAYMENT_LINK_ID: linkId, STRIPE_FIRE_GOAT_READ_KEY, STRIPE_API_KEY, POWER_CALENDAR_TRIAL_INTAKE_SECRET } = process.env;
  if (!/^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(checkout || '') ||
      !/^plink_[A-Za-z0-9]+$/.test(linkId || '') || !(STRIPE_FIRE_GOAT_READ_KEY || STRIPE_API_KEY) || !await liveIntakeReady(POWER_CALENDAR_TRIAL_INTAKE_SECRET)) return reply({ checkout: null });
  return reply({ checkout });
}

export async function POST(request) {
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 96000) return reply({error: 'Submission too large.'}, 413);
    body = JSON.parse(raw);
    if (!body || !['verify', 'submit'].includes(body.action)) throw Error('Invalid request');
  } catch {
    return reply({error: 'Please check your form details.'}, 400);
  }

  let order;
  try {
    order = await readFireGoatOrder(body.sessionId, {
      apiKey: process.env.STRIPE_FIRE_GOAT_READ_KEY || process.env.STRIPE_API_KEY,
      linkId: process.env.STRIPE_FIRE_GOAT_PAYMENT_LINK_ID,
    });
  } catch {
    return reply({error: 'Payment verification is temporarily unavailable. Please try again or email me.'}, 503);
  }
  if (!order) return reply({error: 'I couldn’t verify your Fire Goat Outlook payment. Open the confirmation link from your completed checkout or email me.'}, 404);
  if (body.action === 'verify') return reply({verified: true, amount: order.amount_total, currency: order.currency.toUpperCase(), live: order.livemode === true});
  if (order.livemode !== true) return reply({error: 'Test checkouts cannot submit report details.'}, 403);
  const orderVerificationSecret = process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET;
  if (!orderVerificationSecret) return reply({error: 'The report details form is temporarily unavailable. Please try again or email me.'}, 503);

  const customerEmail = order.customer_details?.email || order.customer_email || '';
  const emailMatches = typeof body.intake?.email === 'string' && customerEmail && body.intake.email.trim().toLowerCase() === customerEmail.trim().toLowerCase();
  if (!emailMatches) return reply({error: 'Enter the email address you used at Stripe checkout.'}, 400);
  const intake = {
    ...body.intake,
    product: '2027-annual-outlook',
    type: undefined,
    edition: 'simplified',
    paid: true,
    stripeSessionId: order.id,
    orderOffer: FIRE_GOAT_OFFER,
    orderVerificationSecret,
  };
  try {
    validateAnnualIntake(intake);
    if (intake.focalQuestions.length !== 1) throw Error('Expected one focus question');
  } catch {
    return reply({error: 'Please check your form details.'}, 400);
  }
  try {
    return reply(await submitAnnualIntake(intake));
  } catch {
    return reply({error: 'We could not confirm that your details were saved. Please retry.'}, 502);
  }
}
