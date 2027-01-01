import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTIVE, DEVNET, explorerUrl } from '../devkit/cluster';

test('devnet is the only active cluster and its descriptor is immutable', () => {
  assert.equal(ACTIVE, DEVNET);
  assert.equal(ACTIVE.id, 'devnet');
  assert.throws(() => Object.assign(ACTIVE, { rpcUrl: 'https://example.org' }));
});

test('explorer links carry the cluster', () => {
  assert.equal(explorerUrl('abc'), 'https://explorer.solana.com/address/abc?cluster=devnet');
  assert.equal(explorerUrl('sig', 'tx'), 'https://explorer.solana.com/tx/sig?cluster=devnet');
});
