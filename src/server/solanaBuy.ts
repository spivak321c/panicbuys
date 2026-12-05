import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  address,
  devnet,
  type Address,
  type Instruction,
} from '@solana/kit';
import { getSetComputeUnitLimitInstruction } from '@solana-program/compute-budget';
import {
  setNativeMintWrappingStrategy,
  swapInstructions,
  WhirlpoolDeployment,
} from '@orca-so/whirlpools';
import {
  ALLOWED_TOKENS,
  SOL_MINT,
  USDC_MINT,
  USDC_SYMBOL,
  computeConfirmedReceivedDelta,
  devUsdcToBaseUnits,
  formatAtomicAmount,
  getAllowedTokenByMint,
  type TokenBalanceEntry,
} from '../lib/tokens.ts';
import { isValidSolanaPubkey, validateBuyRequest } from '../lib/txValidation.ts';

const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';

// Orca's ATA-native wrapping strategy creates/unwraps WSOL without needing an
// additional ephemeral signer, so the connected wallet remains the only signer.
setNativeMintWrappingStrategy('ata');

export function getSolanaRpcUrl(): string {
  // Deliberately ignore SOLANA_RPC_URL: this branch must never send to Mainnet.
  return process.env.SOLANA_DEVNET_RPC_URL?.trim() || DEFAULT_DEVNET_RPC;
}

function getDevnetRpc() {
  return createSolanaRpc(devnet(getSolanaRpcUrl()));
}

export interface PrepareBuyResponse {
  transactionBase64: string;
  feePayer: string;
  gasless: false;
  network: 'devnet';
  testOnly: true;
  blockhash: string;
  lastValidBlockHeight: string;
  quoteSummary: {
    inputMint: string;
    inputSymbol: typeof USDC_SYMBOL;
    outputMint: string;
    outputSymbol: string;
    amountDevUsdc: number;
    inputAtomic: string;
    estimatedOutAtomic: string;
    estimatedOutFormatted: string;
    minimumOutAtomic: string;
    slippageBps: number;
  };
}

export async function prepareBuyTransaction(rawBody: unknown): Promise<PrepareBuyResponse> {
  const parsed = validateBuyRequest(rawBody);
  if (!parsed.ok) {
    const err = new Error(parsed.message) as Error & { statusCode?: number };
    err.statusCode = parsed.status;
    throw err;
  }

  const { wallet, mint, amountDevUsdc } = parsed.data;
  const token = getAllowedTokenByMint(mint)!;
  const inputAtomic = devUsdcToBaseUnits(amountDevUsdc);
  const rpc = getDevnetRpc();
  const walletSigner = createNoopSigner(address(wallet));

  // The quote is built from Orca's official Devnet Whirlpool deployment and a
  // fixed pool allow-list. No Mainnet Jupiter route or token mint is accepted.
  let swap;
  try {
    swap = await swapInstructions(
      rpc,
      { inputAmount: inputAtomic, mint: address(USDC_MINT) },
      address(token.poolAddress),
      {
        slippageToleranceBps: 100,
        signer: walletSigner,
        whirlpoolDeployment: WhirlpoolDeployment.devnet,
      },
    );
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Orca Devnet quote unavailable.';
    const err = new Error(`Could not quote this Devnet pool: ${message}`) as Error & { statusCode?: number };
    err.statusCode = 502;
    throw err;
  }

  if (swap.quote.tokenEstOut <= 0n || swap.quote.tokenMinOut <= 0n) {
    const err = new Error('This Devnet pool returned no usable liquidity quote.') as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  const latestBlockhashRes = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const instructions: Instruction[] = [
    getSetComputeUnitLimitInstruction({ units: 600_000 }),
    ...swap.instructions,
  ];

  const txMessage = pipe(
    createTransactionMessage({ version: 0 }),
    (message) => setTransactionMessageFeePayer(address(wallet) as Address, message),
    (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhashRes.value, message),
    (message) => appendTransactionMessageInstructions(instructions, message),
  );

  const compiled = compileTransaction(txMessage);
  const transactionBase64 = getBase64EncodedWireTransaction(compiled);

  return {
    transactionBase64,
    feePayer: wallet,
    gasless: false,
    network: 'devnet',
    testOnly: true,
    blockhash: latestBlockhashRes.value.blockhash,
    lastValidBlockHeight: latestBlockhashRes.value.lastValidBlockHeight.toString(),
    quoteSummary: {
      inputMint: USDC_MINT,
      inputSymbol: USDC_SYMBOL,
      outputMint: mint,
      outputSymbol: token.symbol,
      amountDevUsdc,
      inputAtomic: inputAtomic.toString(),
      estimatedOutAtomic: swap.quote.tokenEstOut.toString(),
      estimatedOutFormatted: formatAtomicAmount(swap.quote.tokenEstOut, token.decimals, 6),
      minimumOutAtomic: swap.quote.tokenMinOut.toString(),
      slippageBps: 100,
    },
  };
}


/** Swaps a small, fixed amount of Devnet SOL into Orca devUSDC so testers do not need a separate token faucet. */
export async function prepareDevnetFundingTransaction(rawBody: unknown): Promise<{
  transactionBase64: string;
  gasless: false;
  network: 'devnet';
  testOnly: true;
  inputSol: number;
  estimatedDevUsdc: string;
}> {
  const wallet = rawBody && typeof rawBody === 'object'
    ? (rawBody as Record<string, unknown>).wallet
    : undefined;
  if (!isValidSolanaPubkey(wallet)) {
    const err = new Error('Connect a valid Devnet wallet before requesting test devUSDC.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const rpc = getDevnetRpc();
  const signer = createNoopSigner(address(wallet));
  const inputSol = 0.25;
  const swap = await swapInstructions(
    rpc,
    { inputAmount: 250_000_000n, mint: address(SOL_MINT) },
    address('3KBZiL2g8C7tiJ32hTv5v3KM7aK9htpqTw4cTXz1HvPt'),
    {
      slippageToleranceBps: 100,
      signer,
      whirlpoolDeployment: WhirlpoolDeployment.devnet,
    },
  );
  if (swap.quote.tokenEstOut <= 0n || swap.quote.tokenMinOut <= 0n) {
    const err = new Error('The Devnet SOL/devUSDC pool returned no usable quote.') as Error & { statusCode?: number };
    err.statusCode = 409;
    throw err;
  }

  const latestBlockhashRes = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const txMessage = pipe(
    createTransactionMessage({ version: 0 }),
    (message) => setTransactionMessageFeePayer(address(wallet), message),
    (message) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhashRes.value, message),
    (message) => appendTransactionMessageInstructions([
      getSetComputeUnitLimitInstruction({ units: 600_000 }),
      ...swap.instructions,
    ], message),
  );

  return {
    transactionBase64: getBase64EncodedWireTransaction(compileTransaction(txMessage)),
    gasless: false,
    network: 'devnet',
    testOnly: true,
    inputSol,
    estimatedDevUsdc: formatAtomicAmount(swap.quote.tokenEstOut, 6, 4),
  };
}

export async function submitSignedTransaction(
  signedTxBase64: string,
  gaslessRequested: boolean,
): Promise<{ signature: string; gasless: false; network: 'devnet' }> {
  if (gaslessRequested) {
    const err = new Error('Gas sponsorship is disabled on this Devnet preview. Use a little Devnet SOL for fees.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  if (typeof signedTxBase64 !== 'string' || signedTxBase64.length < 64 || signedTxBase64.length > 4096) {
    const err = new Error('Signed transaction payload is invalid. Nothing was sent.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const rawBytes = getBase64Encoder().encode(signedTxBase64);
  const decodedTx = getTransactionDecoder().decode(rawBytes);
  const signatures = Object.values(decodedTx.signatures);
  const hasAnySignature = signatures.some((sig) => sig !== null && sig.some((b) => b !== 0));
  if (!hasAnySignature) {
    const err = new Error('Wallet signature is missing. Nothing was sent.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  const response = await fetch(getSolanaRpcUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'sendTransaction',
      params: [signedTxBase64, { encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3 }],
    }),
  });
  const payload = (await response.json()) as { result?: string; error?: { message?: string } };
  if (!response.ok || payload.error || !payload.result) {
    throw new Error(payload.error?.message || `Devnet RPC could not broadcast the transaction (HTTP ${response.status}).`);
  }
  return { signature: payload.result, gasless: false, network: 'devnet' };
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
  devUsdcSpent: number | null;
}

export async function fetchConfirmedTxReceipt(
  signature: string,
  wallet?: string,
  outputMint?: string,
): Promise<ConfirmedTxReceipt> {
  if (!isValidSolanaPubkey(signature) && !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) {
    throw new Error('Invalid Solana Devnet transaction signature.');
  }

  const response = await fetch(getSolanaRpcUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTransaction',
      params: [signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }],
    }),
  });
  const payload = (await response.json()) as {
    result?: {
      slot: number;
      blockTime: number | null;
      transaction: { message: { accountKeys: Array<{ pubkey: string } | string> } };
      meta: {
        err: unknown;
        preBalances: number[];
        postBalances: number[];
        preTokenBalances?: TokenBalanceEntry[];
        postTokenBalances?: TokenBalanceEntry[];
      } | null;
    } | null;
    error?: { message?: string };
  };
  if (payload.error) throw new Error(payload.error.message || 'Devnet RPC transaction lookup failed.');

  if (!payload.result || !payload.result.meta) {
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
      devUsdcSpent: null,
    };
  }

  const tx = payload.result;
  const meta = tx.meta;
  if (!meta) {
    return {
      confirmed: false, err: null, signature, slot: null, blockTime: null,
      feePayer: null, receivedAtomic: null, receivedFormatted: null,
      outputSymbol: null, outputMint: outputMint ?? null, devUsdcSpent: null,
    };
  }
  const accountKeys = tx.transaction.message.accountKeys.map((key) =>
    typeof key === 'string' ? key : key.pubkey,
  );
  const feePayer = accountKeys[0] ?? null;
  const preTokenBalances = meta.preTokenBalances ?? [];
  const postTokenBalances = meta.postTokenBalances ?? [];

  let resolvedWallet = wallet;
  let resolvedOutputMint = outputMint;
  if (!resolvedWallet) {
    const inputBalance = [...preTokenBalances, ...postTokenBalances].find(
      (balance) => balance.mint === USDC_MINT && balance.owner,
    );
    resolvedWallet = inputBalance?.owner;
  }

  if (!resolvedOutputMint && resolvedWallet) {
    for (const token of ALLOWED_TOKENS) {
      const delta = computeConfirmedReceivedDelta({
        accountKeys,
        preBalances: meta.preBalances,
        postBalances: meta.postBalances,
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
    if (resolvedOutputMint === USDC_MINT) {
      const delta = computeConfirmedReceivedDelta({
        accountKeys,
        preBalances: meta.preBalances,
        postBalances: meta.postBalances,
        preTokenBalances,
        postTokenBalances,
        wallet: resolvedWallet,
        outputMint: USDC_MINT,
      });
      receivedAtomic = delta.toString();
      receivedFormatted = formatAtomicAmount(delta, 6, 6);
      outputSymbol = USDC_SYMBOL;
    } else {
      const token = getAllowedTokenByMint(resolvedOutputMint);
      if (token) {
        const delta = computeConfirmedReceivedDelta({
          accountKeys,
          preBalances: meta.preBalances,
          postBalances: meta.postBalances,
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
  }

  let devUsdcSpent: number | null = null;
  if (resolvedWallet) {
    const sumInput = (entries: TokenBalanceEntry[]) => entries
      .filter((entry) => entry.mint === USDC_MINT && entry.owner === resolvedWallet)
      .reduce((total, entry) => total + BigInt(entry.uiTokenAmount.amount || '0'), 0n);
    const before = sumInput(preTokenBalances);
    const after = sumInput(postTokenBalances);
    if (before > after) devUsdcSpent = Number(before - after) / 1_000_000;
  }

  return {
    confirmed: meta.err === null,
    err: meta.err,
    signature,
    slot: tx.slot,
    blockTime: tx.blockTime,
    feePayer,
    receivedAtomic,
    receivedFormatted,
    outputSymbol,
    outputMint: resolvedOutputMint ?? SOL_MINT,
    devUsdcSpent,
  };
}
