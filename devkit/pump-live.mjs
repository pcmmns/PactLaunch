import { Keypair, Transaction } from '@solana/web3.js';
import { simulatePumpDevnet } from './types/pump.mjs';

const endpoint = 'https://api.devnet.solana.com';
let id = 0;
async function rpc(method, params = []) {
  const requestId = ++id;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw Error(`${method}: devnet returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.jsonrpc !== '2.0' || result.id !== requestId || result.error || !('result' in result))
    throw Error(`${method}: ${result.error?.message || 'invalid RPC response'}`);
  return result.result;
}

if (await rpc('getGenesisHash') !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
  throw Error('Wrong network; this check only supports Solana devnet.');

// These ephemeral keys exist only in this process and are never used to sign.
const owner = Keypair.generate().publicKey.toBase58();
const mint = Keypair.generate().publicKey.toBase58();
let signature;
try {
  signature = await rpc('requestAirdrop', [owner, 100_000_000, { commitment: 'confirmed' }]);
} catch (error) {
  // The public devnet faucet is rate limited or retired; its outage is not a defect in this repository.
  console.log(`::warning::Skipping Pump simulation because the devnet faucet is unavailable (${error.message}).`);
  process.exit(0);
}
let funded = false;
for (let attempt = 0; attempt < 30; attempt++) {
  const status = (await rpc('getSignatureStatuses', [[signature], { searchTransactionHistory: true }])).value[0];
  if (status?.err) throw Error('The devnet faucet transaction failed.');
  if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
    funded = true;
    break;
  }
  await new Promise((resolve) => setTimeout(resolve, 2000));
}
if (!funded) throw Error('The devnet faucet did not confirm funding in time.');

const quote = await simulatePumpDevnet({
  name: 'VouchForge devnet test',
  symbol: 'VFTEST',
  uri: 'https://example.org/vouchforge-devnet-test.json',
  mint,
  owner,
});
const transaction = Transaction.from(Buffer.from(quote.base64, 'base64'));
if (quote.network !== 'devnet' || quote.mint !== mint || quote.owner !== owner ||
    transaction.signatures.length !== 2 || transaction.signatures.some(({ signature }) => signature !== null))
  throw Error('Unexpected unsigned Pump simulation result.');
console.log(`Unsigned Pump create simulated. Estimated debit: ${quote.estimatedDebitLamports} test lamports.`);
console.log('No user wallet or signed token transaction was used.');
