import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getMoodSnapshot } from './src/server/coingecko.ts';
import { getSponsorHealth } from './src/server/kora.ts';
import {
  fetchConfirmedTxReceipt,
  getSolanaRpcUrl,
  prepareBuyTransaction,
  submitSignedTransaction,
} from './src/server/solanaBuy.ts';
import { ALLOWED_TOKENS, SOL_MINT } from './src/lib/tokens.ts';
import { formatPlainBuyError } from './src/lib/txValidation.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    const rpcUrl = getSolanaRpcUrl();
    const [sponsor, mood] = await Promise.all([
      getSponsorHealth(rpcUrl),
      getMoodSnapshot().catch(() => null),
    ]);

    res.json({
      ok: true,
      timestamp: Date.now(),
      gaslessAvailable: sponsor.gaslessAvailable,
      gaslessConfigured: sponsor.gaslessConfigured,
      sponsorBalanceSol: sponsor.sponsorBalanceSol,
      dailyBudgetRemainingUsd: sponsor.dailyBudgetRemainingUsd,
      coingeckoAvailable: Boolean(mood?.available),
    });
  });

  app.get('/api/mood', async (_req: Request, res: Response) => {
    try {
      const [mood, sponsor] = await Promise.all([
        getMoodSnapshot(),
        getSponsorHealth(getSolanaRpcUrl()),
      ]);

      res.status(200).json({
        ...mood,
        gaslessAvailable: sponsor.gaslessAvailable,
      });
    } catch {
      res.status(200).json({
        available: false,
        value: null,
        sentiment: null,
        updatedAt: null,
        solUsd: null,
        tokenPrices: {},
        tokenReserves: {},
        chart: null,
        gaslessAvailable: false,
        sourceError: 'Waiting for fresh numbers.',
      });
    }
  });

  app.post('/api/buy/prepare', async (req: Request, res: Response) => {
    try {
      const prepared = await prepareBuyTransaction(req.body, getClientIp(req));
      res.json(prepared);
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      const amountUsd = Number((req.body as Record<string, unknown>)?.amountUsd ?? 5);
      res.status(status).json({
        error: formatPlainBuyError(err, Number.isFinite(amountUsd) ? amountUsd : 5),
      });
    }
  });

  app.post('/api/buy/submit', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const signedTx = typeof body.signedTx === 'string' ? body.signedTx : '';
      const gasless = Boolean(body.gasless);
      const result = await submitSignedTransaction(signedTx, gasless);
      res.json(result);
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      res.status(status).json({
        error: formatPlainBuyError(err),
      });
    }
  });

  app.get('/api/tx/status', async (req: Request, res: Response) => {
    try {
      const signature = String(req.query.signature ?? '');
      const wallet = typeof req.query.wallet === 'string' ? req.query.wallet : undefined;
      const outputMint = typeof req.query.mint === 'string' ? req.query.mint : undefined;
      const receipt = await fetchConfirmedTxReceipt(signature, wallet, outputMint);
      res.json(receipt);
    } catch {
      res.status(400).json({ error: 'Could not verify transaction status.' });
    }
  });

  // P1: Solana Pay Transaction Request endpoint for "Buy from your phone" QR
  app.get('/api/pay/panic', (req: Request, res: Response) => {
    const amountUsd = Number(req.query.amount ?? 5);
    const mint = typeof req.query.mint === 'string' ? req.query.mint : SOL_MINT;
    const token = ALLOWED_TOKENS.find((t) => t.mint === mint) ?? ALLOWED_TOKENS[0];
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`;

    res.json({
      label: 'Panic Button',
      icon: `${origin}/favicon.ico`,
      message: `Buy $${amountUsd} of ${token.symbol} when the market is scared`,
    });
  });

  app.post('/api/pay/panic', async (req: Request, res: Response) => {
    try {
      const account = typeof req.body?.account === 'string' ? req.body.account : '';
      const amountUsd = Number(req.query.amount ?? req.body?.amountUsd ?? 5);
      const mint = typeof req.query.mint === 'string' ? req.query.mint : typeof req.body?.mint === 'string' ? req.body.mint : SOL_MINT;
      const courage = Number(req.query.courage ?? req.body?.courage ?? 45);

      const prepared = await prepareBuyTransaction(
        { wallet: account, mint, amountUsd, courage: courage === 30 ? 30 : 45 },
        getClientIp(req),
      );

      res.json({
        transaction: prepared.transactionBase64,
        message: `Panic Buy $${amountUsd} of ${prepared.quoteSummary.outputSymbol}`,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      res.status(status).json({ error: formatPlainBuyError(err) });
    }
  });

  // P1: Public verified receipt page with OG tags
  app.get('/r/:signature', async (req: Request, res: Response) => {
    const signature = String(req.params.signature || '');
    try {
      const receipt = await fetchConfirmedTxReceipt(signature);
      if (!receipt.confirmed) {
        res.status(404).send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Receipt not found · Panic Button</title></head>
<body style="background:#0D1217;color:#fff;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px;text-align:center;">
  <div>
    <h1>Receipt not found on Solana</h1>
    <p style="color:#9AA7B0;">This transaction could not be verified on-chain.</p>
    <a href="/" style="color:#4BCC00;">Back to Panic Button</a>
  </div>
</body></html>`);
        return;
      }

      const title = escapeHtml(
        `Bought ${receipt.receivedFormatted ?? ''} ${receipt.outputSymbol ?? 'crypto'} on Panic Button`,
      );
      const desc = escapeHtml(
        `Verified on-chain Solana dip buy${receipt.usdcSpentUsd ? ` for $${receipt.usdcSpentUsd.toFixed(2)} USDC` : ''}. Powered by CoinGecko API.`,
      );
      const safeSig = escapeHtml(receipt.signature);
      const safeQty = escapeHtml(receipt.receivedFormatted ?? 'Verified');
      const safeSymbol = escapeHtml(receipt.outputSymbol ?? 'SOL');
      const dateStr = receipt.blockTime
        ? new Date(receipt.blockTime * 1000).toUTCString()
        : 'Confirmed on Solana';

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${desc}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${desc}" />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body style="margin:0;background:#0D1217;color:#FFFFFF;font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;">
    <main style="max-width:420px;width:100%;background:#141C24;border:1px solid rgba(255,255,255,0.08);border-radius:24px;padding:28px;">
      <p style="margin:0 0 8px;color:#4BCC00;font-size:14px;font-weight:600;">Verified Solana Receipt</p>
      <h1 style="margin:0 0 12px;font-size:32px;line-height:1.15;">${safeQty} ${safeSymbol}</h1>
      <p style="margin:0 0 20px;color:#9AA7B0;font-size:14px;">${escapeHtml(dateStr)}</p>
      <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:16px;font-size:14px;color:#CBD5E1;display:grid;gap:8px;">
        <div>Amount spent: <strong>${receipt.usdcSpentUsd ? `$${receipt.usdcSpentUsd.toFixed(2)} USDC` : 'Confirmed swap'}</strong></div>
        <div>Signature: <a href="https://solscan.io/tx/${safeSig}" target="_blank" rel="noreferrer" style="color:#4BCC00;word-break:break-all;">${safeSig.slice(0, 16)}…${safeSig.slice(-12)}</a></div>
      </div>
      <div style="margin-top:24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <a href="/" style="display:inline-block;background:#4BCC00;color:#0D1217;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:14px;">Open Panic Button</a>
        <a href="https://www.coingecko.com/en/api/" target="_blank" rel="noreferrer" style="color:#9AA7B0;font-size:12px;text-decoration:none;">Powered by CoinGecko API</a>
      </div>
    </main>
  </body>
</html>`);
    } catch {
      res.status(400).send('Invalid signature.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Panic Button server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Panic Button server:', err);
  process.exit(1);
});
