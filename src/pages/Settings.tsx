import { useRef, useState } from 'react'
import { Link } from 'wouter'
import { Board } from '../board/Board'
import { setPieces, usePieces } from '../board/pieces'
import { api, useMe } from '../lib/api'
import { useStored, useTitle } from '../lib/hooks'
import { play } from '../lib/sound'
import { SecretLine } from './Account'
import { applyScheme, PIECES, SCHEMES } from '../lib/theme'

const DEMO = 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w kq - 0 6'

export function Settings() {
  useTitle('Settings')
  const { me, refresh } = useMe()
  const user = me.user!
  const [scheme, setScheme] = useState(document.documentElement.dataset.scheme ?? 'harbour')
  const pieces = usePieces()
  const [sound, setSound] = useStored<'on' | 'off'>('sound', 'on')
  const [name, setName] = useState(user.name)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [line, setLine] = useState('')
  const [renew, setRenew] = useState(false)
  const [sure, setSure] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const attempt = async (f: () => Promise<string>) => { setError(''); setNote(''); try { setNote(await f()) } catch (e) { setError((e as Error).message) } }

  const restore = (f: File) => attempt(async () => {
    let d: Record<string, unknown[]>
    try { d = JSON.parse(await f.text()) } catch { throw new Error('That file does not look like an export from this site.') }
    if (d?.version as unknown !== 1) throw new Error('That file does not look like an export from this site.')
    // Rating history goes before ratings: it is only accepted while there is no rating yet.
    const rows = (t: string) => (d[t] ?? [])
    for (const t of ['games', 'reviews', 'puzzles', 'cards', 'days']) for (let i = 0; i < rows(t).length; i += 100) await api(`/api/import/${t}`, 'POST', rows(t).slice(i, i + 100))
    for (let i = 0; i < rows('history').length; i += 100) await api('/api/import/history', 'POST', rows('history').slice(i, i + 100))
    await api('/api/import/ratings', 'POST', rows('ratings'))
    await refresh()
    return `Added ${rows('games').length} games and ${rows('puzzles').length} puzzles.`
  })
  return (
    <div className="page">
      <h1>Settings</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {note && <p className="banner" role="status">{note}</p>}
      <section className="group look">
        <div>
          <fieldset className="swatches"><legend>Colours</legend>
            {SCHEMES.map((s) => (
              <label key={s.id} data-scheme={s.id}><input type="radio" name="scheme" checked={scheme === s.id} onChange={() => { applyScheme(s.id); setScheme(s.id) }} />
                <span className="swatch" aria-hidden="true"><i /><i /><i /><i /></span><span><strong>{s.name}</strong><small>{s.note}</small></span></label>
            ))}
          </fieldset>
          <fieldset className="piece-sets"><legend>Pieces</legend>
            {PIECES.map((p) => <label key={p.id}><input type="radio" name="pieces" checked={pieces === p.id} onChange={() => setPieces(p.id)} /><span className="piece-pair"><img alt="" src={`/pieces/${p.id}/wN.svg`} /><img alt="" src={`/pieces/${p.id}/bQ.svg`} /></span><span>{p.name}</span></label>)}
          </fieldset>
          <label className="check"><input type="checkbox" checked={sound === 'on'} onChange={(e) => { setSound(e.target.checked ? 'on' : 'off'); if (e.target.checked) play('move') }} /> Move sounds</label>
        </div>
        <Board fen={DEMO} last="d2d3" label="Preview" />
      </section>
      <section className="group"><h2>You</h2>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void attempt(async () => { await api('/api/me', 'PATCH', { name }); await refresh(); return 'Name saved.' }) }}>
          <label className="field"><span>{user.guest ? 'Name your friends see' : 'Username'}</span><input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} /></label><button className="btn" disabled={!name.trim() || name === user.name}>Save name</button>
        </form>
        {user.guest
          ? <><p>You are playing as a guest, so your progress lives in this browser only. Pick a username to keep it on any device and to play rated games with friends.</p>
            <div className="actions"><Link className="btn btn-main" href="/account?back=/settings">Pick a username</Link><Link className="btn" href="/account?known=1&back=/settings">I already have one</Link></div></>
          : line ? <><h3>Your new secret line</h3><SecretLine line={line} name={user.name} /></>
          : <><p>Your username is <strong>{user.name}</strong>. This browser remembers you. On another device, sign in with your username and secret line.</p>
            <label className="check"><input type="checkbox" checked={!user.hidden} onChange={(e) => { const hidden = !e.target.checked; void attempt(async () => { await api('/api/me', 'PATCH', { hidden }); await refresh(); return hidden ? 'You are hidden now.' : 'Others can see you when you are online.' }) }} /> Show me and my scores to others when I am online</label>
            {renew ? <div className="banner"><p>Your old line stops working, and other browsers are signed out.</p><div className="actions"><button className="btn btn-main" onClick={() => attempt(async () => { const out = await api<{ line: string }>('/api/account/line', 'POST'); setLine(out.line); setRenew(false); return '' })}>Get a new line</button><button className="btn" onClick={() => setRenew(false)}>Keep the old one</button></div></div>
              : <div className="actions"><button className="btn" onClick={() => setRenew(true)}>I lost my secret line</button><button className="btn" onClick={() => attempt(async () => { await api('/api/logout', 'POST'); location.href = '/'; return '' })}>Sign out</button></div>}</>}
      </section>
      <section className="group"><h2>Your data</h2>
        <p>Take your games, reviews, puzzles and ratings with you, or add them to this account from a file.</p>
        <div className="actions"><a className="btn" href="/api/export" download>Download my progress</a><button className="btn" onClick={() => file.current!.click()}>Add from a file</button>
          <input ref={file} type="file" accept="application/json,.json" hidden aria-label="Progress file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f) }} /></div>
        {sure ? <div className="banner"><p>This erases your games, ratings and progress for good.</p><div className="actions"><button className="btn btn-bad" onClick={() => attempt(async () => { await api('/api/me', 'DELETE'); localStorage.clear(); location.href = '/'; return '' })}>Erase everything</button><button className="btn" onClick={() => setSure(false)}>Keep my data</button></div></div>
          : <button className="link" onClick={() => setSure(true)}>Delete my data</button>}
      </section>
      <p><Link href="/about">About this site and credits</Link></p>
    </div>
  )
}

export function About() {
  useTitle('About')
  return (
    <div className="page prose">
      <h1>About Tabiya</h1>
      <p>A tabiya is the familiar position where an opening ends and the real game begins. This site is for people picking chess up again.</p>
      <h2>How ratings work</h2>
      <p>Ratings use Glicko-2, a close relative of the system chess.com uses. FIDE, the international federation, uses the simpler Elo. Everyone starts at 800, and the first games move the number a lot because the system is still unsure about you.</p>
      <p>Computer games, friend games and puzzles each have their own rating. The computer’s levels were placed by letting them play each other, so numbers here are not the same as on other sites or over the board.</p>
      <h2>How styles work</h2>
      <p>When the computer plays “after” a great player, it opens with moves they really chose and then leans toward the kind of moves they liked. It is a tribute at your level, not a simulation of the person.</p>
      <h2>Credits</h2>
      <ul>
        <li>Engine: Stockfish 19, through Stockfish.js. GPL-3.0.</li>
        <li>Rules: chess.js. BSD-2-Clause.</li>
        <li>Puzzles and opening names: the Lichess open database. CC0.</li>
        <li>Master games: collected from PGN Mentor.</li>
        <li>Pieces: Classic by Colin M.L. Burnett (GPL-2.0+), Merida by Armando Hernandez Marroquin (GPL-2.0+), Chessnut by Alexis Luengas (Apache-2.0), Fantasy by Maurizio Monge (MIT), Outline by Maxime Chupin (GPL-3.0+).</li>
        <li>Type: Bricolage Grotesque and Instrument Sans. OFL.</li>
      </ul>
      <p>The code is open source under GPL-3.0: <a href="https://github.com/iradulovic/chess">github.com/iradulovic/chess</a></p>
    </div>
  )
}
