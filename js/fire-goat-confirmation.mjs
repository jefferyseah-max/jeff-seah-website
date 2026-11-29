const url = new URL(location.href);
const sessionId = url.searchParams.get('session_id') || history.state?.fireGoatSessionId || '';
const status = document.getElementById('paymentStatus');
const form = document.getElementById('intakeForm');
if (url.searchParams.has('session_id')) {
  url.searchParams.delete('session_id');
  history.replaceState({fireGoatSessionId: sessionId}, '', url);
}

function recordAfterMeasurementLoads(receipt) {
  const script = document.createElement('script');
  script.src = '/js/measure.js';
  script.onload = () => recordPurchase(receipt);
  document.head.append(script);
}

function recordPurchase(receipt) {
  if (!receipt.live) return;
  const key = 'js_paid_' + sessionId;
  try { if (localStorage.getItem(key)) return; } catch { /* Event ID provides a stable deduplication key. */ }
  if (window.va) window.va('event', {name: 'Purchase', data: {price: receipt.amount / 100, product: 'fire-goat-simplified'}});
  if (window.oaiq) {
    window.oaiq('measure', 'order_created', {
      type: 'contents',
      amount: receipt.amount,
      currency: receipt.currency,
      contents: [{id: 'outlook-2027-simplified', name: '2027 Fire Goat Outlook, Personal Roadmap Edition', content_type: 'product', quantity: 1}],
    }, {event_id: sessionId});
  }
  try { localStorage.setItem(key, '1'); } catch { /* Storage may be unavailable. */ }
}

try {
  const response = await fetch('/api/fire-goat-intake', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'verify', sessionId}),
    signal: AbortSignal.timeout(15000),
  });
  const receipt = await response.json();
  if (!response.ok || receipt.verified !== true) throw Error(receipt.error || 'We could not verify payment.');
  status.textContent = receipt.live ? 'Payment confirmed. Please enter your report details below.' : 'Test payment verified. Intake is disabled for test payments.';
  if (receipt.live) {
    form.dataset.sessionId = sessionId;
    form.removeAttribute('hidden');
    recordAfterMeasurementLoads(receipt);
  }
} catch (error) {
  status.textContent = error.message || 'Payment verification is temporarily unavailable. Please retry.';
}
