# VouchForge devnet kit

The wallet module ships with the integrity-checked Pages entry. All transactions use the Solana devnet RPC and verify the cluster genesis hash. The module cannot select mainnet, accept a custom endpoint, import a secret or sign an arbitrary payload. The separate mainnet scanner is read-only.

`pump.ts` is an experimental instruction, unsigned transaction and devnet simulation prototype. It is not part of the wallet module or website and cannot sign or submit a transaction. The offline builder does not check a supplied blockhash against any network or for freshness. Simulation checks the devnet genesis, basic account owners, response slots, and estimated wallet debit against a maximum of 0.05 test SOL (including a network fee limit of 0.00005 test SOL). It does not verify all Pump account effects and is not approval to sign. Pump launches still require a separately reviewed signing, transaction review, confirmation and recovery flow.

For a live, unsigned Pump simulation, build the kit and run `node pump-live.mjs` from `devkit/`. It generates ephemeral public addresses, requests 0.1 devnet SOL from the public faucet, and simulates creation without signing or submitting the token transaction. It can fail when the faucet or public RPC is unavailable or rate-limited; a successful simulation is not an end-to-end launch or security review.

## Approval and recovery

1. Use a separate, funded devnet wallet. Call `connectDevnet(checkSigningRelease)` on a user gesture. Select the correct network in Phantom and check every wallet prompt. The client cannot set the wallet's displayed network.
2. Build a proposal with `buildLaunch`, `buildMemo`, `buildVesting` or `buildClaim`. Simulation sends proposed public data to the RPC. Never enter secrets. Show the entire signer, recipient, mint, program, terms, token debit and test SOL estimate before asking for approval. Changing the draft invalidates the preview.
3. Call `submitDevnet(preview, { digest, current, guard })` after explicit approval. Supply the reviewed record digest, a check of the current draft and the fresh release-policy check. The app rechecks the wallet, expiry, costs, program where applicable, signed bytes and release state. The preview is single use. See [release controls](../docs/RELEASE_CONTROLS.md).
4. Before broadcast the client saves a local public receipt with the signature, a hash of the message, the reviewed inputs, expected account addresses, fee and expiry. Storage failure stops broadcast. Never store signing keys or reusable signed payloads. The browser lock serializes work for one signer across same-origin tabs. It cannot protect a second browser, a wiped profile or malicious page code.
5. Reopen a studio tab or use `refreshReceipt(signature)`. Pending, confirmed and unresolved results are rechecked while the panel is visible. The client verifies finalized history, message, signer and effects before reporting success. It blocks new submissions from that signer on uncertainty. It rechecks failures and compares finalized actions using both the record digest and material terms, including the previous withdrawal total for claims.
6. If status is missing after expiry, a replacement mint or vest can proceed only after the blockhash is invalid at finality, the expected new account is absent, and ledger and repeated status lookups agree. Other missing transactions stay unresolved. A finalized error may have cost a network fee. Never clear site data to retry. Use **Save all receipts** before changing devices. The workspace export excludes the new journal. After storage loss, `lookupSignature` can check the public transaction and signer but cannot recover the original approval. Keep public IDs and review in Explorer independently.

## Token creation and statements

- One wallet signs an atomic transaction. The app derives a new seeded mint, issues the full amount to the signer's associated account, revokes issuance, omits freeze authority and records a public memo. Token-2022 also sets a fixed metadata pointer and removes metadata update authority. Content behind an HTTPS URI can still change. Classic SPL records the name and ticker in the memo only.
- Simulation and finalization verify the exact instruction list, program, mint, decimals, supply, recipient account and authorities. The historical initial credit is checked separately from later transfers. The launch creates no liquidity, token sale, allocation transfers, vest or bond.
- A separate memo on a devnet mint proves that wallet signed the statement. It cannot verify creator identity or fulfillment.

## Streamflow V2

Use a different beneficiary wallet and a fixed-supply mint with no freeze authority and only supported extensions. All dates use UTC seconds. Set start at least two minutes ahead. The first unlock is one period after the cliff. Equal installments end exactly at the final second. Some inputs produce a single release. Always verify both dates.

Funding is irreversible. The supported profile disables cancellation, transfer, top-up, pause, scheduled auto-withdrawal and rate changes. The client checks the program deployment headers, oracle owner, all destinations, administrative flags, principal, funded escrow, account rents and treasury. Funding and claim submissions also verify the full program binary against the reviewed SHA-256 pin before wallet approval and again before broadcast. A missing or different executable stops submission. The expected devnet creation fee is 0.01 test SOL plus applicable rent and network costs. Reserve an additional 0.5% of principal rounded down to raw token units. For 10 tokens at six decimals the sender pays 10.05 and the beneficiary receives 10 over the schedule.

Use `inspectStream(stream)` without a connected wallet. The beneficiary can call `buildClaim({ stream, owner, amount })` for available installments. The exact credit must match. The protocol can settle a changing part of its prepaid fee as time advances, bounded by the remaining prepaid balance. Check the stream again after finalization. The protocol worker settled the final balance automatically in [our devnet tests](../docs/DEVNET_EVIDENCE.md). Do not depend on worker availability.

| Action | Maximum simulated signer debit in test SOL |
| --- | ---: |
| Mint | 0.02 |
| Memo | 0.00005 |
| Fund | 0.05 |
| Claim | 0.00005 |

These are client checks on the transaction and RPC simulation. The app verifies the actual debit again at finality. An upgradeable third-party program, a compromised endpoint or a change after simulation still carries risk. No real-funds release is included.

## Tests

Use Node 24. From the repository root, run `npm run test:devkit` for the isolated build, LiteSVM and fixture suites. Run `npm --prefix devkit run test:protocol` for the separate two-wallet suite. That suite reads the full devnet Streamflow program and fee oracle, checks the pinned binary digest and executes signed cases locally in LiteSVM. Missing program data or a changed digest fails this test. Neither suite broadcasts.

See [Solana tokens](https://solana.com/docs/tokens), [transaction simulation](https://solana.com/docs/rpc/http/simulatetransaction) and the [Streamflow client interface](https://github.com/streamflow-finance/js-sdk).
