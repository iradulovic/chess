import { Component, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Route, Switch, useLocation } from 'wouter'
import type { Me } from '../shared/types'
import { Loading, Notice } from './board/parts'
import { loadMe, MeContext } from './lib/api'
import { LobbyProvider } from './lib/lobby'
import { Account } from './pages/Account'
import { Ahead } from './pages/Ahead'
import { BasicLesson, Basics } from './pages/Basics'
import { BotGame } from './pages/BotGame'
import { FriendGame } from './pages/FriendGame'
import { Home } from './pages/Home'
import { Learn, StylePicker } from './pages/Learn'
import { ClassicGame, Library } from './pages/Library'
import { LessonGame, Lessons } from './pages/Lessons'
import { Challenges, Online } from './pages/Online'
import { Opening } from './pages/Opening'
import { Play } from './pages/Play'
import { Progress } from './pages/Progress'
import { Mistakes } from './pages/Mistakes'
import { Puzzles } from './pages/Puzzles'
import { Review } from './pages/Review'
import { About, Settings } from './pages/Settings'
import { StyleMatch } from './pages/Style'

const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
const NAV: [string, string, ReactNode, RegExp][] = [
  ['/', 'Today', <I d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" />, /^\/$/],
  ['/play', 'Play', <I d="M12 3a3 3 0 0 1 2 5.2c.3 3 1.2 5 3 6.8H7c1.8-1.8 2.7-3.8 3-6.8A3 3 0 0 1 12 3zM6 18h12v3H6z" />, /^\/(play|g|review|online)/],
  ['/learn', 'Learn', <I d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z" />, /^\/(learn|basics|lessons|openings)/],
  ['/puzzles', 'Puzzles', <I d="M4 8h4.5a2.2 2.2 0 1 1 4 0H17v4.3a2.2 2.2 0 1 1 0 4V21H4z" />, /^\/puzzles/],
  ['/library', 'Library', <I d="M5 4h3v16H5zM10.5 4h3v16h-3zM16 5l2.9-.8 3.5 15-2.9.8z" />, /^\/library/],
  ['/progress', 'Progress', <I d="M4 19V5M4 19h16M7 15l4-5 3 3 5-7" />, /^\/progress/],
  ['/settings', 'Settings', <I d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />, /^\/(settings|about|account)/],
]

class Safety extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <div className="page"><h1>That did not work</h1><p>Something on this page broke. Your saved games are safe.</p><button className="btn btn-main" onClick={() => location.reload()}>Reload the page</button></div>
  }
}

export function App() {
  const [me, setMe] = useState<Me | null>(null)
  const [error, setError] = useState('')
  const [path] = useLocation()
  const refresh = useCallback(async () => { setMe(await loadMe()) }, [])
  const start = () => { setError(''); refresh().catch((e: Error) => setError(e.message)) }
  useEffect(start, [refresh])
  useEffect(() => { scrollTo(0, 0) }, [path])
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <nav className="rail" aria-label="Main">
        <Link href="/" className="brand" aria-label="Tabiya, home"><img src="/icon.svg" alt="" /><span>Tabiya</span></Link>
        {NAV.map(([href, name, icon, re]) => <Link key={href} href={href} aria-current={re.test(path) ? 'page' : undefined}>{icon}<span>{name}</span></Link>)}
      </nav>
      <main id="main">
        {error ? <div className="page"><Notice retry={start}>{error}</Notice></div> : !me ? <div className="page"><Loading /></div> : (
          <MeContext.Provider value={{ me, refresh }}>
            <LobbyProvider><Safety key={path}><Switch>
              <Route path="/"><Home /></Route>
              <Route path="/play"><Play /></Route>
              <Route path="/play/computer"><BotGame /></Route>
              <Route path="/online"><Online /></Route>
              <Route path="/g/:id">{(p) => <FriendGame key={p.id} id={p.id} />}</Route>
              <Route path="/review/:id">{(p) => <Review key={p.id} id={p.id} />}</Route>
              <Route path="/learn"><Learn /></Route>
              <Route path="/learn/style"><StylePicker /></Route>
              <Route path="/learn/match"><StyleMatch /></Route>
              <Route path="/basics"><Basics /></Route>
              <Route path="/basics/:id">{(p) => <BasicLesson key={p.id} id={p.id} />}</Route>
              <Route path="/lessons"><Lessons /></Route>
              <Route path="/lessons/:id">{(p) => <LessonGame key={p.id} id={p.id} />}</Route>
              <Route path="/openings/:id">{(p) => <Opening key={p.id} id={p.id} />}</Route>
              <Route path="/puzzles"><Puzzles /></Route>
              <Route path="/puzzles/ahead"><Ahead /></Route>
              <Route path="/puzzles/mine"><Mistakes /></Route>
              <Route path="/library"><Library /></Route>
              <Route path="/library/:id">{(p) => <ClassicGame key={p.id} id={p.id} />}</Route>
              <Route path="/progress"><Progress /></Route>
              <Route path="/settings"><Settings /></Route>
              <Route path="/account"><Account /></Route>
              <Route path="/about"><About /></Route>
              <Route><div className="page"><h1>Nothing on this square</h1><p>That page does not exist.</p><Link className="btn btn-main" href="/">Go home</Link></div></Route>
            </Switch></Safety><Challenges /></LobbyProvider>
          </MeContext.Provider>
        )}
      </main>
    </>
  )
}
