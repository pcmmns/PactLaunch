const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const ENDPOINT = 'https://api.devnet.solana.com'

export type MintFacts = {
  program: 'Token' | 'Token-2022'
  supply: bigint
  decimals: number
  mintAuthorityRevoked: boolean
  freezeAuthorityNone: boolean
  metadata?: MetadataFacts
  extensions?: ExtensionRisks
}

/** Token-2022 embedded metadata. Legacy Token mints keep metadata elsewhere and are not read. */
export type MetadataFacts = {
  pointerLocked: boolean
  onMint: boolean
  updateAuthorityRevoked: boolean | null
  uri: string | null
}

/** Token-2022 extensions that let someone take value from holders. */
export type ExtensionRisks = { transferFeeBps: number | null; permanentDelegate: boolean }

const TRANSFER_FEE_CONFIG = 1
const PERMANENT_DELEGATE = 12
const MINT_TYPE_OFFSET = 165
const METADATA_POINTER = 18
const TOKEN_METADATA = 19
const zero = (b: Uint8Array) => b.every((x) => x === 0)
const same = (a: Uint8Array, b: Uint8Array) => a.every((x, i) => x === b[i])

export function parseExtensions(data: Uint8Array): ExtensionRisks | undefined {
  if (data.length <= MINT_TYPE_OFFSET + 1 || data[MINT_TYPE_OFFSET] !== 1) return undefined
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const risks: ExtensionRisks = { transferFeeBps: null, permanentDelegate: false }
  for (let at = MINT_TYPE_OFFSET + 1; at + 4 <= data.length; ) {
    const type = view.getUint16(at, true)
    const length = view.getUint16(at + 2, true)
    const start = at + 4
    if (start + length > data.length) break
    if (type === TRANSFER_FEE_CONFIG && length >= 108) {
      // Either fee may be current depending on the epoch, so report the higher one.
      risks.transferFeeBps = Math.max(view.getUint16(start + 64 + 8 + 8, true), view.getUint16(start + 64 + 18 + 8 + 8, true))
    }
    if (type === PERMANENT_DELEGATE && length >= 32 && !zero(data.subarray(start, start + 32))) risks.permanentDelegate = true
    at = start + length
  }
  return risks
}

export function parseMetadata(data: Uint8Array): MetadataFacts | undefined {
  if (data.length <= MINT_TYPE_OFFSET + 1 || data[MINT_TYPE_OFFSET] !== 1) return undefined
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let pointer: { authority: Uint8Array; address: Uint8Array } | undefined
  let embedded: { updateAuthority: Uint8Array; mint: Uint8Array; uri: string | null } | undefined
  for (let at = MINT_TYPE_OFFSET + 1; at + 4 <= data.length; ) {
    const type = view.getUint16(at, true)
    const length = view.getUint16(at + 2, true)
    const start = at + 4
    if (start + length > data.length) return undefined
    const value = data.subarray(start, start + length)
    if (type === METADATA_POINTER && length >= 64) pointer = { authority: value.subarray(0, 32), address: value.subarray(32, 64) }
    if (type === TOKEN_METADATA && length >= 76) {
      let uri: string | null = null
      const field = (offset: number) => {
        if (offset + 4 > length) return undefined
        const size = view.getUint32(start + offset, true)
        if (offset + 4 + size > length) return undefined
        return { text: new TextDecoder().decode(value.subarray(offset + 4, offset + 4 + size)), next: offset + 4 + size }
      }
      const name = field(64)
      const symbol = name && field(name.next)
      const link = symbol && field(symbol.next)
      if (link) uri = link.text
      embedded = { updateAuthority: value.subarray(0, 32), mint: value.subarray(32, 64), uri }
    }
    at = start + length
  }
  if (!pointer) return undefined
  return {
    pointerLocked: zero(pointer.authority),
    onMint: !!embedded && same(pointer.address, embedded.mint),
    updateAuthorityRevoked: embedded ? zero(embedded.updateAuthority) : null,
    uri: embedded?.uri ?? null,
  }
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
    metadata: program === 'Token-2022' ? parseMetadata(data) : undefined,
    extensions: program === 'Token-2022' ? parseExtensions(data) : undefined,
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

export type Concentration = { top: number; top10: number }

/** Shares of supply held by the largest token accounts. Accounts are not owners. */
export function concentration(amounts: unknown, supply: bigint): Concentration | null {
  if (supply <= 0n || !Array.isArray(amounts)) return null
  const raw = amounts
    .map((x) => (typeof x === 'string' && /^\d+$/.test(x) ? BigInt(x) : null))
    .filter((x): x is bigint => x !== null)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
  if (!raw.length) return null
  const share = (list: bigint[]) => Math.min(100, Number((list.reduce((a, b) => a + b, 0n) * 10000n) / supply) / 100)
  return { top: share(raw.slice(0, 1)), top10: share(raw.slice(0, 10)) }
}

async function call(method: string, params: unknown[], signal?: AbortSignal) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal,
  })
  if (!response.ok) throw Error('The network is unavailable. Try again shortly.')
  return response.json()
}

export async function fetchConcentration(
  mint: string,
  supply: bigint,
  signal?: AbortSignal,
): Promise<Concentration | null> {
  const body = await call('getTokenLargestAccounts', [mint, { commitment: 'confirmed' }], signal)
  const rows = body?.result?.value
  return concentration(Array.isArray(rows) ? rows.map((x: any) => x?.amount) : null, supply)
}

export type MetadataReview = { problems: string[]; image: string | null; links: string[] }

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|\[.*\]|\d{1,3}(\.\d{1,3}){3})$/i

/** Returns a normalized public HTTPS URL, or null for anything else. */
export function publicHttps(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.username || u.password || PRIVATE_HOST.test(u.hostname)) return null
    return u.href
  } catch {
    return null
  }
}

/** Checks the off-chain JSON a token points at. It reports problems and does not fetch anything. */
export function reviewMetadata(json: unknown): MetadataReview {
  const problems: string[] = []
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { problems: ['Metadata is not a JSON object.'], image: null, links: [] }
  const m = json as Record<string, unknown>
  for (const key of ['name', 'symbol'] as const)
    if (typeof m[key] !== 'string' || !m[key].trim()) problems.push(`Missing ${key}.`)
  const image = publicHttps(m.image)
  if (!m.image) problems.push('Missing image.')
  else if (!image) problems.push('Image is not a public HTTPS URL.')
  const links: string[] = []
  for (const key of ['external_url', 'website', 'twitter', 'telegram'])
    if (m[key] !== undefined && m[key] !== '') {
      const link = publicHttps(m[key])
      if (link) links.push(link)
      else problems.push(`${key} is not a public HTTPS URL.`)
    }
  return { problems, image, links }
}

const MAX_IMAGE_BYTES = 5_000_000

/** Returns problems from image response headers. Missing headers are not problems. */
export function reviewImageHeaders(type: string | null, length: string | null): string[] {
  const problems: string[] = []
  if (type && !/^image\//i.test(type.trim())) problems.push(`Image URL serves ${type.split(';')[0].trim()}, not an image.`)
  const bytes = Number(length)
  if (length && Number.isFinite(bytes) && bytes > MAX_IMAGE_BYTES) problems.push(`Image is ${(bytes / 1e6).toFixed(1)} MB; wallets and explorers may not load files over 5 MB.`)
  return problems
}

/** Reads only headers. A blocked or failed request is inconclusive, so it adds no problems. */
async function checkImage(url: string, signal: AbortSignal): Promise<string[]> {
  try {
    const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit' })
    void response.body?.cancel()
    if (!response.ok) return [`Image URL returned HTTP ${response.status}.`]
    return reviewImageHeaders(response.headers.get('content-type'), response.headers.get('content-length'))
  } catch {
    return []
  }
}

export async function fetchMetadataReview(uri: string, signal?: AbortSignal): Promise<MetadataReview> {
  if (!publicHttps(uri)) return { problems: ['Metadata URI is not a public HTTPS URL.'], image: null, links: [] }
  const timeout = AbortSignal.timeout(10_000)
  const response = await fetch(uri, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, redirect: 'error', credentials: 'omit' })
  if (!response.ok) return { problems: [`Metadata URL returned HTTP ${response.status}.`], image: null, links: [] }
  const text = await response.text()
  if (text.length > 100_000) return { problems: ['Metadata file is unusually large.'], image: null, links: [] }
  let review: MetadataReview
  try {
    review = reviewMetadata(JSON.parse(text))
  } catch {
    return { problems: ['Metadata is not valid JSON.'], image: null, links: [] }
  }
  if (review.image) review.problems.push(...(await checkImage(review.image, signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000))))
  return review
}

export type EarlyBuyers = { count: number; checked: number; share: number }

const EARLY_SLOTS = 5

/** Large accounts whose first activity came within a few slots of the mint's first activity. Includes creator accounts. */
export function earlyBuyers(
  mintSlot: number,
  firstSlots: (number | null)[],
  amounts: bigint[],
  supply: bigint,
): EarlyBuyers | null {
  if (supply <= 0n || !Number.isSafeInteger(mintSlot) || firstSlots.length !== amounts.length) return null
  let count = 0
  let held = 0n
  let checked = 0
  firstSlots.forEach((slot, i) => {
    if (slot == null) return
    checked++
    if (slot - mintSlot <= EARLY_SLOTS) {
      count++
      held += amounts[i]
    }
  })
  if (!checked) return null
  return { count, checked, share: Math.min(100, Number((held * 10000n) / supply) / 100) }
}

/** Oldest confirmed slot for an address, or null when its history is too long to page through. */
async function oldestSlot(address: string, signal?: AbortSignal): Promise<number | null> {
  let before: string | undefined
  for (let page = 0; page < 3; page++) {
    const body = await call('getSignaturesForAddress', [address, { limit: 1000, commitment: 'confirmed', ...(before && { before }) }], signal)
    const rows = body?.result
    if (!Array.isArray(rows)) return null
    if (!rows.length) return null
    const last = rows[rows.length - 1]
    if (rows.length < 1000) return Number.isSafeInteger(last?.slot) ? last.slot : null
    before = last?.signature
    if (typeof before !== 'string') return null
  }
  return null
}

export async function fetchEarlyBuyers(mint: string, supply: bigint, signal?: AbortSignal): Promise<EarlyBuyers | null> {
  const body = await call('getTokenLargestAccounts', [mint, { commitment: 'confirmed' }], signal)
  const rows = (Array.isArray(body?.result?.value) ? body.result.value : []).slice(0, 10)
  const accounts = rows.filter((x: any) => typeof x?.address === 'string' && typeof x?.amount === 'string' && /^\d+$/.test(x.amount))
  if (!accounts.length) return null
  const mintSlot = await oldestSlot(mint, signal)
  if (mintSlot == null) return null
  const firstSlots = await Promise.all(accounts.map((x: any) => oldestSlot(x.address, signal).catch(() => null)))
  return earlyBuyers(mintSlot, firstSlots, accounts.map((x: any) => BigInt(x.amount)), supply)
}
