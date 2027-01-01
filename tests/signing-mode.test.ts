import assert from 'node:assert/strict'
import { test } from 'node:test'
import { policyWord, signingMode } from '../scripts/signing-mode.mjs'

test('signing mode defaults to devnet and honours the legacy variable', () => {
  assert.equal(signingMode({}), 'devnet')
  assert.equal(signingMode({ PACT_DEVNET_SIGNING: 'paused' }), 'paused')
  assert.equal(signingMode({ PACT_DEVNET_SIGNING: 'enabled' }), 'devnet')
  assert.equal(signingMode({ VOUCHFORGE_SIGNING: 'paused', PACT_DEVNET_SIGNING: 'enabled' }), 'paused')
  assert.equal(policyWord('devnet'), 'enabled')
  assert.equal(policyWord('paused'), 'paused')
})

test('mainnet and unknown modes are refused', () => {
  assert.throws(() => signingMode({ VOUCHFORGE_SIGNING: 'mainnet' }), /Mainnet signing is not available/)
  assert.throws(() => signingMode({ VOUCHFORGE_SIGNING: 'live' }), /must be paused or devnet/)
  assert.throws(() => signingMode({ PACT_DEVNET_SIGNING: 'yes' }), /must be paused or devnet/)
})
