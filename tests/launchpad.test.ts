import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Page, { entryView } from '../app/page'
import { studioDraft } from '../app/studio'
import { initial } from '../lib/book'
import { PACT, USDC } from '../lib/feeds'

test('launchpad starts with a token draft and a clear in-development notice, without a scanner', () => {
  assert.equal(entryView('').view, 'Launchpad')
  assert.equal(entryView('?report=disclosures').view, 'Launchpad')
  const html = renderToStaticMarkup(createElement(Page))
  assert.match(html, /Launch your token/)
  assert.match(html, /Live launchpad in development/)
  assert.match(html, /Start a launch/)
  assert.match(html, /Token name/)
  assert.match(html, /Ticker/)
  assert.match(html, /Research/)
  assert.match(html, /Mainnet launches are not available yet/)
  assert.doesNotMatch(html, /PactLaunch|\$PACT/i)
  assert.doesNotMatch(
    html,
    /RugCheck|PactCheck|Creator history flagged|Solana mint address|Checking sources/i,
  )
})

test('a direct mint link takes precedence over the start page, and only PACT has disclosures', () => {
  assert.equal(entryView('?view=studio').view, 'Launch studio')
  assert.equal(entryView('?view=vesting').view, 'PactLock')
  assert.equal(entryView('?view=research').view, 'Overview')
  assert.equal(entryView('?view=other').view, 'Launchpad')
  assert.equal(entryView('?mint=invalid').invalid, 'invalid')
  assert.equal(entryView('?mint=' + PACT).view, 'Overview')
  const pact = entryView('?mint=' + PACT + '&report=disclosures')
  assert.equal(pact.view, 'PactCheck')
  assert.equal(pact.disclosures, true)
  const other = entryView('?view=studio&mint=' + USDC + '&report=disclosures')
  assert.equal(other.mint, USDC)
  assert.equal(other.view, 'Overview')
  assert.equal(other.disclosures, false)
})

test('starting from the homepage creates a new draft, while My drafts reopens the last save', () => {
  const old = { ...studioDraft(initial), id: 'saved', name: 'Old token', symbol: 'OLD', supply: '55' }
  const book = { ...initial, drafts: [old] }
  const fresh = studioDraft(book, { name: 'Test token', symbol: 'TEST' })
  assert.equal(fresh.id, '')
  assert.equal(fresh.name, 'Test token')
  assert.equal(fresh.symbol, 'TEST')
  assert.equal(fresh.supply, studioDraft(initial).supply)
  assert.deepEqual(studioDraft(book, { name: '', symbol: '' }), studioDraft(initial))
  assert.equal(studioDraft(book).id, 'saved')
  assert.equal(book.drafts[0].supply, '55')
  assert.equal(book.drafts[0].name, 'Old token')
})
