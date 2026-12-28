import * as THREE from 'three'
import type { Fabric } from '../lib/fabrics'
import { hangerHook, hangerWood, hungCloth, type Hang } from './drape'
import { createStage } from './stage'
import { contactShadow, studioLight } from './studio'

const RELIEF = 1.4 // how far threads, beads and cords stand up from the cloth
const TILE = 0.5 // metres of cloth that one photo covers
export const BACKDROP = '#f4f2f7'
const BAR = 0.845, BAR_R = 0.007, HALF = 0.335

/** Photos that show more than one fabric: the part to use, as fractions of the photo's width, and how far to straighten it. Size is the metres of cloth it covers, if not the usual. */
const CROPS: Record<string, { x: number; y: number; w: number; h: number; tilt: number; size?: number }> = {
  '/images/print-kente.webp': { x: 0.5, y: 0.279, w: 0.855, h: 0.33, tilt: -12.5 },
  '/images/print-berry.webp': { x: 0.49, y: 0.295, w: 0.96, h: 0.42, tilt: 0 },
  '/images/print-mono.webp': { x: 0.5, y: 0.189, w: 0.733, h: 0.2, tilt: -12 },
  '/images/print-stripe.webp': { x: 0.5, y: 0.2, w: 0.978, h: 0.333, tilt: 0 },
  '/images/print-blue.webp': { x: 0.444, y: 0.178, w: 0.844, h: 0.2, tilt: 8 },
  '/images/print-violet.webp': { x: 0.5, y: 0.227, w: 0.978, h: 0.204, tilt: 0 },
  '/images/cotton-bw.webp': { x: 0.5, y: 0.544, w: 0.84, h: 0.29, tilt: -9, size: 0.33 },
  '/images/lace-black.webp': { x: 0.605, y: 0.645, w: 0.545, h: 0.84, tilt: 0 },
  '/images/chantilly-tiedye.webp': { x: 0.4, y: 0.533, w: 0.38, h: 1.02, tilt: 0 },
  '/images/chantilly-beaded-peach.webp': { x: 0.535, y: 0.63, w: 0.69, h: 1, tilt: 0 },
  '/images/chantilly-beaded-sky.webp': { x: 0.353, y: 0.735, w: 0.61, h: 1.35, tilt: 0 },
  '/images/chantilly-beaded-green.webp': { x: 0.53, y: 0.625, w: 0.56, h: 0.96, tilt: 0 },
  '/images/suiting-wine.webp': { x: 0.75, y: 0.15, w: 0.44, h: 0.23, tilt: 0 },
  '/images/ruffle-peach.webp': { x: 0.435, y: 1.07, w: 0.77, h: 0.6, tilt: 0 },
}

/** One length of cloth folded neatly: an outer fold with its round edge to the shopper, and the layers tucked inside it. */
function foldedCloth(w: number, d: number, thick: number, seed: number) {
  const R = thick * 0.49, t = R * 0.5, steps = 14
  const slab = (r: number, front: number) => {
    const s = new THREE.Shape(); s.moveTo(-d / 2, -r)
    for (let k = 1; k <= steps; k++) s.lineTo(-d / 2 + ((front - r + d / 2) * k) / steps, -r)
    s.absarc(front - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
    for (let k = steps - 1; k >= 0; k--) s.lineTo(-d / 2 + ((front - r + d / 2) * k) / steps, r)
    return s
  }
  const outer = slab(R, d / 2), r = R - t, turn = d / 2 - R
  // Hollow the outer fold, so the inner layers show at the ends.
  outer.lineTo(-d / 2, r)
  for (let k = 1; k <= steps; k++) outer.lineTo(-d / 2 + ((turn + d / 2) * k) / steps, r)
  outer.absarc(turn, 0, r, Math.PI / 2, -Math.PI / 2, true)
  for (let k = steps - 1; k >= 0; k--) outer.lineTo(-d / 2 + ((turn + d / 2) * k) / steps, -r)
  const inside = (r - 0.0015) / 2
  const parts: [THREE.Shape, number, number][] = [[outer, w, 0], [slab(inside, turn + r * 0.7), w - 0.006, inside + 0.0005], [slab(inside, turn + r * 0.7), w - 0.011, -inside - 0.0005]]
  return parts.map(([shape, wide, up], i) => {
    const bevel = Math.min(0.004, t * 0.3)
    const g = new THREE.ExtrudeGeometry(shape, { depth: wide, steps: 26, bevelEnabled: true, bevelSize: bevel * 0.6, bevelOffset: -bevel * 0.6, bevelThickness: bevel, bevelSegments: 3, curveSegments: 18 })
    g.translate(0, 0, -wide / 2); g.rotateY(-Math.PI / 2)
    const p = g.attributes.position, u = g.attributes.uv
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v) + up, z = p.getZ(v)
      u.setXY(v, x + seed * 0.07, y - z)
      // Hands fold cloth, not machines: let the edges sag and wander a little.
      const sag = -0.007 * Math.pow(Math.abs(x) / (w / 2), 3) * (y / R + 1) / 2 + 0.002 * Math.sin(x * 17 + seed * 2.1) * Math.max(0, z / d + 0.5)
      p.setXYZ(v, x + 0.003 * Math.sin(z * 23 + seed + i * 2), y + thick / 2 + sag, z + 0.0045 * Math.sin(x * 11 + seed * 1.7))
    }
    g.computeVertexNormals()
    return g
  })
}
function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}

const woodTexture = () => canvas(512, 128, (g) => {
  g.fillStyle = '#c08a50'; g.fillRect(0, 0, 512, 128)
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${i % 2 ? '120,70,28' : '232,186,128'},${0.06 + (i % 5) / 40})`; g.lineWidth = 0.6 + (i % 3) * 0.5; g.beginPath(); const y = i * 1.9; g.moveTo(0, y); g.bezierCurveTo(170, y + Math.sin(i) * 5, 340, y - Math.cos(i) * 5, 512, y); g.stroke() }
})

/** The blurred shadow of the hanger and cloth on the wall behind */
const wallShadow = () => canvas(384, 384, (g) => {
  const at = (x: number, y: number): [number, number] => [192 + (x + 0.02) * 256, 192 - (y - 0.54) * 256]
  g.filter = 'blur(11px)'; g.fillStyle = g.strokeStyle = 'rgba(52,44,78,.34)'; g.lineWidth = 11; g.lineJoin = 'round'
  g.beginPath(); g.moveTo(...at(-0.2, 0.83)); g.lineTo(...at(0.22, 0.83)); g.lineTo(...at(0.33, 0.03)); g.lineTo(...at(-0.31, 0.03)); g.fill()
  g.beginPath(); g.moveTo(...at(-0.3, 0.84)); g.lineTo(...at(0.01, 1.01)); g.lineTo(...at(0.33, 0.84)); g.stroke()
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
/** The clean middle of a fabric photo. It keeps its own shape, so the pattern is never squashed. */
function trimmed(src: string, done: () => void) {
  const c = document.createElement('canvas'); c.width = c.height = 8
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8
  t.repeat.setScalar(1 / TILE)
  const im = new Image(); im.crossOrigin = 'anonymous'
  im.onerror = done
  im.onload = () => {
    const W = im.width, H = im.height, cut: (typeof CROPS)[string] = CROPS[src] ?? { x: 0.5, y: H / W / 2, w: 0.76, h: (0.76 * H) / W, tilt: 0 }
    const w = cut.w * W, h = cut.h * W, k = 1024 / Math.max(w, h)
    c.width = Math.round(w * k); c.height = Math.round(h * k)
    const g = c.getContext('2d')!
    g.translate(c.width / 2, c.height / 2); g.scale(k, k); g.rotate((-cut.tilt * Math.PI) / 180); g.translate(-cut.x * W, -cut.y * W); g.drawImage(im, 0, 0)
    const wide = (cut.size ?? TILE) * Math.sqrt(w / h)
    // The canvas changed size, so the old copy on the graphics card has to go.
    t.dispose(); t.repeat.set(1 / wide, w / h / wide); t.needsUpdate = true; done()
  }
  im.src = src
  return t
}
function plainCloth(hex: string) {
  const t = canvas(64, 64, (g) => {
    g.fillStyle = hex; g.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 64; i += 2) { g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(i, 0, 1, 64); g.fillStyle = 'rgba(0,0,0,.035)'; g.fillRect(0, i, 64, 1) }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(17, 17)
  return t
}

interface Options {
  still?: boolean
  /** For product pictures: two folded pieces, both in the fabric that is hanging */
  picture?: boolean
  onWear?: (i: number) => void
  onPick?: (i: number) => void
}
export interface HangerView {
  dispose: () => void
  /** Settles once every fabric photo has loaded */
  ready: Promise<void>
  snapshot: (type?: string, quality?: number) => Promise<Blob>
  wear: (i: number) => void
}

/** Fabric folded over a wooden hanger, beside a stack of folded pieces. Pointing at a folded piece hangs it up. */
export function mountHanger(host: HTMLElement, fabrics: Fabric[], { still = false, picture = false, onWear = () => {}, onPick = () => {} }: Options = {}): HangerView {
  let held = false, wearing = 0, hover = -1, wait = 0, yaw = 0, spin = 0, drag = false, moved = 0, lastX = 0, startY = 0
  const wipe = { uNext: { value: null as THREE.Texture | null }, uWipe: { value: 0 }, uTimes: { value: new THREE.Vector2(1, 1) } }
  const air = { uTime: { value: 0 }, uLag: { value: 0 }, uAir: { value: still ? 0 : 1 } }
  let lag = 0, lagV = 0, lastYaw = 0
  const hangOf = (i: number): Hang => fabrics[i]?.hang ?? 'print'
  const rough = (i: number) => (fabrics[i]?.gloss ? 0.46 : 0.7)
  const stage = createStage(host, 24, (t, dt) => {
    wait += dt
    if (!still && !held && fabrics.length > 1 && hover < 0 && !drag && wait > 5) wear((wearing + 1) % fabrics.length)
    if (wipe.uNext.value) {
      wipe.uWipe.value += still ? 1 : dt / 1.1
      if (morph) settle(Math.min(1, wipe.uWipe.value))
      outfit.roughness += (rough(wearing) - outfit.roughness) * Math.min(1, dt * 5)
      if (wipe.uWipe.value >= 1) { outfit.map = outfit.bumpMap = wipe.uNext.value; outfit.roughness = rough(wearing); wipe.uNext.value = null; wipe.uWipe.value = 0 }
    }
    if (!drag) {
      spin *= Math.exp(-dt * 2.4); yaw += spin * dt
      if (Math.abs(spin) < 0.05) yaw += ((still ? 0 : Math.sin(t * 0.42) * 0.07) - yaw) * dt * 1.1
    }
    yaw = Math.max(-0.5, Math.min(0.5, yaw))
    turn.rotation.y = yaw
    // Hanging cloth trails behind when the hanger is turned, then swings back.
    const rate = (yaw - lastYaw) / Math.max(dt, 0.008); lastYaw = yaw
    for (let i = 0; i < 3; i++) { lagV += ((-rate - lag) * 42 - lagV * 5) * (dt / 3); lag += lagV * (dt / 3) }
    air.uTime.value = t; air.uLag.value = still ? 0 : Math.max(-1.4, Math.min(1.4, lag))
    folds.forEach((g, i) => { const z = i === hover ? 0.05 : !picture && fabrics.length > 1 && i === wearing ? 0.018 : 0; g.position.z += (z - g.position.z) * Math.min(1, dt * 9) })
  }, (w, h) => {
    const need = Math.max(1.35, 1.35 / (w / h)), dist = need / 2 / Math.tan((24 * Math.PI) / 360)
    stage.camera.position.set(0, 0.55 + dist * 0.05, dist); stage.camera.lookAt(0, 0.55, 0)
  })
  const { scene, renderer } = stage
  scene.background = new THREE.Color(BACKDROP)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  const unlit = studioLight(renderer, scene, 0.4)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfcad6, 0.8))
  const sun = new THREE.DirectionalLight(0xfffaf3, 2.45)
  sun.position.set(-1.9, 2.1, 2.3); sun.target.position.set(0, 0.5, 0); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.005
  Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 0.95, bottom: -0.95, near: 0.6, far: 6 })
  const fill = new THREE.DirectionalLight(0xe8ecff, 0.6); fill.position.set(2.2, 1, 1.8)
  scene.add(sun, sun.target, fill)

  let left = fabrics.filter((f) => f.src).length, loaded = () => {}
  const ready = new Promise<void>((ok) => { loaded = ok })
  if (!left) loaded()
  const one = () => { if (--left === 0) loaded() }
  const maps = fabrics.map((f) => {
    if (!f.src) return plainCloth(f.hex ?? '#cccccc')
    if (!f.hex) return trimmed(f.src, one)
    const t = tinted(f.src, f.hex, one); t.repeat.setScalar(1 / TILE)
    return t
  })
  const outfit = new THREE.MeshPhysicalMaterial({ map: maps[0], bumpMap: maps[0], bumpScale: RELIEF, side: THREE.DoubleSide, roughness: rough(0), sheen: 0.3, sheenRoughness: 0.5 })
  // A new fabric rolls down over the old one instead of popping in.
  outfit.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wipe, air)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying float vHigh; varying vec2 vRaw; uniform float uTime, uLag, uAir;
float loose(float y) { float k = clamp((0.66 - y) / 0.62, 0., 1.); return k * k; }`)
      // A slow draught through the lower folds
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float lo = loose(position.y) * uAir; float ph = uTime * 1.15 - position.y * 7. + position.x * 9.;
objectNormal = normalize(objectNormal + vec3(cos(ph) * .1, 0., sin(ph * .8) * .06) * lo);`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = position.y; vRaw = uv;\ntransformed.x += lo * (sin(ph) * .0045 + uLag * .045); transformed.z += lo * (.5 + .5 * sin(ph * .8 + 1.)) * .007;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNext; uniform float uWipe; uniform vec2 uTimes; varying float vHigh; varying vec2 vRaw;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (uWipe > 0.0) { vec3 nx = texture2D(uNext, vRaw * uTimes).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, nx, smoothstep(-.03, .03, vHigh - mix(.92, -.04, uWipe))); }')
  }
  const grain = woodTexture(); grain.wrapS = grain.wrapT = THREE.RepeatWrapping
  const wood = new THREE.MeshPhysicalMaterial({ map: grain, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 })
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9ca3, roughness: 0.28, metalness: 0.95 })

  const turn = new THREE.Group(); scene.add(turn); scene.position.x = -0.03
  const figure = new THREE.Group(); turn.add(figure); figure.position.set(-0.115, 0, 0)
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, into: THREE.Object3D = figure) => {
    const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; into.add(mesh); return mesh
  }
  const shapes = new Map<Hang, THREE.BufferGeometry>()
  /** While one kind of cloth takes over from another, its folds ease from the old shape to the new. */
  let morph: { from: Float32Array[]; to: THREE.BufferGeometry } | null = null
  const PARTS = ['position', 'normal'] as const
  const settle = (k: number) => {
    const { from, to } = morph!, e = k * k * (3 - 2 * k)
    PARTS.forEach((name, n) => {
      const now = cloth.geometry.attributes[name], a = now.array, b = to.attributes[name].array, f = from[n]
      for (let i = 0; i < a.length; i++) a[i] = f[i] + (b[i] - f[i]) * e
      now.needsUpdate = true
    })
    if (k === 1) morph = null
  }
  const shape = (h: Hang) => { let g = shapes.get(h); if (!g) shapes.set(h, g = hungCloth(h, BAR, BAR_R)); return g }
  const cloth = put(shape(hangOf(0)).clone(), outfit)
  put(hangerWood(HALF, 0.19), wood, 0, BAR + 0.012, 0)
  put(hangerHook(), metal, 0, BAR + 0.232, 0)
  put(new THREE.CylinderGeometry(BAR_R, BAR_R, HALF * 1.86, 20).rotateZ(Math.PI / 2), wood, 0, BAR, 0)

  // Painted shadows: softer than real ones, and the backdrop stays one even colour.
  const shade = wallShadow(), wall = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, toneMapped: false }))
  wall.position.set(-0.06, 0.52, -0.2); wall.renderOrder = -2; scene.add(wall)
  const under1 = contactShadow(0.62, 0.3, 0.3), under2 = contactShadow(0.42, 0.29, 0.42)
  under1.position.set(-0.09, 0.0012, 0.02); under2.position.set(0.285, 0.0015, 0.18); scene.add(under1, under2)

  // The folded pieces: one per colour or design, or two of the same
  const pile = new THREE.Group(); pile.position.set(0.262, 0, 0.17); pile.rotation.y = -0.34; turn.add(pile)
  const tall = picture ? 2 : Math.min(7, Math.max(2, fabrics.length)), pick = (i: number) => (picture ? 0 : i % fabrics.length)
  const thick = Math.min(0.112, 0.46 / tall)
  const folds = Array.from({ length: tall }, (_, i) => {
    const g = new THREE.Group(), n = pick(i), m = new THREE.MeshPhysicalMaterial({ map: maps[n], bumpMap: maps[n], bumpScale: RELIEF, roughness: rough(n), sheen: 0.3 })
    for (const geo of foldedCloth(0.4 - (i % 3) * 0.009, 0.27, thick, i + 1)) put(geo, m, 0, 0, 0, g).userData = { i: n, at: i }
    g.position.set((((i * 7) % 3) - 1) * 0.005, (tall - 1 - i) * thick * 0.985, 0)
    g.rotation.y = (((i * 5) % 4) - 1.5) * 0.024
    pile.add(g)
    return g
  })

  function wear(i: number) {
    wait = 0
    if (i === wearing) return
    if (wipe.uNext.value) outfit.map = outfit.bumpMap = wipe.uNext.value
    if (morph || hangOf(i) !== hangOf(wearing)) morph = { from: PARTS.map((n) => Float32Array.from(cloth.geometry.attributes[n].array)), to: shape(hangOf(i)) }
    wearing = i
    wipe.uNext.value = maps[i]; wipe.uTimes.value.copy(maps[i].repeat); wipe.uWipe.value = 0.0001; onWear(i)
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
    snapshot: (type = 'image/jpeg', quality = 0.92) => new Promise<Blob>((ok, no) => {
      renderer.render(scene, stage.camera)
      renderer.domElement.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), type, quality)
    }),
    dispose() {
      host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', up)
      host.removeEventListener('pointercancel', stop); host.removeEventListener('pointerleave', stop)
      maps.forEach((m) => m.dispose()); shapes.forEach((g) => g.dispose()); unlit(); stage.dispose()
    },
  }
}
