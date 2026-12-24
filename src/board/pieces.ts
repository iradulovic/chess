import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
const read = () => localStorage.getItem('pieces') ?? 'cburnett'
export function setPieces(id: string) {
  localStorage.setItem('pieces', id)
  listeners.forEach((f) => f())
}
export const usePieces = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, read)
