import { PUMP_SDK, bondingCurvePda } from '@pump-fun/pump-sdk';
import { PublicKey, Transaction, type TransactionInstruction } from '@solana/web3.js';
import { assertCluster, rpc } from './rpc.js';

export type PumpCreateInput = {
  name: string;
  symbol: string;
  uri: string;
  mint: string;
  owner: string;
};

function signer(address: string, field: string): PublicKey {
  let key: PublicKey;
  try {
    key = new PublicKey(address);
  } catch {
    throw Error(`Use a valid ${field} address.`);
  }
  if (key.toBase58() !== address || key.equals(PublicKey.default) || !PublicKey.isOnCurve(key))
    throw Error(`Use a valid ${field} address.`);
  return key;
}

function label(value: string, max: number, field: string): void {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value !== value.trim() ||
    /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value) ||
    new TextEncoder().encode(value).length > max
  )
    throw Error(`${field} must be 1-${max} UTF-8 bytes, without control characters or outer spaces.`);
}

/**
 * Constructs an unsigned instruction only. This is not a transaction preview
 * or authorization to sign or broadcast.
 */
export async function buildPumpCreateInstruction(input: PumpCreateInput): Promise<TransactionInstruction> {
  label(input.name, 32, 'Name');
  if (typeof input.symbol !== 'string' || !/^[A-Z0-9]{2,10}$/.test(input.symbol))
    throw Error('Use 2-10 uppercase letters or digits for the ticker.');
  label(input.uri, 200, 'Metadata URI');
  let uri: URL;
  try {
    uri = new URL(input.uri);
  } catch {
    throw Error('Use an HTTPS metadata URI.');
  }
  if (uri.protocol !== 'https:' || !uri.hostname || uri.username || uri.password)
    throw Error('Use an HTTPS metadata URI without credentials.');
  const mint = signer(input.mint, 'mint signer');
  const owner = signer(input.owner, 'wallet');
  if (mint.equals(owner)) throw Error('The mint signer must differ from the wallet.');
  return PUMP_SDK.createV2Instruction({
    mint,
    user: owner,
    creator: owner,
    name: input.name,
    symbol: input.symbol,
    uri: input.uri,
    mayhemMode: false,
    cashback: false,
    holderReward: false,
  });
}

/**
 * Builds an unsigned transaction for offline inspection, not wallet approval.
 * The caller must obtain and verify a fresh devnet blockhash separately.
 */
export async function buildPumpUnsignedTransaction(
  input: PumpCreateInput,
  blockhash: string,
): Promise<string> {
  let hash: PublicKey;
  try {
    hash = new PublicKey(blockhash);
  } catch {
    throw Error('Use a valid recent blockhash.');
  }
  if (hash.toBase58() !== blockhash) throw Error('Use a valid recent blockhash.');

  const instruction = await buildPumpCreateInstruction(input);
  const owner = signer(input.owner, 'wallet');
  const mint = signer(input.mint, 'mint signer');
  const tx = new Transaction({ feePayer: owner, recentBlockhash: blockhash }).add(instruction);
  const message = tx.compileMessage();
  if (
    message.header.numRequiredSignatures !== 2 ||
    !message.accountKeys[0].equals(owner) ||
    !message.accountKeys[1].equals(mint)
  )
    throw Error('Pump transaction must require only the wallet and mint signers.');

  const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  if (bytes.length > 1232) throw Error('Pump transaction exceeds the Solana transaction size limit.');
  return bytes.toString('base64');
}

type Account = { lamports: number; owner: string; executable: boolean };
type ContextValue<T> = { context: { slot: number }; value: T };
const MAX_NETWORK_FEE_LAMPORTS = 50_000;
const MAX_DEBIT_LAMPORTS = 50_000_000;

function natural(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid devnet RPC quote.');
  return value;
}

/**
 * Informational simulation only. It does not verify all Pump account effects,
 * authorize signing, or provide a submission or recovery mechanism.
 */
export async function simulatePumpDevnet(input: PumpCreateInput) {
  const reviewed: PumpCreateInput = {
    name: input.name,
    symbol: input.symbol,
    uri: input.uri,
    mint: input.mint,
    owner: input.owner,
  };
  await assertCluster();
  const instruction = await buildPumpCreateInstruction(reviewed);
  const curve = instruction.keys[2].pubkey.toBase58();
  if (curve !== bondingCurvePda(new PublicKey(reviewed.mint)).toBase58())
    throw Error('Unexpected Pump bonding curve address.');
  const addresses = [reviewed.owner, reviewed.mint, curve];
  const before = await rpc<ContextValue<(Account | null)[]>>('getMultipleAccounts', [
    addresses, { commitment: 'confirmed', encoding: 'base64' },
  ]);
  if (!Array.isArray(before.value) || before.value.length !== 3 || !before.value[0])
    throw Error('Devnet payer account is unavailable.');
  const payer = before.value[0];
  if (payer.owner !== '11111111111111111111111111111111' || payer.executable || !natural(payer.lamports))
    throw Error('Use a funded system wallet on devnet.');
  if (before.value[1] || before.value[2]) throw Error('The mint or bonding curve already exists on devnet.');
  const slot = natural(before.context.slot);
  const latest = await rpc<ContextValue<{ blockhash: string; lastValidBlockHeight: number }>>(
    'getLatestBlockhash', [{ commitment: 'confirmed', minContextSlot: slot }],
  );
  const blockhashSlot = natural(latest.context.slot);
  if (blockhashSlot < slot) throw Error('Devnet returned a stale blockhash.');
  const lastValidBlockHeight = natural(latest.value.lastValidBlockHeight);
  if (!lastValidBlockHeight) throw Error('Devnet returned an invalid blockhash expiry.');
  const base64 = await buildPumpUnsignedTransaction(reviewed, latest.value.blockhash);
  const tx = Transaction.from(Buffer.from(base64, 'base64'));
  const fee = await rpc<ContextValue<number | null>>('getFeeForMessage', [
    tx.serializeMessage().toString('base64'), { commitment: 'confirmed', minContextSlot: blockhashSlot },
  ]);
  if (natural(fee.context.slot) < blockhashSlot) throw Error('Devnet returned a stale fee quote.');
  if (fee.value === null) throw Error('Devnet blockhash expired. Retry the simulation.');
  const feeLamports = natural(fee.value);
  if (feeLamports > MAX_NETWORK_FEE_LAMPORTS) throw Error('Network fee exceeds the devnet limit.');
  const simulation = await rpc<ContextValue<{ err: unknown; accounts: (Account | null)[] | null }>>(
    'simulateTransaction',
    [base64, {
      commitment: 'confirmed', encoding: 'base64', sigVerify: false, minContextSlot: blockhashSlot,
      accounts: { encoding: 'base64', addresses },
    }],
  );
  if (simulation.value.err !== null)
    throw Error(`Pump devnet simulation failed (${JSON.stringify(simulation.value.err).slice(0, 140)}).`);
  if (natural(simulation.context.slot) < blockhashSlot) throw Error('Devnet returned a stale simulation.');
  const accounts = simulation.value.accounts;
  if (!Array.isArray(accounts) || accounts.length !== 3 || !accounts[0] || !accounts[1] || !accounts[2])
    throw Error('Devnet simulation did not return all expected accounts.');
  if (accounts[0].owner !== payer.owner || accounts[0].executable ||
      accounts[1].owner !== 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' || accounts[1].executable ||
      accounts[2].owner !== instruction.programId.toBase58() || accounts[2].executable)
    throw Error('Unexpected Pump devnet account owners.');
  const estimatedDebitLamports = natural(payer.lamports - natural(accounts[0].lamports));
  if (estimatedDebitLamports < feeLamports || estimatedDebitLamports > MAX_DEBIT_LAMPORTS)
    throw Error('Simulated SOL cost outside the devnet limit.');
  return Object.freeze({
    network: 'devnet' as const, mint: reviewed.mint, owner: reviewed.owner, curve,
    feeLamports, estimatedDebitLamports, lastValidBlockHeight,
    limitLamports: MAX_DEBIT_LAMPORTS,
    base64,
  });
}
