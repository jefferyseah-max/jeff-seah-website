const form = document.getElementById('trialForm');
const fields = form.elements;
const button = form.querySelector('button[type="submit"]');
const status = document.getElementById('trialStatus');
const success = document.getElementById('trialSuccess');
const preview = ['localhost', '127.0.0.1'].includes(location.hostname) || location.hostname.endsWith('.vercel.app');
const source = new URLSearchParams(location.search).get('source');
let pending;

if (preview) {
  status.textContent = 'Preview only. Your details will not be sent or saved.';
  button.textContent = 'Preview trial request';
}

fields.birthTimeUnknown.addEventListener('change', () => {
  fields.birthTime.disabled = fields.birthTimeUnknown.checked;
  fields.birthTime.required = !fields.birthTimeUnknown.checked;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (preview) {
    status.textContent = 'Preview complete. No details were sent or saved.';
    return;
  }
  const details = Object.fromEntries(new FormData(form));
  details.birthTimeUnknown = fields.birthTimeUnknown.checked;
  details.consent = fields.consent.checked;
  details.source = source;
  const signature = JSON.stringify(details);
  if (pending?.signature !== signature) pending = { signature, requestId: crypto.randomUUID() };

  button.disabled = true;
  status.textContent = 'Saving your request…';
  try {
    const response = await fetch('/api/power-calendar-trial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...details, requestId: pending.requestId }),
      signal: AbortSignal.timeout(30000),
    });
    const receipt = await response.json();
    if (!response.ok || receipt.saved !== true || receipt.requestId !== pending.requestId) {
      throw Error('Could not confirm trial request');
    }
    form.reset();
    form.hidden = true;
    const confirmUrl = new URL('/members/trial-auth', 'https://reports.jeffseah.rocks');
    confirmUrl.searchParams.set('geng_zi', receipt.requestId);
    document.getElementById('trialConfirm').href = confirmUrl.href;
    success.hidden = false;
    success.focus();
  } catch {
    status.textContent = 'We could not confirm your request. Please try again.';
    button.disabled = false;
  }
});
