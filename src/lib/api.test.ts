import assert from 'node:assert/strict';
import test from 'node:test';
import { readApiResponse } from './api.ts';

test('reads a successful JSON API response', async () => {
  const response = new Response(JSON.stringify({ available: true }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

  assert.deepEqual(await readApiResponse<{ available: boolean }>(response), {
    available: true,
  });
});

test('turns a plain-text Vercel 404 into a useful API error', async () => {
  const response = new Response('The page could not be found\nNOT_FOUND', {
    status: 404,
    headers: { 'content-type': 'text/plain' },
  });

  await assert.rejects(
    () => readApiResponse(response),
    /HTTP 404.*missing from the Vercel deployment/,
  );
});

test('preserves application JSON error messages', async () => {
  const response = new Response(JSON.stringify({ error: 'Wallet address looks invalid.' }), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });

  await assert.rejects(
    () => readApiResponse(response),
    /Wallet address looks invalid\./,
  );
});
