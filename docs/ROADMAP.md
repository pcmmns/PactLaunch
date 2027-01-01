# Roadmap

Status as of December 31, 2026. Nothing here is a commitment to a date. No mainnet signing, token sale or fundraising is included. See [release controls](RELEASE_CONTROLS.md) and [RELEASE.md](../RELEASE.md).

## Shipped

- Launchpad entry with name and ticker drafting, live input checks, a launch walkthrough and on-chain guarantees.
- Launch studio: fixed-supply devnet mint, allocation and bond declarations, signed commitment memo.
- Devnet kit with previews, simulation, single-use approval, durable receipts and lost-reply recovery.
- Streamflow V2 vesting: fund, look up and claim on devnet.
- Mainnet read-only scanner: PactCheck, PactScore, PactWatch and exportable reports.
- Static Pages release with integrity verification and a pause control for devnet signing.
- Mobile menu fix and contributor guide.
- Per-pool liquidity lock evidence in token reports; a partly unlocked pool now warns even when the aggregate is high.
- Launch page checks Token-2022 metadata pointer, on-mint storage and update authority.
- Launch page reviews Token-2022 metadata JSON fields and flags non-public or non-HTTPS image and links.
- Launch page flags top holder accounts first active within a few slots of the mint (heuristic; includes creator accounts).
- Reports list RugCheck locker records with unlock dates and warn when one unlocks within 30 days.
- Launch page flags Token-2022 transfer fees and permanent delegates; reports ignore lock shares from pools with no LP mint.
- MIT repository license for source code (owner to confirm; brand assets excluded).
- Shareable launch verification page (`?launch=MINT`) that reads mint and freeze authority from the chain, with a link from finalized launch receipts.

- Launch page checks the metadata image's content type and size from response headers (skipped when the browser blocks the request).
- Devkit network settings (RPC URL, genesis hash, explorer links) live in one `Cluster` descriptor (`devkit/cluster.ts`). Devnet is the only cluster and behaviour is unchanged.
- `VOUCHFORGE_SIGNING=paused|devnet` build switch (`scripts/signing-mode.mjs`). The old `PACT_DEVNET_SIGNING` still works and `mainnet` is refused.

## In progress

- Experimental Pump.fun unsigned transaction and devnet simulation (`devkit/pump.ts`). It cannot sign or submit.
- Devnet connectivity check. It now tolerates public faucet outages.

## Next

- Mainnet signing design ([MAINNET_DESIGN.md](MAINNET_DESIGN.md)): mainnet descriptor, build switch, per-action caps and kill switch. Disabled until the gates below pass. `devkit/stream.ts` still hard-codes its devnet RPC URL (its tests load it without a build step) and moves to the descriptor in that change.

- Verify metadata content on the shared launch page, and metadata authority for classic Token mints.
- Burned LP evidence in reports (needs a RugCheck sample showing a burned pool's `lp.holders`).
- Stronger sniper checks (per-buyer transaction analysis); the launch page has a first-slot heuristic only.

## Later, needs review first

- PactLock Anchor program: end-to-end validator tests, independent audit and a program ID. It is undeployed and unaudited.
- Any mainnet launch flow, behind the full release review.

## Gates before a live launch

Each gate needs evidence, not a date. The detailed checks are in [RELEASE.md](../RELEASE.md).

1. CI passes on main: portable tests, devkit tests, PactLock tests and the devnet connectivity check.
2. A reviewer completes the RELEASE.md pre-merge checklist on a clean build, on phone and desktop.
3. The owner approves name, artwork, links, licenses and domains, and a repository license is chosen.
4. Real-asset gates are met: reproducible program build, validator tests, independent audit, upgrade policy, recovery and monitoring.
5. Legal, privacy and consumer review is done for any public service that touches funds.
6. Mainnet signing stays disabled until gates 1 to 5 are signed off. Enabling it is a separate, reviewed change.
