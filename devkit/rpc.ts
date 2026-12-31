const RPC = 'https://api.devnet.solana.com';
const GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
let requestId = 0;

export async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const id = ++requestId;
  const response = await fetch(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw Error('Solana devnet is unreachable. Retry in a moment.');
  });
  if (!response.ok) throw Error(`Devnet RPC returned HTTP ${response.status}. Try again later.`);
  const data = await response.json();
  if (data.id !== id || data.jsonrpc !== '2.0') throw Error('Invalid devnet RPC response.');
  if (data.error) throw Error(`Devnet rejected ${method} (${data.error.code}). Refresh the preview.`);
  if (!('result' in data)) throw Error('Missing devnet RPC result.');
  return data.result as T;
}

export async function assertDevnet(): Promise<void> {
  if ((await rpc('getGenesisHash')) !== GENESIS)
    throw Error('Wrong network. This flow accepts Solana devnet only.');
}
