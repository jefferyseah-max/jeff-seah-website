import { INTAKE_ENDPOINT } from '../lib/signup-alert.mjs';
import { liveIntakeReady } from '../lib/launch-intake.mjs';

const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit + 1) : '';

export async function GET() {
  const ready = await liveIntakeReady(process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET);
  return reply({ ready }, ready ? 200 : 503);
}

export function trialDetails(input) {
  const name = text(input.name, 100);
  const email = text(input.email, 254).toLowerCase();
  const birthCity = text(input.birthCity, 180);
  const birthDate = text(input.birthDate, 10);
  const parsedDate = new Date(birthDate + 'T00:00:00Z');
  const birthTime = input.birthTimeUnknown === true ? '' : text(input.birthTime, 5);
  const requestId = text(input.requestId, 36);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && Number.isFinite(parsedDate.getTime()) &&
    parsedDate.toISOString().startsWith(birthDate) && parsedDate <= new Date();

  if (input.website || input.consent !== true || !name || name.length > 100 ||
      email.length > 254 || !/^[a-z0-9][^\s@,;<>"()\\:]*@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(email) ||
      !birthCity || birthCity.length > 180 || !validDate ||
      (input.birthTimeUnknown !== true && !/^(0\d|1\d|2[0-3]):[0-5]\d$/.test(birthTime)) ||
      !['female', 'male'].includes(input.gender) || !/^[a-f0-9-]{36}$/i.test(requestId)) {
    throw Error('Invalid trial details');
  }
  const source = ['fire_goat_exit', 'fire_goat_footer'].includes(input.source) ? input.source : 'direct';
  return { requestId, name, email, birthDate, birthTime, birthTimeUnknown: input.birthTimeUnknown === true,
    birthCity, gender: input.gender, source, marketingConsent: false };
}

export async function POST(request) {
  const secret = process.env.POWER_CALENDAR_TRIAL_INTAKE_SECRET;
  if (!secret) return reply({ saved: false }, 503);
  let details;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return reply({ saved: false }, 413);
    details = trialDetails(JSON.parse(raw));
  } catch {
    return reply({ saved: false }, 400);
  }

  try {
    const response = await fetch(INTAKE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ type: 'power-calendar-trial', secret, ...details }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw Error('Trial intake unavailable');
    const receipt = await response.json();
    if (receipt.saved !== true || receipt.requestId !== details.requestId) throw Error('Unconfirmed trial intake');
    return reply({ saved: true, requestId: details.requestId });
  } catch {
    console.error('Power Calendar trial intake could not be confirmed.');
    return reply({ saved: false }, 502);
  }
}
