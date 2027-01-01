# Mainnet signing design (proposal)

Status: proposal for review. Step 2 of the rollout (cluster descriptor, devnet only) is implemented in `devkit/cluster.ts`, and the build switch from item 3 is in `scripts/signing-mode.mjs` with `mainnet` refused outright; the rest is not, and merging this document does not approve mainnet signing. The gates in [ROADMAP.md](ROADMAP.md) and [RELEASE.md](../RELEASE.md) still apply, in particular the independent audit and the legal, privacy and consumer review.

## Problem

The devkit assumes devnet everywhere. In `devkit/`:

- `rpc.ts` hard-codes one RPC URL and one genesis hash, and `assertDevnet()` refuses any other network.
- `devnet.ts` and `pump.ts` use the literal type `network: 'devnet'`, a `?cluster=devnet` explorer link, fixed lamport caps (`cap`, `MAX_DEBIT_LAMPORTS`, `STREAM_SOL_CAP`) and devnet-worded errors.
- The receipt journal and memo payloads embed `cluster: 'devnet'`.
- The release pipeline only knows `PACT_DEVNET_SIGNING=enabled|paused`.

Those guards are what keep a browser session from signing against real funds. Generalising them carelessly would remove that protection, so the change needs an explicit design.

## Proposed design

1. **Cluster descriptor.** Replace the string literals with one `Cluster` object (`id`, RPC URL, genesis hash, explorer suffix, per-action caps, label). `devnet` is the only descriptor that ships enabled. `assertCluster(cluster)` replaces `assertDevnet()` and checks the genesis hash on every preflight.
2. **Cluster in every signed artefact.** Receipts, memos and journal keys include the cluster id. A receipt from one cluster is never accepted as evidence for another.
3. **Separate build switch.** A new `VOUCHFORGE_SIGNING` policy accepts `paused`, `devnet` or `mainnet`. `mainnet` is never the default, is rejected by `verify-site.mjs` unless an explicit release attestation file is present, and is written into `signing-policy.txt` and the CSP-bound digest like the current devnet mode.
4. **Per-action limits.** Mainnet caps start far below devnet caps, are denominated in lamports and token units, and are enforced both in the preview and again on the simulated transaction before the wallet prompt. A cap change is a reviewed code change, not configuration.
5. **Confirmation UX.** Every mainnet prompt shows the cluster, full payer, recipient and mint addresses, exact debit and fee, and requires typing the ticker. Devnet keeps its current flow. A persistent banner shows the active cluster.
6. **Kill switch.** The existing paused state must keep working on a deployed site within one redeploy, and the client also checks a signed-by-the-deployment `signing-policy.txt` at each action so a paused redeploy stops already-open tabs.
7. **RPC.** Mainnet uses a paid provider behind a same-origin proxy so no key ships to the browser. Rate limits, timeouts and an outage fall back to refusing to sign, never to a weaker check.
8. **Program scope.** The first mainnet scope is a fixed-supply mint and a memo commitment only. Custody-style features (PactLock escrow, bonds) stay out until the program is audited and deployed.

## Tests required before implementation merges

- Every existing devnet test passes unchanged.
- A mainnet-configured client refuses a devnet genesis hash, and a devnet client refuses a mainnet one.
- A receipt written under one cluster is rejected under the other.
- A transaction over the per-action cap or fee cap is refused before the wallet prompt.
- `verify-site.mjs` fails a `mainnet` build without the attestation, and the release verification test covers tampered policy files.
- A paused policy stops an already-loaded page.

## Rollout

1. Merge this design after review.
2. Implement the cluster descriptor with devnet as the only enabled cluster. Behaviour is unchanged and the diff is refactor-only.
3. Add the mainnet descriptor and policy switch, still disabled in CI.
4. Complete the audit and the owner and legal sign-offs.
5. Enable mainnet in a separate reviewed change, with staged exposure and the kill switch rehearsed first.

## Open questions for the owner

Proposed defaults, used until the owner decides otherwise. None of them is approved or implemented.

- **First mainnet action:** mint only. A fixed-supply mint with revoked authorities, with the memo commitment added later. No vesting, escrow or bonds.
- **Initial caps:** network fee at most 0.001 SOL and total SOL debit at most 0.05 SOL per action (rent plus fees for one mint). These are starting numbers to be checked against real mainnet costs before any enablement.
- **RPC provider:** a paid provider (for example Helius, Triton or QuickNode) behind a same-origin proxy so the key never ships to the browser. Choosing one is a cost and trust decision for the owner.
- **Who can pause:** the repository owner, by setting `VOUCHFORGE_SIGNING=paused` and running the workflow. Name a second person with repository access as a backup.
