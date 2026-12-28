import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const home = read('index.html');

test('Monthly report plans start at 297, the separate 197 session stays', () => {
  const pricing = home.split('id="pricing"')[1].split('</section>')[0];
  assert.deepEqual([...pricing.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map(m=>m[1]),
    ['Calendar + Premium','Calendar + Coaching']);
  assert.deepEqual([...pricing.matchAll(/<\/span>(\d{3})<span/g)].map(m=>m[1]), ['297','497']);
  assert.deepEqual([...pricing.matchAll(/https:\/\/buy\.stripe\.com\/\w+(bwk\d+)\?/g)].map(m=>m[1]), ['bwk07','bwk08']);
  assert.match(home, /From USD 297\/mo/);
  assert.match(pricing, /Single Session is USD 197.*href="\/book"/);
  assert.match(read('book.html'), /Book my session.*USD 197/);
  assert.match(pricing, /billing\.stripe\.com/);
  assert.doesNotMatch(home, /tong\s*shu|free trial|start free|30 days free|197\/mo|calendar \+ brief/i);
});

test('No trial or continuation pitch on sales pages, including mobile and exit prompts', () => {
  for (const page of ['index','2027','book','fire-goat','power-calendar','power-calendar-trial']) {
    assert.doesNotMatch(read(page+'.html'), /exit-offer|data-xo-|pc-band|SGD\s*17\b|30-day free|bwk0[56]\?|href="\/power-calendar|free Geng Zi|trialForm/i, page);
  }
  for (const page of ['welcome','terms','privacy','2027-next'])
    assert.doesNotMatch(read(page+'.html'),/href="\/power-calendar/);
  assert.doesNotMatch(read('sitemap.xml'), /\/power-calendar/);
  assert.match(read('welcome.html'), /97-portal-trial/);
});

test('Both legacy landing pages lead to a working pricing anchor', () => {
  const {redirects}=JSON.parse(read('vercel.json'));
  for (const page of ['power-calendar','power-calendar-trial']) {
    assert.equal(redirects.find(r=>r.source==='/'+page)?.destination,'/#pricing');
    assert.match(read(page+'.html'), /href="\/#pricing"/);
  }
  assert.match(home, /id="pricing"/);
});

test('Only an invite-shaped fragment shows terms, with no requests on load', () => {
  assert.match(read('power-calendar-continue.html'), /<div id="terms" hidden>[^]*?<button[^>]*id="continue"[^]*?<\/button>\s*<\/div>/);
  const code = read('js/power-calendar-continue.mjs');
  const fragment = '#invite=sample.' + 'x'.repeat(43);
  for (const [hash,search,hidden] of [['','',true],['#invite=bad','',true],[fragment,'',false],[fragment,'?returned=1',true]]) {
    const elements = {terms:{hidden:true},status:{},continue:{addEventListener(){}}};
    vm.runInNewContext(code,{location:{hash,search},URLSearchParams,document:{getElementById:id=>elements[id]}});
    assert.equal(elements.terms.hidden,hidden);
    if (search) assert.match(elements.status.textContent,/Stripe/);
  }
});
