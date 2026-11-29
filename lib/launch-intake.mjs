import { INTAKE_ENDPOINT } from './signup-alert.mjs';

export async function liveIntakeReady(secret) {
  if (!secret) return false;
  try {
    const response = await fetch(INTAKE_ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ type: 'geng-zi-probe', secret }), signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) return false;
    return (await response.json()).authorized === true;
  } catch {
    return false;
  }
}
