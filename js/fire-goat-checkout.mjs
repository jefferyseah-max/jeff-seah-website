const offer = document.querySelector('[data-black-friday-offer]');
const countdown = offer?.querySelector('[data-black-friday-countdown]');
if (countdown) {
  const deadline = Date.parse('2026-12-07T00:00:00+08:00');
  const updateCountdown = () => {
    const seconds = Math.ceil((deadline - Date.now()) / 1000);
    offer.hidden = seconds <= 0;
    if (offer.hidden) return false;

    const days = Math.floor(seconds / 86400);
    const hours = Math.floor(seconds / 3600) % 24;
    const minutes = Math.floor(seconds / 60) % 60;
    countdown.textContent = `${days}d ${hours}h ${minutes}m ${seconds % 60}s left`;
    return true;
  };

  if (updateCountdown()) {
    const timer = setInterval(() => {
      if (!updateCountdown()) clearInterval(timer);
    }, 1000);
  }
}

const button = document.querySelector('button[data-outlook-tier="simplified"]');
if (button && location.hostname === 'www.jeffseah.rocks') {
  try {
    const response = await fetch('/api/fire-goat-intake', { signal: AbortSignal.timeout(9000) });
    const { checkout } = await response.json();
    if (response.ok && /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(checkout || '')) {
      const link = document.createElement('a');
      link.href = checkout;
      link.className = button.className;
      link.dataset.outlookTier = 'simplified';
      link.textContent = 'Get my 2027 Outlook · S$38';
      button.replaceWith(link);
    }
  } catch {
    // Keep the fallback button disabled while checkout configuration is unavailable.
  }
}
