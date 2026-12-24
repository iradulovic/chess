let ctx: AudioContext | null = null
const on = () => localStorage.getItem('sound') !== 'off'

/** A short wooden knock, made on the fly so there is nothing to download. */
function knock(freq: number, gain: number, at = 0, length = 0.09) {
  ctx ??= new AudioContext()
  const t = ctx.currentTime + at
  const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter()
  o.type = 'triangle'
  o.frequency.setValueAtTime(freq * 1.6, t)
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.03)
  f.type = 'lowpass'
  f.frequency.value = freq * 6
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + length)
  o.connect(f).connect(g).connect(ctx.destination)
  o.start(t)
  o.stop(t + length)
}
export type Sound = 'move' | 'capture' | 'check' | 'good' | 'bad' | 'end'
export function play(s: Sound) {
  if (!on()) return
  try {
    if (s === 'move') knock(190, 0.35)
    if (s === 'capture') { knock(150, 0.45); knock(260, 0.25, 0.035) }
    if (s === 'check') { knock(190, 0.35); knock(520, 0.18, 0.05, 0.16) }
    if (s === 'good') { knock(523, 0.16, 0, 0.18); knock(784, 0.16, 0.09, 0.26) }
    if (s === 'bad') knock(110, 0.35, 0, 0.2)
    if (s === 'end') { knock(392, 0.18, 0, 0.3); knock(294, 0.18, 0.14, 0.45) }
  } catch { /* sound is optional */ }
}
export const soundFor = (san: string): Sound => (/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move')
