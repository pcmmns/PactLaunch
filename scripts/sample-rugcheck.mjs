// Prints only the liquidity-lock parts of a public RugCheck report, so a sample can be shared safely.
// Usage: node scripts/sample-rugcheck.mjs <MINT>
const mint = process.argv[2]
if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint || '')) {
  console.error('Usage: node scripts/sample-rugcheck.mjs <MINT>')
  process.exit(1)
}
const response = await fetch(`https://api.rugcheck.xyz/v1/tokens/${mint}/report`, { signal: AbortSignal.timeout(20_000) })
if (!response.ok) throw Error(`RugCheck returned HTTP ${response.status}`)
const report = await response.json()
console.log(
  JSON.stringify(
    {
      mint: report.mint,
      lpLockedPct: report.lpLockedPct,
      lockers: report.lockers,
      markets: (report.markets || []).slice(0, 5).map(({ pubkey, marketType, lp }) => ({ pubkey, marketType, lp })),
    },
    null,
    2,
  ),
)
