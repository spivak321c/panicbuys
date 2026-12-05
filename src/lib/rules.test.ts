import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_TOKENS,
  SOL_MINT,
  computeConfirmedReceivedDelta,
  formatAtomicAmount,
  usdToUsdcBaseUnits,
} from './tokens.ts';
import {
  STALE_THRESHOLD_MS,
  evaluatePanicGate,
  sentimentFromValue,
} from './mood.ts';
import {
  formatPlainBuyError,
  validateBuyRequest,
  validateInstructionPrograms,
} from './txValidation.ts';
import { countDipsThisMonth, type PanicBuyRecord } from './history.ts';

test('CoinGecko sentiment bands map exact boundaries', () => {
  assert.equal(sentimentFromValue(0), 'extreme_fear');
  assert.equal(sentimentFromValue(30), 'extreme_fear');
  assert.equal(sentimentFromValue(31), 'fear');
  assert.equal(sentimentFromValue(45), 'fear');
  assert.equal(sentimentFromValue(46), 'neutral');
  assert.equal(sentimentFromValue(55), 'neutral');
  assert.equal(sentimentFromValue(56), 'greed');
  assert.equal(sentimentFromValue(70), 'greed');
  assert.equal(sentimentFromValue(71), 'extreme_greed');
  assert.equal(sentimentFromValue(100), 'extreme_greed');
});

test('Panic gate enforces courage thresholds, wallet connection, and 5-minute staleness', () => {
  const now = 1_700_000_000_000;

  // Extreme fear (24) unlocks at default courage 30 when connected
  const unlocked = evaluatePanicGate({
    available: true,
    value: 24,
    sentiment: 'extreme_fear',
    updatedAt: now - 60_000,
    courage: 30,
    now,
    isConnected: true,
    gaslessAvailable: true,
  });
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.buttonLabel, '🩸 Panic Buy the Dip');
  assert.match(unlocked.helperText, /Fees are on us/);

  // Fear (38) stays locked at courage 30, unlocks at courage 45
  const lockedNervous = evaluatePanicGate({
    available: true,
    value: 38,
    sentiment: 'fear',
    updatedAt: now - 60_000,
    courage: 30,
    now,
    isConnected: true,
    gaslessAvailable: true,
  });
  assert.equal(lockedNervous.unlocked, false);
  assert.equal(lockedNervous.lockedReason, 'People are nervous, not panicking yet');

  const unlockedNervous = evaluatePanicGate({
    available: true,
    value: 38,
    sentiment: 'fear',
    updatedAt: now - 60_000,
    courage: 45,
    now,
    isConnected: true,
    gaslessAvailable: false,
  });
  assert.equal(unlockedNervous.unlocked, true);
  assert.match(unlockedNervous.helperText, /Needs a little SOL for fees/);

  // Stale data (> 5 minutes) always locks
  const stale = evaluatePanicGate({
    available: true,
    value: 12,
    sentiment: 'extreme_fear',
    updatedAt: now - STALE_THRESHOLD_MS - 1,
    courage: 30,
    now,
    isConnected: true,
    gaslessAvailable: true,
  });
  assert.equal(stale.unlocked, false);
  assert.equal(stale.isStale, true);
  assert.equal(stale.lockedReason, 'Waiting for fresh numbers.');

  // Disconnected wallet prompts connection even when scared
  const disconnected = evaluatePanicGate({
    available: true,
    value: 15,
    sentiment: 'extreme_fear',
    updatedAt: now - 10_000,
    courage: 30,
    now,
    isConnected: false,
    gaslessAvailable: true,
  });
  assert.equal(disconnected.unlocked, false);
  assert.equal(disconnected.buttonLabel, 'Connect wallet to panic');
});

test('BigInt USDC math and confirmed token balance deltas are exact', () => {
  assert.equal(usdToUsdcBaseUnits(1), 1_000_000n);
  assert.equal(usdToUsdcBaseUnits(5), 5_000_000n);
  assert.equal(usdToUsdcBaseUnits(10), 10_000_000n);
  assert.equal(usdToUsdcBaseUnits(25), 25_000_000n);
  assert.throws(() => usdToUsdcBaseUnits(0), RangeError);
  assert.throws(() => usdToUsdcBaseUnits(26), RangeError);
  assert.throws(() => usdToUsdcBaseUnits(1.5), RangeError);

  assert.equal(formatAtomicAmount(125_000_000n, 9, 4), '0.125');
  assert.equal(formatAtomicAmount(12_345_678n, 6, 4), '12.3456');

  const wallet = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV';
  const jupMint = ALLOWED_TOKENS.find((t) => t.symbol === 'SAMO')!.mint;

  const splDelta = computeConfirmedReceivedDelta({
    accountKeys: [wallet],
    preBalances: [0],
    postBalances: [0],
    preTokenBalances: [
      { accountIndex: 1, mint: jupMint, owner: wallet, uiTokenAmount: { amount: '1000000', decimals: 6 } },
    ],
    postTokenBalances: [
      { accountIndex: 1, mint: jupMint, owner: wallet, uiTokenAmount: { amount: '8450000', decimals: 6 } },
    ],
    wallet,
    outputMint: jupMint,
  });
  assert.equal(splDelta, 7_450_000n);

  const solDelta = computeConfirmedReceivedDelta({
    accountKeys: [wallet],
    preBalances: [100_000n],
    postBalances: [78_100_000n],
    preTokenBalances: [],
    postTokenBalances: [],
    wallet,
    outputMint: SOL_MINT,
  });
  assert.equal(solDelta, 78_000_000n);
});

test('Transaction validation rejects bad amounts, unknown mints, and unapproved programs', () => {
  const validWallet = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV';
  const ok = validateBuyRequest({ wallet: validWallet, mint: SOL_MINT, amountDevUsdc: 5, courage: 30 });
  assert.equal(ok.ok, true);

  const overCap = validateBuyRequest({ wallet: validWallet, mint: SOL_MINT, amountDevUsdc: 50, courage: 30 });
  assert.equal(overCap.ok, false);

  const badMint = validateBuyRequest({ wallet: validWallet, mint: 'FakeMint111111111111111111111111111111111', amountDevUsdc: 5, courage: 30 });
  assert.equal(badMint.ok, false);

  const progOk = validateInstructionPrograms([
    'ComputeBudget111111111111111111111111111111',
    'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
  ]);
  assert.equal(progOk.ok, true);

  const progBad = validateInstructionPrograms([
    'ComputeBudget111111111111111111111111111111',
    'MaliciousProg1111111111111111111111111111111',
  ]);
  assert.equal(progBad.ok, false);

  assert.equal(formatPlainBuyError(new Error('User rejected request')), 'No problem. Nothing was spent.');
  assert.equal(formatPlainBuyError(new Error('insufficient funds'), 10), 'You need 10 devUSDC to do this.');
});

test('Monthly dip counter counts only current UTC month entries', () => {
  const now = Date.UTC(2026, 11, 4, 15, 0, 0);
  const records: PanicBuyRecord[] = [
    { signature: 'a', ts: Date.UTC(2026, 11, 2), index: 22, sentiment: 'extreme_fear', symbol: 'SOL', amountUsd: 5, qty: '0.07', price: 64 },
    { signature: 'b', ts: Date.UTC(2026, 11, 4), index: 25, sentiment: 'extreme_fear', symbol: 'JUP', amountUsd: 10, qty: '12', price: 0.8 },
    { signature: 'c', ts: Date.UTC(2026, 10, 29), index: 20, sentiment: 'extreme_fear', symbol: 'SOL', amountUsd: 5, qty: '0.06', price: 70 },
  ];
  assert.equal(countDipsThisMonth(records, now), 2);
});
