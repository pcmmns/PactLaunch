import { PACT, newer, program, type Bundle, type Data } from './feeds'
import { baseline, curve, owners } from './baseline'
export type Holder = {
  owner: string
  amount: number
  pct: number | null
  label: string
  curve: boolean
  creator: boolean
  relative: number | null
  raw?: string
}
export type Check = {
  label: string
  value: string
  tone: 'good' | 'warn' | 'bad' | 'unknown' | 'info'
  detail: string
}
export const short = (s: string, n = 5) => (s ? s.slice(0, n) + '…' + s.slice(-n) : 'Unknown')
export function money(n?: number | null, compact = true) {
  if (n == null || !Number.isFinite(n)) return '—'
  if (n !== 0 && Math.abs(n) < 0.01)
    return '$' + n.toLocaleString('en-US', { maximumSignificantDigits: 5, minimumSignificantDigits: 2 })
  return (
    '$' +
    n.toLocaleString('en-US', {
      notation: compact && n >= 100000 ? 'compact' : 'standard',
      minimumFractionDigits: 2,
      maximumFractionDigits: n < 1 && n !== 0 ? 5 : 2,
    })
  )
}
export function number(n?: number | null, compact = true) {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toLocaleString('en-US', {
    notation: compact && n >= 100000 ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 2 : 8,
  })
}
export const pct = (v?: number | null) =>
  v == null || !Number.isFinite(v) ? '—' : v > 0 && v < 0.01 ? '<0.01%' : v.toFixed(2) + '%'
type Pool = { address?: string; kind: string; locked: number | null }
const partiallyUnlocked = (pools?: Pool[]) => !!pools?.some((p) => p.locked != null && p.locked < 80)
function poolSummary(pools?: Pool[]) {
  if (!pools?.length) return ''
  return (
    ' Pools: ' +
    pools.map((p) => (p.kind || 'Pool') + ' ' + short(p.address || '', 4) + ' ' + pct(p.locked as number) + ' locked').join('; ') +
    '.'
  )
}
type Locker = { kind: string; unlockAt: number | null }
const DAY = 86_400_000
const lockExpiring = (l?: Locker[], now = Date.now()) => !!l?.some((x) => x.unlockAt != null && x.unlockAt < now + 30 * DAY)
function lockerSummary(l?: Locker[], now = Date.now()) {
  if (!l?.length) return ''
  return (
    ' Lockers: ' +
    l
      .map((x) => x.kind + (x.unlockAt == null ? ' (no unlock date stated)' : (x.unlockAt < now ? ' (unlock date passed ' : ' (unlocks ') + new Date(x.unlockAt).toISOString().slice(0, 10) + ')'))
      .join('; ') +
    '.'
  )
}
export function explain(m: string, input: Bundle, archive = false) {
  const data: Bundle = archive && m === PACT ? baseline : input
  const a = data.chain?.v || {},
    j = data.jup?.v || {},
    r = data.rug?.v || {},
    g = data.gecko?.v || {},
    ds = data.dex?.v || {}
  const pairs: Data[] = ds.pairs?.length ? ds.pairs : g.pairs || [],
    p: Data = pairs[0] || {}
  const pairSource = ds.pairs?.length ? 'DEX Screener' : 'GeckoTerminal'
  const wrapped = m === 'So11111111111111111111111111111111111111112'
  const useAccounts = !!(
    data.holders?.v?.rows?.length &&
    (!data.holders?.fallbackAt || !r.rows?.length || data.rug?.fallbackAt)
  )
  const snapshot = useAccounts ? data.holders?.v : undefined
  const current = snapshot && !data.holders?.fallbackAt ? snapshot : undefined
  const supply: number | null = wrapped
    ? null
    : (current?.supply ?? a.supply ?? j.supply ?? r.supply ?? g.supply ?? null)
  const creator: string | undefined = r.creator || j.creator || (m === PACT ? owners.C : undefined)
  const tokenProgram = a.program || current?.program || j.program || r.program
  const rows: Data[] = useAccounts ? data.holders!.v!.rows : r.rows || []
  const grouped = new Map<string, Holder>()
  const seen = new Set<string>()
  for (const x of rows) {
    if (!x.owner || !Number.isFinite(x.amount) || x.amount <= 0 || (x.address && seen.has(x.address)))
      continue
    if (x.address) seen.add(x.address)
    const item: Holder = grouped.get(x.owner) || {
      owner: x.owner,
      amount: 0,
      pct: null,
      creator: creator === x.owner,
      label: x.label || '',
      relative: null,
      curve: false,
    }
    item.amount += x.amount
    if (x.raw) item.raw = (BigInt(item.raw || 0) + BigInt(x.raw)).toString()
    item.curve =
      !!x.curve ||
      item.curve ||
      (m === PACT && x.owner === curve) ||
      pairs.some((pair) => /^pump[.-]?fun$/i.test(pair.dex) && pair.pair === x.owner)
    if (!item.label && pairs.some((pair) => pair.pair === x.owner)) item.label = 'Pool'
    grouped.set(x.owner, item)
  }
  let holders = [...grouped.values()].sort((a, b) => b.amount - a.amount)
  const observed = holders.reduce((s, x) => s + x.amount, 0)
  const inconsistent = supply !== null && observed > supply * 1.00000001
  if (inconsistent) holders = []
  const reserve = holders.filter((x) => x.curve).reduce((s, x) => s + x.amount, 0)
  const outside = supply !== null && reserve > 0 ? Math.max(0, supply - reserve) : null
  const covered = supply && observed && !inconsistent ? Math.min(100, (observed / supply) * 100) : null
  const complete =
    !!supply &&
    !inconsistent &&
    (archive ||
      !!(
        current?.raw &&
        current.slot &&
        holders.length &&
        holders.every((x) => x.raw) &&
        holders.reduce((s, x) => s + BigInt(x.raw!), BigInt(0)) === BigInt(current.raw)
      ))
  for (const x of holders) {
    x.pct = supply ? Math.min(100, (x.amount / supply) * 100) : null
    x.relative = outside && !x.curve ? Math.min(100, (x.amount / outside) * 100) : null
  }
  const balances = holders.filter((x) => !x.curve),
    dev = holders.find((x) => x.creator)
  const creatorPct = dev?.pct ?? (creator && j.creator === creator ? j.creatorPct : null) ?? null
  const activitySample = snapshot?.discovery === 'activity' && !complete
  const concentration = activitySample ? null : (balances[0]?.relative ?? balances[0]?.pct ?? null)
  const count = complete ? balances.length : (j.count ?? r.count ?? null)
  const fromLaunch = m === PACT && !archive && dev?.owner === owners.C ? dev.amount - 16218672.979906 : null
  const stats: Data = {},
    statSource: Data = {}
  for (const k of ['5m', '1h', '6h', '24h']) {
    const js = j.stats?.[k] || {},
      ps = p.stats?.[k] || {}
    const fromJ = js.volume != null || (ps.volume == null && js.buys != null)
    stats[k] = fromJ ? js : ps
    statSource[k] = archive
      ? 'Solscan · First 19 swaps'
      : fromJ
        ? 'Jupiter · Token'
        : p.pair
          ? pairSource + ' · Primary pair'
          : 'Unavailable'
    if (stats[k].volume == null && k === '24h' && g.volume != null) {
      stats[k] = { volume: g.volume }
      statSource[k] = 'GeckoTerminal · Token'
    }
  }
  const mintOff = a.mintOff ?? j.mintOff ?? r.mintOff,
    freezeOff = a.freezeOff ?? j.freezeOff ?? r.freezeOff,
    updateOff = a.updateOff ?? (r.mutable != null ? !r.mutable : undefined),
    ext: string[] = a.extensions || []
  const liquidity = j.liquidity ?? p.liquidity ?? g.liquidity ?? null
  const price = j.price ?? p.price ?? g.price ?? null,
    cap = j.cap ?? p.cap ?? g.cap ?? null
  const authoritySource = (field: string) =>
    archive
      ? 'Solscan'
      : a[field] != null
        ? 'Solana RPC'
        : j[field] != null
          ? 'Jupiter'
          : r[field] != null
            ? 'RugCheck'
            : ''
  const checks: Check[] = []
  function control(label: string, x: any, key: string, action: string, field: string) {
    const src = authoritySource(field) || (r.mutable != null ? 'RugCheck' : '')
    checks.push({
      label,
      value: x == null ? 'Unknown' : x ? 'Disabled' : 'Enabled',
      tone: x == null ? 'unknown' : x ? 'good' : 'warn',
      detail:
        x == null
          ? 'No confirmed status from the available data providers.'
          : src +
            ' reports ' +
            (x ? 'no active authority to ' + action + '.' : 'permission to ' + action + '. ' + (key || '')),
    })
  }
  control('Mint authority', mintOff, a.mintKey, 'issue more tokens', 'mintOff')
  control('Freeze authority', freezeOff, a.freezeKey, 'freeze token accounts', 'freezeOff')
  control('Metadata changes', updateOff, '', 'edit token metadata', 'updateOff')
  const transferConfig = ext.includes('transferFeeConfig'),
    other = ext.filter((e) => !['metadataPointer', 'tokenMetadata', 'transferFeeConfig'].includes(e))
  checks.push({
    label: 'Transfer fee',
    value: !a.program
      ? 'Unknown'
      : transferConfig
        ? a.fee != null
          ? pct(a.fee / 100)
          : 'Configured'
        : 'None',
    tone: !a.program ? 'unknown' : transferConfig ? 'warn' : 'good',
    detail: !a.program
      ? 'Mint extension data is unavailable.'
      : transferConfig
        ? 'Latest configured transfer fee. Activation epoch and fee caps may affect individual transfers.'
        : 'No Token-2022 transfer fee configuration found. Exchange and network fees can still apply.',
  })
  if (other.length)
    checks.push({
      label: 'Additional controls',
      tone: a.delegate || a.hook || ext.includes('nonTransferable') ? 'bad' : 'warn',
      value: other.length + ' extensions',
      detail: other.join(', ') + '. Review program behavior before interacting.',
    })
  checks.push({
    label: activitySample
      ? 'Owner concentration'
      : outside != null
        ? 'Largest outside curve'
        : 'Largest observed owner',
    tone: concentration == null ? 'unknown' : concentration >= 20 ? 'warn' : 'info',
    value: concentration == null ? 'Unknown' : pct(concentration),
    detail: activitySample
      ? 'Recent activity does not establish which owners hold the most tokens.'
      : outside != null
        ? 'Share of supply held by the largest observed owner after removing identified Pump.fun curve inventory.'
        : 'Share of total supply. Pool, custody and exchange accounts may be among the largest owners.',
  })
  checks.push({
    label: 'Liquidity evidence',
    value: reserve
      ? 'Bonding curve'
      : r.lp != null
        ? pct(r.lp) + ' locked'
        : liquidity == null
          ? 'Unknown'
          : 'Lock unknown',
    tone:
      reserve ? 'info' : r.lp == null ? 'unknown' : r.lp < 80 || partiallyUnlocked(r.pools) || lockExpiring(r.lockers) ? 'warn' : 'info',
    detail: reserve
      ? 'A Pump.fun curve account holds inventory. Its token balance is not a dollar liquidity figure.'
      : r.lp != null
        ? 'RugCheck aggregate LP lock estimate. Coverage and unlock dates may vary by pool, and pools under about $1,000 are not analyzed.' +
          poolSummary(r.pools) +
          lockerSummary(r.lockers)
        : 'No confirmed lock percentage. Reported pool liquidity alone does not establish a lock.',
  })
  if (j.sus || r.rugged)
    checks.push({
      label: 'Provider warning',
      tone: 'bad',
      value: 'Flagged',
      detail:
        (j.sus ? 'Jupiter marked this mint as suspicious. ' : '') +
        (r.rugged ? 'RugCheck has flagged this token.' : ''),
    })
  const mkt = (field: string) =>
    archive
      ? 'Pump.fun'
      : j[field] != null
        ? 'Jupiter'
        : p[field] != null
          ? pairSource + ' · Pair'
          : g[field] != null
            ? 'GeckoTerminal'
            : 'Unavailable'
  return {
    fromLaunch,
    wrapped,
    name: a.name || j.name || p.name || g.name || r.name || (m === PACT ? 'Pact Launch' : 'Solana token'),
    symbol: String(
      a.symbol || j.symbol || p.symbol || g.symbol || r.symbol || (m === PACT ? 'PACT' : ''),
    ).replace(/^\$+/, ''),
    mint: m,
    supply,
    decimals: a.decimals ?? current?.decimals ?? j.decimals ?? r.decimals ?? g.decimals,
    creator,
    creatorPct,
    dev,
    devMints: j.devMints,
    checks,
    tokenProgram,
    program: tokenProgram === newer ? 'Token-2022' : tokenProgram === program ? 'SPL Token' : 'Unknown',
    supplySource: wrapped
      ? 'Wrapped SOL uses native balances'
      : archive
        ? 'Solscan'
        : current?.supply != null
          ? 'Solana accounts'
          : a.supply != null
            ? 'Solana RPC'
            : j.supply != null
              ? 'Jupiter'
              : r.supply != null
                ? 'RugCheck'
                : g.supply != null
                  ? 'GeckoTerminal'
                  : 'Unavailable',
    price,
    cap,
    fdv: j.fdv ?? p.fdv ?? g.fdv ?? null,
    liquidity,
    stats,
    statSource,
    pairs,
    pairSource,
    holders,
    balances,
    reserve,
    outside,
    covered,
    complete,
    inconsistent,
    count,
    concentration,
    countSource: complete
      ? 'Reconciled'
      : j.count != null
        ? 'Jupiter'
        : r.count != null
          ? 'RugCheck'
          : 'Unavailable',
    holderSource: archive
      ? 'Solscan'
      : useAccounts
        ? 'Solana accounts'
        : r.rows?.length
          ? 'RugCheck'
          : 'Unavailable',
    creatorSource: archive
      ? 'Solscan'
      : r.creator
        ? 'RugCheck'
        : j.creator
          ? 'Jupiter'
          : m === PACT
            ? 'Solscan · launch record'
            : 'Unavailable',
    priceSource: mkt('price'),
    capSource: mkt('cap'),
    liquiditySource: archive ? 'Unavailable' : mkt('liquidity'),
    risks: r.risks || [],
    ext,
    slot: a.slot,
    holderSlot: snapshot?.slot,
    discovery: snapshot?.discovery,
    activitySample,
    riskCount: r.riskCount ?? r.risks?.length ?? 0,
    first: j.first,
    topPct: j.topPct,
    updated: j.updated,
    available: !!(
      a.program ||
      p.pair ||
      j.name ||
      j.supply != null ||
      r.program ||
      r.supply != null ||
      g.name ||
      g.supply != null ||
      holders.length
    ),
    invalid: a.invalid,
  }
}
export type Report = ReturnType<typeof explain>
