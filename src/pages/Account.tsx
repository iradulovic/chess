import { useState } from 'react'
import { Link } from 'wouter'
import { lineText, parseLine } from '../../shared/line'
import { usePieces } from '../board/pieces'
import { api, useMe } from '../lib/api'
import { useTitle } from '../lib/hooks'

const LETTER = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' }

/** The one time a line is shown. */
export function SecretLine({ line, name }: { line: string; name: string }) {
  const set = usePieces()
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(`Tabiya\nName: ${name}\nSecret line: ${line}`); setCopied(true) } catch { /* the line is on screen anyway */ } }
  return (
    <div className="secret">
      <ol aria-label="Your secret line">{parseLine(line)!.map((s) => <li key={s.square}><img alt="" src={`/pieces/${set}/w${LETTER[s.piece]}.svg`} /><strong>{s.piece} {s.square}</strong></li>)}</ol>
      <p>Take a screenshot or write it down. We cannot show it again, and there is no email to send it to.</p>
      <button className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy name and line'}</button>
    </div>
  )
}

/** Only ever go back to a page of this site. */
const backTo = () => { const b = new URLSearchParams(location.search).get('back') ?? '/'; return /^\/(?![/\\])/.test(b) ? b : '/' }

export function Account() {
  const { me, refresh } = useMe()
  const user = me.user!
  const [mode, setMode] = useState<'new' | 'known'>(() => (new URLSearchParams(location.search).get('known') ? 'known' : 'new'))
  useTitle(mode === 'new' ? 'Pick a username' : 'Sign in')
  const played = Object.keys(me.ratings).length > 0 || me.streak > 0
  const [name, setName] = useState(/^Guest \d+$/.test(user.name) ? '' : user.name)
  const [typed, setTyped] = useState('')
  const [keep, setKeep] = useState(true)
  const [line, setLine] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (f: () => Promise<void>) => { setBusy(true); setError(''); try { await f() } catch (e) { setError((e as Error).message) } setBusy(false) }

  if (line) return (
    <div className="page">
      <h1>You are {user.name}</h1>
      <p className="lede">This is your secret line. With your username it opens your account on any other device. This browser remembers you, so you will not be asked here.</p>
      <SecretLine line={line} name={user.name} />
      <a className="btn btn-main" href={backTo()}>I have saved it</a>
    </div>
  )
  if (!user.guest) return (
    <div className="page"><h1>You are {user.name}</h1><p>This browser remembers you.</p><div className="actions"><a className="btn btn-main" href={backTo()}>Continue</a><Link className="btn" href="/settings">Account settings</Link></div></div>
  )
  const swap = (m: typeof mode) => { setMode(m); setError('') }
  return (
    <div className="page">
      <h1>{mode === 'new' ? 'Pick a username' : 'Welcome back'}</h1>
      {mode === 'new' ? (
        <form className="account" onSubmit={(e) => { e.preventDefault(); void run(async () => { const out = await api<{ line: string }>('/api/account', 'POST', { name }); await refresh(); setLine(out.line) }) }}>
          <p className="lede">No email and no password. You get a short secret line of chess moves that opens your account on other devices.</p>
          <label className="field"><span>Username</span><input value={name} maxLength={24} autoComplete="username" required minLength={2} onChange={(e) => setName(e.target.value)} /></label>
          {played && <p className="muted">Everything you have done here so far stays yours.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-main" disabled={busy || name.trim().length < 2}>Get my secret line</button>
          <button type="button" className="link" onClick={() => swap('known')}>I already have a username</button>
        </form>
      ) : (
        <form className="account" onSubmit={(e) => {
          e.preventDefault()
          const l = parseLine(typed)
          if (!l) { setError('A line is three pieces with their squares, like “knight f3, queen h5, rook d8”.'); return }
          // A full reload, so nothing of the guest stays on screen.
          void run(async () => { await api('/api/signin', 'POST', { name, line: lineText(l), keep }); location.href = backTo() })
        }}>
          <p className="lede">Enter your username and secret line. You only do this once on each device.</p>
          <label className="field"><span>Username</span><input value={name} maxLength={24} autoComplete="username" required onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span>Secret line</span><input value={typed} maxLength={100} placeholder="piece square, piece square, piece square" autoComplete="current-password" autoCapitalize="none" spellCheck={false} required onChange={(e) => setTyped(e.target.value)} /></label>
          {played && <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Add what was played in this browser as a guest to my account</label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-main" disabled={busy}>Sign in</button>
          <button type="button" className="link" onClick={() => swap('new')}>I am new here</button>
          <details><summary>I lost my secret line</summary><p>If you are still signed in on another phone or computer, open Settings there and get a new line. Without that, the account cannot be opened, because we have no other way to know it is you.</p></details>
        </form>
      )}
    </div>
  )
}
