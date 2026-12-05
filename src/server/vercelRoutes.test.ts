import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import test from 'node:test';
import moodFunction from '../../api/mood.ts';
import healthFunction from '../../api/health.ts';
import prepareFunction from '../../api/buy/prepare.ts';
import devnetFundFunction from '../../api/devnet/fund.ts';
import submitFunction from '../../api/buy/submit.ts';
import statusFunction from '../../api/tx/status.ts';
import payFunction from '../../api/pay/panic.ts';
import receiptFunction from '../../api/receipt.ts';

test('every explicit Vercel route exports the shared Express application', () => {
  const functions = [
    moodFunction,
    healthFunction,
    prepareFunction,
    devnetFundFunction,
    submitFunction,
    statusFunction,
    payFunction,
    receiptFunction,
  ];

  assert.ok(functions.every((handler) => typeof handler === 'function'));
  assert.ok(functions.every((handler) => handler === moodFunction));
});

test('nested API URLs reach Express handlers instead of returning Vercel NOT_FOUND', async () => {
  const app = moodFunction as Express;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const address = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}`;
    const cases: Array<{
      name: string;
      path: string;
      method?: 'GET' | 'POST';
      body?: unknown;
      expectedStatus: number;
    }> = [
      {
        name: 'POST /api/devnet/fund',
        path: '/api/devnet/fund',
        method: 'POST',
        body: {},
        expectedStatus: 400,
      },
      {
        name: 'POST /api/buy/prepare',
        path: '/api/buy/prepare',
        method: 'POST',
        body: {},
        expectedStatus: 400,
      },
      {
        name: 'POST /api/buy/submit',
        path: '/api/buy/submit',
        method: 'POST',
        body: { signedTx: 'invalid' },
        expectedStatus: 400,
      },
      {
        name: 'GET /api/tx/status',
        path: '/api/tx/status?signature=invalid',
        expectedStatus: 400,
      },
      {
        name: 'GET /api/pay/panic',
        path: '/api/pay/panic?amount=5',
        expectedStatus: 200,
      },
      {
        name: 'POST /api/pay/panic',
        path: '/api/pay/panic',
        method: 'POST',
        body: {},
        expectedStatus: 400,
      },
      {
        name: 'GET /api/receipt',
        path: '/api/receipt?signature=invalid',
        expectedStatus: 400,
      },
    ];

    for (const route of cases) {
      const response = await fetch(`${base}${route.path}`, {
        method: route.method ?? 'GET',
        headers: route.body ? { 'content-type': 'application/json' } : undefined,
        body: route.body ? JSON.stringify(route.body) : undefined,
      });
      const body = await response.text();

      assert.equal(response.status, route.expectedStatus, route.name);
      assert.doesNotMatch(body, /NOT_FOUND|The page could not be found/, route.name);
    }
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
