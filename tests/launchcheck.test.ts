import test from 'node:test'
import assert from 'node:assert/strict'
import { formatSupply, isFixedSupply, parseMint } from '../lib/launchcheck'
import { entryView } from '../app/page'
import { USDC } from '../lib/feeds'

const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

function mint({ authority = false, freeze = false, supply = 1_000_000_000n, decimals = 6, size = 82 } = {}) {
  const data = new Uint8Array(size)
  const view = new DataView(data.buffer)
  if (authority) view.setUint32(0, 1, true)
  view.setBigUint64(36, supply, true)
  data[44] = decimals
  data[45] = 1
  if (freeze) view.setUint32(46, 1, true)
  return data
}

test('a revoked mint and no freeze authority read as a fixed supply, with extensions allowed', () => {
  const facts = parseMint(mint({ size: 200 }), TOKEN_2022)
  assert.equal(facts.program, 'Token-2022')
  assert.equal(isFixedSupply(facts), true)
  assert.equal(formatSupply(facts.supply, facts.decimals), '1,000')
})

test('an active mint or freeze authority is not verified, and bad owners or data are rejected', () => {
  assert.equal(isFixedSupply(parseMint(mint({ authority: true }), TOKEN_2022)), false)
  assert.equal(isFixedSupply(parseMint(mint({ freeze: true }), TOKEN_2022)), false)
  assert.throws(() => parseMint(mint(), '11111111111111111111111111111111'), /not a Solana token mint/)
  assert.throws(() => parseMint(new Uint8Array(10), TOKEN_2022), /not initialized/)
})

test('supply formatting keeps fractions and large values exact', () => {
  assert.equal(formatSupply(1_234_567n, 6), '1.234567')
  assert.equal(formatSupply(18_446_744_073_709_551_615n, 0), '18,446,744,073,709,551,615')
})

test('a launch link opens the verification page only for a valid mint', () => {
  assert.deepEqual(entryView('?launch=' + USDC), { view: 'Launch', launch: USDC })
  assert.equal(entryView('?launch=nope').view, 'Launchpad')
})

test('holder concentration uses the largest accounts, ignores bad rows and caps at 100%', async () => {
  const { concentration } = await import('../lib/launchcheck')
  assert.deepEqual(concentration(['50', '30', 'x', 20, '10'], 100n), { top: 50, top10: 90 })
  assert.equal(concentration([], 100n), null)
  assert.equal(concentration(['5'], 0n), null)
  assert.equal(concentration(['500'], 100n)?.top, 100)
})

function mint2022({ pointerAuthority = 0, updateAuthority = 0, offMint = false } = {}) {
  const key = (n: number) => new Uint8Array(32).fill(n)
  const text = (s: string) => {
    const b = new TextEncoder().encode(s)
    return [...new Uint8Array(new Uint32Array([b.length]).buffer), ...b]
  }
  const pointer = [...key(pointerAuthority), ...key(offMint ? 9 : 7)]
  const meta = [...key(updateAuthority), ...key(7), ...text('N'), ...text('S'), ...text('https://e.org/a.json'), 0, 0, 0, 0]
  const tlv = (type: number, v: number[]) => [type, 0, v.length & 255, v.length >> 8, ...v]
  return Uint8Array.from([...mint(), ...new Uint8Array(83), 1, ...tlv(18, pointer), ...tlv(19, meta)])
}

test('Token-2022 metadata authorities are read from the mint extensions', () => {
  const locked = parseMint(mint2022(), TOKEN_2022).metadata
  assert.deepEqual(locked, { pointerLocked: true, onMint: true, updateAuthorityRevoked: true, uri: 'https://e.org/a.json' })
  const open = parseMint(mint2022({ pointerAuthority: 1, updateAuthority: 2, offMint: true }), TOKEN_2022).metadata
  assert.equal(open?.pointerLocked, false)
  assert.equal(open?.onMint, false)
  assert.equal(open?.updateAuthorityRevoked, false)
  assert.equal(parseMint(mint({ size: 200 }), TOKEN_2022).metadata, undefined)
})

test('metadata review accepts public HTTPS links and flags unsafe or missing fields', async () => {
  const { reviewMetadata, publicHttps } = await import('../lib/launchcheck')
  const ok = reviewMetadata({ name: 'A', symbol: 'B', image: 'https://e.org/a.png', website: 'https://e.org' })
  assert.deepEqual(ok.problems, [])
  const bad = reviewMetadata({ name: '', image: 'http://10.0.0.1/a.png', twitter: 'javascript:alert(1)' })
  assert.equal(bad.problems.length, 4)
  assert.equal(publicHttps('https://user:pw@e.org'), null)
  assert.equal(publicHttps('https://localhost/x'), null)
  assert.deepEqual(reviewMetadata([]).problems, ['Metadata is not a JSON object.'])
})

test('early buyers count accounts first active near the mint and ignore unknown history', async () => {
  const { earlyBuyers } = await import('../lib/launchcheck')
  assert.deepEqual(earlyBuyers(100, [100, 103, 500, null], [40n, 20n, 30n, 5n], 100n), { count: 2, checked: 3, share: 60 })
  assert.equal(earlyBuyers(100, [null], [1n], 100n), null)
  assert.equal(earlyBuyers(100, [101], [1n], 0n), null)
})

test('Token-2022 transfer fee and permanent delegate extensions are detected', async () => {
  const { parseExtensions } = await import('../lib/launchcheck')
  const base = [...mint(), ...new Uint8Array(83), 1]
  const fee = new Uint8Array(108)
  new DataView(fee.buffer).setUint16(64 + 16, 100, true)
  new DataView(fee.buffer).setUint16(64 + 18 + 16, 250, true)
  const delegate = new Uint8Array(32).fill(3)
  const tlv = (type: number, v: Uint8Array) => [type, 0, v.length, 0, ...v]
  const risky = parseExtensions(Uint8Array.from([...base, ...tlv(1, fee), ...tlv(12, delegate)]))
  assert.deepEqual(risky, { transferFeeBps: 250, permanentDelegate: true })
  assert.deepEqual(parseExtensions(Uint8Array.from([...base, ...tlv(18, new Uint8Array(64))])), { transferFeeBps: null, permanentDelegate: false })
  assert.equal(parseExtensions(mint()), undefined)
})

test('image headers flag non-image types and oversized files only when present', async () => {
  const { reviewImageHeaders } = await import('../lib/launchcheck')
  assert.deepEqual(reviewImageHeaders('image/png', '1200'), [])
  assert.deepEqual(reviewImageHeaders(null, null), [])
  assert.equal(reviewImageHeaders('text/html; charset=utf-8', null).length, 1)
  assert.equal(reviewImageHeaders('image/gif', '9000000').length, 1)
})
