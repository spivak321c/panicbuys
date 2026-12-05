import {
  createClient,
  getBase64Decoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  isTransactionModifyingSigner,
  isTransactionPartialSigner,
  partiallySignTransactionWithSigners,
  type TransactionSigner,
} from '@solana/kit';
import { solanaRpc } from '@solana/kit-plugin-rpc';
import { walletSigner } from '@solana/kit-plugin-wallet';
import { SOLANA_RPC_URL } from '../lib/network.ts';

const rpcUrl =
  (import.meta.env.VITE_SOLANA_DEVNET_RPC_URL as string | undefined)?.trim() ||
  SOLANA_RPC_URL;

export const solanaClient = createClient()
  .use(walletSigner({ chain: 'solana:devnet' }))
  .use(solanaRpc({ rpcUrl }));

export type AppSolanaClient = typeof solanaClient;

export async function signBase64Transaction(
  signer: TransactionSigner,
  transactionBase64: string,
): Promise<string> {
  if (!isTransactionModifyingSigner(signer) && !isTransactionPartialSigner(signer)) {
    throw new Error('This wallet does not support signing without sending. Nothing was spent.');
  }

  const bytes = getBase64Encoder().encode(transactionBase64);
  const tx = getTransactionDecoder().decode(bytes);
  const signedTx = await partiallySignTransactionWithSigners([signer], tx);
  const wire = getBase64EncodedWireTransaction(signedTx);
  return typeof wire === 'string' ? wire : getBase64Decoder().decode(wire);
}
