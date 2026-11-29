// Runs docs/intake/Code.gs (the Apps Script) in a sandbox with fake Google services, so its
// Encharge wiring is tested before it is pasted into the live script.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {annualIntake,localClockIntake} from './fixtures/annual-intake.mjs';
import {ANNUAL_COLUMNS} from '../js/annual-intake.mjs';

const source = fs.readFileSync(new URL('../docs/intake/Code.gs', import.meta.url), 'utf8');
const ANNUAL = ['receivedAt', 'submittedAt', 'name', 'email', 'calendarEmail', 'birthDate', 'birthTime', 'birthTimeUnknown', 'birthCity', 'gender', 'workType', 'decisions', 'edition', 'paid', 'stripeSessionId', 'status'];

function sandbox({ key = 'wk', enchargeCode = 200, rows = {}, properties = {} } = {}) {
  const tabs = {};
  const fetched = [];
  const mails = [];
  const makeSheet = name => {
    const data = rows[name] ? rows[name].map(r => [...r]) : [];
    let maxColumns=26;
    return tabs[name] = {
      data,
      appendRow: r => data.push(r),
      setFrozenRows: () => {},
      getDataRange: () => ({ getValues: () => {const width=Math.max(0,...data.map(r=>r.length));return data.map(r=>Array.from({length:width},(_,i)=>r[i]??''));} }),
      getLastRow: () => data.length,
      getMaxColumns: () => maxColumns,
      insertColumnsAfter: (after,count) => { assert.equal(after,maxColumns);maxColumns+=count; },
      getRange: (r, c, height=1, width=1) => ({
        setNumberFormat: () => {},
        setValue: v => { data[r - 1][c - 1] = v; },
        setValues: values => {assert.equal(values.length,height);values.forEach((row,i)=>{assert.equal(row.length,width);data[r+i-1]||=[];row.forEach((v,j)=>data[r+i-1][c+j-1]=v);});},
        getValues: () => Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>data[r+i-1]?.[c+j-1]??'')),
      }),
    };
  };
  Object.keys(rows).forEach(makeSheet);
  const ctx = {
    console: {log() {},error() {}},
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => tabs[n] || null, insertSheet: makeSheet }), flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    MailApp: { sendEmail: m => mails.push(m), getRemainingDailyQuota: () => 100 },
    PropertiesService: { getScriptProperties: () => ({ getProperty: name => properties[name] ?? key, setProperty: (name, value) => { properties[name] = value; } }) },
    UrlFetchApp: { fetch: (url, opt) => { fetched.push({ url, token: opt.headers['X-Encharge-Token'], body: JSON.parse(opt.payload) }); return { getResponseCode: () => enchargeCode, getContentText: () => '' }; } },
    Utilities: { formatDate: (d, tz, fmt) => (fmt==='yyyy-MM-dd'?d.toISOString().slice(0,10):fmt.startsWith('yyyy') ? d.toISOString().slice(0, 16).replace('T', ' ') : `due:${d.toISOString().slice(0, 10)}`) },
    ContentService: { createTextOutput: s => ({ setMimeType: () => JSON.parse(s) }), MimeType: { JSON: 'json' } },
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  const post = obj => ctx.doPost({ postData: { contents: JSON.stringify(obj) } });
  return { post, tabs, fetched, mails, ctx };
}

const intake = {
  product: '2027-annual-outlook', name: 'Jane Tan', email: 'jane@example.com', calendarEmail: '', birthDate: '1990-01-02',
  birthTime: '08:15', birthTimeUnknown: false, birthCity: 'Singapore', gender: 'female', workType: 'employed',
  decisions: 'Change jobs?', edition: 'advanced', consent: true, paid: true, stripeSessionId: 'cs_live_x', elapsedMs: 60000, website: '',
};

test('an Outlook intake is saved, emailed, and sent to Encharge without birth details', () => {
  const s = sandbox();
  assert.equal(s.post(intake).result, 'success');
  assert.equal(s.tabs['annual-2027'].data.length, 2);
  assert.equal(s.mails.length, 1);
  assert.deepEqual(s.fetched.map(f => f.body.name), ['identify', 'Intake Submitted']);
  const user = s.fetched[0].body.user;
  assert.equal(user.firstName, 'Jane');
  assert.equal(user.tags, 'intake-received,annual-intake');
  assert.equal(user.edition, 'advanced');
  assert.match(user.reportDue, /^due:\d{4}-\d{2}-\d{2}$/);
  assert.equal(s.fetched[0].token, 'wk');
  const text = JSON.stringify(s.fetched);
  for (const secret of ['1990-01-02', '08:15', 'Singapore', 'female', 'Change jobs']) assert.equal(text.includes(secret), false);
});

test('a monthly intake is tagged as monthly', () => {
  const s = sandbox();
  s.post({ ...intake, product: 'monthly-welcome', plan: '197' });
  assert.equal(s.fetched[0].body.user.tags, 'intake-received,monthly-intake');
  assert.equal(s.fetched[1].body.properties.plan, '197');
});

test('Simplified purchase intake retains its offer and notifies only the intake operator', () => {
  const s = sandbox();
  const submission = {...localClockIntake, orderOffer: 'fire-goat-simplified', paid: true, stripeSessionId: 'cs_live_synthetic', orderVerificationSecret: 'wk'};
  assert.equal(s.post({...submission, orderVerificationSecret: 'wrong'}).saved, undefined);
  assert.equal(s.post(submission).saved, true);
  const [header, row] = s.tabs['annual-2027'].data;
  assert.equal(row[header.indexOf('orderOffer')], 'fire-goat-simplified');
  assert.equal(s.mails.length, 1);
  assert.equal(s.fetched.length, 0);
});

test('a missing key or an Encharge failure keeps the row and emails Jeff the error', () => {
  for (const s of [sandbox({ key: null }), sandbox({ enchargeCode: 401 })]) {
    assert.equal(s.post(intake).result, 'error');
    assert.equal(s.tabs['annual-2027'].data.length, 2);
    assert.equal(s.mails[1], 'jefferyseah@gmail.com');
  }
});

test('v2 saved receipts survive CRM failure and alert the operator without inviting duplicates', () => {
  const s = sandbox({enchargeCode: 401});
  assert.equal(s.post(annualIntake).saved, true);
  assert.equal(s.mails.length, 2);
  assert.match(s.mails[1], /jefferyseah/);
  assert.equal(s.post(annualIntake).saved, true);
  assert.equal(s.tabs['annual-2027'].data.length, 2);
  assert.equal(s.mails.length, 2);
});

test('report-delivered marks the latest matching row and starts the after-delivery flow', () => {
  const old = ANNUAL.map(k => (k === 'email' ? 'JANE@example.com' : k === 'status' ? 'New' : ''));
  const latest = ANNUAL.map(k => (k === 'email' ? 'jane@example.com' : k === 'status' ? 'New' : ''));
  const s = sandbox({ rows: { 'annual-2027': [ANNUAL, old, latest] } });
  const res = s.post({ type: 'report-delivered', email: ' Jane@Example.com ', reportUrl: 'https://my.jeffseah.rocks/share/1' });
  assert.equal(res.result, 'success');
  assert.equal(res.row, 3);
  assert.match(s.tabs['annual-2027'].data[2][15], /^Delivered /);
  assert.equal(s.tabs['annual-2027'].data[1][15], 'New');
  assert.deepEqual(s.fetched.map(f => f.body.name), ['identify', 'Report Delivered']);
  assert.equal(s.fetched[0].body.user.reportUrl, 'https://my.jeffseah.rocks/share/1');
});

test('report-delivered refuses an email that never submitted an intake, and drops non-https links', () => {
  const row = ANNUAL.map(k => (k === 'email' ? 'jane@example.com' : ''));
  const s = sandbox({ rows: { 'annual-2027': [ANNUAL, row] } });
  assert.equal(s.post({ type: 'report-delivered', email: 'stranger@example.com' }).result, 'error');
  assert.equal(s.fetched.length, 0);
  s.post({ type: 'report-delivered', email: 'jane@example.com', reportUrl: 'javascript:alert(1)' });
  assert.equal('reportUrl' in s.fetched[0].body.user, false);
});
test('annual migration appends by header name, preserves existing rows and operator columns, and is idempotent',()=>{
  const headers=[...ANNUAL,'operatorNote'],old=headers.map(k=>k==='operatorNote'?'Keep me':k==='email'?'historical@example.invalid':'');
  const s=sandbox({rows:{'annual-2027':[headers,old]}});
  s.ctx.migrateAnnualIntake();s.ctx.migrateAnnualIntake();
  assert.deepEqual([...s.tabs['annual-2027'].data[0]],[...headers,...ANNUAL_COLUMNS]);
  assert.deepEqual(s.tabs['annual-2027'].data[1],old);
  assert.equal(s.post(annualIntake).saved,true);
  const saved=Object.fromEntries(s.tabs['annual-2027'].data[0].map((k,i)=>[k,s.tabs['annual-2027'].data[2][i]]));
  for(const key of ANNUAL_COLUMNS)assert.equal(saved[key],Array.isArray(annualIntake[key])?annualIntake[key].join('\n'):annualIntake[key]??'');
  assert.equal(saved.status,'New');assert.equal(saved.operatorNote,'');
  const crm=JSON.stringify(s.fetched);for(const value of ['Synthetic place','Synthetic transport','No health','Asia/Singapore','How can I'])assert.equal(crm.includes(value),false);
});
test('retries return a saved receipt without adding another row or resending notifications; conflicting IDs fail',()=>{
  const s=sandbox();s.post(annualIntake);assert.equal(s.post({...annualIntake,elapsedMs:80000}).intakeId,annualIntake.intakeId);
  assert.equal(s.tabs['annual-2027'].data.length,2);assert.equal(s.mails.length,1);assert.equal(s.fetched.length,2);
  assert.equal(s.post({...annualIntake,residenceCity:'Changed city'}).result,'error');assert.equal(s.tabs['annual-2027'].data.length,2);
});
test('new annual intake rejects ambiguous residence, invalid zones, oversized context and invalid lists before writing',()=>{
  for(const patch of [{residenceCity:''},{reportTimeZoneConfirmed:false},{reportTimeZone:'Not/AZone'},{reportTimeZone:'EST'},{contextObservedAt:'2026-02-30'},{exclusions:['x'.repeat(2001)]},{focalQuestions:Array(6).fill('Question')},{birthTime:'08:00',birthTimeUnknown:true}]){
    const s=sandbox();assert.equal(s.post({...annualIntake,...patch}).result,'error');assert.equal(s.tabs['annual-2027'],undefined);
  }
});
test('duplicate or missing legacy headers refuse migration without replacing data',()=>{
  for(const header of [[...ANNUAL,'status'],ANNUAL.filter(k=>k!=='paid')]){
    const s=sandbox({rows:{'annual-2027':[header]}});assert.equal(s.post(annualIntake).result,'error');assert.deepEqual(s.tabs['annual-2027'].data,[header]);
  }
});
test('operator QA uses its separate tab and sends no email or CRM events',()=>{
  const s=sandbox();s.ctx.Utilities.getUuid=()=>crypto.randomUUID();s.ctx.annualIntakeSelfTest();
  assert.equal(s.tabs['annual-2027-qa'].data.length,5);assert.equal(s.tabs['annual-2027'],undefined);assert.equal(s.mails.length,0);assert.equal(s.fetched.length,0);
});

test('local-clock orders save blank location fields and retry without duplicate notification',()=>{
  const s=sandbox();assert.equal(s.post(localClockIntake).saved,true);assert.equal(s.post(localClockIntake).saved,true);
  const saved=Object.fromEntries(s.tabs['annual-2027'].data[0].map((k,i)=>[k,s.tabs['annual-2027'].data[1][i]]));
  assert.equal(saved.reportTimeZoneSource,'local-clock-policy');assert.equal(saved.reportTimeZoneConfirmed,false);assert.equal(saved.residenceCity,'');assert.equal(saved.edition,'simplified');assert.equal(s.mails.length,1);
  const operator=sandbox();operator.ctx.Utilities.getUuid=()=>crypto.randomUUID();operator.ctx.annualLocalClockSelfTest();assert.equal(operator.tabs['annual-2027-qa'].data.length,2);assert.equal(operator.mails.length,0);assert.equal(operator.fetched.length,0);
});

test('no-card calendar trial saves one private lead and avoids report CRM', () => {
  const {post,tabs,fetched,mails} = sandbox();
  const detail = { type:'power-calendar-trial', secret:'wk', requestId:'aabbccdd-1234-4abc-8123-123456789abc',
    name:'Synthetic Lead', email:'calendar@example.invalid', birthDate:'1990-05-13', birthTime:'',
    birthTimeUnknown:true, birthCity:'Singapore', gender:'female', source:'fire_goat_footer', marketingConsent:false };
  assert.equal(post({...detail,secret:'invalid'}).saved, false);
  assert.equal(Object.keys(tabs).length, 0);
  assert.equal(post(detail).saved, true);
  assert.equal(post(detail).saved, true);
  assert.equal(post({...detail,marketingConsent:true}).saved, false);
  assert.equal(tabs['power-calendar-trial-leads'].data.length, 2);
  const [headers,row] = tabs['power-calendar-trial-leads'].data;
  assert.equal(row[headers.indexOf('marketingConsent')], false);
  assert.equal(row[headers.indexOf('status')], 'New');
  assert.deepEqual(fetched, []);
  assert.deepEqual(mails, []);
});

test('Geng Zi queues one continuation, gates T2 on owner verification, and sends pilot tags once', () => {
  const { post, tabs, fetched, ctx } = sandbox({ properties: {
    GENG_ZI_EMAIL_ENABLED: 'enabled', GENG_ZI_PILOT_EMAILS: 'lead@example.invalid owner@example.invalid',
  } });
  const requestId = 'aabbccdd-1234-4abc-8123-123456789abc';
  const intake = { type: 'power-calendar-trial', secret: 'wk', requestId, name: 'Synthetic Lead',
    email: 'lead@example.invalid', birthDate: '1990-05-13', birthCity: 'Singapore', marketingConsent: false };
  const confirmation = { type: 'geng-zi-continuation', secret: 'wk', requestId, customerId: 'cus_example',
    sessionId: 'cs_live_example', subscriptionId: 'sub_example' };
  assert.equal(post(intake).saved, true);
  assert.equal(post(intake).saved, true);
  ctx.syncGengZiPilotHandoffs();
  assert.equal(post(confirmation).saved, false);
  assert.equal(fetched.length, 1);
  const [header, row] = tabs['power-calendar-trial-leads'].data;
  row[header.indexOf('portalEmail')] = 'owner@example.invalid';
  row[header.indexOf('portalVerifiedAt')] = '2026-12-07T10:00:00+08:00';
  row[header.indexOf('stripeCustomerId')] = 'cus_example';
  ctx.syncGengZiPilotHandoffs();
  assert.equal(post({ ...confirmation, customerId: 'cus_other' }).saved, false);
  assert.equal(post(confirmation).saved, true);
  assert.equal(post(confirmation).saved, true);
  assert.equal(post({ ...confirmation, subscriptionId: 'sub_other' }).saved, false);
  assert.equal(tabs['power-calendar-trial-leads'].data[1][header.indexOf('nextCalendarStatus')], 'Queued');
  assert.deepEqual(fetched.map(entry => [entry.body.user.email, entry.body.user.tags]), [
    ['lead@example.invalid', 'geng-zi-intake-received'],
    ['owner@example.invalid', 'geng-zi-portal-ready'],
    ['owner@example.invalid', 'geng-zi-continuation-confirmed'],
  ]);
  assert.doesNotMatch(JSON.stringify(fetched), /1990-05-13|Singapore|cus_example|sub_example/);
});

test('Geng Zi transactional receipts send to the approved address once across request IDs', () => {
  const { post, tabs, fetched, mails } = sandbox({ properties: {
    GENG_ZI_EMAIL_ENABLED: 'enabled', GENG_ZI_EMAIL_CHANNEL: 'transactional', GENG_ZI_PILOT_EMAILS: 'owner@example.invalid',
  } });
  const intake = { type: 'power-calendar-trial', secret: 'wk', requestId: 'aabbccdd-1234-4abc-8123-123456789abc',
    name: 'Synthetic Lead', email: 'owner@example.invalid', birthDate: '1990-05-13', birthCity: 'Singapore', marketingConsent: false };
  assert.equal(post(intake).saved, true);
  assert.equal(post(intake).saved, true);
  assert.equal(post({ ...intake, requestId: 'aabbccdd-1234-4abc-8123-123456789abd' }).saved, true);
  assert.equal(post({ ...intake, requestId: 'aabbccdd-1234-4abc-8123-123456789abe', email: 'outside@example.invalid' }).saved, true);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'owner@example.invalid');
  assert.equal(mails[0].replyTo, 'coaching@jeffseah.rocks');
  assert.doesNotMatch(mails[0].body, /1990-05-13|Synthetic Lead/);
  assert.deepEqual(fetched, []);
  const [header, ...rows] = tabs['power-calendar-trial-leads'].data;
  assert.deepEqual(rows.map(row => row[header.indexOf('t1Status')]), ['Accepted', 'Duplicate email', 'Pending']);
});

test('open Geng Zi receipts are bounded and later sends require their milestones', () => {
  const day = new Date().toISOString().slice(0, 10);
  const properties = {
    GENG_ZI_EMAIL_ENABLED: 'enabled', GENG_ZI_EMAIL_CHANNEL: 'transactional', GENG_ZI_PUBLIC_EMAILS: 'enabled',
    GENG_ZI_DAILY_RECEIPTS: day + ':39',
  };
  const { post, tabs, mails, fetched, ctx } = sandbox({ properties });
  const intake = { type: 'power-calendar-trial', secret: 'wk', requestId: 'aabbccdd-1234-4abc-8123-123456789abc',
    name: 'Fictional Lead', email: 'fictional.lead+one@gmail.com' };
  assert.equal(post(intake).saved, true);
  assert.equal(post({ ...intake, requestId: 'aabbccdd-1234-4abc-8123-123456789abd', email: 'fictionallead+two@googlemail.com' }).saved, true);
  assert.equal(post({ ...intake, requestId: 'aabbccdd-1234-4abc-8123-123456789abe', email: 'another@example.invalid' }).saved, true);
  assert.equal(mails.length, 1);
  assert.equal(properties.GENG_ZI_DAILY_RECEIPTS, day + ':40');
  const [header, ...rows] = tabs['power-calendar-trial-leads'].data;
  assert.deepEqual(rows.map(row => row[header.indexOf('t1Status')]), ['Accepted', 'Duplicate email', 'Deferred (daily limit)']);
  ctx.syncGengZiPilotHandoffs();
  assert.equal(mails.length, 1);
  const ready = { type: 'geng-zi-portal-ready', secret: 'wk', requestId: intake.requestId, email: intake.email,
    contentHash: 'a'.repeat(64), verifiedAt: '2026-12-07T10:00:00+08:00' };
  assert.equal(post({ ...ready, email: 'wrong@example.invalid' }).saved, false);
  assert.equal(post(ready).emailStatus, 'Accepted');
  rows[0][header.indexOf('stripeCustomerId')] = 'cus_example';
  const continuation = { type: 'geng-zi-continuation', secret: 'wk', requestId: intake.requestId,
    customerId: 'cus_example', sessionId: 'cs_live_example', subscriptionId: 'sub_example' };
  assert.equal(post(continuation).saved, true);
  assert.equal(post(continuation).saved, true);
  assert.equal(mails.length, 3);
  assert.deepEqual(fetched, []);
});

test('Fire Goat sends each paid order email once and requires verified intake before ready', () => {
  const {post, tabs, mails, fetched} = sandbox();
  const sessionId = 'cs_live_synthetic12345', email = localClockIntake.email;
  const paid = {type:'fire-goat-paid',secret:'wk',sessionId,email};
  const ready = {...paid,type:'fire-goat-ready',reportUrl:'https://reports.jeffseah.rocks/members/portal/reports/fire-goat-2027/',reportSha256:'a'.repeat(64)};
  assert.equal(post({...paid,secret:'wrong'}).saved, false);
  assert.equal(post(ready).saved, false);
  assert.equal(post(paid).emailStatus, 'Accepted');
  assert.equal(post(paid).operatorEmailStatus, 'Accepted');
  assert.equal(post(ready).saved, false);
  assert.equal(mails.length, 2);
  assert.match(mails[0].body, /fire-goat-next\?session_id=cs_live_synthetic12345/);
  assert.equal(mails[1].subject, 'New paid Fire Goat order');
  assert.equal(mails[1].to, 'jefferyseah@gmail.com');
  assert.doesNotMatch(mails[1].body, /session_id=|cs_live_/);
  assert.equal(post({...localClockIntake,orderOffer:'fire-goat-simplified',orderVerificationSecret:'wk',paid:true,stripeSessionId:sessionId}).saved, true);
  assert.equal(post({...ready,email:'wrong@example.invalid'}).saved, false);
  assert.equal(post(ready).emailStatus, 'Accepted');
  assert.equal(post(ready).emailStatus, 'Accepted');
  assert.equal(post({...ready,reportSha256:'b'.repeat(64)}).saved, false);
  const [header,row] = tabs['annual-2027'].data;
  assert.match(row[header.indexOf('status')], /^Delivered /);
  assert.equal(mails.filter(message => message.subject === 'Your Simplified 2027 Outlook is here').length, 1);
  assert.equal(fetched.length, 0);
});
