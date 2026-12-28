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
    assert.equal(redirects.find(r=>r.source==='/'+page+'/')?.destination,'/#pricing');
    assert.match(read(page+'.html'), /href="\/#pricing"/);
  }
  assert.match(home, /id="pricing"/);
});

test('Only an invite-shaped fragment shows terms, with no requests on load', () => {
  assert.match(read('power-calendar-continue.html'), /<div id="terms" hidden>[^]*?<button[^>]*id="continue"[^]*?<\/button>\s*<\/div>/);
  const code = read('js/power-calendar-continue.mjs');
  const fragment = '#invite=sample.' + 'x'.repeat(43);
  assert.doesNotMatch(code, /[\u00e2\ufffd]/);
  let now=Date.parse('2026-12-30T00:00:00+08:00');
  const handlers={};
  const elements = {terms:{hidden:true},status:{},continue:{addEventListener(name,handler){handlers[name]=handler}}};
  const location={hash:'',search:''};
  const context={location,URLSearchParams,Date:{now:()=>now,parse:Date.parse},document:{getElementById:id=>elements[id]},window:{addEventListener:(name,handler)=>{handlers[name]=handler}}};
  vm.runInNewContext(code,context);
  assert.equal(elements.terms.hidden,true);
  for (const [hash,search,hidden] of [['','',true],['#invite=bad','',true],[fragment,'',false],['','?returned=1',true],[fragment,'?returned=1',false]]) {
    Object.assign(location,{hash,search});
    handlers.hashchange();
    assert.equal(elements.terms.hidden,hidden);
    assert.equal(elements.continue.disabled,hidden);
    if (search && !hash) assert.match(elements.status.textContent,/Stripe/);
  }
  elements.continue.disabled=true;
  handlers.pageshow({persisted:true});
  assert.equal(elements.continue.disabled,false);
  now=Date.parse('2027-01-05T22:05:00+08:00');
  handlers.pageshow({persisted:true});
  assert.equal(elements.terms.hidden,true);
  assert.equal(elements.continue.disabled,true);
});

test('Private checkout hides completed or refused invitations and allows temporary retries', async () => {
  const code=read('js/power-calendar-continue.mjs');
  for (const status of ['invalid','closed','confirmed','last-minute','not-open','unavailable','checkout']) {
    const events={}, terms={hidden:true}, message={}, button={addEventListener:(n,h)=>{events[n]=h}};
    const timers=new Map();
    const location={hash:'#invite=sample.'+'x'.repeat(43),search:'',assign:url=>{assert.equal(url,'https://checkout.stripe.com/example')}};
    vm.runInNewContext(code,{
      location, URLSearchParams, URL, AbortController,
      Date:{now:()=>Date.parse('2026-12-31T00:00:00+08:00'),parse:Date.parse},
      document:{getElementById:id=>({terms,status:message,continue:button})[id]},
      window:{addEventListener:(n,h)=>{events[n]=h}},
      setTimeout:(fn,ms)=>{timers.set(ms,fn);return ms}, clearTimeout:ms=>timers.delete(ms),
      fetch:async()=>({ok:true,json:async()=>({status,url:'https://checkout.stripe.com/example'})})
    });
    await events.click();
    assert.equal(timers.has(30000),false);
    if (status==='checkout') {
      assert.equal(button.disabled,true);
      timers.get(12000)();
    }
    const terminal=['invalid','closed','confirmed','last-minute'].includes(status);
    assert.equal(terms.hidden,terminal);
    assert.equal(button.disabled,terminal);
    assert.ok(message.textContent);
  }
});
