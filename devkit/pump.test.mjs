import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PublicKey, Transaction } from '@solana/web3.js';
import { buildPumpCreateInstruction, buildPumpUnsignedTransaction, simulatePumpDevnet } from './types/pump.mjs';

const input = {
  name: 'VouchForge',
  symbol: 'VFORG',
  uri: 'https://example.org/metadata.json',
  mint: 'EzHJResQfyEaVHuCT8fQtRRq1jVK42y1pReJYHpkqfCq',
  owner: '8rftLVFnA1PVc3W7TshZ8RZMnRiWTEDaDCJnEVg1gjAM',
};

test('Pump create instruction preserves reviewed metadata and requires both signers', async () => {
  const ix = await buildPumpCreateInstruction(input);
  assert.equal(ix.programId.toBase58(), '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P');
  assert.deepEqual(ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey.toBase58()), [input.mint, input.owner]);
  assert.equal(ix.keys[7].pubkey.toBase58(), 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
  let offset = 8;
  const readString = () => {
    const length = ix.data.readUInt32LE(offset);
    offset += 4;
    const value = ix.data.subarray(offset, offset + length).toString('utf8');
    offset += length;
    return value;
  };
  assert.equal(readString(), input.name);
  assert.equal(readString(), input.symbol);
  assert.equal(readString(), input.uri);
  assert.equal(ix.data.subarray(offset, offset + 32).toString('hex'), ix.keys[5].pubkey.toBuffer().toString('hex'));
  offset += 32;
  assert.deepEqual([...ix.data.subarray(offset)], Array(11).fill(0));
});

test('Pump instruction rejects ambiguous or invalid inputs before construction', async () => {
  for (const change of [
    { name: ' A' },
    { name: 'é'.repeat(17) },
    { symbol: '$VFORG' },
    { uri: 'http://example.org/metadata.json' },
    { uri: 'https://user:password@example.org/metadata.json' },
    { mint: input.owner },
    { owner: 'not-an-address' },
  ]) {
    await assert.rejects(buildPumpCreateInstruction({ ...input, ...change }));
  }
});

test('unsigned Pump transaction binds the wallet, mint, blockhash and single create instruction', async () => {
  const blockhash = new PublicKey(Buffer.alloc(32, 7)).toBase58();
  const encoded = await buildPumpUnsignedTransaction(input, blockhash);
  const tx = Transaction.from(Buffer.from(encoded, 'base64'));
  assert.equal(tx.feePayer.toBase58(), input.owner);
  assert.equal(tx.recentBlockhash, blockhash);
  assert.deepEqual(tx.signatures.map(({ publicKey, signature }) => [publicKey.toBase58(), signature]), [
    [input.owner, null],
    [input.mint, null],
  ]);
  assert.equal(tx.instructions.length, 1);
  const instruction = await buildPumpCreateInstruction(input);
  assert.equal(tx.instructions[0].programId.toBase58(), instruction.programId.toBase58());
  assert.deepEqual(tx.instructions[0].data, instruction.data);
  assert.deepEqual(tx.instructions[0].keys, instruction.keys);
  assert.ok(Buffer.from(encoded, 'base64').length <= 1232);
});

test('unsigned Pump transaction rejects invalid blockhash and invalid launch data', async () => {
  await assert.rejects(buildPumpUnsignedTransaction(input, 'not-a-blockhash'), /blockhash/);
  await assert.rejects(buildPumpUnsignedTransaction({ ...input, mint: input.owner }, PublicKey.default.toBase58()));
});

test('devnet simulation checks network, signs nothing, and reports the simulated payer debit', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const calls = [];
  const blockhash = new PublicKey(Buffer.alloc(32, 7)).toBase58();
  const payer = { owner: '11111111111111111111111111111111', executable: false, lamports: 100000000 };
  let genesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
  let error = null;
  let feeLamports = 10000;
  let payerAfter = 90000000;
  let blockhashSlot = 2;
  let feeSlot = 2;
  let simulationSlot = 2;
  let onGenesis = () => {};
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.devnet.solana.com');
    const request = JSON.parse(options.body);
    calls.push(request);
    let result;
    switch (request.method) {
      case 'getGenesisHash': onGenesis(); result = genesis; break;
      case 'getMultipleAccounts':
        result = { context: { slot: 1 }, value: [payer, null, null] }; break;
      case 'getLatestBlockhash':
        result = { context: { slot: blockhashSlot }, value: { blockhash, lastValidBlockHeight: 100 } }; break;
      case 'getFeeForMessage':
        assert.equal(request.params[1].minContextSlot, blockhashSlot);
        result = { context: { slot: feeSlot }, value: feeLamports }; break;
      case 'simulateTransaction': {
        assert.equal(request.params[1].sigVerify, false);
        assert.equal(request.params[1].minContextSlot, blockhashSlot);
        const tx = Transaction.from(Buffer.from(request.params[0], 'base64'));
        assert.ok(tx.signatures.every((s) => s.signature === null));
        result = { context: { slot: simulationSlot }, value: {
          err: error,
          accounts: [
            { ...payer, lamports: payerAfter },
            { owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', executable: false, lamports: 1000 },
            { owner: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', executable: false, lamports: 1000 },
          ],
        } };
        break;
      }
      default: throw Error('Unexpected RPC call ' + request.method);
    }
    return Response.json({ jsonrpc: '2.0', id: request.id, result });
  };
  const quote = await simulatePumpDevnet(input);
  assert.equal(quote.network, 'devnet');
  assert.equal(quote.feeLamports, 10000);
  assert.equal(quote.estimatedDebitLamports, 10000000);
  assert.equal(quote.limitLamports, 50000000);
  assert.equal(calls.some((call) => call.method === 'sendTransaction'), false);

  error = 'InsufficientFundsForRent';
  await assert.rejects(simulatePumpDevnet(input), /simulation failed/);
  error = null;
  feeLamports = 50001;
  await assert.rejects(simulatePumpDevnet(input), /fee exceeds/);
  feeLamports = 10000;
  payerAfter = 49999999;
  await assert.rejects(simulatePumpDevnet(input), /cost outside/);
  payerAfter = 99995000;
  await assert.rejects(simulatePumpDevnet(input), /cost outside/);
  payerAfter = 90000000;
  feeSlot = 1;
  await assert.rejects(simulatePumpDevnet(input), /stale fee/);
  feeSlot = 2;
  simulationSlot = 1;
  await assert.rejects(simulatePumpDevnet(input), /stale simulation/);
  simulationSlot = 2;
  const mutable = { ...input };
  onGenesis = () => { mutable.name = 'Changed'; mutable.owner = input.mint; };
  const unchanged = await simulatePumpDevnet(mutable);
  const tx = Transaction.from(Buffer.from(unchanged.base64, 'base64'));
  const original = await buildPumpCreateInstruction(input);
  assert.deepEqual(tx.instructions[0].data, original.data);
  assert.equal(unchanged.owner, input.owner);
  onGenesis = () => {};
  genesis = 'wrong-network';
  const count = calls.length;
  await assert.rejects(simulatePumpDevnet(input), /Wrong network/);
  assert.equal(calls.length, count + 1);
});
