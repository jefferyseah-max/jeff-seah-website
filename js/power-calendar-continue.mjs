const button = document.getElementById('continue');
const status = document.getElementById('status');
const messages = {
  'not-open': 'Continuation opens on 29 December, Singapore time.',
  closed: 'The advance subscription window has ended.',
  'last-minute': 'There’s too little time to open a new advance checkout before the month ends.',
  confirmed: 'You’ve already confirmed your continuation.',
  unavailable: 'Checkout is temporarily unavailable. Please try again or contact Jeff.',
  invalid: 'This page is reserved for existing members.',
};

const terms = document.getElementById('terms');
const firstBill = Date.parse('2027-01-05T22:05:00+08:00');
const currentInvite = () => new URLSearchParams(location.hash.slice(1)).get('invite');
let generation = 0;
let activeInvite = null;

function refresh() {
  generation++;
  const invite = currentInvite();
  const invited = invite && invite.length <= 400 && /^[\w-]+\.[\w-]{43}$/.test(invite);
  const closed = Date.now() >= firstBill;
  activeInvite = invited && !closed ? invite : null;
  terms.hidden = !activeInvite;
  button.disabled = !activeInvite;
  if (activeInvite) status.textContent = '';
  else if (invited && closed) status.textContent = messages.closed;
  else if (new URLSearchParams(location.search).get('returned') === '1')
    status.textContent = 'Any signup is subject to confirmation by Stripe. This page does not confirm a payment.';
  else status.textContent = 'This page is reserved for existing members. If you have an invitation, reopen the original link in your email.';
}
refresh();
window.addEventListener('hashchange', refresh);
window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });

button.addEventListener('click', async () => {
  if (!activeInvite || button.disabled) return;
  if (activeInvite !== currentInvite() || Date.now() >= firstBill) return refresh();
  const invite = activeInvite;
  const started = generation;
  button.disabled = true;
  status.textContent = 'Opening Stripe…';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('/api/power-calendar-continue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invite }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (started !== generation || invite !== currentInvite()) return;
    if (response.ok && result.status === 'checkout' && new URL(result.url).origin === 'https://checkout.stripe.com') {
      if (Date.now() >= firstBill) return refresh();
      location.assign(result.url);
      setTimeout(() => {
        if (started !== generation || invite !== currentInvite()) return;
        if (Date.now() >= firstBill) return refresh();
        status.textContent = 'If Stripe did not open, try again.';
        button.disabled = false;
      }, 12000);
      return;
    }
    if (['confirmed', 'closed', 'invalid', 'last-minute'].includes(result.status)) {
      activeInvite = null;
      terms.hidden = true;
      status.textContent = messages[result.status];
      return;
    }
    status.textContent = result.status === 'not-open' ? messages['not-open'] : messages.unavailable;
  } catch {
    if (started !== generation || invite !== currentInvite()) return;
    status.textContent = messages.unavailable;
  } finally {
    clearTimeout(timer);
  }
  if (Date.now() >= firstBill) return refresh();
  button.disabled = false;
});
