'use client'
import { useEffect, useState } from 'react'
import { History, Download } from 'lucide-react'
import { download, type Book } from '../lib/book'
import { short } from '../lib/report'
import { CopyButton, Link } from './report'
import { loadDevnet } from '../scripts/release'
import type { Receipt } from '../lib/devnet.mjs'

const explorer = (sig: string) =>
  'https://explorer.solana.com/tx/' + encodeURIComponent(sig) + '?cluster=devnet'
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Unable to read the receipt.')
const pending = (r: Receipt) => ['pending', 'confirmed', 'unresolved'].includes(r.status)
export function Address({ title, value }: { title: string; value: string }) {
  return (
    <div className="fact recoveryAddress">
      <span>{title}</span>
      <b className="mono">
        {value} <CopyButton value={value} what={title.toLowerCase()} />
      </b>
    </div>
  )
}
export function Receipts({ book }: { book: Book }) {
  const [rows, setRows] = useState<Receipt[]>([]),
    [signature, setSignature] = useState(''),
    [loading, busy] = useState(false)
  const [notice, setNotice] = useState(''),
    [problem, fail] = useState('')
  useEffect(() => {
    let stopped = false,
      checking = false
    const read = async () => {
      try {
        const kit = await loadDevnet()
        if (!stopped) setRows(kit.receipts())
      } catch (e) {
        if (!stopped) fail(errorText(e))
      }
    }
    const poll = async () => {
      if (stopped || checking || document.hidden) return
      checking = true
      try {
        const kit = await loadDevnet()
        const due = kit.receipts().filter(pending)
        if (!stopped && due.length)
          await kit.refreshReceipt(due[Math.floor(Date.now() / 20000) % due.length].signature)
      } catch (e) {
        if (!stopped && !errorText(e).includes('another tab')) fail(errorText(e))
      } finally {
        checking = false
      }
    }
    void read()
    void poll()
    const timer = window.setInterval(poll, 20000)
    window.addEventListener('vouchforge:receipt', read)
    window.addEventListener('vouchforge:receipt', read)
    window.addEventListener('storage', read)
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('vouchforge:receipt', read)
      window.removeEventListener('vouchforge:receipt', read)
      window.removeEventListener('storage', read)
    }
  }, [])
  async function refresh(sig: string) {
    busy(true)
    fail('')
    setNotice('')
    try {
      const kit = await loadDevnet()
      const response = kit.receipts().some((x) => x.signature === sig)
        ? await kit.refreshReceipt(sig)
        : await kit.lookupSignature(sig)
      setNotice(response.status.toUpperCase() + ' · ' + response.detail)
      setRows(kit.receipts())
    } catch (e) {
      fail(errorText(e))
    } finally {
      busy(false)
    }
  }
  return (
    <article className="panel piece receiptPanel">
      <div className="piecehead">
        <History />
        <h3>Devnet receipts</h3>
        <small>Saved on this device</small>
      </div>
      <p className="fine">
        Pending receipts refresh here while this tab is visible. Save your signature and stream address
        before clearing site data.
      </p>
      <form
        className="receiptForm"
        onSubmit={(e) => {
          e.preventDefault()
          void refresh(signature.trim())
        }}
      >
        <input
          aria-label="Devnet transaction signature"
          placeholder="Paste a devnet transaction signature"
          value={signature}
          autoComplete="off"
          maxLength={100}
          onChange={(e) => {
            setSignature(e.target.value)
            setNotice('')
            fail('')
          }}
        />
        <button className="btn" disabled={loading || !signature.trim()}>
          Check signature
        </button>
      </form>
      {loading && <p role="status">Checking finalized devnet history…</p>}
      {problem && (
        <p role="alert" className="bad">
          {problem}
        </p>
      )}
      {notice && (
        <p className="fine" role="status">
          {notice}
        </p>
      )}
      {rows.length > 0 && (
        <div className="actions">
          <button
            className="btn"
            onClick={() =>
              download('VouchForge_devnet_receipts.json', {
                network: 'devnet',
                exportedAt: new Date().toISOString(),
                receipts: rows,
              })
            }
          >
            <Download size={14} /> Save all {rows.length} {rows.length === 1 ? 'receipt' : 'receipts'}
          </button>
          <small>Contains wallet addresses and public transaction details. Excludes private drafts.</small>
        </div>
      )}
      {rows.map((x) => (
        <details className="recordJson" key={x.signature}>
          <summary>
            <strong>{x.intent.kind.toUpperCase()}</strong> · {short(x.mint, 6)} ·{' '}
            {new Date(x.submittedAt).toLocaleString()} ·{' '}
            <b className={pending(x) ? 'warn' : x.status === 'finalized' ? 'good' : 'bad'}>{x.status}</b>
          </summary>
          <p className="fine">
            {x.detail} {x.slot ? 'Slot ' + x.slot + '.' : ''}
          </p>
          <Address title="Signature" value={x.signature} />
          <Address title="Signer" value={x.owner} />
          <Address title="Mint" value={x.mint} />
          {x.stream && (
            <>
              <Address title="Stream" value={x.stream} />
              <p className="fine">
                Paste this stream ID under PactLock → Claim tokens on the beneficiary’s device.
              </p>
            </>
          )}
          <Address title="Local digest" value={x.digest} />
          <div className="actions">
            <button className="btn" disabled={loading} onClick={() => refresh(x.signature)}>
              Recheck
            </button>
            <button
              className="btn"
              onClick={() => download('VouchForge_devnet_' + x.signature.slice(0, 8) + '.json', x)}
            >
              <Download size={14} /> Save receipt
            </button>
            <Link href={explorer(x.signature)}>Explorer</Link>
            {x.intent.kind === 'launch' && x.status === 'finalized' && (
              <a className="btn" href={'?launch=' + encodeURIComponent(x.mint)}>
                Share launch page
              </a>
            )}
          </div>
        </details>
      ))}
      {book.receipts.length > 0 && (
        <details className="recordJson">
          <summary>Previous activity · status unverified</summary>
          {book.receipts.map((x) => (
            <div key={x.signature} className="record">
              <span>
                {x.kind} · {short(x.mint)}
              </span>
              <button className="textButton" onClick={() => refresh(x.signature)}>
                Check status
              </button>
              <Link href={explorer(x.signature)}>Explorer</Link>
            </div>
          ))}
        </details>
      )}
    </article>
  )
}
