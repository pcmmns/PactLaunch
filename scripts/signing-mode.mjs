// Resolves the build-time signing policy. VOUCHFORGE_SIGNING is paused, devnet or mainnet.
// PACT_DEVNET_SIGNING (enabled or paused) is still honoured when the new variable is unset.
// Mainnet is recognised only so that it can be refused with a clear reason.
const legacy = { enabled: 'devnet', paused: 'paused' }

export function signingMode(env = process.env) {
  const requested = env.VOUCHFORGE_SIGNING ?? legacy[env.PACT_DEVNET_SIGNING] ?? env.PACT_DEVNET_SIGNING ?? 'devnet'
  if (requested === 'mainnet')
    throw Error('Mainnet signing is not available. It needs the gates in docs/ROADMAP.md and a reviewed change to this script.')
  if (!['paused', 'devnet'].includes(requested))
    throw Error('VOUCHFORGE_SIGNING must be paused or devnet (PACT_DEVNET_SIGNING: enabled or paused)')
  return requested
}

/** The word written into signing-policy.txt. The client accepts only "enabled" for devnet. */
export const policyWord = (mode) => (mode === 'devnet' ? 'enabled' : 'paused')
