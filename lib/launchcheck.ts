const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const ENDPOINT = 'https://api.devnet.solana.com'

export type MintFacts = {
  program: 'Token' | 'Token-2022'
  supply: bigint
  decimals: number
  mintAuthorityRevoked: boolean
  freezeAuthorityNone: boolean
}

/** Reads the fixed SPL mint header shared by both token programs. */
export function parseMint(data: Uint8Array, owner: string): MintFacts {
  const program = owner === TOKEN ? 'Token' : owner === TOKEN_2022 ? 'Token-2022' : undefined
  if (!program) throw Error('This address is not a Solana token mint.')
  if (data.length < 82 || data[45] !== 1) throw Error('This mint is not initialized.')
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  return {
    program,
    supply: view.getBigUint64(36, true),
    decimals: data[44],
    mintAuthorityRevoked: view.getUint32(0, true) === 0,
    freezeAuthorityNone: view.getUint32(46, true) === 0,
  }
}

export const isFixedSupply = (f: MintFacts) => f.mintAuthorityRevoked && f.freezeAuthorityNone

export function formatSupply(supply: bigint, decimals: number): string {
  const unit = 10n ** BigInt(decimals)
  const whole = (supply / unit).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const fraction = (supply % unit).toString().padStart(decimals, '0').replace(/0+$/, '')
  return fraction ? whole + '.' + fraction : whole
}

export async function fetchMint(mint: string, signal?: AbortSignal): Promise<MintFacts> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getAccountInfo',
      params: [mint, { commitment: 'confirmed', encoding: 'base64' }],
    }),
    signal,
  })
  if (!response.ok) throw Error('The network is unavailable. Try again shortly.')
  const body = await response.json()
  if (body?.error) throw Error('The network could not read this address.')
  const value = body?.result?.value
  if (!value) throw Error('No mint was found at this address.')
  const encoded = value.data?.[0]
  if (typeof encoded !== 'string' || typeof value.owner !== 'string') throw Error('Unexpected network response.')
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
  return parseMint(bytes, value.owner)
}
