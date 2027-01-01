export function signingMode(env?: Record<string, string | undefined>): 'paused' | 'devnet'
export function policyWord(mode: 'paused' | 'devnet'): 'enabled' | 'paused'
