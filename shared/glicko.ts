/** Glicko-2 (Glickman, 2013), applied after every game. */
export type Rating = { rating: number; rd: number; vol: number }

export const START: Rating = { rating: 800, rd: 350, vol: 0.06 }
const SCALE = 173.7178
const TAU = 0.5
const MAX_RD = 350
const MIN_RD = 45
/** One rating period is about five days, so certainty fades slowly while you are away. */
const PERIOD_MS = 4.665 * 86_400_000

/** Uncertainty grows with time since the last game. */
export function rest(r: Rating, elapsedMs: number): Rating {
  const phi = r.rd / SCALE
  const grown = Math.sqrt(phi * phi + r.vol * r.vol * Math.max(0, elapsedMs / PERIOD_MS)) * SCALE
  return { ...r, rd: Math.min(MAX_RD, grown) }
}

/** @param score 1 win, 0.5 draw, 0 loss */
export function rate(me: Rating, opp: { rating: number; rd: number }, score: number): Rating {
  const mu = (me.rating - 1500) / SCALE
  const phi = me.rd / SCALE
  const muJ = (opp.rating - 1500) / SCALE
  const phiJ = opp.rd / SCALE
  const g = 1 / Math.sqrt(1 + (3 * phiJ * phiJ) / (Math.PI * Math.PI))
  const e = 1 / (1 + Math.exp(-g * (mu - muJ)))
  const v = 1 / (g * g * e * (1 - e))
  const delta = v * g * (score - e)

  const a = Math.log(me.vol * me.vol)
  const f = (x: number) => {
    const ex = Math.exp(x)
    const d = phi * phi + v + ex
    return (ex * (delta * delta - d)) / (2 * d * d) - (x - a) / (TAU * TAU)
  }
  let A = a
  let B: number
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v)
  else {
    let k = 1
    while (f(a - k * TAU) < 0) k++
    B = a - k * TAU
  }
  let fA = f(A)
  let fB = f(B)
  for (let i = 0; Math.abs(B - A) > 1e-6 && i < 100; i++) {
    const C = A + ((A - B) * fA) / (fB - fA)
    const fC = f(C)
    if (fC * fB <= 0) { A = B; fA = fB } else fA /= 2
    B = C
    fB = fC
  }
  const vol = Math.exp(A / 2)
  const phiStar = Math.sqrt(phi * phi + vol * vol)
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v)
  const muNew = mu + phiNew * phiNew * g * (score - e)
  return {
    rating: Math.max(100, Math.min(3200, muNew * SCALE + 1500)),
    rd: Math.max(MIN_RD, Math.min(MAX_RD, phiNew * SCALE)),
    vol,
  }
}
