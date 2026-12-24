export const SCHEMES = [
  { id: 'harbour', name: 'Harbour', note: 'Slate blue and apricot', bar: '#16212b' },
  { id: 'tournament', name: 'Tournament', note: 'Green vinyl in daylight', bar: '#e9efe6' },
  { id: 'walnut', name: 'Walnut', note: 'Wood by lamplight', bar: '#231913' },
  { id: 'plum', name: 'Plum', note: 'Violet with a pink spark', bar: '#1f1829' },
  { id: 'glacier', name: 'Glacier', note: 'Pale ice and clear blue', bar: '#e8f0f6' },
  { id: 'newsprint', name: 'Newsprint', note: 'A chess column, with red ink', bar: '#f4f4f2' },
] as const
export const PIECES = [
  { id: 'cburnett', name: 'Classic' }, { id: 'merida', name: 'Merida' }, { id: 'chessnut', name: 'Chessnut' },
  { id: 'fantasy', name: 'Fantasy' }, { id: 'mpchess', name: 'Outline' },
] as const
export function applyScheme(id: string) {
  document.documentElement.dataset.scheme = id
  localStorage.setItem('scheme', id)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', SCHEMES.find((s) => s.id === id)?.bar ?? '#16212b')
}
