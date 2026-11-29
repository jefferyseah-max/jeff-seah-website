import { openContinuation, readContinuationInvite } from '../lib/geng-zi-continuation.mjs';

const reply = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
});

export async function POST(request) {
  const { GENG_ZI_CHECKOUT_KEY: apiKey, GENG_ZI_INVITE_SECRET: secret, GENG_ZI_MONTHLY_PRICE_ID: priceId } = process.env;
  if (!apiKey || !secret || !priceId) return reply({ status: 'unavailable' }, 503);

  let invite;
  try {
    const raw = await request.text();
    if (raw.length > 1024) return reply({ status: 'invalid' }, 400);
    invite = readContinuationInvite(JSON.parse(raw).invite, secret);
  } catch {
    return reply({ status: 'invalid' }, 400);
  }
  if (!invite) return reply({ status: 'invalid' }, 403);

  try {
    return reply(await openContinuation({ ...invite, apiKey, priceId, now: Math.floor(Date.now() / 1000) }));
  } catch {
    console.error('Geng Zi continuation Checkout could not be verified.');
    return reply({ status: 'unavailable' }, 502);
  }
}
