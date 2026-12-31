# Contributing to VouchForge

Thanks for helping build a safer Solana launchpad. Use Node 24 and npm. No keys or wallet are needed.

## Set up and check your change

```sh
npm ci --ignore-scripts
npm test               # root unit tests
npm run test:devkit    # devnet kit build, LiteSVM and fixture suites
npm run build          # typecheck, Vite build and Pages artifact verification
npm run dev            # local app
```

`npm run build` must pass before you open a pull request. CI also runs `node scripts/audit-locks.mjs`, which checks pinned packages against current advisories.

## Where things live

| Area | Path |
| --- | --- |
| Launchpad landing page | `app/launchpad.tsx`, `app/launchpad.css` |
| Launch studio, vesting, commitments | `app/studio.tsx` |
| Devnet launch, memo, vesting and claim builders | `devkit/devnet.ts` (see [`devkit/README.md`](devkit/README.md)) |
| Experimental Pump.fun simulation | `devkit/pump.ts` |
| Mainnet read-only scanner | `lib/`, `app/api/` |
| PactLock Anchor program (unaudited, undeployed) | `contracts/pactlock/` |

## Ground rules

- Wallet actions stay devnet-only. Never add a custom RPC endpoint, secret import, mainnet signing or an arbitrary payload signer.
- Sign nothing before the preview, simulation and receipt checks described in the devkit README pass. Add or update tests for any change to that path.
- Write user-facing claims only when the code enforces them.
- Read [release controls](docs/RELEASE_CONTROLS.md) and [RELEASE.md](RELEASE.md) before changing publishing or signing policy.
