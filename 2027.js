// Shared navigation, contact links, and animations for intake and legal pages.

document.documentElement.classList.add('js');

// -- Nav scroll state --
const nav = document.getElementById('nav');
if (nav) {
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 80);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

// -- Mobile menu --
const navToggle = document.querySelector('.nav-toggle');
const navMenu = document.getElementById('navMenu');
if (navToggle && navMenu) {
  const setMenu = (open) => {
    navMenu.classList.toggle('open', open);
    nav.classList.toggle('menu-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
  };
  navToggle.addEventListener('click', () => setMenu(!navMenu.classList.contains('open')));
  navMenu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', (e) => {
    if (navMenu.classList.contains('open') && !nav.contains(e.target) && !navMenu.contains(e.target)) setMenu(false);
  });
}

// -- Seal sheen: one sweep after the page has finished loading --
const sheen = document.querySelector('[data-sheen]');
if (sheen) {
  const sweep = () => setTimeout(() => sheen.classList.add('is-sweeping'), 900);
  if (document.readyState === 'complete') sweep(); else window.addEventListener('load', sweep, { once: true });
}

// -- Contact link: the address is never in the HTML (Jeff, 2026-09-30: bots scrape it).
// A [data-mail] link builds the mailto on click and shows the address for copying.
document.querySelectorAll('[data-mail]').forEach(a => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    const addr = ['coaching', 'jeffseah.rocks'].join('@');
    const subject = a.dataset.mailSubject ? '?subject=' + encodeURIComponent(a.dataset.mailSubject) : '';
    a.href = 'mailto:' + addr + subject;
    a.textContent = addr;
    window.location.href = a.href;
  });
});

// -- FAQ accordion (one open at a time, with disclosure semantics) --
document.querySelectorAll('.faq-card').forEach((card, i) => {
  const btn = card.querySelector('.faq-q');
  const panel = card.querySelector('.faq-a');
  if (!btn || !panel) return;
  const id = panel.id || `faq-panel-${i + 1}`;
  panel.id = id;
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', id);
  btn.addEventListener('click', () => {
    const isOpen = card.classList.contains('open');
    document.querySelectorAll('.faq-card.open').forEach(c => {
      c.classList.remove('open');
      c.querySelector('.faq-q').setAttribute('aria-expanded', 'false');
    });
    if (!isOpen) {
      card.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
    }
  });
});

// -- Scroll reveal (content is visible without JS; the js class enables the hidden state) --
const revealEls = document.querySelectorAll('.reveal');
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduceMotion || !('IntersectionObserver' in window)) {
  revealEls.forEach(el => el.classList.add('visible'));
} else if (revealEls.length) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('visible'); observer.unobserve(e.target); }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
  revealEls.forEach(el => observer.observe(el));
}

// -- Hero Luopan: pause its animation while the hero is offscreen --
const hero2027 = document.querySelector('.hero-2027');
if (hero2027 && 'IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    entries.forEach(e => hero2027.classList.toggle('is-paused', !e.isIntersecting));
  }, { threshold: 0 }).observe(hero2027);
}
