import * as THREE from 'three'

/** How a kind of cloth hangs: heavy cloth has fewer, broader folds; soft cloth has more. */
export type Hang = 'print' | 'lace' | 'satin' | 'suiting'

const NU = 240, FRONT = 72, OVER = 10, BACK = 16
/** Metres: cloth width, front length, back length */
const W = 0.76, L = 0.795, LB = 0.62
const TOP = 0.44 // how wide the cloth is at the bar, after pleating

interface Style { pleats: [at: number, size: number, side: 1 | -1][]; hem: number; soft: number; waves: number; ripple: number }
const STYLES: Record<Hang, Style> = {
  print: { pleats: [[0.2, 1, -1], [0.36, 1.15, 1], [0.7, 1, -1]], hem: 0.67, soft: 0.016, waves: 3, ripple: 0.3 },
  lace: { pleats: [[0.17, 0.9, -1], [0.37, 1.1, 1], [0.6, 0.9, -1], [0.81, 0.9, 1]], hem: 0.68, soft: 0.017, waves: 4, ripple: 0.34 },
  satin: { pleats: [[0.16, 0.8, -1], [0.33, 1.2, 1], [0.58, 0.9, -1], [0.79, 1.1, 1]], hem: 0.63, soft: 0.03, waves: 4.4, ripple: 0.62 },
  suiting: { pleats: [[0.27, 1, -1], [0.71, 1, 1]], hem: 0.66, soft: 0.024, waves: 2, ripple: 0.17 },
}
const step = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }

/**
 * One length of cloth folded over a round bar. Every row keeps its true width: pleats are pressed flat at the bar
 * and open towards the hem, so the pattern is never stretched.
 */
export function hungCloth(hang: Hang, barY: number, barR: number) {
  const s = STYLES[hang], rows = FRONT + OVER + BACK, sum = s.pleats.reduce((n, p) => n + p[1], 0)
  const pos = new Float32Array((rows + 1) * (NU + 1) * 3), uv = new Float32Array((rows + 1) * (NU + 1) * 2), idx: number[] = []
  const xs = new Float32Array(NU + 1), zs = new Float32Array(NU + 1), over = Math.PI * barR
  const size = (W - TOP) / 2 / sum // pleat depth that brings the full width down to TOP
  const pleat = Float32Array.from({ length: NU + 1 }, (_, i) => s.pleats.reduce((turn, [c, k, side]) => {
    const half = (size * k) / 2 + s.soft / 2, d = Math.abs((i / NU - c) * W)
    return turn + side * (1 - step(half - s.soft / 2, half + s.soft / 2, d))
  }, 0) * Math.PI)
  /** The path of one row across the cloth, seen from above */
  const row = (open: number, wave: number, down: number) => {
    let x = 0, z = 0
    for (let i = 0; i <= NU; i++) {
      const at = i / NU, a = pleat[i] * open + wave * (Math.sin(at * s.waves * 6.283 + 0.7 + down * 0.5) + 0.45 * Math.sin(at * s.waves * 10.4 + 2.1 - down * 0.7))
      if (i) { x += (Math.cos(a) * W) / NU; z += (Math.sin(a) * W) / NU }
      xs[i] = x; zs[i] = z
    }
    return x
  }
  for (let j = 0; j <= rows; j++) {
    // How far along the cloth this row is: positive down the front, negative down the back
    const run = j <= FRONT ? L * (1 - j / FRONT) : j <= FRONT + OVER ? (-over * (j - FRONT)) / OVER : -over - (LB * (j - FRONT - OVER)) / BACK
    const back = run < -over, d = run > 0 ? run : back ? -over - run : 0, k = d / L
    const want = TOP + ((back ? s.hem - 0.05 : s.hem) - TOP) * Math.pow(k, 0.9), wave = s.ripple * (hang === 'satin' ? 0.4 + 0.6 * step(0, 0.8, k) : step(0.02, 0.9, k))
    let lo = 0.02, hi = 0.95
    for (let n = 0; n < 10; n++) { const mid = (lo + hi) / 2; if (row(mid, wave, k) > want) lo = mid; else hi = mid }
    row(hi, wave, k)
    // Level out any drift from side to side, then rest the lowest fold on the wood.
    const drift = zs[NU], mid = (Math.min(...xs) + Math.max(...xs)) / 2
    let near = Infinity
    for (let i = 0; i <= NU; i++) { zs[i] -= (drift * i) / NU; near = Math.min(near, zs[i]) }
    // Pleats are pressed flat where they cross the bar.
    const press = 0.2 + 0.8 * step(0, 0.4, k)
    const round = run > 0 ? 0 : back ? Math.PI : (-run / over) * Math.PI
    for (let i = 0; i <= NU; i++) {
      const at = i / NU, n = j * (NU + 1) + i, out = barR + 0.0015 + (zs[i] - near) * press
      const low = Math.pow(k, 4)
      let y = barY - d + Math.sin(round) * out + low * (0.007 * Math.sin(at * 7 + 1) + 0.004 * Math.sin(at * 17))
      if (hang === 'lace' && !back) y += step(0.93, 1, k) * 0.013 * (1 - Math.abs(Math.sin(at * Math.PI * 15)))
      pos[n * 3] = xs[i] - mid; pos[n * 3 + 1] = y; pos[n * 3 + 2] = Math.cos(round) * out
      uv[n * 2] = at * W; uv[n * 2 + 1] = -run
      if (j < rows && i < NU) { const r = n + NU + 1; idx.push(n, n + 1, r, n + 1, r + 1, r) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}

/** The wooden part of the hanger: one smooth bent piece with sloping shoulders and rounded ends. */
export function hangerWood(half: number, rise: number) {
  const N = 150, M = 28, pos: number[] = [], uv: number[] = [], idx: number[] = []
  const bend = (t: number) => { const c = Math.sqrt(0.028), e = Math.sqrt(1.028); return rise * Math.pow((e - Math.sqrt(t * t + 0.028)) / (e - c), 1.12) }
  for (let i = 0; i <= N; i++) {
    const t = -Math.cos((i / N) * Math.PI), x = t * half, e = 0.001
    const slope = (bend(Math.min(1, t + e)) - bend(Math.max(-1, t - e))) / ((Math.min(1, t + e) - Math.max(-1, t - e)) * half), len = Math.hypot(1, slope)
    const nx = -slope / len, ny = 1 / len, cap = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (Math.abs(t) - 0.945) / 0.055), 2)))
    const h = (0.0165 + 0.0135 * Math.exp(-t * t * 9)) * cap, d = 0.0125 * cap
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
      const v = Math.sign(c) * Math.pow(Math.abs(c), 0.78) * h, w = Math.sign(s) * Math.pow(Math.abs(s), 0.62) * d
      pos.push(x + nx * v, bend(t) + ny * v, w); uv.push(t * 1.6, v * 9 + (s < 0 ? 0.5 : 0))
      if (i < N && j < M) { const q = i * (M + 1) + j, r = q + M + 1; idx.push(q, q + 1, r, q + 1, r + 1, r) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}

/** The metal hook: a short stem, then an open loop over the rail */
export function hangerHook() {
  const p: THREE.Vector3[] = [new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, 0.016, 0), new THREE.Vector3(0.002, 0.034, 0)], r = 0.027
  for (let i = 0; i <= 14; i++) { const a = -1.05 + (i / 14) * 3.95; p.push(new THREE.Vector3(Math.cos(a) * r, 0.068 + Math.sin(a) * r, 0)) }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 90, 0.0032, 12)
}
