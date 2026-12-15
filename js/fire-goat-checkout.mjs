import {FIRE_GOAT_PROMO_CENTS, FIRE_GOAT_REGULAR_CENTS} from './fire-goat-pricing.mjs';

const prices = document.querySelectorAll('[data-fire-goat-price]');
const valueAnchor = document.querySelector('[data-fire-goat-value]');
function updatePrice(amount) {
  for (const price of prices) price.textContent = (price.dataset.fireGoatPrice || '') + amount / 100;
  if (valueAnchor) {
    const monthlyCeiling = Math.floor(amount / 1200) + 1;
    valueAnchor.querySelector('[data-fire-goat-monthly-ceiling]').textContent = 'S$' + monthlyCeiling;
    valueAnchor.hidden = false;
  }
}
updatePrice(FIRE_GOAT_REGULAR_CENTS);

const button = document.querySelector('button[data-outlook-tier="simplified"]');
if (button && location.hostname === 'www.jeffseah.rocks') {
  try {
    const response = await fetch('/api/fire-goat-intake', { signal: AbortSignal.timeout(9000) });
    const {checkout, amount} = await response.json();
    if ([FIRE_GOAT_PROMO_CENTS, FIRE_GOAT_REGULAR_CENTS].includes(amount)) updatePrice(amount);
    if (response.ok && /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(checkout || '')) {
      const link = document.createElement('a');
      link.href = '/api/fire-goat-intake?checkout=1';
      link.className = button.className;
      link.dataset.outlookTier = 'simplified';
      link.append(...button.childNodes);
      button.replaceWith(link);
    }
  } catch {
    // Keep the fallback button disabled while checkout configuration is unavailable.
  }
  if (button.isConnected) document.querySelector('[data-checkout-status]').hidden = false;
}
