import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApiApp } from './app.ts';
import type { MoodSnapshot } from './coingecko.ts';
import type { SponsorHealth } from './kora.ts';

test('GET /api/mood is served by the shared Express API app', async () => {
  const mood: MoodSnapshot = {
    available: true,
    value: 19,
    sentiment: 'extreme_fear',
    updatedAt: Date.now(),
    solUsd: 145,
    tokenPrices: {},
    tokenReserves: {},
    chart: null,
  };
  const sponsor: SponsorHealth = {
    gaslessConfigured: false,
    gaslessAvailable: true,
    payerAddress: null,
    sponsorBalanceSol: null,
    dailyBudgetRemainingUsd: 50,
  };

  const app = createApiApp({
    getMoodSnapshot: async () => mood,
    getSponsorHealth: async () => sponsor,
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/api/mood`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /application\/json/);
    assert.deepEqual(await response.json(), {
      ...mood,
      network: 'devnet',
      testOnly: true,
      gaslessAvailable: false,
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
