import {fireGoatAmount, FIRE_GOAT_CUTOFF, FIRE_GOAT_PROMO_CENTS, FIRE_GOAT_REGULAR_CENTS} from './fire-goat-pricing.mjs';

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
updatePrice(fireGoatAmount());

let clockOffset = 0;
const offers = Array.from(document.querySelectorAll('[data-black-friday-offer]'), element => ({
  element,
  digits: Array.from(element.querySelectorAll('[data-countdown-value]')),
}));

if (offers.length) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const updateCountdown = () => {
    const seconds = Math.ceil((FIRE_GOAT_CUTOFF - (Date.now() + clockOffset)) / 1000);
    if (seconds <= 0) {
      offers.forEach(({element}) => { element.hidden = true; });
      updatePrice(FIRE_GOAT_REGULAR_CENTS);
      return false;
    }

    const values = [
      Math.floor(seconds / 86400),
      Math.floor(seconds / 3600) % 24,
      Math.floor(seconds / 60) % 60,
      seconds % 60,
    ].map(value => String(value).padStart(2, '0'));

    for (const {element, digits} of offers) {
      digits.forEach((digit, index) => {
        if (digit.textContent === values[index]) return;
        digit.textContent = values[index];
        if (!element.hidden && !reducedMotion.matches && digit.getClientRects().length) {
          digit.animate(
            [{ transform: 'translateY(55%)', opacity: 0.25 }, { transform: 'translateY(0)', opacity: 1 }],
            { duration: 280, easing: 'cubic-bezier(.2,.75,.3,1)' },
          );
        }
      });
      element.hidden = false;
    }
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
    const {checkout, amount, now} = await response.json();
    if (Number.isFinite(now)) clockOffset = now - Date.now();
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
