import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { Loading, Notice } from '../board/parts'
import { api, useMe } from '../lib/api'
import { useAsync, useTitle } from '../lib/hooks'
import { surname } from '../lib/library'
import { mentorById } from '../lib/mentors'
import { HABITS, myStyle } from '../lib/style'

export const useStyle = () => {
  const { me } = useMe()
  return useAsync(() => myStyle(me.user!.id, me.ratings.bot?.rating ?? 800), [me.user!.id])
}
const left = (n: number) => `${n} more ${n === 1 ? 'game' : 'games'}`

/** A short invitation, or the current answer, for other pages. */
export function StyleTeaser() {
  const { me } = useMe()
  const s = useStyle()
  if (!s.value) return null
  const top = s.value.matches?.[0]
  if (top && me.user!.mentor === top.id) return null
  return (
    <div className="group">
      <h2>Whose chess is yours like?</h2>
      <p>{top ? `Right now you play most like ${mentorById(top.id)!.name}.` : `Play ${left(s.value.needed - s.value.games)} and find out which great player you resemble.`}</p>
      <Link href="/learn/match">{top ? 'See why' : 'How it works'}</Link>
    </div>
  )
}

export function StyleMatch() {
  useTitle('Your style')
  const { me, refresh } = useMe()
  const [, nav] = useLocation()
  const s = useStyle()
  const [error, setError] = useState('')
  const choose = async (id: string) => {
    try { await api('/api/me', 'PATCH', { mentor: id }); await refresh(); nav('/learn') } catch (e) { setError((e as Error).message) }
  }
  if (s.error) return <div className="page"><h1>Whose chess is yours like?</h1><Notice retry={s.reload}>{s.error}</Notice></div>
  if (!s.value) return <div className="page"><h1>Whose chess is yours like?</h1><Loading /></div>
  const { games, needed, matches } = s.value
  if (!matches) return (
    <div className="page">
      <h1>Whose chess is yours like?</h1>
      <p className="lede">Play a few games the way you like to play. We compare your habits with ten great players and suggest one to learn from.</p>
      <ol className="pips" aria-label={`${games} of ${needed} games played`}>{Array.from({ length: needed }, (_, i) => <li key={i} className={i < games ? 'on' : ''}>{i + 1}</li>)}</ol>
      <p>{games ? `${left(needed - games)} to go.` : `It takes ${needed} games.`} Any level and any result counts, as long as the game lasts at least ten moves.</p>
      <div className="actions"><Link className="btn btn-main" href="/play">Play a game</Link><Link className="btn" href="/learn/style">Choose a player myself</Link></div>
    </div>
  )
  const [top, ...others] = matches
  const m = mentorById(top!.id)!
  return (
    <div className="page">
      <p className="muted">From your last {games} games, you play most like</p>
      <h1>{m.name}</h1>
      <p className="lede">{m.style}. {m.intro}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {top!.shared.length > 0 && <section className="group"><h2>What you have in common</h2><p className="muted">Compared with other players around your level.</p><ul className="habits">{top!.shared.map((x) => <li key={x.trait}>{HABITS[x.trait][x.more ? 0 : 1]}</li>)}</ul></section>}
      <div className="actions">
        {me.user!.mentor === m.id ? <Link className="btn btn-main" href="/learn">Continue learning from {surname(m.name)}</Link> : <button className="btn btn-main" onClick={() => choose(m.id)}>Learn from {surname(m.name)}</button>}
        <Link className="btn" href="/play">Play another game</Link>
      </div>
      <section className="group"><h2>Also close</h2>
        <ul className="rows">{others.slice(0, 2).map((o) => { const x = mentorById(o.id)!; return <li key={o.id} className="also"><span><strong>{x.name}</strong><span className="muted sub">{x.style}{o.shared[0] && `. ${HABITS[o.shared[0].trait][o.shared[0].more ? 0 : 1]}`}</span></span><button className="btn" onClick={() => choose(o.id)}>Learn from {surname(x.name)}</button></li> })}</ul>
      </section>
      <p className="muted">{games < 10 ? 'This is a first impression and may change. It gets surer with every game you play.' : 'It follows your latest 40 games, so it changes as you do.'} It compares habits, not strength. <Link href="/learn/style">See all ten players</Link></p>
    </div>
  )
}
