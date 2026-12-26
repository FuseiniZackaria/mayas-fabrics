import * as THREE from 'three'
import type { Fabric } from '../lib/fabrics'
import { createStage } from './stage'
import { studioLight } from './studio'

/** One horizontal slice of the dress form: height, half-width, half-depth, forward shift */
type Slice = [y: number, rx: number, rz: number, z: number]

const RELIEF = 1.4 // how far threads, beads and cords stand up from the cloth
const TILE = 0.52 // metres of cloth that one photo covers
const NU = 84, NV = 176, CLOTH_W = 0.92, CLOTH_L = 1.74 // must match the simulated drape files

// The same shapes the cloth was draped over, so the fabric sits exactly on the form.
const FORM: Record<'women' | 'men', Slice[]> = {
  women: [[0.13, 0.15, 0.112, 0], [0.17, 0.166, 0.122, 0], [0.24, 0.17, 0.124, 0], [0.33, 0.146, 0.106, 0], [0.41, 0.116, 0.088, 0], [0.49, 0.13, 0.1, 0.004], [0.56, 0.148, 0.12, 0.016], [0.61, 0.154, 0.112, 0.012], [0.665, 0.164, 0.09, 0.002], [0.7, 0.16, 0.072, -0.004], [0.722, 0.128, 0.062, -0.006], [0.742, 0.085, 0.056, -0.004], [0.765, 0.058, 0.052, 0], [0.81, 0.05, 0.05, 0.004], [0.84, 0.05, 0.05, 0.006]],
  men: [[0.11, 0.15, 0.112, 0], [0.16, 0.164, 0.12, 0], [0.26, 0.16, 0.114, 0], [0.36, 0.158, 0.11, 0.002], [0.46, 0.176, 0.12, 0.006], [0.56, 0.194, 0.13, 0.01], [0.64, 0.204, 0.122, 0.006], [0.7, 0.206, 0.1, 0], [0.738, 0.188, 0.082, -0.004], [0.762, 0.142, 0.072, -0.006], [0.785, 0.094, 0.066, -0.004], [0.81, 0.069, 0.063, 0], [0.85, 0.062, 0.061, 0.004], [0.88, 0.062, 0.061, 0.006]],
}

function formGeometry(s: Slice[]) {
  const seg = 96, rings = 150, pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (let i = 0; i <= rings; i++) {
    const p = (i / rings) * (s.length - 1), n = Math.min(s.length - 2, Math.floor(p)), k = p - n
    const a = s[Math.max(0, n - 1)], b = s[n], c = s[n + 1], d = s[Math.min(s.length - 1, n + 2)]
    const [y, rx, rz, z] = b.map((_, m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * k + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * k * k + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * k * k * k))
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2
      pos.push(Math.sin(t) * (rx - 0.002), y, Math.cos(t) * (rz - 0.002) + z); uv.push((j / seg) * 9, y * 10)
      if (i < rings && j < seg) { const q = i * (seg + 1) + j, r = q + seg + 1; idx.push(q, q + 1, r, q + 1, r + 1, r) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}

/** The draped cloth: a real cloth simulation, saved as points. */
async function drapeGeometry(url: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error('drape')
  const bytes = Uint8Array.from(atob((await r.json()).points), (c) => c.charCodeAt(0))
  const raw = new DataView(bytes.buffer), pos = new Float32Array(NU * NV * 3), uv = new Float32Array(NU * NV * 2), idx: number[] = []
  for (let i = 0; i < pos.length; i++) pos[i] = raw.getInt16(i * 2, true) / 16000
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const n = j * NU + i
    uv[n * 2] = ((i / (NU - 1)) * CLOTH_W) / TILE; uv[n * 2 + 1] = -((j / (NV - 1)) * CLOTH_L) / TILE
    if (i < NU - 1 && j < NV - 1) idx.push(n, n + NU, n + 1, n + 1, n + NU, n + NU + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx); g.computeVertexNormals()
  return g
}

/** One length of cloth folded neatly, with the soft round fold facing the shopper. */
function foldedCloth(w: number, d: number, thick: number, seed: number) {
  const out: THREE.BufferGeometry[] = [], n = 3, h = thick / n
  for (let i = 0; i < n; i++) {
    const r = h * 0.49, s = new THREE.Shape(), steps = 14
    s.moveTo(-d / 2, -r)
    for (let k = 0; k <= steps; k++) s.lineTo(-d / 2 + ((d - r) * k) / steps, -r)
    s.absarc(d / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
    for (let k = steps; k >= 0; k--) s.lineTo(-d / 2 + ((d - r) * k) / steps, r)
    s.closePath()
    const g = new THREE.ExtrudeGeometry(s, { depth: w, steps: 26, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 10 })
    g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2)
    const p = g.attributes.position, u = g.attributes.uv
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v)
      u.setXY(v, x / TILE + 0.5 + seed * 0.13, (y - z) / TILE + 0.5)
      // Hands fold cloth, not machines: let the edges sag and wander a little.
      const sag = -0.006 * Math.pow(Math.abs(x) / (w / 2), 3) + 0.0022 * Math.sin(x * 17 + seed * 2.1 + i) * Math.max(0, z / d + 0.5)
      p.setXYZ(v, x + 0.003 * Math.sin(z * 23 + seed + i * 2), y + i * h + h / 2 + sag, z + 0.0045 * Math.sin(x * 11 + seed * 1.7 + i * 1.9))
    }
    g.computeVertexNormals(); out.push(g)
  }
  return out
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A sunlit fitting-room wall */
const wallTexture = () => canvas(512, 512, (g) => {
  const a = g.createLinearGradient(0, 0, 512, 380)
  a.addColorStop(0, '#fbeedd'); a.addColorStop(0.55, '#efd6b9'); a.addColorStop(1, '#d9b48f')
  g.fillStyle = a; g.fillRect(0, 0, 512, 512)
  g.filter = 'blur(9px)'; g.fillStyle = 'rgba(255,250,238,.62)'
  for (const [x, y] of [[70, 60], [158, 82], [70, 172], [158, 194]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 74, y + 18); g.lineTo(x + 74, y + 112); g.lineTo(x, y + 94); g.fill() }
})
const linenTexture = () => canvas(256, 256, (g) => {
  g.fillStyle = '#efe5d3'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 256; i += 2) {
    g.fillStyle = `rgba(120,92,60,${0.05 + ((i * 7) % 11) / 130})`; g.fillRect(i, 0, 1, 256)
    g.fillStyle = `rgba(255,255,255,${0.08 + ((i * 5) % 13) / 100})`; g.fillRect(0, i, 256, 1)
  }
})
const woodTexture = () => canvas(256, 256, (g) => {
  g.fillStyle = '#8a5530'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${i % 2 ? '60,30,12' : '196,136,84'},${0.1 + (i % 5) / 28})`; g.beginPath(); const y = i * 2.9; g.moveTo(0, y); g.bezierCurveTo(80, y + Math.sin(i) * 7, 170, y - Math.cos(i) * 7, 256, y); g.stroke() }
})

/** Re-colours a photo of cloth, so one photo of the weave can show every shade. */
function tinted(src: string, hex: string, done: () => void) {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping
  const im = new Image(); im.crossOrigin = 'anonymous'
  im.onerror = done
  im.onload = () => {
    const g = c.getContext('2d', { willReadFrequently: true })!, k = Math.min(im.width, im.height)
    g.drawImage(im, (im.width - k) / 2, (im.height - k) / 2, k, k, 0, 0, 512, 512)
    const d = g.getImageData(0, 0, 512, 512), a = d.data, n = parseInt(hex.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255]
    let sum = 0
    for (let i = 0; i < a.length; i += 4) sum += a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11
    const mean = sum / (a.length / 4)
    for (let i = 0; i < a.length; i += 4) {
      const l = Math.min(1.7, Math.max(0.45, (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / mean))
      for (let j = 0; j < 3; j++) a[i + j] = Math.min(255, rgb[j] * l + (l > 1 ? (l - 1) * 26 : 0))
    }
    g.putImageData(d, 0, 0); t.needsUpdate = true; done()
  }
  im.src = src
  return t
}
/** A photo of cloth with its outer edge trimmed off, so table edges and neighbouring rolls do not show on the drape. */
function trimmed(src: string, done: () => void) {
  const c = document.createElement('canvas'); c.width = c.height = 1024
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8
  const im = new Image(); im.crossOrigin = 'anonymous'
  im.onerror = done
  im.onload = () => {
    const w = im.width * 0.76, h = im.height * 0.76
    c.getContext('2d')!.drawImage(im, im.width * 0.12, im.height * 0.12, w, h, 0, 0, 1024, 1024)
    t.needsUpdate = true; done()
  }
  im.src = src
  return t
}
function plainCloth(hex: string) {
  const t = canvas(64, 64, (g) => {
    g.fillStyle = hex; g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 64; i += 2) { g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(i, 0, 1, 64); g.fillStyle = 'rgba(0,0,0,.035)'; g.fillRect(0, i, 64, 1) }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9)
  return t
}

interface Options {
  still?: boolean
  onWear?: (i: number) => void
  onPick?: (i: number) => void
  cancelled?: () => boolean
}
export interface MannequinView {
  dispose: () => void
  /** Settles once every fabric photo has loaded */
  ready: Promise<void>
  snapshot: () => Promise<Blob>
  wear: (i: number) => void
}

/** A dress form draped with fabric, beside a pile of folded fabrics. Pointing at a folded fabric drapes it on the form. */
export async function mountMannequin(host: HTMLElement, who: 'women' | 'men', fabrics: Fabric[], { still = false, onWear = () => {}, onPick = () => {}, cancelled = () => false }: Options = {}): Promise<MannequinView> {
  const cloth = await drapeGeometry(`/models/drape-${who}.json`)
  if (cancelled()) { cloth.dispose(); return { dispose() {}, ready: Promise.resolve(), snapshot: () => Promise.reject(new Error('closed')), wear() {} } }
  const dir = who === 'women' ? 1 : -1
  let held = false, wearing = 0, hover = -1, wait = 0, yaw = 0, spin = 0, drag = false, moved = 0, lastX = 0, startY = 0
  const wipe = { uNext: { value: null as THREE.Texture | null }, uWipe: { value: 0 }, uTimes: { value: 1 } }
  const air = { uTime: { value: 0 }, uLag: { value: 0 }, uAir: { value: still ? 0 : 1 } }
  let lag = 0, lagV = 0, lastYaw = 0
  const stage = createStage(host, 27, (t, dt) => {
    wait += dt
    if (!still && !held && fabrics.length > 1 && hover < 0 && !drag && wait > 5) wear((wearing + 1) % fabrics.length)
    if (wipe.uNext.value) {
      wipe.uWipe.value += still ? 1 : dt / 1.1
      if (wipe.uWipe.value >= 1) { outfit.map = outfit.bumpMap = wipe.uNext.value; wipe.uNext.value = null; wipe.uWipe.value = 0 }
    }
    if (!drag) {
      spin *= Math.exp(-dt * 2.4); yaw += spin * dt
      if (Math.abs(spin) < 0.05) yaw += ((still ? 0 : Math.sin(t * 0.42) * 0.09) - yaw) * dt * 1.1
    }
    yaw = Math.max(-0.55, Math.min(0.55, yaw))
    turn.rotation.y = yaw
    // Hanging cloth trails behind when the form is turned, then swings back.
    const rate = (yaw - lastYaw) / Math.max(dt, 0.008); lastYaw = yaw
    for (let i = 0; i < 3; i++) { lagV += ((-rate - lag) * 42 - lagV * 5) * (dt / 3); lag += lagV * (dt / 3) }
    air.uTime.value = t; air.uLag.value = still ? 0 : Math.max(-1.4, Math.min(1.4, lag))
    folds.forEach((g, i) => { const z = i === hover ? 0.05 : fabrics.length > 1 && i === wearing ? 0.018 : 0; g.position.z += (z - g.position.z) * Math.min(1, dt * 9) })
  }, (w, h) => {
    const need = Math.max(1.16, 1.16 / (w / h)), dist = need / 2 / Math.tan((27 * Math.PI) / 360)
    stage.camera.position.set(0, 0.4 + dist * 0.17, dist); stage.camera.lookAt(0, 0.4, 0)
  })
  const { scene, renderer } = stage
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  const unlit = studioLight(renderer, scene, 0.5)
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0xb9a596, 0.75))
  const sun = new THREE.DirectionalLight(0xfff4e6, 3.5)
  sun.position.set(-1.7, 1.9, 1.7); sun.target.position.set(0, 0.3, 0); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.006
  Object.assign(sun.shadow.camera, { left: -1.1, right: 1.1, top: 1, bottom: -0.9, near: 0.4, far: 6 })
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7); fill.position.set(2.2, 1, 1.6)
  scene.add(sun, sun.target, fill)

  let left = fabrics.filter((f) => f.src).length, loaded = () => {}
  const ready = new Promise<void>((ok) => { loaded = ok })
  if (!left) loaded()
  const one = () => { if (--left === 0) loaded() }
  const maps = fabrics.map((f) => (f.src ? (f.hex ? tinted(f.src, f.hex, one) : trimmed(f.src, one)) : plainCloth(f.hex ?? '#cccccc')))
  const shine = fabrics.some((f) => f.gloss)
  const outfit = new THREE.MeshPhysicalMaterial({ map: maps[0], bumpMap: maps[0], bumpScale: RELIEF, side: THREE.DoubleSide, roughness: shine ? 0.42 : 0.62, sheen: 0.4, sheenRoughness: 0.5 })
  // A new fabric rolls down over the old one instead of popping in.
  outfit.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wipe, air)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying float vHigh; varying vec2 vRaw; uniform float uTime, uLag, uAir;
float loose(float y) { float k = clamp((0.62 - y) / 0.6, 0., 1.); return k * k; }`)
      // A slow draught through the lower folds
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float lo = loose(position.y) * uAir; float ph = uTime * 1.15 - position.y * 7. + position.x * 9.;
objectNormal = normalize(objectNormal + vec3(cos(ph) * .13, 0., sin(ph * .8) * .07) * lo);`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = position.y - position.z * .35; vRaw = uv;\ntransformed.x += lo * (sin(ph) * .0045 + uLag * .05); transformed.z += lo * (.5 + .5 * sin(ph * .8 + 1.)) * .007;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNext; uniform float uWipe, uTimes; varying float vHigh; varying vec2 vRaw;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (uWipe > 0.0) { vec3 nx = texture2D(uNext, vRaw * uTimes).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, nx, smoothstep(-.03, .03, vHigh - mix(.95, -.4, uWipe))); }')
  }
  const linen = linenTexture(); linen.wrapS = linen.wrapT = THREE.RepeatWrapping
  const body = new THREE.MeshStandardMaterial({ map: linen, roughness: 0.9 })
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.45 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xb9893d, roughness: 0.35, metalness: 0.7 })

  const turn = new THREE.Group(); scene.add(turn)
  const figure = new THREE.Group(); turn.add(figure)
  figure.position.set(-dir * 0.2, 0, -0.1); figure.rotation.y = -dir * 0.06
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, into: THREE.Object3D = figure) => {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; into.add(mesh); return mesh
  }
  const S = FORM[who], top = S[S.length - 1], low = S[0]
  put(formGeometry(S), body)
  put(cloth, outfit)
  // Turned wooden neck cap, like a tailor's stand
  const k = top[1]
  const cap = [[0, -0.004], [k + 0.004, -0.004], [k + 0.007, 0.006], [k + 0.002, 0.016], [0.022, 0.024], [0.013, 0.034], [0.014, 0.042], [0.024, 0.052], [0.028, 0.066], [0.023, 0.08], [0.011, 0.089], [0, 0.091]].map(([x, y]) => new THREE.Vector2(x, y))
  put(new THREE.LatheGeometry(cap, 56), wood, 0, top[0], top[3])
  // Arm plates
  for (const s of [-1, 1]) {
    const y = who === 'women' ? 0.655 : 0.688, x = who === 'women' ? 0.149 : 0.189
    const disc = put(new THREE.CylinderGeometry(0.046, 0.05, 0.014, 40), wood, s * x, y, -0.002); disc.rotation.z = -s * (Math.PI / 2 - 0.16); disc.scale.z = 0.92; disc.scale.x = 1.25
    const pin = put(new THREE.SphereGeometry(0.009, 16, 12), brass, s * (x + 0.009), y, -0.002); pin.scale.x = 0.6
  }
  put(new THREE.CylinderGeometry(low[1] - 0.004, low[1] - 0.004, 0.004, 64).scale(1, 1, low[2] / low[1]), wood, 0, low[0], 0)
  put(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 24), wood, 0, 0.07, 0)
  put(new THREE.CylinderGeometry(0.105, 0.115, 0.014, 48), wood, 0, 0.007, 0)

  // Table, wall and the sewing things on it
  const table = put(new THREE.PlaneGeometry(9, 5), new THREE.MeshStandardMaterial({ color: 0x101c3f, roughness: 0.95 }), 0, 0, 1.75, scene); table.rotation.x = -Math.PI / 2; table.castShadow = false
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.4), new THREE.MeshBasicMaterial({ map: wallTexture() })); wall.position.set(0, 0.85, -0.75); scene.add(wall)
  const spool = (x: number, z: number, color: number, s = 1) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); turn.add(g)
    put(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 32), wood, 0, 0.003, 0, g); put(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 32), wood, 0, 0.055, 0, g)
    const pts = Array.from({ length: 45 }, (_, i) => new THREE.Vector2(0.0165 + (i % 2) * 0.0009, 0.006 + i * 0.00104))
    put(new THREE.LatheGeometry(pts, 40), new THREE.MeshStandardMaterial({ color, roughness: 0.55 }), 0, 0, 0, g)
  }
  spool(dir * 0.215, 0.36, 0xe97d32, 1.25); spool(dir * 0.285, 0.385, 0xf7b733, 1.1)

  // The pile of folded fabrics
  const pile = new THREE.Group(); pile.position.set(dir * 0.315, 0, 0.07); pile.rotation.y = -dir * 0.3; turn.add(pile)
  const thick = 0.071
  // One fold per colour or design. A fabric with a single design still gets a proper pile.
  const tall = Math.min(7, Math.max(5, fabrics.length)), pick = (i: number) => i % fabrics.length
  const folds = Array.from({ length: tall }, (_, i) => {
    const g = new THREE.Group(), m = new THREE.MeshPhysicalMaterial({ map: maps[pick(i)], bumpMap: maps[pick(i)], bumpScale: RELIEF, roughness: shine ? 0.4 : 0.7, sheen: 0.3 })
    for (const geo of foldedCloth(0.33 - (i % 3) * 0.009, 0.25, thick, i + 1)) put(geo, m, 0, 0, 0, g).userData = { i: pick(i), at: i }
    g.position.set((((i * 7) % 3) - 1) * 0.005, (tall - 1 - i) * thick * 0.985, 0)
    g.rotation.y = (((i * 5) % 4) - 1.5) * 0.028
    pile.add(g)
    return g
  })

  function wear(i: number) {
    wait = 0
    if (i === wearing) return
    if (wipe.uNext.value) outfit.map = wipe.uNext.value
    wearing = i; wipe.uNext.value = maps[i]; wipe.uTimes.value = maps[i].repeat.x; wipe.uWipe.value = 0.0001; onWear(i)
  }

  const ray = new THREE.Raycaster()
  /** Which fabric is under the pointer, and whether it is a folded one */
  const under = (e: PointerEvent) => {
    const r = host.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), stage.camera)
    const hit = ray.intersectObjects([figure, pile], true)[0]
    if (!hit) return null
    const { i, at } = hit.object.userData as { i?: number; at?: number }
    return { i: i ?? wearing, at, fold: i !== undefined }
  }
  let busy = false
  const down = (e: PointerEvent) => { drag = true; moved = 0; lastX = e.clientX; startY = e.clientY; spin = 0 }
  const move = (e: PointerEvent) => {
    if (drag) {
      const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx)
      if (moved > 7) { yaw += dx * 0.004; spin = dx * 0.1; if (!host.hasPointerCapture(e.pointerId)) host.setPointerCapture(e.pointerId) }
      return
    }
    if (e.pointerType !== 'mouse' || busy) return
    busy = true; requestAnimationFrame(() => { busy = false })
    const u = under(e)
    host.style.cursor = u ? 'pointer' : 'grab'
    hover = u?.at ?? -1
    if (u?.fold) wear(u.i)
  }
  const up = (e: PointerEvent) => {
    if (!drag) return
    drag = false
    if (moved > 7 || Math.abs(e.clientY - startY) > 10) return
    const u = under(e)
    if (u) onPick(u.i)
  }
  const stop = () => { drag = false; hover = -1 }
  host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move); host.addEventListener('pointerup', up)
  host.addEventListener('pointercancel', stop); host.addEventListener('pointerleave', stop)
  return {
    ready,
    // The shopper chose this one, so stop showing the others in turn.
    wear: (i: number) => { held = true; wear(i) },
    snapshot: () => new Promise<Blob>((ok, no) => {
      renderer.render(scene, stage.camera)
      renderer.domElement.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), 'image/jpeg', 0.92)
    }),
    dispose() {
    host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', up)
    host.removeEventListener('pointercancel', stop); host.removeEventListener('pointerleave', stop)
    maps.forEach((m) => m.dispose()); unlit(); stage.dispose()
    },
  }
}
