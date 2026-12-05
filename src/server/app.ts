import express, { type Request, type Response } from 'express';
import { getMoodSnapshot } from './coingecko.ts';
import { getSponsorHealth } from './kora.ts';
import { fetchConfirmedTxReceipt, prepareBuyTransaction, prepareDevnetFundingTransaction, submitSignedTransaction } from './solanaBuy.ts';
import { ALLOWED_TOKENS, SOL_MINT } from '../lib/tokens.ts';
import { formatPlainBuyError } from '../lib/txValidation.ts';

export interface ApiDependencies {
  getMoodSnapshot: typeof getMoodSnapshot;
  getSponsorHealth: typeof getSponsorHealth;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}


export function createApiApp(overrides: Partial<ApiDependencies> = {}) {
  const readMoodSnapshot = overrides.getMoodSnapshot ?? getMoodSnapshot;

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', async (_req: Request, res: Response) => {
    const mood = await readMoodSnapshot().catch(() => null);

    res.json({
      ok: true,
      network: 'devnet',
      testOnly: true,
      timestamp: Date.now(),
      gaslessAvailable: false,
      gaslessConfigured: false,
      sponsorBalanceSol: null,
      dailyBudgetRemainingUsd: 0,
      coingeckoAvailable: Boolean(mood?.available),
    });
  });

  app.get('/api/mood', async (_req: Request, res: Response) => {
    try {
      const mood = await readMoodSnapshot();

      res.status(200).json({
        ...mood,
        network: 'devnet',
        testOnly: true,
        gaslessAvailable: false,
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
        sourceError: 'Optional market sentiment feed is unavailable.',
        network: 'devnet',
        testOnly: true,
      });
    }
  });


  app.post('/api/devnet/fund', async (req: Request, res: Response) => {
    try {
      const prepared = await prepareDevnetFundingTransaction(req.body);
      res.json(prepared);
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      res.status(status).json({ error: formatPlainBuyError(err) });
    }
  });

  app.post('/api/buy/prepare', async (req: Request, res: Response) => {
    try {
      const prepared = await prepareBuyTransaction(req.body);
      res.json(prepared);
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      const amountDevUsdc = Number((req.body as Record<string, unknown>)?.amountDevUsdc ?? 5);
      res.status(status).json({
        error: formatPlainBuyError(err, Number.isFinite(amountDevUsdc) ? amountDevUsdc : 5),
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
    const amountDevUsdc = Number(req.query.amount ?? 5);
    const mint = typeof req.query.mint === 'string' ? req.query.mint : SOL_MINT;
    const token = ALLOWED_TOKENS.find((t) => t.mint === mint) ?? ALLOWED_TOKENS[0];
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`;

    res.json({
      label: 'Panic Button',
      icon: `${origin}/favicon.ico`,
      message: `Swap ${amountDevUsdc} devUSDC for ${token.symbol} on Solana Devnet`,
    });
  });

  app.post('/api/pay/panic', async (req: Request, res: Response) => {
    try {
      const account = typeof req.body?.account === 'string' ? req.body.account : '';
      const amountDevUsdc = Number(req.query.amount ?? req.body?.amountDevUsdc ?? 5);
      const mint = typeof req.query.mint === 'string' ? req.query.mint : typeof req.body?.mint === 'string' ? req.body.mint : SOL_MINT;
      const courage = Number(req.query.courage ?? req.body?.courage ?? 45);

      const prepared = await prepareBuyTransaction(
        { wallet: account, mint, amountDevUsdc, courage: courage === 30 ? 30 : 45 },
      );

      res.json({
        transaction: prepared.transactionBase64,
        message: `Swap ${amountDevUsdc} devUSDC for ${prepared.quoteSummary.outputSymbol} on Solana Devnet`,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number })?.statusCode ?? 400;
      res.status(status).json({ error: formatPlainBuyError(err) });
    }
  });

  // P1: Public verified receipt page with OG tags
  const receiptHandler = async (req: Request, res: Response) => {
    const signature = String(req.params.signature || req.query.signature || '');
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
        `Devnet test swap: ${receipt.receivedFormatted ?? ''} ${receipt.outputSymbol ?? 'token'} on Panic Button`,
      );
      const desc = escapeHtml(
        `Verified on-chain Solana Devnet test swap${receipt.devUsdcSpent ? ` using ${receipt.devUsdcSpent.toFixed(2)} devUSDC` : ''}. Test tokens have no real-world value.`,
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
      <p style="margin:0 0 8px;color:#4BCC00;font-size:14px;font-weight:600;">Verified Solana Devnet Test Receipt</p>
      <h1 style="margin:0 0 12px;font-size:32px;line-height:1.15;">${safeQty} ${safeSymbol}</h1>
      <p style="margin:0 0 20px;color:#9AA7B0;font-size:14px;">${escapeHtml(dateStr)}</p>
      <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:16px;font-size:14px;color:#CBD5E1;display:grid;gap:8px;">
        <div>Input spent: <strong>${receipt.devUsdcSpent ? `${receipt.devUsdcSpent.toFixed(2)} devUSDC` : 'Confirmed test-token swap'}</strong></div>
        <div>Signature: <a href="https://explorer.solana.com/tx/${safeSig}?cluster=devnet" target="_blank" rel="noreferrer" style="color:#4BCC00;word-break:break-all;">${safeSig.slice(0, 16)}…${safeSig.slice(-12)}</a></div>
      </div>
      <div style="margin-top:24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
        <a href="/" style="display:inline-block;background:#4BCC00;color:#0D1217;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:14px;">Open Panic Button</a>
        <a href="https://www.coingecko.com/en/api/" target="_blank" rel="noreferrer" style="color:#9AA7B0;font-size:12px;text-decoration:none;">Solana Devnet · Test tokens only</a>
      </div>
    </main>
  </body>
</html>`);
    } catch {
      res.status(400).send('Invalid signature.');
    }
  };

  // Keep the existing public receipt URL locally and expose an API path for Vercel Functions.
  app.get('/api/receipt', receiptHandler);
  app.get('/api/receipt/:signature', receiptHandler);
  app.get('/r/:signature', receiptHandler);

  return app;
}
