param(
    [Parameter(Mandatory)] [Guid] $TrialId,
    [Parameter(Mandatory)] [ValidatePattern('^cus_[A-Za-z0-9]+$')] [string] $CustomerId
)
$ErrorActionPreference = 'Stop'
$secretPath = Join-Path $env:LOCALAPPDATA 'Codex\CheckoutSecrets\geng-zi-invite.dpapi'
$secure = Get-Content -LiteralPath $secretPath | ConvertTo-SecureString
$secret = [System.Net.NetworkCredential]::new('', $secure).Password
$issuer = @'
import { readFileSync } from 'node:fs';
import { continuationInvite } from './lib/geng-zi-continuation.mjs';

const [trialId, customerId] = process.argv.slice(1);
const secret = readFileSync(0, 'utf8').trim();
const invite = continuationInvite(trialId, customerId, secret);
console.log('https://www.jeffseah.rocks/power-calendar-continue#invite=' + invite);
'@
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $secret | node --input-type=module -e $issuer $TrialId.ToString() $CustomerId
    if ($LASTEXITCODE -ne 0) { throw 'Could not generate the continuation invite.' }
} finally {
    Pop-Location
}
