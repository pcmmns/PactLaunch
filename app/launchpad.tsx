import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  FolderOpen,
  Menu,
  X,
  LockKeyhole,
  ScrollText,
  BookOpen,
  ShieldCheck,
} from 'lucide-react'
import type { Draft } from '../lib/book'
import { Coin } from './coin'

export type TokenIdentity = Pick<Draft, 'name' | 'symbol'>

export function Launchpad({
  nav,
  start,
  drafts,
}: {
  nav: (view: string) => void
  start: (token: TokenIdentity) => void
  drafts: Draft[]
}) {
  const [menu, toggle] = useState(false)
  const [name, setName] = useState('')
  const [symbol, setSymbol] = useState('')
  const [error, setError] = useState('')
  const code = symbol.trim().replace(/^\$/, '')
  const ticker = code.toUpperCase()
  const validTicker = /^[a-zA-Z0-9]{2,10}$/.test(code)
  const nameBytes = new TextEncoder().encode(name.trim()).length
  return (
    <div
      className="pad"
      onKeyDown={(event) => {
        if (event.key === 'Escape') toggle(false)
      }}
    >
      <header className="padHeader">
        <div className="padWidth padBar">
          <a className="padBrand" href="./" aria-label="VouchForge home">
            <img src="./vouchforge.svg" width="35" height="35" alt="" />
            <span>
              Vouch<b>Forge</b>
            </span>
          </a>
          <nav id="padNav" className={menu ? 'expanded' : ''} aria-label="Main" onClick={() => toggle(false)}>
            <a href="./" aria-current="page">
              Launchpad
            </a>
            <button onClick={() => nav('PactLock')}>Vesting</button>
            <button onClick={() => nav('Commitments')}>Commitments</button>
            <button onClick={() => nav('Overview')}>Research</button>
          </nav>
          <button className="padWorkspace" onClick={() => nav(drafts.length ? 'Launch studio' : 'Profile')}>
            <FolderOpen size={17} />
            {drafts.length ? 'My drafts (' + drafts.length + ')' : 'Workspace'}
          </button>
          <button
            className="padMenu"
            aria-label="Menu"
            aria-expanded={menu}
            aria-controls="padNav"
            onClick={() => toggle(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <section className="padHero" aria-labelledby="padTitle">
          <div className="padWidth padGrid">
            <div className="padIntro">
              <div className="padNet">
                <svg width="19" height="16" viewBox="0 0 22 18" aria-hidden="true">
                  <path fill="#69e7bf" d="M4 0H22L18 4H0Z" />
                  <path fill="#88acf9" d="M0 7H18L22 11H4Z" />
                  <path fill="#ba87ff" d="M4 14H22L18 18H0Z" />
                </svg>
                Live launchpad in development
              </div>
              <h1 id="padTitle">
                Launch your token
                <br />
                on <span>Solana.</span>
              </h1>
              <p>Define your supply, plan vesting and preview your first mint.</p>
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (new TextEncoder().encode(name.trim()).length > 32)
                    return setError('Use a token name of 32 bytes or less.')
                  if (symbol.trim() && !validTicker)
                    return setError('Use 2–10 letters or digits for your ticker.')
                  start({ name: name.trim(), symbol: ticker })
                }}
              >
                <label>
                  <span className="padLabel">
                    Token name
                    <em className={nameBytes > 32 ? 'over' : ''}>{nameBytes}/32</em>
                  </span>
                  <input
                    placeholder="Your token name"
                    value={name}
                    spellCheck={false}
                    onChange={(e) => {
                      setName(e.target.value)
                      setError('')
                    }}
                  />
                </label>
                <label>
                  <span className="padLabel">
                    Ticker
                    <em className={symbol.trim() && !validTicker ? 'over' : ''}>
                      {symbol.trim() && !validTicker ? '2–10 A–Z, 0–9' : ''}
                    </em>
                  </span>
                  <input
                    placeholder="TOKEN"
                    value={symbol}
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(e) => {
                      setSymbol(e.target.value)
                      setError('')
                    }}
                  />
                </label>
                {error && <div role="alert">{error}</div>}
                <button type="submit">
                  Start a launch <ArrowRight size={18} />
                </button>
                <small>No wallet needed to draft.</small>
              </form>
            </div>
            <Coin ticker={validTicker ? ticker : ''} />
          </div>
        </section>
        <section className="padProject" aria-labelledby="projectTitle">
          <div className="padWidth padProjectInner">
            <div className="padMark">
              <img alt="" src="./vouchforge.svg" width="42" height="42" />
            </div>
            <div>
              <h2 id="projectTitle">
                VouchForge <span>Live launchpad in development</span>
              </h2>
              <p>We're working on the live launchpad. Mainnet launches are not available yet, so draft and preview your launch now.</p>
            </div>
          </div>
        </section>
        <section className="padWidth padTools" aria-label="Launch tools">
          <button onClick={() => nav('PactLock')}>
            <LockKeyhole />
            <span>
              <strong>Plan vesting</strong>Preview a Streamflow release schedule.
            </span>
            <ArrowUpRight />
          </button>
          <button onClick={() => nav('Commitments')}>
            <ScrollText />
            <span>
              <strong>Track commitments</strong>Record milestones and link evidence.
            </span>
            <ArrowUpRight />
          </button>
          <button onClick={() => nav('Guide')}>
            <BookOpen />
            <span>
              <strong>Read the guide</strong>Learn how to preview a mint.
            </span>
            <ArrowUpRight />
          </button>
        </section>
        <section className="padWidth padSteps" aria-labelledby="stepsTitle">
          <h2 id="stepsTitle">How a launch works</h2>
          <ol>
            <li>
              <b>1</b>
              <span>
                <strong>Draft</strong>Name your token, set the supply and declare vesting. No wallet needed.
              </span>
            </li>
            <li>
              <b>2</b>
              <span>
                <strong>Preview</strong>See every account, cost and authority from a simulation before you sign.
              </span>
            </li>
            <li>
              <b>3</b>
              <span>
                <strong>Launch and verify</strong>Sign with a test wallet, then check the saved receipt on Solana Explorer.
              </span>
            </li>
          </ol>
        </section>
        <section className="padWidth padTrust" aria-labelledby="trustTitle">
          <h2 id="trustTitle">What holders can verify on-chain</h2>
          <ul>
            <li>
              <ShieldCheck size={18} />
              <span>
                <strong>Fixed supply</strong>Minted once, then mint authority is revoked in the same transaction.
              </span>
            </li>
            <li>
              <ShieldCheck size={18} />
              <span>
                <strong>No freeze power</strong>The token has no freeze authority.
              </span>
            </li>
            <li>
              <ShieldCheck size={18} />
              <span>
                <strong>Locked metadata</strong>Token-2022 launches revoke the metadata update authority.
              </span>
            </li>
            <li>
              <ShieldCheck size={18} />
              <span>
                <strong>Signed commitment</strong>A memo records the creator's public statement.
              </span>
            </li>
          </ul>
        </section>
      </main>
    </div>
  )
}
