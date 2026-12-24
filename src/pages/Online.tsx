import { useState } from 'react'
import { Link } from 'wouter'
import { Loading } from '../board/parts'
import { useMe } from '../lib/api'
import { useTitle } from '../lib/hooks'
import { useLobby } from '../lib/lobby'
import { Choice, clockLabel, CLOCKS } from './Play'

/** Everyone else who is here. */
export function useOthers() {
  const { me } = useMe()
  return useLobby().players?.filter((p) => p.id !== me.user!.id) ?? null
}

export function OnlineLink() {
  const n = useOthers()?.filter((p) => !p.busy).length ?? 0
  return <p><span className={n ? 'dot dot-on dot-text' : 'dot dot-text'} aria-hidden="true" /> <Link href="/online">{n === 0 ? 'See who is online' : `${n} ${n === 1 ? 'player' : 'players'} online and free to play`}</Link></p>
}

const score = (r: number | null) => (r === null ? '—' : Math.round(r))

export function Online() {
  useTitle('Who is online')
  const { me } = useMe()
  const user = me.user!
  const { mine, send } = useLobby()
  const others = useOthers()
  const [clock, setClock] = useState('2')
  const [rated, setRated] = useState<'yes' | 'no'>('yes')
  const list = others?.slice().sort((a, b) => Number(a.busy) - Number(b.busy) || a.name.localeCompare(b.name))
  return (
    <div className="page">
      <h1>Who is online</h1>
      <p className="lede">Everyone with a username who is on the site right now. Challenge someone and the game starts as soon as they accept.</p>
      {user.guest && <div className="banner"><p>Pick a username to appear here and to challenge others.</p><div className="actions"><Link className="btn btn-main" href="/account?back=/online">Pick a username</Link></div></div>}
      {!user.guest && user.hidden && <p className="banner">You are hidden, so others cannot see or challenge you. You can still challenge them. <Link href="/settings">Change this in Settings</Link></p>}
      {!user.guest && <>
        <Choice legend="Clock" options={CLOCKS.map((c, i) => [String(i), c.label])} value={clock} set={setClock} />
        <Choice legend="Rating" options={[['yes', 'Rated'], ['no', 'Just for fun']]} value={rated} set={setRated} />
      </>}
      {!list ? <Loading what="Looking around" /> : list.length === 0
        ? <div className="group"><h2>Nobody else is here right now</h2><p>Send a friend a link instead, or play the computer. You will get a challenge on any page while you are on the site.</p><Link className="btn" href="/play">Go to Play</Link></div>
        : <div className="scroll people-wrap"><table className="people">
          <thead><tr><th scope="col">Player</th><th scope="col">Friends</th><th scope="col">Computer</th><th scope="col"><span className="hush">Challenge</span></th></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.id}>
              <th scope="row"><span className={p.busy ? 'dot dot-text' : 'dot dot-on dot-text'} aria-hidden="true" /> {p.name}</th>
              <td>{score(p.friend)}</td><td>{score(p.bot)}</td>
              <td>{p.busy ? <span className="muted">In a game</span>
                : mine?.to === p.id ? <button className="btn" onClick={() => send({ t: 'cancel' })}>Cancel<span className="hush"> challenge to {p.name}</span></button>
                : !user.guest && <button className="btn btn-main" disabled={mine !== null} onClick={() => send({ t: 'challenge', to: p.id, clock: CLOCKS[+clock]!.clock, rated: rated === 'yes' })}>Challenge<span className="hush"> {p.name}</span></button>}</td>
            </tr>
          ))}</tbody>
        </table></div>}
      <p className="muted">Scores are ratings from games with friends and against the computer. People drop off this list when they close the site, leave it in the background for two minutes, or do nothing for ten.</p>
    </div>
  )
}

/** Shown on every page, so a challenge finds you wherever you are. */
export function Challenges() {
  const { asks, mine, note, send, players } = useLobby()
  const to = mine && players?.find((p) => p.id === mine.to)
  return (
    <div className="calls" role="region" aria-label="Challenges" aria-live="polite">
      {asks.map((a) => (
        <div className="call" key={a.from}>
          <p><strong>{a.name}</strong>{a.friend !== null && <span className="muted"> {Math.round(a.friend)}</span>} wants to play<br /><span className="muted">{clockLabel(a.clock)}, {a.rated ? 'rated' : 'just for fun'}</span></p>
          <div className="actions"><button className="btn btn-main" onClick={() => send({ t: 'accept', from: a.from })}>Accept</button><button className="btn" onClick={() => send({ t: 'decline', from: a.from })}>Not now</button></div>
        </div>
      ))}
      {to && <div className="call"><p>Waiting for <strong>{to.name}</strong> to answer</p><div className="actions"><button className="btn" onClick={() => send({ t: 'cancel' })}>Take it back</button></div></div>}
      {note && <div className="call"><p>{note}</p></div>}
    </div>
  )
}
