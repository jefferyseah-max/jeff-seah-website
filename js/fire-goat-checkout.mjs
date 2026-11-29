const button = document.querySelector('button[data-outlook-tier="simplified"]');
if (button && location.hostname === 'www.jeffseah.rocks') {
  try {
    const response = await fetch('/api/fire-goat-intake', { signal: AbortSignal.timeout(5000) });
    const { checkout } = await response.json();
    if (response.ok && /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(checkout || '')) {
      const link = document.createElement('a');
      link.href = checkout;
      link.className = button.className;
      link.dataset.outlookTier = 'simplified';
      link.textContent = 'Get my 2027 Outlook';
      button.replaceWith(link);
    }
  } catch {
    // Keep the fallback button disabled while checkout configuration is unavailable.
  }
}
