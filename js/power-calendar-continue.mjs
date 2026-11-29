const invite = new URLSearchParams(location.hash.slice(1)).get('invite');
const returned = new URLSearchParams(location.search).get('returned') === '1';
const button = document.getElementById('continue');
const status = document.getElementById('status');
const messages = {
  'not-open': 'Continuation opens on 29 December, Singapore time.',
  closed: 'The advance subscription window has ended. Contact Jeff if you’d like to subscribe.',
  'last-minute': 'There’s too little time to open a new advance checkout before the month ends. Contact Jeff if you’d like to subscribe.',
  confirmed: 'You’ve already confirmed your continuation.',
  unavailable: 'Checkout is temporarily unavailable. Please try again or contact Jeff.',
  invalid: 'Please use the personal continuation link in your trial email.',
};

if (invite) {
  button.hidden = false;
} else {
  status.textContent = returned
    ? 'Thanks for returning from Stripe. Jeff will confirm your continuation once Stripe verifies your signup.'
    : 'Please use the personal continuation link in your trial email.';
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Opening Stripe…';
  try {
    const response = await fetch('/api/power-calendar-continue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invite }),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json();
    if (response.ok && result.status === 'checkout' && new URL(result.url).origin === 'https://checkout.stripe.com') {
      location.assign(result.url);
      return;
    }
    status.textContent = messages[result.status] || messages.unavailable;
  } catch {
    status.textContent = messages.unavailable;
  }
  button.disabled = false;
});
