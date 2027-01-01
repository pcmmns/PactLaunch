import { useEffect, useState } from 'react'
import { ArrowLeft, BadgeCheck, CircleAlert, ExternalLink, Share2 } from 'lucide-react'
import {
  fetchConcentration,
  fetchEarlyBuyers,
  fetchMetadataReview,
  fetchMint,
  formatSupply,
  isFixedSupply,
  type Concentration,
  type EarlyBuyers,
  type MetadataReview,
  type MintFacts,
} from '../lib/launchcheck'

type State = { facts?: MintFacts; error?: string; holders?: Concentration | null }
type Review = MetadataReview | 'unreadable'

export function LaunchPage({ mint, nav }: { mint: string; nav: (view: string) => void }) {
  const [state, setState] = useState<State>({})
  const [copied, setCopied] = useState(false)
  const [review, setReview] = useState<Review>()
  const [early, setEarly] = useState<EarlyBuyers | null>(null)
  useEffect(() => {
    const abort = new AbortController()
    setState({})
    setReview(undefined)
    setEarly(null)
    fetchMint(mint, abort.signal)
      .then((facts) => {
        setState({ facts })
        fetchEarlyBuyers(mint, facts.supply, abort.signal)
          .then((e) => !abort.signal.aborted && setEarly(e))
          .catch(() => undefined)
        if (facts.metadata?.uri)
          fetchMetadataReview(facts.metadata.uri, abort.signal)
            .then((r) => !abort.signal.aborted && setReview(r))
            .catch(() => !abort.signal.aborted && setReview('unreadable'))
        fetchConcentration(mint, facts.supply, abort.signal)
          .then((holders) => !abort.signal.aborted && setState({ facts, holders }))
          .catch(() => undefined)
      })
      .catch((e) => !abort.signal.aborted && setState({ error: e instanceof Error ? e.message : 'Lookup failed.' }))
    return () => abort.abort()
  }, [mint])
  const link = location.origin + location.pathname + '?launch=' + mint
  const { facts, error, holders } = state
  const fixed = facts ? isFixedSupply(facts) : false
  const rows = facts
    ? [
        ['Mint authority revoked', facts.mintAuthorityRevoked],
        ['No freeze authority', facts.freezeAuthorityNone],
      ]
    : []
  const meta = facts?.metadata
  const metaRows = meta
    ? [
        ['Metadata pointer locked', meta.pointerLocked],
        ['Metadata stored on the mint', meta.onMint],
        ...(meta.updateAuthorityRevoked === null ? [] : [['Metadata update authority revoked', meta.updateAuthorityRevoked]]),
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
              {metaRows.map(([label, pass]) => (
                <li key={String(label)} className={pass ? 'good' : 'bad'}>
                  {pass ? <BadgeCheck size={17} /> : <CircleAlert size={17} />} {label}
                </li>
              ))}
              {facts.program === 'Token' && <li>Metadata authority not checked for classic Token mints.</li>}
              {facts.program === 'Token-2022' && !meta && <li>No on-chain metadata found.</li>}
              {review === 'unreadable' && <li>Metadata file could not be read from this browser.</li>}
              {review && review !== 'unreadable' && (
                <li className={review.problems.length ? 'bad' : 'good'}>
                  {review.problems.length ? 'Metadata issues: ' + review.problems.join(' ') : 'Metadata file, links and image headers look well formed.'}
                </li>
              )}
              {facts.extensions?.transferFeeBps != null && (
                <li className="bad">
                  <CircleAlert size={17} /> Transfer fee up to {(facts.extensions.transferFeeBps / 100).toFixed(2)}% on every transfer.
                </li>
              )}
              {facts.extensions?.permanentDelegate && (
                <li className="bad">
                  <CircleAlert size={17} /> A permanent delegate can move or burn any holder's tokens.
                </li>
              )}
              <li>Supply: {formatSupply(facts.supply, facts.decimals)}</li>
              <li>Program: {facts.program}</li>
              {holders && (
                <li className={holders.top >= 20 ? 'bad' : ''}>
                  Largest token account holds {holders.top.toFixed(2)}%. Top 10 hold {holders.top10.toFixed(2)}%.
                </li>
              )}
              {early && (
                <li className={early.count >= 3 || early.share >= 30 ? 'bad' : ''}>
                  {early.count} of {early.checked} checked top accounts were first active within moments of the mint
                  and hold {early.share.toFixed(2)}%. This can include the creator and snipers.
                </li>
              )}
              <li>Network: Solana devnet</li>
            </ul>
            <p className="padFine">
              This reads public chain data. Holder shares count token accounts, so one owner may hold several. Metadata checks cover authorities and the format of the file and its links. It reads only the image's type and size, not its content, and does not verify the team or any off-chain claim.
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
