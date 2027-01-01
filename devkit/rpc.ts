import { ACTIVE } from './cluster.js';

let requestId = 0;
const Label = ACTIVE.label[0].toUpperCase() + ACTIVE.label.slice(1);

export async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const id = ++requestId;
  const response = await fetch(ACTIVE.rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw Error(`Solana ${ACTIVE.label} is unreachable. Retry in a moment.`);
  });
  if (!response.ok) throw Error(`${Label} RPC returned HTTP ${response.status}. Try again later.`);
  const data = await response.json();
  if (data.id !== id || data.jsonrpc !== '2.0') throw Error(`Invalid ${ACTIVE.label} RPC response.`);
  if (data.error) throw Error(`${Label} rejected ${method} (${data.error.code}). Refresh the preview.`);
  if (!('result' in data)) throw Error(`Missing ${ACTIVE.label} RPC result.`);
  return data.result as T;
}

/** Refuses to continue unless the RPC endpoint reports the active cluster's genesis hash. */
export async function assertCluster(): Promise<void> {
  if ((await rpc('getGenesisHash')) !== ACTIVE.genesisHash)
    throw Error(`Wrong network. This flow accepts Solana ${ACTIVE.label} only.`);
}
