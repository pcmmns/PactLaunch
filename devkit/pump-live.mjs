import { Keypair, PublicKey, Transaction } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, unpackAccount, unpackMint } from '@solana/spl-token';
import { PUMP_SDK } from '@pump-fun/pump-sdk';
import { buildPumpCreateInstruction, simulatePumpDevnet, verifyPumpCreate } from './types/pump.mjs';

const endpoint = 'https://api.devnet.solana.com';
let id = 0;
async function rpc(method, params = []) {
  const requestId = ++id;
  let response;
  // The public devnet endpoint rate-limits (HTTP 429); retry with backoff.
  for (let attempt = 0; ; attempt++) {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    if ((response.status !== 429 && response.status < 500) || attempt >= 5) break;
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
  if (!response.ok) throw Error(`${method}: devnet returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.jsonrpc !== '2.0' || result.id !== requestId || result.error || !('result' in result))
    throw Error(`${method}: ${result.error?.message || 'invalid RPC response'}`);
  return result.result;
}

if (await rpc('getGenesisHash') !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
  throw Error('Wrong network; this check only supports Solana devnet.');

// Simulation does not sign, submit, or debit the selected public devnet account.
// Find recent public fee payers without relying on rate-limited getLargestAccounts.
let owner;
const seen = new Set();
async function checkCandidate(address) {
  if (typeof address !== 'string' || seen.has(address)) return false;
  seen.add(address);
  try {
    if (!PublicKey.isOnCurve(new PublicKey(address))) return false;
    const account = (await rpc('getAccountInfo', [address, { commitment: 'confirmed', encoding: 'base64' }])).value;
    return Boolean(account && !account.executable && account.owner === '11111111111111111111111111111111' &&
      account.lamports >= 100_000_000);
  } catch { return false; }
}
try {
  const recent = await rpc('getSignaturesForAddress', [
    '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
    { commitment: 'confirmed', limit: 100 },
  ]);
  for (const { signature, err } of recent) {
    if (err) continue;
    let record;
    try {
      record = await rpc('getTransaction', [
        signature, { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 },
      ]);
    } catch { continue; }
    const message = record?.transaction?.message;
    const signers = message?.accountKeys?.slice(0, message?.header?.numRequiredSignatures ?? 1) ?? [];
    for (const address of signers) if (await checkCandidate(address)) { owner = address; break; }
    if (owner) break;
  }
} catch { /* fall back to recent block fee payers below */ }
// Fallback: fee payers of recent devnet blocks, in case Pump activity is sparse or RPC is flaky.
if (!owner) {
  const slot = await rpc('getSlot', [{ commitment: 'finalized' }]);
  for (let s = slot; s > slot - 150 && !owner; s--) {
    let block;
    try {
      block = await rpc('getBlock', [s, {
        commitment: 'finalized', transactionDetails: 'accounts', rewards: false, maxSupportedTransactionVersion: 0,
      }]);
    } catch { continue; }
    for (const tx of block?.transactions ?? []) {
      if (tx.meta?.err) continue;
      for (const { pubkey, signer } of tx.transaction?.accountKeys ?? [])
        if (signer && await checkCandidate(pubkey)) { owner = pubkey; break; }
      if (owner) break;
    }
  }
}
// Last resort: validator identities are public, system-owned, and fund vote fees.
if (!owner) {
  try {
    for (const { pubkey } of await rpc('getClusterNodes')) if (await checkCandidate(pubkey)) { owner = pubkey; break; }
  } catch { /* handled below */ }
}
if (!owner) throw Error('No funded public devnet system wallet found for unsigned simulation.');
const mint = Keypair.generate().publicKey.toBase58();

const input = {
  name: 'VouchForge devnet test',
  symbol: 'VFTEST',
  uri: 'https://example.org/vouchforge-devnet-test.json',
  mint,
  owner,
};
const quote = await simulatePumpDevnet(input);
const transaction = Transaction.from(Buffer.from(quote.base64, 'base64'));
if (quote.network !== 'devnet' || quote.mint !== mint || quote.owner !== owner ||
    transaction.signatures.length !== 2 || transaction.signatures.some(({ signature }) => signature !== null))
  throw Error('Unexpected unsigned Pump simulation result.');
console.log(`Unsigned Pump create simulated. Estimated debit: ${quote.estimatedDebitLamports} test lamports.`);
const instruction = await buildPumpCreateInstruction(input);
const addresses = [mint, instruction.keys[2].pubkey.toBase58(), instruction.keys[3].pubkey.toBase58()];
const simulation = await rpc('simulateTransaction', [quote.base64, {
  commitment: 'confirmed', encoding: 'base64', sigVerify: false, accounts: { encoding: 'base64', addresses },
}]);
if (simulation.value.err || simulation.value.accounts?.length !== 3 || simulation.value.accounts.some((a) => !a))
  throw Error('Unable to inspect Pump simulation account effects.');
const account = (raw) => ({
  ...raw,
  owner: new PublicKey(raw.owner),
  data: Buffer.from(raw.data[0], 'base64'),
});
const [mintInfo, curveInfo, tokenInfo] = simulation.value.accounts.map(account);
await verifyPumpCreate(input, transaction, mintInfo, curveInfo, tokenInfo);
console.log('Guard verified the simulated Pump instruction and account effects.');
const token = unpackMint(new PublicKey(mint), mintInfo, TOKEN_2022_PROGRAM_ID);
const curve = PUMP_SDK.decodeBondingCurve(curveInfo);
const inventory = unpackAccount(instruction.keys[3].pubkey, tokenInfo, TOKEN_2022_PROGRAM_ID);
console.log(JSON.stringify({
  mintSupply: token.supply.toString(), decimals: token.decimals,
  mintAuthority: token.mintAuthority?.toBase58() ?? null,
  freezeAuthority: token.freezeAuthority?.toBase58() ?? null,
  creatorMatches: curve.creator.toBase58() === owner,
  curveSupply: curve.tokenTotalSupply.toString(),
  curveRealTokenReserves: curve.realTokenReserves.toString(),
  curveInventory: inventory.amount.toString(),
  curveQuoteReserves: curve.realQuoteReserves.toString(),
  quoteMint: curve.quoteMint.toBase58(),
  mayhem: curve.isMayhemMode, cashback: curve.isCashbackCoin, holderReward: curve.isHolderReward,
}));
console.log('No wallet was connected, no funds were spent, and no token transaction was signed or submitted.');
