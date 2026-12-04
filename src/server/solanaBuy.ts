import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from '@solana/kit';
import {
  getSetComputeUnitLimitInstruction,
  getSetComputeUnitPriceInstruction,
} from '@solana-program/compute-budget';
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token';
import {
  ALLOWED_TOKENS,
  SOL_MINT,
  USDC_MINT,
  computeConfirmedReceivedDelta,
  formatAtomicAmount,
  getAllowedTokenByMint,
  usdToUsdcBaseUnits,
  type TokenBalanceEntry,
} from '../lib/tokens.ts';
import { STALE_THRESHOLD_MS, type CoinGeckoSentiment } from '../lib/mood.ts';
import {
  isValidSolanaPubkey,
  validateBuyRequest,
  validateInstructionPrograms,
} from '../lib/txValidation.ts';
import { getMoodSnapshot } from './coingecko.ts';
import {
  checkAndReserveSponsorQuota,
  getSponsorHealth,
  koraClient,
  recordSponsorUsage,
} from './kora.ts';

interface JupiterBuildInstruction {
  programId: string;
  accounts: Array<{
    pubkey: string;
    isSigner: boolean;
    isWritable: boolean;
  }>;
  data: string;
}

interface JupiterBuildResponse {
  computeUnitPrice?: string;
  computeBudgetInstructions?: JupiterBuildInstruction[];
  setupInstructions?: JupiterBuildInstruction[];
  swapInstruction: JupiterBuildInstruction;
  cleanupInstruction?: JupiterBuildInstruction | null;
  otherInstructions?: JupiterBuildInstruction[];
  addressesByLookupTableAddress?: Record<string, string[]>;
  outAmount?: string;
  otherAmountThreshold?: string;
  error?: string;
}

export function getSolanaRpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
}

function mapJupiterInstruction(
  ix: JupiterBuildInstruction,
  wallet: string,
  feePayer: string,
  gasless: boolean,
): Instruction {
  const isAtaProgram = ix.programId === ASSOCIATED_TOKEN_PROGRAM_ADDRESS;

  return {
    programAddress: address(ix.programId),
    accounts: ix.accounts.map((acc, idx) => {
      // If Jupiter's ATA setup instruction used the 0-SOL user wallet as payer (account 0),
      // swap payer to Kora's feePayer when gasless sponsorship is active.
      const pubkey =
        gasless && isAtaProgram && idx === 0 && acc.pubkey === wallet
          ? feePayer
          : acc.pubkey;

      const role = acc.isSigner
        ? acc.isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : acc.isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY;

      return {
        address: address(pubkey),
        role,
      };
    }),
    data: new Uint8Array(Buffer.from(ix.data, 'base64')),
  };
}

export interface PrepareBuyResponse {
  transactionBase64: string;
  feePayer: string;
  gasless: boolean;
  blockhash: string;
  lastValidBlockHeight: string;
  quoteSummary: {
    inputMint: string;
    outputMint: string;
    outputSymbol: string;
    amountUsd: number;
    usdcAtomic: string;
    estimatedOutAtomic: string | null;
    estimatedOutFormatted: string | null;
    slippageBps: number;
    moodValue: number;
    moodSentiment: CoinGeckoSentiment;
  };
}

export async function prepareBuyTransaction(
  rawBody: unknown,
  clientIp: string,
): Promise<PrepareBuyResponse> {
  const parsed = validateBuyRequest(rawBody);
  if (!parsed.ok) {
    const err = new Error(parsed.message) as Error & { statusCode?: number };
    err.statusCode = parsed.status;
    throw err;
  }

  const { wallet, mint, amountUsd, courage } = parsed.data;
  const token = getAllowedTokenByMint(mint)!;
  const usdcAtomic = usdToUsdcBaseUnits(amountUsd);

  // 1. Server-side re-check of CoinGecko mood and freshness (5-minute lock)
  const mood = await getMoodSnapshot();
  const now = Date.now();
  if (
    !mood.available ||
    mood.value === null ||
    mood.sentiment === null ||
    mood.updatedAt === null ||
    now - mood.updatedAt > STALE_THRESHOLD_MS
  ) {
    const err = new Error('Waiting for fresh numbers.') as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  if (mood.value > courage) {
    const err = new Error('Market is not scared enough for your Courage setting.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 409;
    throw err;
  }

  // 2. Check gasless Kora availability and per-wallet / per-IP / budget caps
  const rpcUrl = getSolanaRpcUrl();
  const sponsorHealth = await getSponsorHealth(rpcUrl);
  let gasless = false;
  let feePayer = wallet;

  if (sponsorHealth.gaslessAvailable && sponsorHealth.payerAddress) {
    const quota = checkAndReserveSponsorQuota(wallet, clientIp, amountUsd);
    if (quota.allowed) {
      gasless = true;
      feePayer = sponsorHealth.payerAddress;
    }
  }

  // 3. Fetch Jupiter Swap API v2 /build instructions (slippage cap 100 bps = 1%, v0)
  const jupKey = process.env.JUPITER_API_KEY?.trim();
  const params = new URLSearchParams({
    inputMint: USDC_MINT,
    outputMint: mint,
    amount: usdcAtomic.toString(),
    taker: wallet,
    slippageBps: '100',
    transactionVersion: '0',
  });

  const jupHeaders: Record<string, string> = {};
  if (jupKey) {
    jupHeaders['x-api-key'] = jupKey;
  }

  const jupRes = await fetch(`https://api.jup.ag/swap/v2/build?${params.toString()}`, {
    headers: jupHeaders,
  });

  if (!jupRes.ok) {
    const bodyText = await jupRes.text();
    const err = new Error(
      bodyText.toLowerCase().includes('insufficient')
        ? `You need $${amountUsd} of USDC to do this.`
        : 'Could not get a swap quote right now. Nothing was spent.',
    ) as Error & { statusCode?: number };
    err.statusCode = 502;
    throw err;
  }

  const jupData = (await jupRes.json()) as JupiterBuildResponse;
  if (jupData.error || !jupData.swapInstruction) {
    const err = new Error(jupData.error || 'Could not build swap route. Nothing was spent.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 502;
    throw err;
  }

  // 4. Collect Jupiter instructions and verify every program against the allow-list
  const rawJupiterInstructions: JupiterBuildInstruction[] = [
    ...(jupData.setupInstructions ?? []),
    jupData.swapInstruction,
    ...(jupData.cleanupInstruction ? [jupData.cleanupInstruction] : []),
    ...(jupData.otherInstructions ?? []),
  ];

  const programCheck = validateInstructionPrograms(
    rawJupiterInstructions.map((i) => i.programId),
  );
  if (!programCheck.ok) {
    const err = new Error(
      `Blocked unapproved program ${programCheck.rejectedProgram}. Nothing was spent.`,
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  // 5. Verify destination ATA belongs to the user & create idempotently if needed
  const rpc = createSolanaRpc(rpcUrl);
  const instructions: Instruction[] = [
    getSetComputeUnitLimitInstruction({ units: 350_000 }),
    getSetComputeUnitPriceInstruction({
      microLamports: BigInt(jupData.computeUnitPrice || '50000'),
    }),
  ];

  if (!token.isNativeSol) {
    const [ata] = await findAssociatedTokenPda({
      owner: address(wallet),
      mint: address(mint),
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });

    const hasAtaSetupInJupiter = rawJupiterInstructions.some(
      (ix) =>
        ix.programId === ASSOCIATED_TOKEN_PROGRAM_ADDRESS &&
        ix.accounts.some((a) => a.pubkey === ata),
    );

    if (!hasAtaSetupInJupiter) {
      const ataInfo = await rpc.getAccountInfo(ata, { encoding: 'base64' }).send();
      if (!ataInfo.value) {
        instructions.push(
          getCreateAssociatedTokenIdempotentInstruction({
            payer: createNoopSigner(address(feePayer)),
            ata,
            owner: address(wallet),
            mint: address(mint),
          }),
        );
      }
    }
  }

  for (const jIx of rawJupiterInstructions) {
    instructions.push(mapJupiterInstruction(jIx, wallet, feePayer, gasless));
  }

  // 6. Fetch Address Lookup Tables & latest blockhash, then compile v0 transaction
  const altAddresses = Object.keys(jupData.addressesByLookupTableAddress ?? {}).map((a) =>
    address(a),
  );

  const [latestBlockhashRes, lookupTableMap] = await Promise.all([
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
    altAddresses.length > 0
      ? fetchAddressesForLookupTables(altAddresses, rpc)
      : Promise.resolve({} as Record<Address, Address[]>),
  ]);

  const txMessage = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(feePayer), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhashRes.value, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) =>
      altAddresses.length > 0
        ? compressTransactionMessageUsingAddressLookupTables(m, lookupTableMap)
        : m,
  );

  const compiled = compileTransaction(txMessage);
  const transactionBase64 = getBase64EncodedWireTransaction(compiled);

  if (gasless) {
    recordSponsorUsage(wallet, clientIp, amountUsd);
  }

  const estimatedOutFormatted = jupData.outAmount
    ? formatAtomicAmount(jupData.outAmount, token.decimals, 6)
    : null;

  return {
    transactionBase64,
    feePayer,
    gasless,
    blockhash: latestBlockhashRes.value.blockhash,
    lastValidBlockHeight: latestBlockhashRes.value.lastValidBlockHeight.toString(),
    quoteSummary: {
      inputMint: USDC_MINT,
      outputMint: mint,
      outputSymbol: token.symbol,
      amountUsd,
      usdcAtomic: usdcAtomic.toString(),
      estimatedOutAtomic: jupData.outAmount ?? null,
      estimatedOutFormatted,
      slippageBps: 100,
      moodValue: mood.value,
      moodSentiment: mood.sentiment,
    },
  };
}

export async function submitSignedTransaction(
  signedTxBase64: string,
  gaslessRequested: boolean,
): Promise<{ signature: string; gasless: boolean }> {
  if (typeof signedTxBase64 !== 'string' || signedTxBase64.length < 64 || signedTxBase64.length > 4096) {
    const err = new Error('Signed transaction payload is invalid. Nothing was spent.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  // Decode wire transaction to ensure structural validity before forwarding
  const rawBytes = getBase64Encoder().encode(signedTxBase64);
  const decodedTx = getTransactionDecoder().decode(rawBytes);
  const signatures = Object.values(decodedTx.signatures);
  const hasAnySignature = signatures.some((sig) => sig !== null && sig.some((b) => b !== 0));
  if (!hasAnySignature) {
    const err = new Error('Wallet signature is missing. Nothing was spent.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  const rpcUrl = getSolanaRpcUrl();
  if (gaslessRequested) {
    const sponsor = await getSponsorHealth(rpcUrl);
    if (!sponsor.gaslessAvailable) {
      const err = new Error("Fee helper is resting. You'll need a tiny bit of SOL.") as Error & {
        statusCode?: number;
      };
      err.statusCode = 503;
      throw err;
    }
    const result = await koraClient.signAndSendTransaction(signedTxBase64);
    return { signature: result.signature, gasless: true };
  }

  const rpcRes = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'sendTransaction',
      params: [signedTxBase64, { encoding: 'base64', preflightCommitment: 'confirmed' }],
    }),
  });
  const rpcJson = (await rpcRes.json()) as {
    result?: string;
    error?: { message?: string };
  };
  if (rpcJson.error || !rpcJson.result) {
    throw new Error(rpcJson.error?.message || 'Transaction failed to broadcast. Nothing was spent.');
  }
  return { signature: rpcJson.result, gasless: false };
}

export interface ConfirmedTxReceipt {
  confirmed: boolean;
  err: unknown;
  signature: string;
  slot: number | null;
  blockTime: number | null;
  feePayer: string | null;
  receivedAtomic: string | null;
  receivedFormatted: string | null;
  outputSymbol: string | null;
  outputMint: string | null;
  usdcSpentUsd: number | null;
}

export async function fetchConfirmedTxReceipt(
  signature: string,
  wallet?: string,
  outputMint?: string,
): Promise<ConfirmedTxReceipt> {
  if (!isValidSolanaPubkey(signature) && !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) {
    throw new Error('Invalid transaction signature.');
  }

  const rpcUrl = getSolanaRpcUrl();
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTransaction',
      params: [
        signature,
        {
          encoding: 'jsonParsed',
          commitment: 'confirmed',
          maxSupportedTransactionVersion: 0,
        },
      ],
    }),
  });

  const json = (await res.json()) as {
    result?: {
      slot: number;
      blockTime: number | null;
      transaction: {
        message: {
          accountKeys: Array<{ pubkey: string } | string>;
        };
      };
      meta: {
        err: unknown;
        preBalances: number[];
        postBalances: number[];
        preTokenBalances?: TokenBalanceEntry[];
        postTokenBalances?: TokenBalanceEntry[];
      } | null;
    } | null;
  };

  if (!json.result || !json.result.meta) {
    return {
      confirmed: false,
      err: null,
      signature,
      slot: null,
      blockTime: null,
      feePayer: null,
      receivedAtomic: null,
      receivedFormatted: null,
      outputSymbol: null,
      outputMint: outputMint ?? null,
      usdcSpentUsd: null,
    };
  }

  const tx = json.result;
  const accountKeys = tx.transaction.message.accountKeys.map((k) =>
    typeof k === 'string' ? k : k.pubkey,
  );
  const feePayer = accountKeys[0] ?? null;
  const preTokenBalances = tx.meta!.preTokenBalances ?? [];
  const postTokenBalances = tx.meta!.postTokenBalances ?? [];

  // Infer wallet & outputMint if not passed (useful for /r/:signature public verification)
  let resolvedWallet = wallet;
  let resolvedOutputMint = outputMint;

  if (!resolvedWallet) {
    for (const b of preTokenBalances) {
      if (b.mint === USDC_MINT && b.owner) {
        resolvedWallet = b.owner;
        break;
      }
    }
  }

  if (!resolvedOutputMint && resolvedWallet) {
    for (const token of ALLOWED_TOKENS) {
      const delta = computeConfirmedReceivedDelta({
        accountKeys,
        preBalances: tx.meta!.preBalances,
        postBalances: tx.meta!.postBalances,
        preTokenBalances,
        postTokenBalances,
        wallet: resolvedWallet,
        outputMint: token.mint,
      });
      if (delta > 0n) {
        resolvedOutputMint = token.mint;
        break;
      }
    }
  }

  let receivedAtomic: string | null = null;
  let receivedFormatted: string | null = null;
  let outputSymbol: string | null = null;

  if (resolvedWallet && resolvedOutputMint) {
    const token = getAllowedTokenByMint(resolvedOutputMint);
    if (token) {
      const delta = computeConfirmedReceivedDelta({
        accountKeys,
        preBalances: tx.meta!.preBalances,
        postBalances: tx.meta!.postBalances,
        preTokenBalances,
        postTokenBalances,
        wallet: resolvedWallet,
        outputMint: resolvedOutputMint,
      });
      receivedAtomic = delta.toString();
      receivedFormatted = formatAtomicAmount(delta, token.decimals, 6);
      outputSymbol = token.symbol;
    }
  }

  let usdcSpentUsd: number | null = null;
  if (resolvedWallet) {
    const sumUsdc = (entries: TokenBalanceEntry[]) =>
      entries
        .filter((e) => e.mint === USDC_MINT && e.owner === resolvedWallet)
        .reduce((acc, e) => acc + BigInt(e.uiTokenAmount.amount || '0'), 0n);
    const preUsdc = sumUsdc(preTokenBalances);
    const postUsdc = sumUsdc(postTokenBalances);
    if (preUsdc > postUsdc) {
      usdcSpentUsd = Number(preUsdc - postUsdc) / 1_000_000;
    }
  }

  return {
    confirmed: tx.meta!.err === null,
    err: tx.meta!.err,
    signature,
    slot: tx.slot,
    blockTime: tx.blockTime,
    feePayer,
    receivedAtomic,
    receivedFormatted,
    outputSymbol,
    outputMint: resolvedOutputMint ?? SOL_MINT,
    usdcSpentUsd,
  };
}
