import { useEffect, useState } from 'react'
import { useStored } from './hooks'

const PIECE: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' }
/** Chess notation as a person would say it. */
export function spoken(text: string): string {
  return text
    .replace(/O-O-O/g, 'castles long').replace(/O-O/g, 'castles')
    .replace(/\b([KQRBN])([a-h]?[1-8]?)(x?)([a-h][1-8])\b/g, (_, p: string, from: string, x: string, to: string) => `${PIECE[p]}${from && ` ${from}`}${x ? ' takes' : ''} ${to}`)
    .replace(/\b([a-h])x([a-h][1-8])\b/g, '$1 takes $2')
    .replace(/([a-h][1-8])\+/g, '$1 check').replace(/([a-h][1-8])#/g, '$1 mate')
    .replace(/(?:\b\d+)?(?:\.\.\.|…)(?=[a-hKQRBN]|castles|king|queen|rook|bishop|knight)/g, '')
    .replace(/\b\d+\.(?=[a-hKQRBN]|king|queen|rook|bishop|knight)/g, '')
}

const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
const english = () => synth?.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en')) ?? []
/** The most natural English voice this browser has. */
const best = () => english().sort((a, b) => score(b) - score(a))[0]
const score = (v: SpeechSynthesisVoice) => (/natural|neural|premium|enhanced/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (v.lang === 'en-GB' ? 1 : 0)

export const hush = () => synth?.cancel()
export function speak(text: string) {
  if (!synth) return
  synth.cancel()
  const voice = best()
  // One sentence at a time: some browsers go silent in the middle of a long text.
  for (const part of spoken(text).match(/[^.!?]+[.!?]*/g) ?? []) {
    const u = new SpeechSynthesisUtterance(part.trim())
    u.lang = voice?.lang ?? 'en-GB'
    if (voice) u.voice = voice
    u.rate = 0.98
    synth.speak(u)
  }
}

/** Reads `text` whenever it changes, if the player switched the voice on. */
export function useVoice(text: string) {
  const [wish, setWish] = useStored<'on' | 'off'>('read-aloud', 'off')
  const [can, setCan] = useState(() => english().length > 0)
  useEffect(() => {
    if (!synth) return
    const check = () => setCan(english().length > 0)
    check()
    synth.addEventListener('voiceschanged', check)
    return () => synth.removeEventListener('voiceschanged', check)
  }, [])
  const on = wish === 'on' && can
  useEffect(() => { if (on && text) speak(text); else hush() }, [on, text])
  useEffect(() => hush, [])
  return { can, on, toggle: () => setWish(on ? 'off' : 'on') }
}
