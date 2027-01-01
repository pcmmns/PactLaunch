import { Buffer } from 'buffer';
import { ACTIVE } from './cluster.js';
import {
  PublicKey,
  SystemInstruction,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  type AccountInfo,
} from '@solana/web3.js';
import {
  ACCOUNT_SIZE,
  ACCOUNT_TYPE_SIZE,
  AccountLayout,
  AccountState,
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  METADATA_POINTER_SIZE,
  MINT_SIZE,
  MULTISIG_SIZE,
  MintLayout,
  TYPE_SIZE,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMint2Instruction,
  createMintToCheckedInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  getMintLen,
  unpackAccount,
  unpackMint,
} from '@solana/spl-token';
import {
  createInitializeInstruction,
  createUpdateAuthorityInstruction,
  pack,
} from '@solana/spl-token-metadata';
import { units } from './schedule.js';

/** Plain public values only. Keep the original review distinct from the returned RPC state. */
export type LaunchIntent = Readonly<{
  owner: string;
  mint: string;
  name: string;
  symbol: string;
  supply: string;
  decimals: number;
  commitment: string;
  uri?: string;
  classic?: boolean;
}>;

function identities(input: LaunchIntent) {
  const owner = new PublicKey(input.owner),
    mint = new PublicKey(input.mint);
  const program = input.classic === true ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID;
  if (
    (input.classic !== undefined && typeof input.classic !== 'boolean') ||
    input.mint !== mint.toBase58() ||
    input.owner !== owner.toBase58() ||
    mint.equals(owner) ||
    mint.equals(PublicKey.default) ||
    owner.equals(PublicKey.default) ||
    (input.classic && input.uri)
  )
    throw Error('Invalid launch identity or token standard.');
  return { owner, mint, program, ata: getAssociatedTokenAddressSync(mint, owner, false, program) };
}

/** Request both addresses in this order in a single simulation or finalized account read. */
export function launchAddresses(input: LaunchIntent): [string, string] {
  return [input.mint, identities(input).ata.toBase58()];
}

// Independent allowlist. Rebuild the only accepted message, including signer, writable
// accounts, order, authority changes and exact memo bytes. Costs are capped by the caller.
function verifyMessage(input: LaunchIntent, tx: Transaction, keys: ReturnType<typeof identities>, raw: bigint) {
  const { owner, mint, ata, program } = keys;
  const { name, symbol, uri = '', decimals } = input;
  const { seed, lamports } = SystemInstruction.decodeCreateWithSeed(tx.instructions[0]);
  if (!/^[0-9a-f]{32}$/.test(seed) || !Number.isSafeInteger(lamports) || lamports <= 0)
    throw Error('Invalid launch account creation.');
  const expected = new Transaction({ feePayer: owner, recentBlockhash: tx.recentBlockhash });
  expected.add(
    SystemProgram.createAccountWithSeed({
      fromPubkey: owner,
      basePubkey: owner,
      newAccountPubkey: mint,
      programId: program,
      seed,
      lamports,
      space: getMintLen(input.classic ? [] : [ExtensionType.MetadataPointer]),
    }),
  );
  if (!input.classic) expected.add(createInitializeMetadataPointerInstruction(mint, null, mint, program));
  expected.add(createInitializeMint2Instruction(mint, decimals, owner, null, program));
  if (!input.classic)
    expected.add(
      createInitializeInstruction({
        programId: program,
        metadata: mint,
        updateAuthority: owner,
        mintAuthority: owner,
        mint,
        name,
        symbol,
        uri,
      }),
      createUpdateAuthorityInstruction({
        programId: program,
        metadata: mint,
        oldAuthority: owner,
        newAuthority: null,
      }),
    );
  expected.add(
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mint, program),
    createMintToCheckedInstruction(mint, ata, owner, raw, decimals, [], program),
    createSetAuthorityInstruction(mint, owner, AuthorityType.MintTokens, null, [], program),
    new TransactionInstruction({
      programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
      keys: [{ pubkey: owner, isSigner: true, isWritable: false }],
      data: Buffer.from(
        JSON.stringify({
          app: 'VouchForge',
          cluster: ACTIVE.id,
          mint: input.mint,
          project: input.classic ? `${name} (${symbol})` : undefined,
          statement: input.commitment,
        }),
      ),
    }),
  );
  if (!tx.serializeMessage().equals(expected.serializeMessage()))
    throw Error('Launch instructions or disclosure memo differ from the review.');
}

// Byte-exact comparison also excludes duplicate or unrecognized extensions,
// malformed lengths, additional metadata and any remaining update authority.
function extension(type: ExtensionType, value: Buffer) {
  const header = Buffer.alloc(TYPE_SIZE + LENGTH_SIZE);
  header.writeUInt16LE(type);
  header.writeUInt16LE(value.length, TYPE_SIZE);
  return Buffer.concat([header, value]);
}

function verifyExtensions(input: LaunchIntent, mint: PublicKey, mintData: Buffer, ataData: Buffer) {
  const { name, symbol, uri = '' } = input;
  const metadata = Buffer.from(pack({ mint, name, symbol, uri, additionalMetadata: [] }));
  const pointer = Buffer.concat([PublicKey.default.toBuffer(), mint.toBuffer()]);
  // Token-2022 appends two zero bytes if the encoded length would equal a multisig.
  const expected = Buffer.concat(
    [extension(ExtensionType.MetadataPointer, pointer), extension(ExtensionType.TokenMetadata, metadata)],
    getMintLen([ExtensionType.MetadataPointer], { [ExtensionType.TokenMetadata]: metadata.length }) -
      ACCOUNT_SIZE -
      ACCOUNT_TYPE_SIZE,
  );
  if (!mintData.equals(expected) || !ataData.equals(extension(ExtensionType.ImmutableOwner, Buffer.alloc(0))))
    throw Error('Launch metadata, pointer, update authority or token extensions differ from the review.');
}

/**
 * Simulation must show the entire initial issuance at the signer's associated account.
 * Only use finalized mode after checking the successful signed transaction's exact
 * initial credit. Later transfers and burns can reduce the observed balances.
 */
export function verifyLaunch(
  input: LaunchIntent,
  tx: Transaction,
  mintInfo: AccountInfo<Buffer>,
  ataInfo: AccountInfo<Buffer>,
  stage: 'simulation' | 'finalized' = 'simulation',
): void {
  const keys = identities(input),
    { owner, mint, ata, program } = keys;
  const raw = units(input.supply, input.decimals);
  verifyMessage(input, tx, keys, raw);
  for (const info of [mintInfo, ataInfo]) {
    if (
      info.executable !== false ||
      !info.owner.equals(program) ||
      !Number.isSafeInteger(info.lamports) ||
      info.lamports <= 0
    )
      throw Error('Wrong launch account owner, account type or funding.');
  }
  const state = unpackMint(mint, mintInfo, program);
  // The SDK normalizes all nonzero initialization bytes to true. Require the exact initialized tag.
  if (
    mintInfo.data[MintLayout.offsetOf('isInitialized')!] !== 1 ||
    state.mintAuthority ||
    state.freezeAuthority ||
    state.decimals !== input.decimals ||
    state.supply > raw ||
    (stage !== 'finalized' && state.supply !== raw)
  )
    throw Error('Launch supply, decimals or mint and freeze authorities differ from the review.');
  const balance = unpackAccount(ata, ataInfo, program);
  if (
    ataInfo.data[AccountLayout.offsetOf('state')!] !== AccountState.Initialized ||
    !balance.owner.equals(owner) ||
    !balance.mint.equals(mint) ||
    balance.isNative ||
    balance.delegate ||
    balance.delegatedAmount !== 0n ||
    balance.closeAuthority ||
    balance.amount > state.supply ||
    (stage !== 'finalized' && balance.amount !== raw)
  )
    throw Error('Launch token account, signer credit or permissions differ from the review.');
  if (input.classic) {
    if (mintInfo.data.length !== MINT_SIZE || ataInfo.data.length !== ACCOUNT_SIZE)
      throw Error('Unexpected classic SPL account extensions.');
  } else {
    verifyExtensions(input, mint, state.tlvData, balance.tlvData);
  }
}

/** SPL's getExtensionTypes expects a full TLV header even at a two-byte multisig padding boundary. */
export function assertVestingExtensions(tlvData: Buffer): void {
  const seen = new Set<number>();
  const invalid = () =>
    Error('Unsupported token extensions. Only standard SPL and metadata-only Token-2022 mints are supported.');
  for (let pos = 0; pos < tlvData.length; ) {
    const remaining = tlvData.length - pos;
    if (
      remaining === TYPE_SIZE &&
      pos + ACCOUNT_SIZE + ACCOUNT_TYPE_SIZE === MULTISIG_SIZE &&
      tlvData.readUInt16LE(pos) === ExtensionType.Uninitialized
    )
      return;
    if (remaining < TYPE_SIZE + LENGTH_SIZE) throw invalid();
    const type = tlvData.readUInt16LE(pos);
    const len = tlvData.readUInt16LE(pos + TYPE_SIZE);
    // Metadata includes two 32-byte keys and four u32 length prefixes at minimum.
    if (
      seen.has(type) ||
      (type !== ExtensionType.MetadataPointer && type !== ExtensionType.TokenMetadata) ||
      (type === ExtensionType.MetadataPointer ? len !== METADATA_POINTER_SIZE : len < 80)
    )
      throw invalid();
    seen.add(type);
    pos += TYPE_SIZE + LENGTH_SIZE + len;
    if (pos > tlvData.length) throw invalid();
  }
}
