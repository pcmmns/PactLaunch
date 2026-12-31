import test from 'node:test'
import assert from 'node:assert/strict'
import { explain } from '../lib/report'
import { PACT, USDC, valid, program, newer, parseMint, dex, provider, poolLocks } from '../lib/feeds'
import { curve, trades, owners } from '../lib/baseline'
import { GET } from '../app/api/scan/route'
const chain = { at: 1, v: { supply: 100, program, decimals: 6, raw: '100000000' } }
test('32 byte Base58 public address, no paths or malformed strings', () => {
  for (const address of [PACT, USDC, program, newer, curve, ...Object.values(owners), '1'.repeat(32)])
    assert.equal(valid(address), true)
  for (const address of [
    '',
    'PACT',
    '0'.repeat(44),
    PACT + '/',
    PACT + '\n',
    '1'.repeat(33),
    'z'.repeat(44),
    PACT.slice(0, -3),
    'https://foo',
  ])
    assert.equal(valid(address), false)
})
test('route rejects arbitrary parameters before calling a provider', async () => {
  for (const q of [
    'mint=' + PACT + '&feed=toString',
    'mint=abc&feed=chain',
    'mint=' + PACT + '&feed=http://invalid',
  ])
    assert.equal((await GET(new Request('https://example.org/api/scan?' + q))).status, 400)
})
test('actual launch ledger matches reported holdings', () => {
  const r = explain(PACT, {}, true)
  assert.equal(trades.length, 19)
  assert.equal(new Set(trades.map((t) => t.tx)).size, 19)
  assert.equal(trades.filter((t) => t.qty < 0).length, 2)
  assert.equal(trades.filter((t) => t.k === 'C' && t.qty > 0).length, 8)
  assert.equal(trades.reduce((s, t) => s + t.usd, 0).toFixed(4), '169.5279')
  assert.equal(r.complete, true)
  assert.equal(r.outside!.toFixed(6), '46262943.665663')
  assert.equal(r.dev?.relative?.toFixed(2), '35.06')
  assert.equal(r.balances[0].relative?.toFixed(2), '50.57')
  assert.equal(r.dev?.amount.toFixed(6), '16218672.979906')
  assert.equal(r.count, 3)
  assert.equal(explain(PACT, {}).available, false)
  assert.equal(explain(USDC, {}, true).available, false)
})
test('prevents a wrong pool, wallet, or malicious ticker from being mistaken for a mint', () => {
  assert.ok(parseMint({ value: null }).invalid)
  assert.ok(parseMint({ value: { owner: USDC } }).invalid)
  assert.ok(parseMint({ value: { owner: program, data: { parsed: { type: 'account' } } } }).invalid)
  const a = explain(PACT, {
    chain: { v: { invalid: 'not a mint' }, at: 2 },
    jup: { v: { name: 'bad' }, at: 2 },
  })
  assert.ok(a.invalid)
})
test('no active flags inferred from absent fields, and explicit null indicates disabled', () => {
  const info = {
    decimals: 6,
    supply: '1000000',
    mintAuthority: null,
    extensions: [
      { extension: 'transferFeeConfig', state: { newerTransferFee: { transferFeeBasisPoints: 50 } } },
      { extension: 'permanentDelegate', state: { delegate: USDC } },
    ],
  }
  const v = parseMint({ value: { owner: newer, data: { parsed: { type: 'mint', info } } } })
  const r = explain(USDC, { chain: { v, at: 1 } })
  assert.equal(r.checks[0].value, 'Disabled')
  assert.equal(r.checks[1].value, 'Unknown')
  assert.equal(r.checks[3].value, '0.50%')
  assert.equal(r.checks[4].tone, 'bad')
  assert.equal(r.liquidity, null)
  assert.equal(r.creator, undefined)
})
test('owners merge, repeated accounts deduplicate and partial coverage is retained', () => {
  const rows = [
    { address: 'aaa', owner: curve, amount: 60 },
    { address: 'bbb', owner: owners.A, amount: 10 },
    { address: 'bbb', owner: owners.A, amount: 10 },
    { address: 'ccc', owner: owners.A, amount: 8 },
  ]
  const r = explain(PACT, { chain, holders: { v: { rows }, at: 1 } })
  assert.equal(r.balances.length, 1)
  assert.equal(r.balances[0].relative, 45)
  assert.equal(r.covered, 78)
  assert.equal(r.count, null)
  assert.equal(explain(USDC, { chain, holders: { v: { rows }, at: 1 } }).reserve, 0)
  assert.equal(
    explain(USDC, { chain, holders: { v: { rows: [{ owner: owners.A, amount: 101 }] }, at: 1 } }).holders
      .length,
    0,
  )
})
test('pair matching requires Solana and base mint, respects zeros and primary liquidity', () => {
  const p = {
    pairAddress: curve,
    chainId: 'solana',
    baseToken: { address: PACT },
    priceUsd: '0.000012',
    txns: { h24: { buys: 0, sells: 0 } },
    volume: { h24: 0 },
  }
  assert.throws(() => dex([p], USDC))
  const v = dex(
    [p, { ...p, chainId: 'other' }, { ...p, priceUsd: '0.000013', liquidity: { usd: 3 } }],
    PACT,
  )
  const r = explain(PACT, { dex: { v, at: 1 } })
  assert.equal(r.pairs.length, 2)
  assert.equal(r.price, 0.000013)
  assert.equal(r.stats['24h'].volume, 0)
  assert.equal(r.stats['1h'].volume, null)
})
test('mocked application route accepts $PACT and USDC separately, handles empty provider results', async () => {
  const save = global.fetch
  try {
    global.fetch = async () =>
      Response.json([
        {
          id: PACT,
          name: 'Pact Launch',
          symbol: '$PACT',
          stats24h: { numBuys: 17, numSells: 2, buyVolume: 125.8262, sellVolume: 43.7017 },
        },
        { id: USDC, name: 'USD Coin', usdPrice: 1 },
      ])
    for (const [m, name] of [
      [PACT, 'Pact Launch'],
      [USDC, 'USD Coin'],
    ]) {
      const x = await GET(new Request('https://example.org/api/scan?feed=jup&mint=' + m))
      assert.equal(((await x.json()) as any).v.name, name)
    }
    assert.ok((await provider('jup', curve)).error)
  } finally {
    global.fetch = save
  }
})

test('a PACT launch comparison requires an observed creator balance', () => {
  const current = {
    at: 2,
    v: { rows: [{ owner: owners.C, amount: 13718672.979906, raw: '13718672979906' }] },
  }
  assert.equal(explain(PACT, { holders: current }).fromLaunch, -2500000)
  assert.equal(explain(USDC, { holders: current }).fromLaunch, null)
  assert.equal(explain(PACT, {}).fromLaunch, null)
})
import { keepEvidence } from '../lib/client'
test('caches only recent holder evidence for the same mint with an explicit time', () => {
  const d = keepEvidence(PACT, 'rug', { at: 1000, v: { creator: owners.C } })
  assert.ok(d.v)
  assert.equal(keepEvidence(USDC, 'rug', { at: 2000, error: 'Timeout' }).v, undefined)
  assert.equal(keepEvidence(PACT, 'rug', { at: 2000, error: 'Timeout' }).fallbackAt, 1000)
  assert.equal(keepEvidence(PACT, 'rug', { at: 301000, error: 'Timeout' }).v, undefined)
})
test('per-pool lock evidence is bounded and a partly unlocked pool warns despite a high aggregate', () => {
  const pools = poolLocks([
    { pubkey: owners.A, marketType: 'raydium', lp: { lpLockedPct: 100 } },
    { pubkey: owners.B, marketType: 'orca', lp: { lpLockedPct: 20 } },
    { pubkey: 'bad', lp: { lpLockedPct: 100 } },
    { pubkey: owners.C, lp: { lpLockedPct: 140 } },
    { pubkey: owners.C, lp: {} },
  ])
  assert.deepEqual(
    pools.map((p) => [p.kind, p.locked]),
    [['raydium', 100], ['orca', 20]],
  )
  const check = explain(USDC, { chain, rug: { at: 1, v: { lp: 95, pools } } } as any).checks.find(
    (c) => c.label === 'Liquidity evidence',
  )
  assert.equal(check?.tone, 'warn')
  assert.match(check?.detail || '', /orca .* 20\.00% locked/i)
})
test('locker records keep type and a plausible unlock date, and a near unlock warns', async () => {
  const { lockers } = await import('../lib/feeds')
  const found = lockers({ a: { type: 'raydium_locker', unlockDate: 0, usdcLocked: 5 }, b: { type: 'x', unlockDate: 4102444800 }, c: { type: 'y', unlockDate: 5 } })
  assert.deepEqual(found.map((l) => l.unlockAt), [null, 4102444800000, null])
  assert.deepEqual(lockers(null), [])
  const soon = [{ kind: 'x', unlockAt: Date.now() + 86_400_000 }]
  const check = explain(USDC, { chain, rug: { at: 1, v: { lp: 100, lockers: soon } } } as any).checks.find((c) => c.label === 'Liquidity evidence')
  assert.equal(check?.tone, 'warn')
  assert.match(check?.detail || '', /unlocks \d{4}-\d{2}-\d{2}/)
})
test('a pool with no LP mint is not lock evidence', () => {
  const pools = poolLocks([
    { pubkey: owners.A, marketType: 'meteora_damm_v2', lp: { lpMint: '11111111111111111111111111111111', lpLockedPct: 100 } },
    { pubkey: owners.B, marketType: 'raydium_cpmm', lp: { lpMint: owners.C, lpLockedPct: 90 } },
  ])
  assert.deepEqual(pools.map((p) => p.kind), ['raydium_cpmm'])
})
