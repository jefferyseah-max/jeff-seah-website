import assert from 'node:assert/strict';
import test from 'node:test';
import { trialDetails } from '../api/power-calendar-trial.mjs';

test('trial intake validates birth details and keeps marketing consent optional', () => {
  const request = { requestId: 'aabbccdd-1234-4abc-8123-123456789abc', name: 'Synthetic Lead',
    email: 'calendar@example.invalid', birthDate: '1990-05-13', birthTimeUnknown: true,
    birthCity: 'Singapore', gender: 'female', consent: true, source: 'fire_goat_exit' };
  const saved = trialDetails(request);
  assert.equal(saved.marketingConsent, false);
  assert.equal(saved.birthTime, '');
  assert.equal(saved.source, 'fire_goat_exit');
  assert.equal(trialDetails({ ...request, marketingConsent: true }).marketingConsent, false);
  assert.throws(() => trialDetails({ ...request, consent: false }));
  assert.throws(() => trialDetails({ ...request, birthDate: '1990-02-30' }));
  assert.throws(() => trialDetails({ ...request, email: 'first@example.com,second@example.com' }));
  assert.throws(() => trialDetails({ ...request, email: 'first,second@example.com' }));
});
