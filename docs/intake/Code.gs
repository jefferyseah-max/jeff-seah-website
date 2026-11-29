/**
 * jeffseah.rocks intake handler.
 * Serves /2027-next (2027 Annual Outlook buyers) and /welcome (monthly plan subscribers).
 * Bound to the Google Sheet "jeffseah.rocks Intake". Each product gets its own tab,
 * created with headers on first use. Jeff is emailed on every accepted submission.
 * Setup: docs/intake/INTAKE_SETUP.md. CRM (Encharge) wiring: docs/crm/ENCHARGE_CRM.md.
 */

const NOTIFY_EMAIL = 'jefferyseah@gmail.com';
const MIN_FILL_MS = 3000;
const MAX_FIELD = 2000;

const PRODUCTS = {
  '2027-annual-outlook': {
    tab: 'annual-2027',
    label: '2027 Annual Outlook',
    extra: ['workType', 'decisions', 'edition'],
  },
  'monthly-welcome': {
    tab: 'monthly-welcome',
    label: 'Monthly plan welcome',
    extra: ['plan'],
  },
};

const COMMON = ['receivedAt', 'submittedAt', 'name', 'email', 'calendarEmail', 'birthDate', 'birthTime',
  'birthTimeUnknown', 'birthCity', 'gender'];
const TAIL = ['paid', 'stripeSessionId', 'status'];
const ANNUAL_COLUMNS = ['intakeId','subjectName','residenceCity','residenceRegion','residenceCountry','reportTimeZone','reportTimeZoneConfirmed','reportTimeZoneSource','reportTimeZoneConfirmedAt','employmentStatus','careerFocus','contextObservedAt','circumstances','focalQuestions','exclusions','birthTimeZone','birthTimeConvention','orderOffer'];

function doGet() {
  return json({ result: 'ok', annualIntakeSchemaVersion: 2, gengZiWorkflowVersion: 1, fireGoatMailVersion: 1, feedbackNotificationVersion: 'annual-feedback-alert-v1', feedbackFormVersions: ['annual-feedback-form-v3'] });
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (data.type === 'geng-zi-probe') {
      const props = PropertiesService.getScriptProperties();
      const secret = props.getProperty('POWER_CALENDAR_TRIAL_INTAKE_SECRET');
      if (!secret || secret !== data.secret) return json({ authorized: false });
      return json({ authorized: true, publicTransactionalEmail: gengZiPublicTransactional(props) });
    }
    if (data.type === 'power-calendar-trial') return savePowerCalendarTrial(data);
    if (data.type === 'geng-zi-continuation') return recordGengZiContinuation(data);
    if (data.type === 'geng-zi-portal-ready') return recordGengZiReady(data);
    if (['fire-goat-paid', 'fire-goat-ready'].includes(data.type)) return fireGoatHandoff(data);
    if (data.type === 'annual-feedback') return annualFeedbackAlert(data);
    if (data.type === 'stripe-subscription') return stripeAlert(data);
    if (data.type === 'report-delivered') return reportDelivered(data);
    if (data.website && String(data.website).trim() !== '') return json({ result: 'ignored' });
    if (typeof data.elapsedMs === 'number' && data.elapsedMs < MIN_FILL_MS) return json({ result: 'ignored' });

    const product = PRODUCTS[data.product];
    if (!product) return json({ result: 'error', error: 'unknown product' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || ''))) return json({ result: 'error', error: 'bad email' });

    const isAnnual = data.product === '2027-annual-outlook';
    if (data.orderOffer === 'fire-goat-simplified') {
      const secret = PropertiesService.getScriptProperties().getProperty('POWER_CALENDAR_TRIAL_INTAKE_SECRET');
      if (!isAnnual || !secret || data.orderVerificationSecret !== secret || data.paid !== true ||
          !/^cs_live_[a-z0-9]+$/i.test(data.stripeSessionId || '') || data.edition !== 'simplified' || data.intakeSchemaVersion !== 2) {
        return json({ result: 'error', error: 'verified Fire Goat order required' });
      }
    }
    if (isAnnual && data.intakeSchemaVersion !== undefined) validateAnnual(data);
    let saved;
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      saved = saveIntake(data, product, product.tab);
    } finally {
      lock.releaseLock();
    }

    if (!saved.duplicate) {
      if (isAnnual && data.intakeSchemaVersion === 2) {
        // The receipt describes storage. A follow-up failure must not invite duplicate client submissions.
        const followUps = [function () { notify(product, saved.columns, saved.row); }];
        if (data.orderOffer !== 'fire-goat-simplified') followUps.push(function () { enchargeIntake(data, saved.row[saved.columns.indexOf('receivedAt')]); });
        followUps.forEach(function (followUp) {
          try { followUp(); } catch (followUpError) {
            console.error('Saved annual intake follow-up failed', data.intakeId, String(followUpError));
            try { MailApp.sendEmail(NOTIFY_EMAIL, 'jeffseah.rocks saved intake follow-up ERROR', 'Intake ID: '+data.intakeId+'\n'+String(followUpError)); }
            catch (alertError) { console.error('Follow-up error notification failed', String(alertError)); }
          }
        });
      } else {
        notify(product, saved.columns, saved.row);
        enchargeIntake(data, saved.row[saved.columns.indexOf('receivedAt')]);
      }
    }
    return json({ result: 'success', saved: true, intakeId: data.intakeId || '', intakeSchemaVersion: isAnnual && data.intakeSchemaVersion === 2 ? 2 : 1 });
  } catch (err) {
    // Never fail silently: tell Jeff, and let the page show its email fallback.
    try {
      MailApp.sendEmail(NOTIFY_EMAIL, 'jeffseah.rocks intake ERROR', String(err && err.stack || err));
    } catch (alertError) { console.error('Intake error notification failed', String(alertError)); }
    return json({ result: 'error', error: String(err) });
  }
}

// Lead requests are separate from paid report buyers and existing card-based trials.
const GENG_ZI_TAB = 'power-calendar-trial-leads';
const GENG_ZI_INTAKE = ['receivedAt', 'requestId', 'name', 'email', 'birthDate', 'birthTime', 'birthTimeUnknown', 'birthCity', 'gender', 'source', 'marketingConsent', 'status'];
const GENG_ZI_HANDOFF = ['portalEmail', 'portalVerifiedAt', 'stripeCustomerId', 'continuationSessionId', 'stripeSubscriptionId', 'nextCalendarStatus', 't1Status', 't2Status', 't6Status'];
const GENG_ZI_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const GENG_ZI_EMAIL = /^[a-z0-9][^\s@,;<>"()\\:]*@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i;
const GENG_ZI_DAILY_RECEIPT_LIMIT = 40;

function gengZiSheet() {
  return sheetFor(GENG_ZI_TAB, GENG_ZI_INTAKE.slice(), GENG_ZI_HANDOFF);
}

function savePowerCalendarTrial(data) {
  const secret = PropertiesService.getScriptProperties().getProperty('POWER_CALENDAR_TRIAL_INTAKE_SECRET');
  if (!secret || data.secret !== secret || !GENG_ZI_ID.test(data.requestId || '')) return json({ saved: false });

  const fields = GENG_ZI_INTAKE.slice(1, -1);
  const details = fields.map(function (field) { return clean(data[field]); });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = gengZiSheet();
    const rows = sheet.getDataRange().getValues();
    const columns = rows[0];
    const idColumn = columns.indexOf('requestId');
    const existing = rows.findIndex(function (row, index) { return index > 0 && row[idColumn] === data.requestId; });
    if (existing > 0) {
      const matches = details.every(function (value, index) { return String(rows[existing][columns.indexOf(fields[index])]) === String(value); });
      if (matches) syncGengZiEmail(sheet, columns, rows[existing], existing + 1, 't1');
      return json({ saved: matches, requestId: data.requestId });
    }
    const rowNumber = sheet.getLastRow() + 1;
    const target = sheet.getRange(rowNumber, 1, 1, columns.length);
    const initial = { receivedAt: new Date().toISOString(), status: 'New', t1Status: 'Pending' };
    fields.forEach(function (field, index) { initial[field] = details[index]; });
    const row = columns.map(function (field) { return initial[field] ?? ''; });
    target.setNumberFormat('@');
    target.setValues([row]);
    const stored = target.getValues()[0];
    if (row.some(function (value, index) { return String(stored[index]) !== String(value); })) throw Error('Power Calendar trial could not be verified');
    syncGengZiEmail(sheet, columns, stored, rowNumber, 't1');
    return json({ saved: true, requestId: data.requestId });
  } finally {
    lock.releaseLock();
  }
}

function recordGengZiContinuation(data) {
  const secret = PropertiesService.getScriptProperties().getProperty('POWER_CALENDAR_TRIAL_INTAKE_SECRET');
  if (!secret || data.secret !== secret || !GENG_ZI_ID.test(data.requestId || '') ||
      !/^cus_[a-z0-9]+$/i.test(data.customerId || '') || !/^cs_live_[a-z0-9]+$/i.test(data.sessionId || '') ||
      !/^sub_[a-z0-9]+$/i.test(data.subscriptionId || '')) return json({ saved: false });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = gengZiSheet();
    const [columns, ...rows] = sheet.getDataRange().getValues();
    const index = rows.findIndex(function (row) { return row[columns.indexOf('requestId')] === data.requestId; });
    if (index < 0) return json({ saved: false, reason: 'unknown-trial' });
    const row = rows[index];
    const get = function (key) { return row[columns.indexOf(key)]; };
    if (get('stripeCustomerId') !== data.customerId || !get('portalVerifiedAt') ||
        (get('continuationSessionId') && get('continuationSessionId') !== data.sessionId) ||
        (get('stripeSubscriptionId') && get('stripeSubscriptionId') !== data.subscriptionId)) {
      return json({ saved: false, reason: 'trial-match-required' });
    }
    if (!get('continuationSessionId')) {
      const next = { continuationSessionId: data.sessionId, stripeSubscriptionId: data.subscriptionId, nextCalendarStatus: 'Queued', t6Status: 'Pending' };
      const updated = columns.map(function (key, column) { return next[key] ?? row[column]; });
      sheet.getRange(index + 2, 1, 1, columns.length).setValues([updated]);
      syncGengZiEmail(sheet, columns, updated, index + 2, 't6');
    } else {
      syncGengZiEmail(sheet, columns, row, index + 2, 't6');
    }
    return json({ saved: true, requestId: data.requestId });
  } finally {
    lock.releaseLock();
  }
}

function recordGengZiReady(data) {
  const secret = PropertiesService.getScriptProperties().getProperty('POWER_CALENDAR_TRIAL_INTAKE_SECRET');
  if (!secret || data.secret !== secret || !GENG_ZI_ID.test(data.requestId || '') ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || '') || !/^[a-f0-9]{64}$/.test(data.contentHash || '') ||
      !Number.isFinite(Date.parse(data.verifiedAt))) return json({ saved: false });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = gengZiSheet();
    const [columns, ...rows] = sheet.getDataRange().getValues();
    const index = rows.findIndex(function (row) { return row[columns.indexOf('requestId')] === data.requestId; });
    if (index < 0) return json({ saved: false, reason: 'unknown-trial' });
    const row = rows[index], emailColumn = columns.indexOf('portalEmail'), verifiedColumn = columns.indexOf('portalVerifiedAt');
    const expectedEmail = String(row[emailColumn] || row[columns.indexOf('email')]).trim().toLowerCase();
    if (data.email !== expectedEmail) return json({ saved: false, reason: 'portal-email-mismatch' });
    sheet.getRange(index + 2, emailColumn + 1).setValue(data.email);
    sheet.getRange(index + 2, verifiedColumn + 1).setValue(data.verifiedAt);
    row[emailColumn] = data.email;
    row[verifiedColumn] = data.verifiedAt;
    syncGengZiEmail(sheet, columns, row, index + 2, 't2');
    return json({ saved: true, requestId: data.requestId, emailStatus: sheet.getRange(index + 2, columns.indexOf('t2Status') + 1).getValues()[0][0] || 'Pending' });
  } finally {
    lock.releaseLock();
  }
}

// Run from the operator's Apps Script editor after verifying published owner access, or to retry pending email handoffs.
function syncGengZiPilotHandoffs() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = gengZiSheet();
    const [columns, ...rows] = sheet.getDataRange().getValues();
    rows.forEach(function (row, index) {
      ['t1', 't2', 't6'].forEach(function (step) { syncGengZiEmail(sheet, columns, row, index + 2, step); });
    });
  } finally {
    lock.releaseLock();
  }
}

function syncGengZiEmail(sheet, columns, row, rowNumber, step) {
  const get = function (key) { return String(row[columns.indexOf(key)] || '').trim(); };
  const statusColumn = columns.indexOf(step + 'Status') + 1;
  if (get('status') === 'QA complete' || ['Accepted', 'Sending', 'Duplicate email'].includes(get(step + 'Status'))) return;
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('GENG_ZI_EMAIL_ENABLED') !== 'enabled') return;
  if (step === 't2' && !get('portalVerifiedAt')) return;
  if (step === 't6' && !get('continuationSessionId')) return;
  const email = get(step === 't1' ? 'email' : 'portalEmail').toLowerCase();
  if (email.length > 254 || !GENG_ZI_EMAIL.test(email)) return;
  const allowed = (props.getProperty('GENG_ZI_PILOT_EMAILS') || '').toLowerCase().split(/[\s,]+/);
  const publicTransactional = gengZiPublicTransactional(props);
  if (!publicTransactional && !allowed.includes(email)) return;
  if (props.getProperty('GENG_ZI_EMAIL_CHANNEL') === 'transactional') {
    if (step === 't1') {
      const emailColumn = columns.indexOf('email'), stateColumn = columns.indexOf('status');
      const priorSend = sheet.getDataRange().getValues().some(function (other, index) {
        return index > 0 && index + 1 !== rowNumber && gengZiEmailKey(other[emailColumn]) === gengZiEmailKey(email) &&
          other[stateColumn] !== 'QA complete' && ['Accepted', 'Sending'].includes(other[statusColumn - 1]);
      });
      if (priorSend) {
        sheet.getRange(rowNumber, statusColumn).setValue('Duplicate email');
        return;
      }
      if (publicTransactional && !reserveGengZiPublicReceipt(props)) {
        sheet.getRange(rowNumber, statusColumn).setValue('Deferred (daily limit)');
        return;
      }
    }
    sendGengZiTransactional(sheet, rowNumber, statusColumn, step, email, get('requestId'));
    return;
  }
  const firstName = get('name').split(/\s+/)[0];
  const tags = { t1: 'geng-zi-intake-received', t2: 'geng-zi-portal-ready', t6: 'geng-zi-continuation-confirmed' };
  try {
    sendEncharge([{ name: 'identify', user: { email: email, firstName: firstName, tags: tags[step] } }]);
    sheet.getRange(rowNumber, statusColumn).setValue('Accepted');
  } catch {
    sheet.getRange(rowNumber, statusColumn).setValue('Needs retry');
    console.error('Geng Zi notification needs retry', get('requestId'), step);
  }
}

function gengZiPublicTransactional(props) {
  return props.getProperty('GENG_ZI_EMAIL_ENABLED') === 'enabled' &&
    props.getProperty('GENG_ZI_EMAIL_CHANNEL') === 'transactional' && props.getProperty('GENG_ZI_PUBLIC_EMAILS') === 'enabled';
}

function gengZiEmailKey(value) {
  const email = String(value || '').trim().toLowerCase();
  const [local, domain] = email.split('@');
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') return email;
  return local.split('+')[0].replace(/\./g, '') + '@gmail.com';
}

// Called under the intake lock. Reserve attempts before invoking the mail service.
function reserveGengZiPublicReceipt(props) {
  const key = 'GENG_ZI_DAILY_RECEIPTS';
  const today = Utilities.formatDate(new Date(), 'Asia/Singapore', 'yyyy-MM-dd');
  const [date, savedCount] = (props.getProperty(key) || '').split(':');
  const count = date === today ? Number(savedCount) : 0;
  if (!Number.isSafeInteger(count) || count >= GENG_ZI_DAILY_RECEIPT_LIMIT || MailApp.getRemainingDailyQuota() <= 10) return false;
  props.setProperty(key, today + ':' + (count + 1));
  return true;
}

function sendGengZiTransactional(sheet, rowNumber, statusColumn, step, email, requestId) {
  const messages = {
    t1: ['I’ve received your Power Calendar request', 'Confirm your email in a few minutes to start preparing your personal Power Calendar for Geng Zi, which runs from 7 December to 5 January.\n\nhttps://reports.jeffseah.rocks/members/trial-auth?geng_zi=' + encodeURIComponent(requestId) + '\n\nI’ll email you when it’s ready to open. There’s no card to put on file and nothing to cancel at the end.'],
    t2: ['Your Geng Zi Power Calendar is ready', 'Your Geng Zi calendar is ready. Choose a date you already have plans for, start with your personal score, then check for a Qimen timing note.\n\nOpen your Power Calendar\nhttps://reports.jeffseah.rocks/members/portal/tongshu/\n\nYour free Geng Zi access ends at 10:05 pm Singapore time on 5 January 2027.'],
    t6: ['I’ll prepare your next Power Calendar', 'Your continuation is confirmed. I can now start preparing your next personal calendar. The first SGD17 charge is scheduled for 5 January 2027 at 10:05 pm Singapore time. I’ll email you when the next calendar is ready to open.'],
  };
  const cell = sheet.getRange(rowNumber, statusColumn);
  cell.setValue('Sending');
  SpreadsheetApp.flush();
  try {
    const [subject, message] = messages[step];
    MailApp.sendEmail({to: email, replyTo: 'coaching@jeffseah.rocks', name: 'Jeffery Seah', subject: subject, body: 'Hi,\n\n' + message + '\n\nJeff'});
  } catch {
    cell.setValue('Needs retry');
    console.error('Geng Zi transactional notification needs retry', step, rowNumber);
    return;
  }
  cell.setValue('Accepted');
}

const FIRE_GOAT_MAIL_COLUMNS = ['sessionId', 'buyerEmail', 'paymentRecordedAt', 'intakeEmailStatus', 'readyEmailStatus', 'reportUrl', 'reportSha256', 'approvalRecordedAt'];
const FIRE_GOAT_OPERATOR_STATUS = 'operatorPaymentEmailStatus';

function fireGoatHandoff(data) {
  const secret = PropertiesService.getScriptProperties().getProperty('POWER_CALENDAR_TRIAL_INTAKE_SECRET');
  const email = String(data.email || '').trim().toLowerCase();
  if (!secret || data.secret !== secret || !/^cs_live_[A-Za-z0-9]{12,200}$/.test(data.sessionId || '') || email.length > 254 || !GENG_ZI_EMAIL.test(email)) return json({ saved: false });
  const ready = data.type === 'fire-goat-ready';
  if (ready && (!/^https:\/\/reports\.jeffseah\.rocks\/members\/portal\/reports\/[a-z0-9-]+\/$/.test(data.reportUrl || '') ||
      !/^[a-f0-9]{64}$/.test(data.reportSha256 || ''))) return json({ saved: false });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheetFor('fire-goat-fulfilment', FIRE_GOAT_MAIL_COLUMNS.slice(), [FIRE_GOAT_OPERATOR_STATUS]);
    const [columns, ...rows] = sheet.getDataRange().getValues();
    if (FIRE_GOAT_MAIL_COLUMNS.some(function (key, i) { return columns[i] !== key; })) throw Error('Unexpected Fire Goat fulfilment headers');
    const index = rows.findIndex(function (row) { return row[0] === data.sessionId; });
    if ((ready && index < 0) || (index >= 0 && rows[index][1] !== email)) return json({ saved: false });
    const rowNumber = index < 0 ? sheet.getLastRow() + 1 : index + 2;
    const operatorColumn = columns.indexOf(FIRE_GOAT_OPERATOR_STATUS);
    const row = rows[index] || columns.map(function (key, i) {
      return [data.sessionId, email, new Date().toISOString(), 'Pending'][i] || (key === FIRE_GOAT_OPERATOR_STATUS ? 'Pending' : '');
    });
    if (index < 0) sheet.getRange(rowNumber, 1, 1, columns.length).setValues([row]);
    const intake = findVerifiedFireGoatIntake(data.sessionId, email);
    if (ready && !intake) return json({ saved: false });
    if (ready && row[5] && (row[5] !== data.reportUrl || row[6] !== data.reportSha256)) return json({ saved: false });
    if (ready && !row[5]) sheet.getRange(rowNumber, 6, 1, 3).setValues([[data.reportUrl, data.reportSha256, new Date().toISOString()]]);
    const statusIndex = ready ? 4 : 3;
    const cell = sheet.getRange(rowNumber, statusIndex + 1);
    let status = row[statusIndex];
    if (!ready && intake && !['Accepted', 'Sending'].includes(status)) {
      status = 'Already submitted';
      cell.setValue(status);
    }
    if (!['Accepted', 'Already submitted', 'Sending'].includes(status)) {
      const url = ready ? data.reportUrl : 'https://www.jeffseah.rocks/fire-goat-next?session_id=' + encodeURIComponent(data.sessionId);
      status = sendFireGoatMessage(cell, email, url, ready);
    }
    if (ready && status === 'Accepted') intake.setValue('Delivered ' + Utilities.formatDate(new Date(), 'Asia/Singapore', 'yyyy-MM-dd HH:mm'));
    let operatorEmailStatus = row[operatorColumn] || 'Existing order';
    if (!ready && ['Pending', 'Needs retry'].includes(operatorEmailStatus)) {
      const body = 'Stripe confirmed a Fire Goat Simplified Outlook payment.\n\nBuyer email: ' + email +
        '\nCheckout ID ends in: ' + data.sessionId.slice(-8) + '\n\nThe order is in the Fire Goat fulfilment sheet. The annual report can be prepared after the buyer submits their details.';
      operatorEmailStatus = sendFireGoatTransactional(sheet.getRange(rowNumber, operatorColumn + 1), NOTIFY_EMAIL, 'New paid Fire Goat order', body);
    }
    return json({ saved: true, emailStatus: status, operatorEmailStatus });
  } finally {
    lock.releaseLock();
  }
}

function findVerifiedFireGoatIntake(sessionId, email) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('annual-2027');
  if (!sheet) return null;
  const [header, ...rows] = sheet.getDataRange().getValues();
  const index = rows.findIndex(function (row) {
    return row[header.indexOf('stripeSessionId')] === sessionId && row[header.indexOf('orderOffer')] === 'fire-goat-simplified' &&
      String(row[header.indexOf('email')]).trim().toLowerCase() === email;
  });
  return index < 0 ? null : sheet.getRange(index + 2, header.indexOf('status') + 1);
}

function sendFireGoatMessage(cell, email, url, ready) {
  const subject = ready ? 'Your Simplified 2027 Outlook is here' : 'Your 2027 Outlook: one step left';
  const message = ready ? 'Your personal Outlook is ready in your private portal. Sign in using the email you used to buy it.' :
    'Thanks for ordering your 2027 Outlook. Send me your birth details and one question or decision you’d like the report to focus on. If you don’t know your birth time, the form has an option for that.';
  const label = ready ? 'Open my 2027 Outlook' : 'Send my report details';
  return sendFireGoatTransactional(cell, email, subject, 'Hi,\n\n' + message + '\n\n' + label + '\n' + url + '\n\nJeff');
}

function sendFireGoatTransactional(cell, email, subject, body) {
  cell.setValue('Sending');
  SpreadsheetApp.flush();
  try {
    MailApp.sendEmail({to: email, name: 'Jeffery Seah', replyTo: 'coaching@jeffseah.rocks', subject, body});
  } catch {
    cell.setValue('Needs retry');
    return 'Needs retry';
  }
  cell.setValue('Accepted');
  return 'Accepted';
}

// New monthly subscription, posted by /api/stripe-webhook (lib/signup-alert.mjs) once Stripe
// confirms it. Logged to its own tab and emailed, so a subscriber who never submits /welcome is
// still noticed. The endpoint is public, so only well-formed Stripe ids are accepted.
const STRIPE_COLUMNS = ['receivedAt', 'subscription', 'customer', 'plan', 'status', 'firstCharge', 'intakeReceived'];

function stripeAlert(data) {
  if (!/^sub_\w+$/.test(String(data.subscription)) || !/^cus_\w+$/.test(String(data.customer))) {
    return json({ result: 'error', error: 'bad ids' });
  }
  const row = STRIPE_COLUMNS.map(function (key) {
    if (key === 'receivedAt') return new Date();
    if (key === 'intakeReceived') return 'check';
    return clean(data[key]);
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sheetFor('stripe-signups', STRIPE_COLUMNS).appendRow(row);
  } finally {
    lock.releaseLock();
  }
  MailApp.sendEmail({
    to: NOTIFY_EMAIL,
    subject: 'New subscriber: ' + row[3] + ' (' + row[4] + ')',
    body: STRIPE_COLUMNS.map(function (key, i) { return key + ': ' + row[i]; }).join('\n') +
      '\n\nCustomer: https://dashboard.stripe.com/customers/' + row[2] +
      '\nIf no "New intake: Monthly plan welcome" email follows, ask them to fill in https://www.jeffseah.rocks/welcome' +
      '\n\nSheet tab: stripe-signups',
  });
  return json({ result: 'success' });
}

// ---- Encharge (client email flows) ------------------------------------------------------------
// The form is public, so these events are UNTRUSTED. Every Encharge flow also requires a buyer tag
// that only the signed Stripe webhook sets (lib/encharge.mjs), so a forged post cannot email a stranger.
// Only name, email, product and edition are sent; birth details never leave the Sheet.
// The write key lives in Script Properties as ENCHARGE_WRITE_KEY (Jeff pastes it; never in this file).
const ENCHARGE_INGEST = 'https://ingest.encharge.io/v1/';
const REPORT_DAYS = 7;

function enchargeIntake(data, receivedAt) {
  const name = String(data.name || '').trim();
  const user = { email: String(data.email).trim(), name: name, firstName: name.split(/\s+/)[0] };
  const props = { product: data.product };
  if (data.product === '2027-annual-outlook') {
    const due = new Date(receivedAt.getTime() + REPORT_DAYS * 86400000);
    user.tags = 'intake-received,annual-intake';
    user.edition = String(data.edition || '');
    user.reportDue = Utilities.formatDate(due, 'Asia/Singapore', 'EEEE d MMMM');
    props.edition = user.edition;
  } else {
    user.tags = 'intake-received,monthly-intake';
    props.plan = String(data.plan || '');
  }
  sendEncharge([{ name: 'identify', user: user }, { name: 'Intake Submitted', user: { email: user.email }, properties: props }]);
}

// Posted by scripts/report-delivered.mjs once the report is live in Fusebase. Marks the intake row
// Delivered (the Olares watcher stops chasing it) and starts the after-delivery flow in Encharge.
function reportDelivered(data) {
  const email = String(data.email || '').trim().toLowerCase();
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('annual-2027');
  if (!email || !sheet) return json({ result: 'error', error: 'unknown client' });
  const values = sheet.getDataRange().getValues();
  const header = values[0];
  const emailCol = header.indexOf('email');
  const statusCol = header.indexOf('status');
  const offerCol = header.indexOf('orderOffer');
  let rowIndex = -1;
  for (let i = values.length - 1; i >= 1; i--) {
    if (values[i][offerCol] !== 'fire-goat-simplified' && String(values[i][emailCol]).trim().toLowerCase() === email) { rowIndex = i; break; }
  }
  if (rowIndex < 0) return json({ result: 'error', error: 'unknown client' });
  const stamp = Utilities.formatDate(new Date(), 'Asia/Singapore', 'yyyy-MM-dd HH:mm');
  sheet.getRange(rowIndex + 1, statusCol + 1).setValue('Delivered ' + stamp);

  const reportUrl = /^https:\/\//.test(String(data.reportUrl || '')) ? clean(data.reportUrl) : '';
  const user = { email: String(values[rowIndex][emailCol]).trim(), tags: 'report-delivered' };
  if (reportUrl) user.reportUrl = reportUrl;
  sendEncharge([{ name: 'identify', user: user }, { name: 'Report Delivered', user: { email: user.email }, properties: { product: '2027-annual-outlook' } }]);
  return json({ result: 'success', row: rowIndex + 1 });
}

function sendEncharge(events) {
  const key = PropertiesService.getScriptProperties().getProperty('ENCHARGE_WRITE_KEY');
  if (!key) throw new Error('ENCHARGE_WRITE_KEY is not set in Script Properties; intake saved, Encharge not told');
  events.forEach(function (event) {
    const res = UrlFetchApp.fetch(ENCHARGE_INGEST, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-Encharge-Token': key },
      payload: JSON.stringify(event),
      muteHttpExceptions: true,
    });
    const code = res.getResponseCode();
    if (code < 200 || code >= 300) throw new Error('Encharge ' + code + ' for event "' + event.name + '": ' + res.getContentText().slice(0, 300));
  });
}

function sheetFor(tab, columns, added) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(tab);
  if (!sheet) {
    sheet = ss.insertSheet(tab);
    sheet.appendRow(columns);
    sheet.setFrozenRows(1);
  }
  if (added) {
    const header = sheet.getDataRange().getValues()[0];
    if (!header || header.some(function (key) { return !key; }) || new Set(header).size !== header.length) throw new Error('Invalid or duplicate intake headers');
    columns.forEach(function (key) { if (header.indexOf(key) < 0) throw new Error('Missing legacy intake column: ' + key); });
    const missing = added.filter(function (key) { return header.indexOf(key) < 0; });
    if (missing.length) {
      const needed = header.length + missing.length;
      if (needed > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), needed - sheet.getMaxColumns());
      sheet.getRange(1, header.length + 1, 1, missing.length).setValues([missing]);
    }
  }
  return sheet;
}

function saveIntake(data, product, tab) {
  const base = COMMON.concat(product.extra, TAIL);
  const sheet = sheetFor(tab, base, data.product === '2027-annual-outlook' ? ANNUAL_COLUMNS : null);
  const values = sheet.getDataRange().getValues();
  const columns = values[0];
  const idColumn = columns.indexOf('intakeId');
  if (data.orderOffer === 'fire-goat-simplified') {
    const sessionColumn = columns.indexOf('stripeSessionId');
    const sameOrder = values.slice(1).find(function (row) { return row[sessionColumn] === data.stripeSessionId; });
    if (sameOrder && sameOrder[idColumn] !== data.intakeId) throw new Error('This Fire Goat payment already has saved intake');
  }
  const compareKeys = base.filter(function (key) { return ['receivedAt','submittedAt','status'].indexOf(key) < 0; }).concat(ANNUAL_COLUMNS);
  if (data.intakeId && idColumn >= 0) {
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][idColumn]) !== data.intakeId) continue;
      compareKeys.forEach(function (key) { const stored = values[i][columns.indexOf(key)]; if (String(stored == null ? '' : stored) !== String(clean(data[key]))) throw new Error('Intake ID already belongs to different details'); });
      return { columns: columns, row: values[i], duplicate: true };
    }
  }
  const row = columns.map(function (key) { return key === 'receivedAt' ? new Date() : key === 'status' ? 'New' : base.indexOf(key) >= 0 || ANNUAL_COLUMNS.indexOf(key) >= 0 ? clean(data[key]) : ''; });
  // Sheets otherwise coerces ISO dates and clock strings. Format only the new row.
  const nextRow = sheet.getLastRow() + 1;
  sheet.getRange(nextRow, 1, 1, columns.length).setNumberFormat('@');
  sheet.getRange(nextRow, 1, 1, columns.length).setValues([row]);
  sheet.getRange(nextRow, columns.indexOf('receivedAt') + 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  const stored = sheet.getRange(nextRow, 1, 1, columns.length).getValues()[0];
  columns.forEach(function (key, i) { if (key !== 'receivedAt' && String(stored[i]) !== String(row[i])) throw new Error('Saved intake read-back mismatch: ' + key); });
  return { columns: columns, row: row, duplicate: false };
}

function annualDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().startsWith(value);
}
function annualZone(value) {
  if (!/^[A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?$/.test(value || '')) return false;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: value }).format(0); return true; } catch (_) { return false; }
}
function validateAnnual(data) {
  if (data.intakeSchemaVersion !== 2) throw new Error('Unsupported annual intake schema');
  Object.keys(data).forEach(function (key) { const v = data[key]; if ((typeof v === 'string' && v.length > MAX_FIELD) || (Array.isArray(v) && (!v.every(function (item) { return typeof item === 'string'; }) || v.join('\n').length > MAX_FIELD))) throw new Error('Invalid or oversized annual field: ' + key); });
  ['name','subjectName','email','birthCity'].forEach(function (key) { if (typeof data[key] !== 'string' || !data[key].trim()) throw new Error('Missing ' + key); });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.intakeId || '')) throw new Error('Invalid intake ID');
  if (!annualDate(data.birthDate) || new Date(data.birthDate+'T00:00:00Z') > new Date()) throw new Error('Invalid birth date');
  if (typeof data.birthTimeUnknown !== 'boolean' || (!data.birthTimeUnknown && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.birthTime || '')) || (data.birthTimeUnknown && data.birthTime !== '')) throw new Error('Invalid birth time');
  if (['female','male'].indexOf(data.gender) < 0 || ['simplified','advanced'].indexOf(data.edition) < 0 || data.consent !== true) throw new Error('Missing required choices');
  const localClock = data.reportTimeZoneSource === 'local-clock-policy';
  if (localClock) {
    if (['residenceCity','residenceRegion','residenceCountry','reportTimeZone','reportTimeZoneConfirmedAt'].some(function (key) { return data[key] !== ''; }) || data.reportTimeZoneConfirmed !== false) throw new Error('Local-clock policy cannot include a confirmed location');
  } else if (!annualZone(data.reportTimeZone) || data.reportTimeZoneConfirmed !== true || ['subject-confirmed','gift-buyer-confirmed'].indexOf(data.reportTimeZoneSource) < 0 || !annualDate(data.reportTimeZoneConfirmedAt) || !String(data.residenceCity || '').trim() || !String(data.residenceCountry || '').trim()) throw new Error('Report location confirmation required');
  if (data.birthTimeZone && !annualZone(data.birthTimeZone)) throw new Error('Invalid birth time zone');
  if (['employed','self-employed','employed-and-self-employed','between-jobs','student','retired','prefer-not-to-say'].indexOf(data.employmentStatus) < 0 || ['career','business','both','general'].indexOf(data.careerFocus) < 0) throw new Error('Invalid work status or focus');
  if (data.contextObservedAt && !annualDate(data.contextObservedAt)) throw new Error('Invalid observation date');
  if (!Array.isArray(data.focalQuestions) || data.focalQuestions.length < 1 || data.focalQuestions.length > 5 || data.focalQuestions.some(function (q) { return q.trim().length < 3; }) || !Array.isArray(data.exclusions)) throw new Error('Invalid questions or exclusions');
}

// Operator-only editor functions. Neither is exposed by doGet/doPost.
function migrateAnnualIntake() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const product = PRODUCTS['2027-annual-outlook'];
    const sheet = sheetFor(product.tab, COMMON.concat(product.extra, TAIL), ANNUAL_COLUMNS);
    console.log(JSON.stringify({ status: 'migration-verified', tab: product.tab, columns: sheet.getDataRange().getValues()[0] }));
  } finally { lock.releaseLock(); }
}

function annualIntakeSelfTest() {
  if (annualZone('Not/AZone') || annualZone('EST')) throw new Error('Invalid zone accepted');
  const cases = [
    ['Singapore','Singapore','Asia/Singapore','self-employed','business'],
    ['Mumbai','India','Asia/Kolkata','employed','career'],
    ['New York','United States','America/New_York','between-jobs','business'],
    ['Phoenix','United States','America/Phoenix','employed-and-self-employed','both']
  ];
  const results = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    cases.forEach(function (item, i) {
      const data = { product: '2027-annual-outlook', intakeSchemaVersion: 2, intakeId: Utilities.getUuid(), name: 'Annual Intake Test '+(i+1), subjectName: 'Annual Intake Test '+(i+1), email: 'annual-intake-'+(i+1)+'@example.invalid', calendarEmail: '', birthDate: '1990-01-02', birthTime: '', birthTimeUnknown: true, birthCity: 'Synthetic birth place', gender: 'female', workType: item[3], decisions: 'How should I plan my work?', edition: i===2?'advanced':'simplified', paid: false, stripeSessionId: '', submittedAt: new Date().toISOString(), consent: true, elapsedMs: 60000, website: '', residenceCity: item[0], residenceRegion: i>1?'Test state':'', residenceCountry: item[1], reportTimeZone: item[2], reportTimeZoneConfirmed: true, reportTimeZoneSource: i===2?'gift-buyer-confirmed':'subject-confirmed', reportTimeZoneConfirmedAt: Utilities.formatDate(new Date(), item[2], 'yyyy-MM-dd'), employmentStatus: item[3], careerFocus: item[4], contextObservedAt: '', circumstances: 'Synthetic transport QA only', focalQuestions: ['How should I plan my work?'], exclusions: ['No health discussion'], birthTimeZone: '', birthTimeConvention: '' };
      validateAnnual(data);
      const saved = saveIntake(data, PRODUCTS[data.product], 'annual-2027-qa');
      const retry = saveIntake(data, PRODUCTS[data.product], 'annual-2027-qa');
      if (!retry.duplicate || !ANNUAL_COLUMNS.every(function (key) { return saved.columns.indexOf(key) >= 0; })) throw new Error('Transport QA failed');
      results.push({ intakeId: data.intakeId, timeZone: item[2], employmentStatus: item[3], questionCount: data.focalQuestions.length, duplicateRetry: true });
    });
    console.log(JSON.stringify({ status: 'pass', tab: 'annual-2027-qa', cases: results, notificationsSent: 0, crmCalls: 0 }));
  } finally { lock.releaseLock(); }
}

// Operator-only local-clock regression; never sends email or CRM events.
function annualLocalClockSelfTest() {
  const data = { product:'2027-annual-outlook', intakeSchemaVersion:2, intakeId:Utilities.getUuid(), name:'Local Clock Intake Test', subjectName:'Local Clock Intake Test', email:'local-clock@example.invalid', calendarEmail:'', birthDate:'1990-01-02', birthTime:'', birthTimeUnknown:true, birthCity:'Synthetic birth place', gender:'female', workType:'business-owner', employmentStatus:'self-employed', careerFocus:'business', decisions:'How should I plan 2027?', focalQuestions:['How should I plan 2027?'], exclusions:[], edition:'simplified', paid:false, stripeSessionId:'', submittedAt:new Date().toISOString(), consent:true, elapsedMs:60000, website:'', residenceCity:'', residenceRegion:'', residenceCountry:'', reportTimeZone:'', reportTimeZoneConfirmed:false, reportTimeZoneSource:'local-clock-policy', reportTimeZoneConfirmedAt:'', contextObservedAt:'', circumstances:'Synthetic local-clock QA only', birthTimeZone:'', birthTimeConvention:'' };
  validateAnnual(data);
  const lock=LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const saved=saveIntake(data,PRODUCTS[data.product],'annual-2027-qa');
    const retry=saveIntake(data,PRODUCTS[data.product],'annual-2027-qa');
    if(!retry.duplicate||!ANNUAL_COLUMNS.every(function (key) { return saved.columns.indexOf(key) >= 0; }))throw new Error('Local-clock transport QA failed');
    console.log(JSON.stringify({status:'pass',tab:'annual-2027-qa',intakeId:data.intakeId,timingPolicy:data.reportTimeZoneSource,duplicateRetry:true,notificationsSent:0,crmCalls:0}));
  } finally {lock.releaseLock();}
}

function notify(product, columns, row) {
  const name = row[columns.indexOf('name')];
  const lines = columns.map(function (key, i) { return key + ': ' + row[i]; });
  MailApp.sendEmail({
    to: NOTIFY_EMAIL,
    subject: 'New intake: ' + product.label + ' - ' + name,
    body: lines.join('\n') + '\n\nSheet tab: ' + product.tab,
  });
}

// Strings are trimmed, capped, and prefixed when they would start a spreadsheet formula.
function clean(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  let s = (Array.isArray(value) ? value.join('\n') : String(value)).trim();
  if (s.length > MAX_FIELD) throw new Error('Intake field exceeds 2,000 characters');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Feedback alerts use an unpredictable, private per-response capability, rather than trusting
// posted ratings or a public report URL. The fixed report host confirms the saved response.
// No intake, client email or CRM event is created by this path.
const FEEDBACK_ALERT_COLUMNS = ['receivedAt','route','submissionId','status','emailedAt','test'];
const FEEDBACK_REVIEW_URL = 'https://docs.google.com/spreadsheets/d/10soI-jUMwXLyKMaQCdkCRg3Z67kXzOU7EPCYJS427b0/edit';

function annualFeedbackAlert(data) {
  let lock;
  try {
    const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
    const route = '[a-z0-9-]+-20[0-9]{2}-[a-f0-9]{10,}';
    const pattern = new RegExp('^https://(reports\\.jeffseah\\.rocks|annual-v12-review-20261004\\.pages\\.dev)/r/('+route+')/__feedback-alert/('+uuid+')/([a-f0-9]{64})$');
    const match = pattern.exec(String(data.sourceUrl || ''));
    if (!match) return json({result:'error',error:'Invalid feedback receipt source'});
    const source = UrlFetchApp.fetch(data.sourceUrl, {method:'get',followRedirects:false,muteHttpExceptions:true});
    if (source.getResponseCode() !== 200) throw new Error('Feedback receipt could not be verified');
    const receipt = JSON.parse(source.getContentText());
    const isTest = match[1] === 'annual-v12-review-20261004.pages.dev';
    if (receipt.result !== 'verified' || receipt.notificationVersion !== 'annual-feedback-alert-v1' || receipt.saved !== true || receipt.route !== match[2] || receipt.submissionId !== match[3] || receipt.test !== isTest || (isTest && !/^feedback-email-test-2027-[a-f0-9]{10,}$/.test(receipt.route))) throw new Error('Feedback receipt did not match');
    const readerV3 = receipt.formVersion === 'annual-feedback-form-v3';
    if (receipt.formVersion && !readerV3) throw new Error('Unsupported saved feedback form');
    lock = LockService.getScriptLock();
    lock.waitLock(20000);
    const sheet = sheetFor('annual-feedback-alerts', FEEDBACK_ALERT_COLUMNS);
    const values = sheet.getDataRange().getValues();
    if (JSON.stringify(values[0]) !== JSON.stringify(FEEDBACK_ALERT_COLUMNS)) throw new Error('Feedback alert ledger headings changed');
    let row = -1;
    for (let i=1; i<values.length; i++) {
      if (values[i][1] === receipt.route && values[i][2] === receipt.submissionId) {
        if (values[i][3] === 'sent') return json({result:'success',notificationVersion:receipt.notificationVersion,route:receipt.route,submissionId:receipt.submissionId,emailed:true,duplicate:true});
        row=i+1;break;
      }
    }
    if (row<0) {sheet.appendRow([new Date(),receipt.route,receipt.submissionId,'pending','',isTest]);row=sheet.getLastRow();}
    const score = function(value) { return Number.isInteger(value) && value>=1 && value<=5 ? value+'/5' : 'Not answered'; };
    const safe = function(value,limit) { return String(value || '').slice(0,limit); };
    const body = readerV3 ? [
      isTest ? 'TEST EMAIL: synthetic feedback only. No client submitted this response.' : 'New feedback has been saved privately for your review.',
      '', 'Report: '+safe(receipt.title,160), 'Report ID: '+receipt.route,
      'Received: '+safe(receipt.receivedAt,40), 'Edition: '+(receipt.edition==='practitioner'?'Advanced':'Simplified'),
      '', 'Usefulness: '+score(receipt.usefulness), 'Value: '+score(receipt.value),
      'Distinctiveness: '+(receipt.comparisonExperience==='no'?'No previous report to compare':score(receipt.distinctiveness)),
      '', 'What helped: '+safe(receipt.mostUseful,2000), 'What could be clearer: '+safe(receipt.improvements,2000),
      '', 'Testimonial: '+safe(receipt.testimonial,1500), 'Chosen display name: '+safe(receipt.displayName,80),
      'Permission to publish ratings: '+(receipt.ratingsPublicationConsent===true?'Yes, still requires your approval':'No, private feedback only'),
      'Permission to publish testimonial: '+(receipt.testimonialPublicationConsent===true?'Yes, still requires your approval':'No, private feedback only'),
      '', 'Private review sheet: '+FEEDBACK_REVIEW_URL,
      'The review sheet is agent-refreshed. Ask an agent to import the latest saved feedback before reviewing there.',
      'Nothing is published automatically.', 'Submission ID: '+receipt.submissionId
    ].join('\n') : [
      isTest ? 'TEST EMAIL: synthetic feedback only. No client submitted this response.' : 'New feedback has been saved privately for your review.',
      '', 'Report: '+safe(receipt.title,160), 'Report ID: '+receipt.route,
      'Received: '+safe(receipt.receivedAt,40), 'Edition: '+(receipt.edition==='practitioner'?'Advanced':'Simplified'),
      '', 'Easy to understand: '+score(receipt.clarity), 'Navigation: '+score(receipt.navigation),
      'Helpful: '+score(receipt.usefulness), 'Overall experience: '+score(receipt.overall),
      'Compared with previous reports: '+(receipt.comparisonExperience==='no'?'No previous report to compare':score(receipt.comparisonRating)),
      'Would recommend: '+safe(receipt.recommend,20),
      '', 'Most useful: '+safe(receipt.mostUseful,160), 'What could improve: '+safe(receipt.improvements,2000),
      '', 'Testimonial: '+safe(receipt.testimonial,1500), 'Chosen display name: '+safe(receipt.displayName,80),
      'Permission for public use: '+(receipt.publishConsent===true?'Yes, still requires your approval':'No, private feedback only'),
      '', 'Private review sheet: '+FEEDBACK_REVIEW_URL,
      'The review sheet is agent-refreshed. Ask an agent to import the latest saved feedback before reviewing there.',
      'Nothing is published automatically.', 'Submission ID: '+receipt.submissionId
    ].join('\n');
    MailApp.sendEmail({to:NOTIFY_EMAIL,subject:(isTest?'[TEST] ':'')+'New Annual Outlook feedback: '+safe(receipt.title,120).replace(/[\r\n]/g,' '),body:body});
    sheet.getRange(row,4,1,2).setValues([['sent',new Date()]]);
    if (sheet.getRange(row,4).getValues()[0][0] !== 'sent') throw new Error('Email ledger read-back failed');
    return json({result:'success',notificationVersion:receipt.notificationVersion,route:receipt.route,submissionId:receipt.submissionId,emailed:true,duplicate:false});
  } catch (err) {
    // The report gateway retains a pending alert; its monitored retry handles service outages.
    // Never echo the source URL/capability or send an unverified error email.
    console.error('annual-feedback alert not confirmed');
    return json({result:'error',error:'Feedback notification not confirmed'});
  } finally {if(lock)lock.releaseLock();}
}
