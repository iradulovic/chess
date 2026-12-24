import { createContext, useContext } from 'react'
import type { Me } from '../../shared/types'

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export async function api<T = unknown>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { method, ...(data !== undefined && { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }) })
  } catch { throw new ApiError('You seem to be offline.', 0) }
  const out = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError((out as { error?: string } | null)?.error ?? 'Something went wrong. Try again.', res.status)
  return out as T
}

/** The player's calendar day, so streaks follow local midnight. */
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10) }

export async function loadMe(): Promise<Me> {
  const me = await api<Me>(`/api/me?day=${today()}`)
  if (me.user) return me
  return api<Me>('/api/session', 'POST')
}

const files = new Map<string, Promise<unknown>>()
/** Static data, fetched once per visit. */
export function data<T>(path: string): Promise<T> {
  if (!files.has(path)) {
    files.set(path, fetch(`/data/${path}`).then((r) => { if (!r.ok) throw new Error('Could not load data.'); return r.json() }).catch((e) => { files.delete(path); throw e }))
  }
  return files.get(path) as Promise<T>
}

export const MeContext = createContext<{ me: Me; refresh: () => Promise<void> }>(null!)
export const useMe = () => useContext(MeContext)
