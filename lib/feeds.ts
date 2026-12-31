import { launchesFromReport } from './evidence'
// Adapter contracts are shared with the limited browser fallback. No wallet or keys are used.
export const PACT = 'C1UFdNPCQwecqTwkDacrSWXzrwBipf6qEJL4Hxznpump'
export const pactDisclosuresUrl = '?mint=' + PACT + '&report=disclosures'
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const program = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const newer = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const pumpId = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
export const labels = {
  chain: 'Solana RPC',
  holders: 'Solana accounts',
  jup: 'Jupiter',
  dex: 'DEX Screener',
  rug: 'RugCheck',
  gecko: 'GeckoTerminal',
}
export type Feed = keyof typeof labels
export type Data = Record<string, any>
export type Part = { v?: Data; error?: string; at: number; via?: string; fallbackAt?: number }
export type Bundle = Partial<Record<Feed, Part>>
export function valid(s: unknown): s is string {
  if (typeof s !== 'string' || !s.match(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)) return false
  let n = BigInt(0)
  for (const ch of s)
    n = n * BigInt(58) + BigInt('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'.indexOf(ch))
  return (
    (s.match(/^1*/)?.[0].length || 0) + (n === BigInt(0) ? 0 : Math.ceil(n.toString(2).length / 8)) === 32
  )
}
export const num = (v: any): number | null =>
  (typeof v === 'number' || (typeof v === 'string' && v.trim())) && Number.isFinite(Number(v))
    ? Number(v)
    : null
const str = (s: any, n = 90) =>
  typeof s === 'string'
    ? s
        .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
        .trim()
        .slice(0, n)
    : ''
const list = (a: any): any[] => (Array.isArray(a) ? a : [])
const pk = (s: any) => (valid(s) ? s : undefined)
const yes = (x: any) => (typeof x === 'boolean' ? x : null)
const authority = (a: any) => (a === null ? true : pk(a) ? false : null)
const rpc1 = 'https://api.mainnet.solana.com',
  rpc2 = 'https://solana.api.onfinality.io/public'
export const urls = (m: string) => ({
  chain: 'https://solscan.io/token/' + m,
  holders: 'https://solscan.io/token/' + m + '#holders',
  jup: 'https://api.jup.ag/tokens/v2/search?query=' + m,
  dex: 'https://api.dexscreener.com/token-pairs/v1/solana/' + m,
  rug: 'https://api.rugcheck.xyz/v1/tokens/' + m + '/report',
  gecko: 'https://api.geckoterminal.com/api/v2/networks/solana/tokens/' + m + '?include=top_pools',
})
async function json(url: string, timeout: number, body?: any) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout)
  try {
    const r = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: body ? { 'Content-Type': 'application/json' } : { Accept: 'application/json' },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    })
    if (!r.ok) {
      r.body?.cancel().catch(() => {})
      throw Error(r.status === 429 ? 'Rate limited' : r.status === 404 ? 'Not indexed' : 'HTTP ' + r.status)
    }
    const text = await r.text()
    if (text.length > 3500000) throw Error('Response too large')
    return JSON.parse(text)
  } catch (e: any) {
    throw Error(
      e?.name === 'AbortError'
        ? 'Timed out'
        : e?.name === 'SyntaxError'
          ? 'Unexpected response'
          : e?.message?.slice(0, 55) || 'No response',
    )
  } finally {
    clearTimeout(timer)
  }
}
async function rpc(host: string, method: string, params: any[], ms = 5000) {
  const j = await json(host, ms, { jsonrpc: '2.0', id: 1, method, params })
  if (!j?.result || j.error) throw Error(j?.error?.code === 429 ? 'Rate limited' : 'RPC unavailable')
  return j.result
}
const params = { encoding: 'jsonParsed', commitment: 'finalized' }
export function parseMint(r: any) {
  const a = r?.value
  if (a === null) return { invalid: 'No account exists for this address on Solana mainnet.' }
  if (!a || typeof a.owner !== 'string') throw Error('Missing account')
  if (![program, newer].includes(a.owner))
    return { invalid: 'This is not a Solana token mint. Use a mint address, not a wallet or trading pair.' }
  const p = a.data?.parsed
  if (!p) throw Error('Mint not parsed')
  if (p.type !== 'mint' || p.info?.isInitialized === false)
    return { invalid: 'This address is not an initialized token mint. Check the mint address.' }
  const i = p.info,
    e = list(i.extensions),
    meta = e.find((z) => z.extension === 'tokenMetadata')?.state
  if (!/^\d+$/.test(i.supply) || !Number.isInteger(i.decimals)) throw Error('Missing supply')
  return {
    supply: Number(i.supply) / 10 ** i.decimals,
    raw: String(i.supply),
    decimals: i.decimals,
    slot: r.context?.slot,
    program: a.owner,
    mintOff: authority(i.mintAuthority),
    freezeOff: authority(i.freezeAuthority),
    updateOff: authority(meta?.updateAuthority),
    mintKey: pk(i.mintAuthority),
    freezeKey: pk(i.freezeAuthority),
    name: str(meta?.name),
    symbol: str(meta?.symbol, 32),
    extensions: e.map((z) => str(z.extension, 50)),
    hook: pk(e.find((z) => z.extension === 'transferHook')?.state?.programId),
    fee: num(
      e.find((z) => z.extension === 'transferFeeConfig')?.state?.newerTransferFee?.transferFeeBasisPoints,
    ),
    delegate: pk(e.find((z) => z.extension === 'permanentDelegate')?.state?.delegate),
  }
}
async function mint(m: string) {
  try {
    return parseMint(await rpc(publicNode, 'getAccountInfo', [m, params], 5000))
  } catch {
    return parseMint(await rpc(rpc1, 'getAccountInfo', [m, params], 4500))
  }
}
const publicNode = 'https://solana-rpc.publicnode.com'
const slotOK = (n: any) => Number.isSafeInteger(n) && n > 0
const atomic = (v: unknown): v is string =>
  typeof v === 'string' && /^(0|[1-9]\d{0,19})$/.test(v) && BigInt(v) <= 18446744073709551615n
type Discovery = 'largest' | 'rug' | 'activity'

// Discovery contributes addresses only. Re-read the mint and token accounts together
// so that every balance, owner and the denominator come from one finalized bank.
export function holderSnapshot(m: string, addresses: string[], b: any, discovery: Discovery, minSlot = 0) {
  const slot = b?.context?.slot,
    values = list(b?.value)
  if (
    !slotOK(slot) ||
    slot < minSlot ||
    values.length !== addresses.length + 1 ||
    new Set(addresses).size !== addresses.length ||
    addresses.some((k) => !valid(k) || k === m)
  )
    throw Error('Inconsistent account snapshot')
  const root = values[0],
    parsed = root?.data?.parsed,
    info = parsed?.info
  if (
    ![program, newer].includes(root?.owner) ||
    root.executable !== false ||
    parsed?.type !== 'mint' ||
    info?.isInitialized !== true ||
    !atomic(info.supply) ||
    !Number.isInteger(info.decimals) ||
    info.decimals < 0 ||
    info.decimals > 255
  )
    throw Error('Invalid mint snapshot')
  const rows: Data[] = []
  let total = 0n
  for (const [i, address] of addresses.entries()) {
    const account = values[i + 1]
    if (account === null) continue // closed since discovery
    const p = account?.data?.parsed,
      a = p?.info,
      t = a?.tokenAmount
    if (
      account?.owner !== root.owner ||
      account.executable !== false ||
      p?.type !== 'account' ||
      !['initialized', 'frozen'].includes(a?.state) ||
      a.mint !== m ||
      !valid(a.owner) ||
      t?.decimals !== info.decimals ||
      !atomic(t.amount)
    )
      throw Error('Invalid token account snapshot')
    if (t.amount === '0') continue
    total += BigInt(t.amount)
    rows.push({ address, owner: a.owner, raw: t.amount, amount: Number(t.amount) / 10 ** info.decimals })
  }
  if (!rows.length) throw Error('No funded accounts returned')
  if (total > BigInt(info.supply) && m !== 'So11111111111111111111111111111111111111112')
    throw Error('Accounts exceed mint supply')
  return {
    rows,
    slot,
    discovery,
    raw: info.supply,
    supply: Number(info.supply) / 10 ** info.decimals,
    decimals: info.decimals,
    program: root.owner,
  }
}

async function readBalances(m: string, keys: string[], discovery: Discovery, minSlot = 0) {
  const addresses = [...new Set(keys.filter((k) => valid(k) && k !== m))].slice(0, 20)
  if (!addresses.length) throw Error('No account addresses')
  const opts = minSlot ? { ...params, minContextSlot: minSlot } : params
  // PublicNode allows ten accounts including the mint. Never join snapshots across slots.
  async function read(host: string, slice: string[]) {
    const b = await rpc(host, 'getMultipleAccounts', [[m, ...slice], opts], 5500)
    return holderSnapshot(m, slice, b, discovery, minSlot)
  }
  const first = addresses.length <= 9 ? publicNode : rpc1
  const second = first === publicNode ? rpc1 : publicNode
  let host = first
  const snapshot = await read(first, addresses).catch(() => {
    host = second
    return read(second, addresses.slice(0, second === publicNode ? 9 : 20))
  })
  // Only a program-owned account can establish a Pump curve here.
  const owners = [...new Set(snapshot.rows.map((x) => x.owner))]
  try {
    const b = await rpc(
      host,
      'getMultipleAccounts',
      [
        owners,
        {
          encoding: 'base64',
          dataSlice: { offset: 0, length: 0 },
          commitment: 'finalized',
          minContextSlot: snapshot.slot,
        },
      ],
      1800,
    )
    if (slotOK(b.context?.slot) && b.context.slot >= snapshot.slot && b.value?.length === owners.length)
      for (const x of snapshot.rows) x.curve = b.value[owners.indexOf(x.owner)]?.owner === pumpId
  } catch {} // optional classification, never a substitute for reading balances
  return snapshot
}

// A busy mint may have no public holder index. A recent transaction can locate
// funded token accounts but cannot rank them. Verify its addresses again above.
async function activity(m: string) {
  const signatures = await rpc(publicNode, 'getSignaturesForAddress', [
    m,
    { limit: 15, commitment: 'finalized' },
  ])
  const candidates = list(signatures)
    .filter(
      (x) =>
        x?.err === null &&
        slotOK(x.slot) &&
        typeof x.signature === 'string' &&
        /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(x.signature),
    )
    .slice(0, 2)
  for (const x of candidates) {
    try {
      const tx = await rpc(publicNode, 'getTransaction', [
        x.signature,
        { ...params, maxSupportedTransactionVersion: 1 },
      ])
      if (tx?.meta?.err !== null || tx.slot !== x.slot || tx.transaction?.signatures?.[0] !== x.signature)
        continue
      const keys = list(tx.transaction.message?.accountKeys)
      const addresses = list(tx.meta.postTokenBalances)
        .filter(
          (t) =>
            t?.mint === m &&
            Number.isInteger(t.accountIndex) &&
            atomic(t.uiTokenAmount?.amount) &&
            t.uiTokenAmount.amount !== '0',
        )
        .map((t) => keys[t.accountIndex]?.pubkey)
        .filter(valid)
      if (addresses.length) return await readBalances(m, addresses.slice(0, 9), 'activity', x.slot)
    } catch {}
  }
  throw Error('No verified account sample')
}
async function largest(m: string, hints?: Promise<Part>) {
  try {
    const a = await rpc(rpc2, 'getTokenLargestAccounts', [m, { commitment: 'finalized' }], 2300)
    if (!slotOK(a.context?.slot)) throw Error('Missing account slot')
    return await readBalances(
      m,
      list(a.value).map((x) => x?.address),
      'largest',
      a.context.slot,
    )
  } catch (error) {
    if (!hints) throw error
    const p = await hints
    const addresses =
      p.fallbackAt || p.error
        ? []
        : list(p.v?.rows)
            .map((x) => x?.address)
            .filter(valid)
    return addresses.length ? readBalances(m, addresses, 'rug') : activity(m)
  }
}
const periods = ['5m', '1h', '6h', '24h']
function jup(a: any, m: string) {
  const v = list(a).find((x) => x?.id === m)
  if (!v) throw Error('Not indexed')
  const au = v.audit || {}
  return {
    name: str(v.name),
    symbol: str(v.symbol, 32),
    program: pk(v.tokenProgram),
    decimals: num(v.decimals),
    supply: num(v.totalSupply),
    creator: pk(v.dev),
    count: num(v.holderCount),
    first: str(v.firstPool?.createdAt),
    launchpad: str(v.launchpad),
    price: num(v.usdPrice),
    cap: num(v.mcap),
    fdv: num(v.fdv),
    liquidity: num(v.liquidity),
    updated: str(v.updatedAt),
    mintOff: yes(au.mintAuthorityDisabled),
    freezeOff: yes(au.freezeAuthorityDisabled),
    sus: yes(au.isSus),
    creatorPct: num(au.devBalancePercentage),
    devMints: num(au.devMints),
    topPct: num(au.topHoldersPercentage),
    stats: Object.fromEntries(
      periods.map((k) => {
        const s = v['stats' + k] || {}
        const bv = num(s.buyVolume),
          sv = num(s.sellVolume)
        return [
          k,
          {
            change: num(s.priceChange),
            buys: num(s.numBuys),
            sells: num(s.numSells),
            traders: num(s.numTraders),
            buyVolume: bv,
            sellVolume: sv,
            volume: bv !== null && sv !== null ? bv + sv : null,
          },
        ]
      }),
    ),
  }
}
export function dex(a: any, m: string) {
  const rows = list(a?.pairs ?? a)
    .filter((p) => p?.chainId === 'solana' && p?.baseToken?.address === m && valid(p?.pairAddress))
    .map((p) => ({
      pair: p.pairAddress,
      dex: str(p.dexId, 40),
      quote: str(p.quoteToken?.symbol, 24),
      name: str(p.baseToken.name),
      symbol: str(p.baseToken.symbol, 32),
      price: num(p.priceUsd),
      liquidity: num(p.liquidity?.usd),
      cap: num(p.marketCap),
      fdv: num(p.fdv),
      created: num(p.pairCreatedAt),
      stats: Object.fromEntries(
        periods.map((k) => {
          const s = k.slice(-1) + k.slice(0, -1)
          return [
            k,
            {
              buys: num(p.txns?.[s]?.buys),
              sells: num(p.txns?.[s]?.sells),
              change: num(p.priceChange?.[s]),
              volume: num(p.volume?.[s]),
            },
          ]
        }),
      ),
    }))
    .sort(
      (a, b) =>
        (b.liquidity || 0) - (a.liquidity || 0) ||
        (b.stats['24h'].volume || 0) - (a.stats['24h'].volume || 0),
    )
  if (!rows.length) throw Error('No base-token pair')
  return { pairs: rows.slice(0, 15) }
}
// A pool with no LP mint has nothing to lock, so a reported lock share is not evidence.
const noLpToken = (x: any) => x?.lp?.lpMint === '11111111111111111111111111111111'
/** Per-pool LP lock evidence as reported by RugCheck. Absent fields stay null. */
export function poolLocks(markets: any) {
  return list(markets)
    .map((x) => ({
      address: pk(x?.pubkey),
      kind: str(x?.marketType, 32),
      locked: num(x?.lp?.lpLockedPct),
      lockedUsd: num(x?.lp?.lpLockedUSD),
      unlockedUsd: num(x?.lp?.lpUnlockedUSD ?? x?.lp?.lpUnlocked),
    }))
    .filter((x, i) => x.address && x.locked != null && x.locked >= 0 && x.locked <= 100 && !noLpToken(list(markets)[i]))
    .slice(0, 8)
}
/** Locker records from RugCheck. unlockDate 0 or an implausible value means no expiry is stated. */
export function lockers(raw: any) {
  const values = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.values(raw) : []
  return values
    .slice(0, 8)
    .map((x: any) => {
      const d = num(x?.unlockDate)
      const ms = d != null && d > 0 ? (d < 1e11 ? d * 1000 : d) : null
      return {
        kind: str(x?.type, 40),
        usd: num(x?.usdcLocked),
        unlockAt: ms != null && ms >= Date.UTC(2000, 0, 1) && ms <= Date.UTC(2200, 0, 1) ? ms : null,
      }
    })
    .filter((x) => x.kind)
}
function rug(v: any, m: string) {
  if (v?.mint !== m || !v.token) throw Error('No matching report')
  const t = v.token,
    d = num(t.decimals),
    mk = v.tokenMeta || {},
    s = num(t.supply)
  const known = v.knownAccounts || {}
  return {
    riskCount: list(v.risks).length,
    risksAvailable: Array.isArray(v.risks),
    launches: launchesFromReport(v, v.creator, m),
    name: str(mk.name),
    symbol: str(mk.symbol, 32),
    creator: pk(v.creator),
    count: num(v.totalHolders),
    program: pk(v.tokenProgram),
    decimals: d,
    supply: d != null && s != null ? s / 10 ** d : null,
    mintOff: authority(t.mintAuthority),
    freezeOff: authority(t.freezeAuthority),
    updated: str(v.detectedAt),
    mutable: yes(mk.mutable),
    lp: num(v.lpLockedPct),
    pools: poolLocks(v.markets),
    lockers: lockers(v.lockers),
    rugged: yes(v.rugged),
    risks: list(v.risks)
      .slice(0, 15)
      .map((x) => ({ level: str(x.level), name: str(x.name), detail: str(x.description, 250) })),
    rows: list(v.topHolders)
      .slice(0, 30)
      .filter(
        (x) =>
          valid(x?.owner) && valid(x?.address) && num(x.uiAmount ?? x.uiAmountString ?? x.amount) !== null,
      )
      .map((x) => ({
        address: x.address,
        owner: x.owner,
        raw:
          (typeof x.amount === 'string' && /^\d+$/.test(x.amount)) ||
          (Number.isSafeInteger(x.amount) && x.amount >= 0)
            ? String(x.amount)
            : undefined,
        amount: num(x.uiAmountString ?? x.uiAmount) ?? (d != null ? Number(x.amount) / 10 ** d : null),
        label: str(known[x.owner]?.name, 60),
        curve: /pump.*bonding curve/i.test(known[x.owner]?.name || ''),
      }))
      .filter((x) => x.amount && Number.isFinite(x.amount) && x.amount > 0),
  }
}
function gecko(v: any, m: string) {
  const a = v?.data?.attributes
  if (a?.address !== m) throw Error('No matching token')
  const p = list(v.included)
    .filter(
      (x) =>
        x.type === 'pool' &&
        x.relationships?.base_token?.data?.id === 'solana_' + m &&
        valid(x?.attributes?.address),
    )
    .map(({ attributes: b, relationships: r }) => ({
      pair: b.address,
      dex: str(r?.dex?.data?.id),
      quote: str(b.name?.split('/')[1]),
      liquidity: num(b.reserve_in_usd),
      price: num(b.base_token_price_usd),
      created: num(Date.parse(b.pool_created_at)),
      stats: Object.fromEntries(
        periods.map((k) => {
          const h = k.slice(-1) + k.slice(0, -1)
          return [
            k,
            {
              buys: num(b.transactions?.[h]?.buys),
              sells: num(b.transactions?.[h]?.sells),
              change: num(b.price_change_percentage?.[h]),
              volume: num(b.volume_usd?.[h]),
            },
          ]
        }),
      ),
    }))
  return {
    name: str(a.name),
    symbol: str(a.symbol, 32),
    decimals: num(a.decimals),
    supply: num(a.normalized_total_supply),
    cap: num(a.market_cap_usd),
    fdv: num(a.fdv_usd),
    price: num(a.price_usd),
    liquidity: num(a.total_reserve_in_usd),
    volume: num(a.volume_usd?.h24),
    pairs: p.slice(0, 12),
  }
}
export async function provider(key: Feed, m: string, hints?: Promise<Part>): Promise<Part> {
  if (!valid(m) || !Object.hasOwn(labels, key)) return { error: 'Invalid request', at: Date.now() }
  try {
    let v
    if (key === 'chain') v = await mint(m)
    else if (key === 'holders') v = await largest(m, hints)
    else v = { dex, jup, gecko, rug }[key](await json(urls(m)[key], key === 'rug' ? 12000 : 6500), m)
    return { at: Date.now(), v }
  } catch (e: any) {
    return { at: Date.now(), error: e?.message || 'Unavailable' }
  }
}
