import { useCallback, useEffect, useState } from 'react'

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): { value: T | null; error: string | null; reload: () => void } {
  const [state, set] = useState<{ value: T | null; error: string | null }>({ value: null, error: null })
  const [n, bump] = useState(0)
  useEffect(() => {
    let live = true
    load().then((value) => live && set({ value, error: null }), (e: Error) => live && set({ value: null, error: e.message }))
    return () => { live = false }
  }, [...deps, n])
  return { ...state, reload: useCallback(() => bump((x) => x + 1), []) }
}

export function useStored<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(() => (localStorage.getItem(key) as T | null) ?? initial)
  return [v, (next) => { localStorage.setItem(key, next); set(next) }]
}

export function useTitle(title: string) {
  useEffect(() => { document.title = title ? `${title} · Tabiya` : 'Tabiya' }, [title])
}

/** Ticks while `on`, for clocks. */
export function useNow(on: boolean, every = 200): number {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    if (!on) return
    set(Date.now())
    const t = setInterval(() => set(Date.now()), every)
    return () => clearInterval(t)
  }, [on, every])
  return now
}
