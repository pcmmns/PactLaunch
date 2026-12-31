import { useEffect, useState } from 'react'
import { ArrowLeft, BadgeCheck, CircleAlert, ExternalLink, Share2 } from 'lucide-react'
import { fetchMint, formatSupply, isFixedSupply, type MintFacts } from '../lib/launchcheck'

type State = { facts?: MintFacts; error?: string }

export function LaunchPage({ mint, nav }: { mint: string; nav: (view: string) => void }) {
  const [state, setState] = useState<State>({})
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setState({})
    fetchMint(mint, abort.signal)
      .then((facts) => setState({ facts }))
      .catch((e) => !abort.signal.aborted && setState({ error: e instanceof Error ? e.message : 'Lookup failed.' }))
    return () => abort.abort()
  }, [mint])
  const link = location.origin + location.pathname + '?launch=' + mint
  const { facts, error } = state
  const fixed = facts ? isFixedSupply(facts) : false
  const rows = facts
    ? [
        ['Mint authority revoked', facts.mintAuthorityRevoked],
        ['No freeze authority', facts.freezeAuthorityNone],
      ]
    : []
  const text = fixed ? 'Verified fixed-supply token launched with VouchForge' : 'Check this token on VouchForge'
  return (
    <div className="pad">
      <main className="padWidth padLaunch">
        <button className="padBack" onClick={() => nav('Launchpad')}>
          <ArrowLeft size={16} /> Launchpad
        </button>
        <h1>Launch verification</h1>
        <code>{mint}</code>
        {!facts && !error && <p role="status">Checking the network…</p>}
        {error && (
          <div role="alert" className="padVerdict bad">
            <CircleAlert size={20} /> {error}
          </div>
        )}
        {facts && (
          <>
            <div className={'padVerdict ' + (fixed ? 'good' : 'bad')} role="status">
              {fixed ? <BadgeCheck size={20} /> : <CircleAlert size={20} />}
              {fixed ? 'Fixed supply verified' : 'Not a verified fixed supply'}
            </div>
            <ul className="padFacts">
              {rows.map(([label, pass]) => (
                <li key={String(label)} className={pass ? 'good' : 'bad'}>
                  {pass ? <BadgeCheck size={17} /> : <CircleAlert size={17} />} {label}
                </li>
              ))}
              <li>Supply: {formatSupply(facts.supply, facts.decimals)}</li>
              <li>Program: {facts.program}</li>
              <li>Network: Solana devnet</li>
            </ul>
            <p className="padFine">
              This reads public chain data. It does not verify the team, the metadata content or any off-chain claim.
            </p>
            <div className="padShare">
              <button
                onClick={() =>
                  navigator.clipboard?.writeText(link).then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  })
                }
              >
                <Share2 size={16} /> {copied ? 'Link copied' : 'Copy share link'}
              </button>
              <a
                href={'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(link)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Share on X <ExternalLink size={14} />
              </a>
              <a
                href={'https://explorer.solana.com/address/' + mint + '?cluster=devnet'}
                target="_blank"
                rel="noopener noreferrer"
              >
                Explorer <ExternalLink size={14} />
              </a>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
