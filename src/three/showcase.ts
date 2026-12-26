import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { House, Scent } from '../lib/scents'
import { createStage } from './stage'
import { contactShadow, studioLight } from './studio'

export interface Showcase { dispose: () => void; show: (s: Scent) => void }
/** One product on the stand: how to dress it, and how its loose parts answer to being turned */
interface Prop { group: THREE.Group; stand: number; dress: (s: Scent, t: THREE.Texture[]) => void; files: (s: Scent) => string[]; sway: (lean: number) => void }

const v2 = (l: number[][]) => l.map(([x, y]) => new THREE.Vector2(x, y))
function add(into: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; into.add(mesh); return mesh
}
/** Clear glass that really bends what is behind it */
const clearGlass = (thickness: number) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0, ior: 1.48, thickness, specularIntensity: 1, envMapIntensity: 1, attenuationColor: 0xeaf4f0, attenuationDistance: 1.6 })
const gloss = (color: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2 })

/* Loris reed diffuser */

/** Outline of the glass bottle, traced from the close-up photo (815 by 775 pixels). */
const OUTLINE = [[92, 4], [260, 2], [560, 2], [700, 4], [752, 30], [780, 130], [808, 290], [800, 440], [768, 660], [738, 750], [700, 772], [420, 774], [130, 772], [78, 750], [50, 640], [20, 440], [4, 290], [18, 170], [48, 50]]
/** The coloured oil inside it */
const INSIDE = [[150, 106], [410, 100], [700, 106], [726, 150], [738, 300], [728, 470], [690, 660], [650, 686], [410, 650], [170, 686], [128, 660], [112, 470], [108, 300], [122, 150]]
const W = 0.33, H = 0.314

function traced(px: number[][], deep: number, bevel: number, tension: number) {
  const at = ([x, y]: number[]) => new THREE.Vector3((x / 815 - 0.5) * W, (1 - y / 775) * H, 0)
  const line = new THREE.CatmullRomCurve3(px.map(at), true, 'catmullrom', tension).getPoints(150)
  const raw = new THREE.ExtrudeGeometry(new THREE.Shape(line.map((p) => new THREE.Vector2(p.x * 0.95, (p.y - H / 2) * 0.95 + H / 2))), { depth: deep, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.5, bevelSegments: 7 })
  raw.translate(0, 0, -deep / 2); raw.deleteAttribute('uv'); raw.deleteAttribute('normal')
  const g = toCreasedNormals(mergeVertices(raw, 1e-5), 0.8), p = g.attributes.position, uv = new Float32Array(p.count * 2)
  // The photo is laid on from the front, and again from the back the right way round.
  for (let i = 0; i < p.count; i += 3) {
    const back = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2) < 0
    for (let j = i; j < i + 3; j++) { const u = (p.getX(j) / W) * 0.975 + 0.5; uv[j * 2] = back ? 1 - u : u; uv[j * 2 + 1] = 0.5 + (p.getY(j) / H - 0.5) * 0.975 }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

function flat(px: number[][]) {
  const at = ([x, y]: number[]) => new THREE.Vector3((x / 815 - 0.5) * W, (1 - y / 775) * H, 0)
  const g = new THREE.ShapeGeometry(new THREE.Shape(new THREE.CatmullRomCurve3(px.map(at), true, 'catmullrom', 0.4).getPoints(120).map((p) => new THREE.Vector2(p.x * 0.95, (p.y - H / 2) * 0.95 + H / 2))))
  const p = g.attributes.position, u = g.attributes.uv
  for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) / W) * 0.975 + 0.5, 0.5 + (p.getY(i) / H - 0.5) * 0.975)
  return g
}

function loris(): Prop {
  const group = new THREE.Group()
  const face = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35 }), side = face.clone(), card = new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.6 })
  const carton = add(group, new THREE.BoxGeometry(0.292, 1, 0.27), [side, side, card, card, face, face], -0.2, 0.5, -0.07)
  carton.rotation.y = 0.1
  const cs = contactShadow(0.33, 0.31, 0.62); cs.position.x = -0.2; cs.position.z = -0.07; cs.rotation.z = 0.1; group.add(cs)
  const set = new THREE.Group(); set.position.set(0.2, 0, 0.09); set.rotation.y = -0.1; group.add(set)
  set.add(contactShadow(0.31, 0.15, 0.6))
  const oil = new THREE.MeshPhysicalMaterial({ roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.22 })
  add(set, traced(INSIDE, 0.05, 0.018, 0.4), oil, 0, 0.002, 0).castShadow = false
  add(set, traced(OUTLINE, 0.1, 0.022, 0.35), clearGlass(0.014), 0, 0.001, 0)
  // The printing sits on the outside of the glass, so it stays sharp.
  const print = new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 })
  for (const back of [0, 1]) { const f = add(set, flat(INSIDE), print, 0, 0.002, back ? -0.0735 : 0.0735); f.rotation.y = back * Math.PI; f.castShadow = false }
  const black = gloss(0x26262a)
  add(set, new THREE.LatheGeometry(v2([[0, 0], [0.067, 0], [0.069, 0.004], [0.069, 0.088], [0.066, 0.093], [0.05, 0.093], [0.046, 0.086], [0, 0.086]]), 64), black, 0, H - 0.012, 0)
  const reeds = new THREE.Group(); reeds.position.y = H + 0.05; set.add(reeds)
  const reed = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.9 }), up = new THREE.Vector3(0, 1, 0)
  for (const [bx, bz, tx, ty, tz] of [[-0.018, 0.01, -0.17, 0.656, 0.05], [-0.008, -0.016, -0.07, 0.696, -0.12], [0.004, 0.018, 0.055, 0.656, 0.12], [0.012, -0.012, 0.19, 0.636, -0.08], [0.022, 0.006, 0.27, 0.566, 0.07]]) {
    const a = new THREE.Vector3(bx, 0, bz), d = new THREE.Vector3(tx, ty, tz).sub(a)
    const r = add(reeds, new THREE.CylinderGeometry(0.0062, 0.0062, d.length(), 14), reed)
    r.position.copy(a).addScaledVector(d, 0.5); r.quaternion.setFromUnitVectors(up, d.normalize())
  }
  return {
    group, stand: 0.516,
    files: (s) => [`/images/scents/${s.key}-3d-box.webp`, `/images/scents/${s.key}-3d-bottle.webp`],
    dress(_, [box, bottle]) {
      const sideMap = (side.map?.source === box.source ? side.map : box.clone())!
      box.repeat.set(0.55, 1); sideMap.repeat.set(0.45, 1); sideMap.offset.set(0.55, 0); sideMap.needsUpdate = true
      if (side.map !== sideMap) side.map?.dispose()
      face.map = box; side.map = sideMap; oil.map = oil.emissiveMap = print.map = bottle
      for (const m of [face, side, oil, print]) m.needsUpdate = true
    },
    sway(lean) { reeds.rotation.z = lean * 0.16; reeds.rotation.x = Math.abs(lean) * 0.03 },
  }
}

/* Très Bien perfume */

function tresBien(): Prop {
  const group = new THREE.Group()
  const label = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3 })
  // Black carton with the label set into the front
  const pack = new THREE.Group(); group.add(pack)
  const paper = new THREE.MeshPhysicalMaterial({ color: 0x2f2f34, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.22, envMapIntensity: 2.2 })
  add(pack, new RoundedBoxGeometry(0.46, 1, 0.34, 3, 0.004), paper, 0, 0.5, 0)
  for (const back of [0, 1]) { const l = add(pack, new THREE.PlaneGeometry(0.31, 0.39), label, 0, 0.595, back ? -0.1712 : 0.1712); l.rotation.y = back * Math.PI; l.castShadow = false }
  pack.add(contactShadow(0.5, 0.38, 0.62))

  const bottle = new THREE.Group(); group.add(bottle)
  bottle.add(contactShadow(0.46, 0.22, 0.55))
  add(bottle, new RoundedBoxGeometry(0.45, 0.56, 0.2, 7, 0.032), clearGlass(0.07), 0, 0.28, 0)
  // The perfume is cut off level at the top, and that level tips when the bottle is turned.
  const level = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.452)
  const juice = new THREE.MeshPhysicalMaterial({ roughness: 0.12, side: THREE.DoubleSide, clippingPlanes: [level], emissiveIntensity: 0.32 })
  const pool = add(bottle, new RoundedBoxGeometry(0.392, 0.47, 0.142, 5, 0.02), juice, 0, 0.288, 0); pool.castShadow = false
  add(bottle, new THREE.CylinderGeometry(0.006, 0.006, 0.44, 12), new THREE.MeshStandardMaterial({ color: 0xdfe3e2, roughness: 0.3 }), 0, 0.32, 0).castShadow = false
  for (const back of [0, 1]) { const l = add(bottle, new THREE.PlaneGeometry(0.343, 0.427), label, 0, 0.282, back ? -0.1022 : 0.1022); l.rotation.y = back * Math.PI; l.castShadow = false }

  const ring = v2([[0, 0], [0.098, 0], [0.101, 0.004], [0.101, 0.018], [0.098, 0.022], [0.087, 0.022], [0.087, 0.07], [0.098, 0.07], [0.101, 0.074], [0.101, 0.086], [0.098, 0.09], [0.06, 0.09], [0.055, 0.112], [0, 0.112]])
  const bar = new THREE.Shape(v2([[-0.132, 0], [0.132, 0], [0.182, 0.034], [0.182, 0.092], [0.14, 0.126], [-0.14, 0.126], [-0.182, 0.092], [-0.182, 0.034]]))
  const capShape = () => { const g = new THREE.ExtrudeGeometry(bar, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.034, bevelSize: 0.026, bevelOffset: -0.026, bevelSegments: 1 }); g.translate(0, 0, -0.0425); return g }
  const dark = new THREE.Group(), clear = new THREE.Group(); bottle.add(dark, clear)
  const ink = gloss(0x34343a); ink.flatShading = true; ink.envMapIntensity = 2
  add(dark, new THREE.LatheGeometry(ring, 72), gloss(0x26262a), 0, 0.556, 0); add(dark, capShape(), ink, 0, 0.652, 0)
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.24 })
  add(clear, new THREE.LatheGeometry(v2([[0, 0], [0.07, 0], [0.07, 0.016], [0.092, 0.018], [0.095, 0.022], [0.095, 0.084], [0.09, 0.09], [0.058, 0.092], [0.056, 0.2], [0.05, 0.208], [0, 0.208]]), 72), steel, 0, 0.556, 0)
  const crystal = clearGlass(0.06); crystal.flatShading = true
  add(clear, capShape(), crystal, 0, 0.65, 0).castShadow = false

  const tip = new THREE.Vector3(), base = new THREE.Vector3(), q = new THREE.Quaternion()
  return {
    group, stand: 0.6,
    files: (s) => [`/images/perfume/${s.key}-3d-label.webp`],
    dress(s, [l]) {
      label.map = l; label.needsUpdate = true
      juice.color.set(s.liquid ?? '#caa24a'); juice.emissive.set(s.liquid ?? '#caa24a')
      bottle.visible = s.cap !== 'box'; dark.visible = s.cap === 'black'; clear.visible = s.cap === 'clear'
      pack.position.set(bottle.visible ? -0.26 : 0, 0, bottle.visible ? -0.11 : 0); pack.rotation.y = 0.06
      bottle.position.set(0.27, 0, 0.12); bottle.rotation.y = -0.1
    },
    sway(lean) {
      bottle.updateWorldMatrix(true, false)
      base.set(0, 0.452, 0).applyMatrix4(bottle.matrixWorld)
      tip.set(lean * 0.55, -1, 0).normalize().applyQuaternion(bottle.getWorldQuaternion(q))
      level.setFromNormalAndCoplanarPoint(tip, base)
    },
  }
}

/* Loris room spray */

/** A smooth body through a stack of rounded outlines: [height, half width, half depth, squareness] */
function loft(rings: number[][], around = 96) {
  const pos: number[] = [], idx: number[] = []
  for (const [y, a, b, n] of rings) for (let i = 0; i < around; i++) {
    const t = (i / around) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t)
    pos.push(a * Math.sign(c) * Math.abs(c) ** (2 / n), y, b * Math.sign(s) * Math.abs(s) ** (2 / n))
  }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < around; i++) {
    const j = (i + 1) % around, p = r * around + i, q = r * around + j
    idx.push(p, p + around, q, q, p + around, q + around)
  }
  const last = (rings.length - 1) * around, foot = pos.length / 3
  pos.push(0, rings[0][0], 0, 0, rings[rings.length - 1][0], 0)
  for (let i = 0; i < around; i++) { const j = (i + 1) % around; idx.push(foot, i, j, foot + 1, last + j, last + i) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  return g
}
/** Fill in between a few traced outlines with a soft curve */
const soften = (r: number[][], n: number) => {
  const a = new THREE.CatmullRomCurve3(r.map((x) => new THREE.Vector3(x[0], x[1], x[2])), false, 'centripetal'), sq = r.map((x) => x[3])
  return Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * (r.length - 1), k = Math.min(r.length - 2, Math.floor(u)), v = a.getPoint(i / n); return [v.x, v.y, v.z, sq[k] + (sq[k + 1] - sq[k]) * (u - k)] })
}
/** A flat shape traced from the photo (1296 by 1620 pixels), given thickness and a rounded edge */
function cut(px: number[][], deep: number, bevel: number, curve = true) {
  const at = px.map(([x, y]) => new THREE.Vector2((x - 685) / 1267, (1345 - y) / 1267))
  const line = curve ? new THREE.CatmullRomCurve3(at.map((p) => new THREE.Vector3(p.x, p.y, 0)), true, 'centripetal').getPoints(110).map((p) => new THREE.Vector2(p.x, p.y)) : at
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(line), { depth: deep - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5 })
  g.translate(0, 0, bevel - deep / 2); g.deleteAttribute('uv'); g.deleteAttribute('normal')
  return toCreasedNormals(mergeVertices(g, 1e-5), 0.7)
}

function roomSpray(): Prop {
  const group = new THREE.Group()
  group.add(contactShadow(0.42, 0.24, 0.6))
  const A = 0.194, B = 0.108, SQ = 5
  const glass = [[0, 0.166, 0.082, 4], [0.006, 0.178, 0.094, 4.4], [0.022, 0.19, 0.105, SQ], [0.06, A, B, SQ], [0.3, A, B, SQ], [0.52, A, B, SQ], [0.548, 0.189, 0.106, 4.4], [0.575, 0.158, 0.098, 3.2], [0.602, 0.112, 0.09, 2.3], [0.618, 0.097, 0.088, 2], [0.63, 0.1, 0.094, 2], [0.645, 0.112, 0.108, 2], [0.662, 0.114, 0.11, 2], [0.68, 0.104, 0.1, 2], [0.692, 0.086, 0.084, 2], [0.7, 0.078, 0.078, 2]]
  add(group, loft(soften(glass, 90)), clearGlass(0.035))
  const juice = new THREE.MeshPhysicalMaterial({ roughness: 0.14, emissiveIntensity: 0.3 })
  const pool = add(group, loft(soften([[0.024, 0.155, 0.074, 4], [0.034, 0.172, 0.088, 4.6], [0.07, 0.18, 0.094, SQ], [0.3, 0.18, 0.094, SQ], [0.515, 0.18, 0.094, SQ], [0.545, 0.172, 0.092, 4.4], [0.57, 0.142, 0.086, 3.2], [0.594, 0.104, 0.08, 2.3]], 60)), juice); pool.castShadow = false
  // The dip tube, seen in the neck and all the way down when the liquid is clear
  add(group, new THREE.CylinderGeometry(0.008, 0.008, 0.66, 16), new THREE.MeshStandardMaterial({ color: 0xe9eceb, roughness: 0.35 }), 0.012, 0.39, 0).castShadow = false

  // The paper label wraps round the front, following the glass.
  const label = new THREE.MeshPhysicalMaterial({ roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.4, alphaTest: 0.5 })
  const paper = new THREE.PlaneGeometry(0.3, 0.406, 40, 1), pp = paper.attributes.position
  for (let i = 0; i < pp.count; i++) pp.setZ(i, B * (1 - Math.abs(pp.getX(i) / A) ** SQ) ** (1 / SQ) + 0.0012)
  paper.computeVertexNormals()
  for (const back of [0, 1]) { const l = add(group, paper, label, 0, 0.262, 0); l.rotation.y = back * Math.PI; l.castShadow = false }

  // Ribbed collar and trigger head
  const black = gloss(0x2c2c30); black.roughness = 0.34; black.clearcoat = 0.6; black.clearcoatRoughness = 0.18
  const grip = new THREE.CylinderGeometry(0.077, 0.077, 0.112, 216, 1), gp = grip.attributes.position
  for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), z = gp.getZ(i), r = Math.hypot(x, z); if (r > 0.05) { const k = 1 - 0.035 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 36)) ** 3; gp.setX(i, x * k); gp.setZ(i, z * k) } }
  grip.computeVertexNormals()
  add(group, grip, black, 0, 0.756, 0)
  add(group, new THREE.CylinderGeometry(0.064, 0.064, 0.03, 48), black, 0, 0.822, 0)
  add(group, cut([[409, 100], [420, 84], [452, 78], [482, 86], [560, 82], [650, 79], [728, 83], [786, 106], [838, 152], [874, 214], [897, 276], [888, 296], [850, 303], [700, 304], [580, 303], [552, 292], [530, 252], [504, 216], [468, 199], [420, 194], [408, 180], [405, 140]], 0.094, 0.014), black)
  add(group, cut([[342, 94], [414, 94], [414, 194], [342, 194]], 0.074, 0.006, false), black)
  add(group, new THREE.CylinderGeometry(0.009, 0.012, 0.006, 24), new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.8 }), (339 - 685) / 1267, (1345 - 144) / 1267, 0).rotation.z = Math.PI / 2
  add(group, new THREE.CylinderGeometry(0.016, 0.016, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0xf1f1f0, roughness: 0.4 }), (532 - 685) / 1267, (1345 - 262) / 1267, 0).rotation.z = Math.PI / 2 - 0.3
  // The trigger hangs from a pin, so it swings a little when the stand spins.
  const pin = new THREE.Vector3((492 - 685) / 1267, (1345 - 206) / 1267, 0), trigger = new THREE.Group(); trigger.position.copy(pin); group.add(trigger)
  add(trigger, cut([[470, 188], [516, 196], [514, 240], [500, 296], [482, 348], [456, 404], [428, 449], [410, 449], [414, 432], [440, 372], [456, 318], [466, 258]], 0.05, 0.009), black, -pin.x, -pin.y, 0)
  return {
    group, stand: 0.42,
    files: (s) => [`/images/sprays/${s.key}-3d-label.webp`],
    dress(s, [l]) {
      label.map = l; label.needsUpdate = true
      pool.visible = s.liquid !== 'clear'
      if (pool.visible) { juice.color.set(s.liquid!); juice.emissive.set(s.liquid!) }
      group.position.x = 0.035
    },
    sway(lean) { trigger.rotation.z = Math.max(-0.04, Math.min(0.2, lean * 0.3)) },
  }
}

/* Quescent, Ikeda, Eyfel, Tesla and body splash. Sizes are the ones used for the studio pictures. */

/** Cut the corners off a profile until it is smooth: [half width, height, squareness] */
function smooth(p: number[][]) {
  for (let n = 0; n < 3; n++) p = [p[0], ...p.slice(1).flatMap((b, i) => { const a = p[i], m = (t: number) => [0, 1, 2].map((k) => (a[k] ?? 2) * (1 - t) + (b[k] ?? 2) * t); return [m(0.2), m(0.8)] }), p[p.length - 1]]
  return loft(p.map(([r, y, n]) => [y, r, r, n ?? 2]))
}
interface Shape { glass: number[][]; liquid: number[][]; /** radius, bottom, top, width, squareness */ label: number[]; cap: number[][]; reeds?: number; box?: [number, number] }
const SHAPES: Record<House, Shape> = {
  quescent: { box: [0.63, 2.1], reeds: 2.05, label: [0.33, 0.13, 0.44, 0.45, 2], cap: [[0.085, 0.89], [0.085, 0.94], [0.135, 0.94], [0.14, 0.935], [0.14, 0.75], [0.135, 0.745]],
    glass: [[0.24, 0], [0.315, 0.03], [0.33, 0.1], [0.33, 0.5], [0.33, 0.6], [0.27, 0.71], [0.125, 0.735], [0.12, 0.77]], liquid: [[0.22, 0.05], [0.3, 0.07], [0.313, 0.13], [0.313, 0.5], [0.31, 0.585], [0.3, 0.6]] },
  eyfel: { box: [0.57, 2.1], reeds: 2, label: [0.3, 0.09, 0.45, 0.36, 5], cap: [[0.075, 0.82], [0.075, 0.86], [0.18, 0.86], [0.19, 0.85], [0.19, 0.7], [0.18, 0.69]],
    glass: [[0.24, 0, 5], [0.285, 0.03, 5], [0.3, 0.09, 5], [0.3, 0.44, 5], [0.28, 0.54, 4], [0.19, 0.64, 2.6], [0.125, 0.67], [0.12, 0.71]], liquid: [[0.23, 0.05, 5], [0.268, 0.07, 5], [0.28, 0.13, 5], [0.28, 0.4, 5], [0.278, 0.43, 5]] },
  tesla: { box: [0.64, 2], reeds: 2, label: [0.335, 0.12, 0.58, 0.42, 2], cap: [[0.08, 1.06], [0.08, 1.105], [0.128, 1.105], [0.133, 1.1], [0.133, 0.935], [0.128, 0.93]],
    glass: [[0.27, 0], [0.325, 0.02], [0.335, 0.08], [0.335, 0.6], [0.31, 0.74], [0.2, 0.85], [0.115, 0.875], [0.11, 0.95]], liquid: [[0.25, 0.045], [0.305, 0.06], [0.318, 0.12], [0.318, 0.56], [0.315, 0.585]] },
  ikeda: { box: [0.78, 2.05], reeds: 1.85, label: [0.44, 0.075, 0.375, 0.62, 2], cap: [[0.1, 0.72], [0.1, 0.765], [0.19, 0.765], [0.197, 0.76], [0.197, 0.625], [0.19, 0.62]],
    glass: [[0.36, 0], [0.425, 0.03], [0.44, 0.09], [0.44, 0.4], [0.42, 0.49], [0.31, 0.555], [0.185, 0.575], [0.18, 0.64]], liquid: [[0.33, 0.06], [0.39, 0.075], [0.412, 0.13], [0.412, 0.33], [0.41, 0.36]] },
  pump: { box: [0.56, 2.05], label: [0.245, 0.3, 0.9, 0.355, 2], cap: [[0, 1.535], [0.04, 1.533], [0.06, 1.525], [0.066, 1.5], [0.08, 1.3], [0.082, 1.285], [0.1, 1.285], [0.115, 1.27], [0.115, 1.17], [0.112, 1.165]],
    glass: [[0.215, 0], [0.24, 0.015], [0.245, 0.05], [0.245, 1.09], [0.235, 1.13], [0.12, 1.15], [0.09, 1.155], [0.088, 1.2]], liquid: [[0.2, 0.04], [0.222, 0.05], [0.23, 0.09], [0.23, 1.02], [0.23, 1.05]] },
  splash: { label: [0.28, 0.36, 0.96, 0.382, 2], cap: [[0, 1.674], [0.187, 1.672], [0.197, 1.66], [0.197, 1.268], [0.192, 1.262]],
    glass: [[0.235, 0], [0.27, 0.015], [0.28, 0.05], [0.28, 1.16], [0.268, 1.21], [0.14, 1.235], [0.12, 1.27]], liquid: [[0.22, 0.05], [0.252, 0.06], [0.262, 0.1], [0.262, 1.12], [0.255, 1.15]] },
}

function houseProp(kind: House): Prop {
  const shape = SHAPES[kind], group = new THREE.Group(), real = new THREE.Group()
  real.scale.setScalar(kind === 'splash' ? 0.56 : 0.47); group.add(real)
  const face = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35 }), card = new THREE.MeshStandardMaterial({ color: kind === 'tesla' ? 0x19191c : 0xf4f3f0, roughness: 0.55 })
  face.color.setScalar(1.14)
  if (shape.box) {
    const [w, hi] = shape.box, at = new THREE.Group(); at.position.set(-0.42, 0, -0.18); at.rotation.y = 0.14; real.add(at)
    add(at, new THREE.BoxGeometry(w, hi, w), [face, face, card, card, face, face], 0, hi / 2, 0); at.add(contactShadow(w * 1.12, w * 1.12, 0.62))
  }
  const bottle = new THREE.Group(); real.add(bottle)
  if (shape.box) { bottle.position.set(0.45, 0, 0.26); bottle.rotation.y = -0.1 }
  const foot = shape.glass[2][0] * 2.2; bottle.add(contactShadow(foot, foot, 0.6))
  add(bottle, smooth(shape.glass), clearGlass(0.03))
  const juice = new THREE.MeshPhysicalMaterial({ roughness: 0.14, emissiveIntensity: 0.34 }); const pool = add(bottle, smooth(shape.liquid), juice); pool.castShadow = false; pool.visible = kind !== 'ikeda' && kind !== 'tesla'
  const [r, y0, y1, w, sq] = shape.label, label = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.4, alphaTest: 0.5 })
  const paper = new THREE.PlaneGeometry(w, y1 - y0, 48, 1), pp = paper.attributes.position
  for (let i = 0; i < pp.count; i++) pp.setZ(i, r * (1 - Math.min(0.999, Math.abs(pp.getX(i) / r)) ** sq) ** (1 / sq) + 0.004)
  paper.computeVertexNormals(); add(bottle, paper, label, 0, (y0 + y1) / 2, 0).castShadow = false
  const black = gloss(0x232326), capped = kind === 'quescent' ? new THREE.MeshPhysicalMaterial({ color: 0xdfe2e5, metalness: 1, roughness: 0.14 }) : kind === 'splash' ? new THREE.MeshPhysicalMaterial({ color: 0xe6cf9c, metalness: 1, roughness: 0.2 }) : kind === 'eyfel' ? new THREE.MeshStandardMaterial({ color: 0xcaa57d, roughness: 0.6 }) : kind === 'pump' ? new THREE.MeshPhysicalMaterial({ color: 0xf3f3f1, roughness: 0.3, clearcoat: 0.3 }) : black
  add(bottle, new THREE.LatheGeometry(v2([...shape.cap].reverse()), 72), capped)
  if (kind === 'splash') add(bottle, new THREE.CylinderGeometry(0.21, 0.21, 0.04, 64), black, 0, 1.246, 0)
  if (!shape.reeds) add(bottle, new THREE.CylinderGeometry(0.012, 0.012, 1.1, 12), card, 0, 0.66, 0).castShadow = false
  const sticks = new THREE.Group(), pivot = shape.cap[1][1]; sticks.position.y = pivot; bottle.add(sticks)
  if (shape.reeds) {
    const reed = new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.85 }), up = new THREE.Vector3(0, 1, 0), depth = [0.07, -0.11, 0.1, -0.05, 0.12, -0.08]
    depth.forEach((z, i) => {
      const u = (i / 5 - 0.5) * 2, a = new THREE.Vector3(-u * 0.1, 0.08 - pivot, -z * 0.4), d = new THREE.Vector3(u * 0.42, shape.reeds! - pivot - Math.abs(u) * 0.12 - (i % 3) * 0.02, z).sub(a)
      const m = add(sticks, new THREE.CylinderGeometry(0.013, 0.013, d.length(), 14), reed); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(up, d.normalize())
    })
  }
  return {
    group, stand: kind === 'splash' ? 0.36 : 0.5,
    files: (s) => [`/images/range/${s.kind}-${s.key}-label.webp`, ...(shape.box ? [`/images/range/${s.kind}-${s.key}-box.webp`] : [])],
    dress(s, [l, b]) {
      label.map = l; face.map = b ?? null; label.needsUpdate = face.needsUpdate = true
      juice.color.set(s.liquid!); juice.emissive.set(s.liquid!)
      if (kind === 'pump') { const grey = s.key === 'lemon'; capped.color.set(grey ? 0x8b8f96 : 0xf3f3f1); capped.metalness = grey ? 0.7 : 0 }
      if (kind === 'ikeda') card.color.set({ berries: '#efeef0', peach: '#f3ece6', vanilla: '#eed9ae', pineapple: '#a9a236', cherry: '#4a1a22' }[s.key] ?? '#f4f3f0')
    },
    sway(lean) { sticks.rotation.z = lean * 0.12; sticks.rotation.x = Math.abs(lean) * 0.03 },
  }
}

/** A box and bottle on a stand. Picking another one spins the stand, with weight behind it. */
export function mountShowcase(host: HTMLElement, first: Scent, still: boolean): Showcase {
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous')
  const cache = new Map<string, Promise<THREE.Texture[]>>()
  const REST = 0.3, TURN = Math.PI * 2
  let yaw = REST, speed = 0, target = 0, drag = false, lastX = 0, lastT = 0, lean = 0, leanV = 0, before = 0
  let next: (() => void) | null = null, swapAt = 0, wanted = '', dressed = false, gone = false, px = 0, py = 0

  const stage = createStage(host, 26, (t, dt) => {
    if (!drag) {
      // A sprung turntable: it speeds up, coasts and settles instead of stopping dead.
      const rest = target + REST + (still ? 0 : Math.sin(t * 0.45) * 0.17)
      const steps = 4, h = dt / steps
      for (let i = 0; i < steps; i++) { speed += ((rest - yaw) * 13 - speed * 5.4) * h; yaw += speed * h }
    }
    if (Math.abs(hue.r - goal.r) + Math.abs(hue.g - goal.g) + Math.abs(hue.b - goal.b) > 0.004) { hue.lerp(goal, still ? 1 : Math.min(1, dt * 5)); paintWall() }
    if (next && yaw > swapAt) { next(); next = null }
    turn.rotation.y = yaw
    const push = (speed - before) / Math.max(dt, 0.008); before = speed
    for (let i = 0; i < 4; i++) { leanV += (-lean * 95 - leanV * 3.4 - push * 1.1) * (dt / 4); lean += leanV * (dt / 4) }
    lean = Math.max(-0.6, Math.min(0.6, lean))
    if (!still) props.forEach((p) => p.group.visible && p.sway(lean))
    // The camera drifts a little with the pointer, so near things pass in front of far ones.
    cx += (px - cx) * Math.min(1, dt * 3); cy += (py - cy) * Math.min(1, dt * 3)
    stage.camera.position.set(cx * 0.22, 0.45 + dist * 0.13 + cy * 0.12, dist); stage.camera.lookAt(0, 0.45, 0)
  }, (w, h) => {
    dist = Math.max(1.5, 1.3 / (w / h)) / 2 / Math.tan((26 * Math.PI) / 360)
  })
  let dist = 3.2, cx = 0, cy = 0
  const { scene, renderer } = stage
  renderer.localClippingEnabled = true
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  const dark = studioLight(renderer, scene, 0.62)
  const sun = new THREE.DirectionalLight(0xfff3e4, 1.9)
  sun.position.set(-1.2, 2.1, 1.8); sun.target.position.set(0, 0.3, 0); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 7; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.005
  Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1.1, bottom: -0.8, near: 0.4, far: 6 })
  scene.add(sun, sun.target)

  // The wall is part of the scene, so the glass has something to bend and tint.
  const paint = document.createElement('canvas'); paint.width = paint.height = 256
  const wall = new THREE.CanvasTexture(paint); wall.colorSpace = THREE.SRGBColorSpace; scene.background = wall
  const hue = new THREE.Color(), goal = new THREE.Color(), white = new THREE.Color(0xffffff), shade = new THREE.Color()
  function paintWall() {
    const g = paint.getContext('2d')!, css = (c: THREE.Color) => `#${c.getHexString()}`
    const back = g.createRadialGradient(100, 84, 8, 128, 110, 190)
    back.addColorStop(0, css(shade.copy(hue).lerp(white, 0.3))); back.addColorStop(0.5, css(hue)); back.addColorStop(1, css(shade.copy(hue).multiplyScalar(0.5)))
    g.fillStyle = back; g.fillRect(0, 0, 256, 256)
    const floor = g.createLinearGradient(0, 178, 0, 256)
    floor.addColorStop(0, 'rgba(255,255,255,0)'); floor.addColorStop(0.35, 'rgba(255,255,255,.16)'); floor.addColorStop(1, 'rgba(255,255,255,.05)')
    g.fillStyle = floor; g.fillRect(0, 178, 256, 78)
    wall.needsUpdate = true
  }
  const plaster = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.4 })
  const stand = add(scene, new THREE.LatheGeometry(v2([[0, 0], [0.97, 0], [0.988, -0.006], [0.998, -0.02], [1, -0.04], [1, -0.18], [0, -0.18]]).reverse(), 128), plaster)
  const ground = add(scene, new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.3 }), 0, -0.1, 0)
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false
  const foot = contactShadow(1.15, 1.15, 0.45); foot.position.y = -0.098; scene.add(foot)

  const turn = new THREE.Group(); scene.add(turn)
  const props = new Map<Scent['kind'], Prop>()
  const propFor = (k: Scent['kind']) => {
    let p = props.get(k)
    if (!p) { p = k === 'loris' ? loris() : k === 'spray' ? roomSpray() : k === 'tresbien' ? tresBien() : houseProp(k); p.group.visible = false; turn.add(p.group); props.set(k, p) }
    return p
  }
  function load(s: Scent) {
    const id = s.slug
    let p = cache.get(id)
    if (!p) {
      p = Promise.all(propFor(s.kind).files(s).map((u) => loader.loadAsync(u))).then((l) => l.map((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }))
      p.catch(() => cache.delete(id))
      cache.set(id, p)
    }
    return p
  }
  function dress(s: Scent, t: THREE.Texture[]) {
    const prop = propFor(s.kind)
    props.forEach((p) => { p.group.visible = p === prop })
    prop.dress(s, t); stand.scale.set(prop.stand, 0.56, prop.stand); foot.scale.setScalar(prop.stand / 0.516)
    goal.set(s.hex); if (!dressed) { hue.copy(goal); paintWall() }
    // The stand takes on some of the wall colour, as a painted one does.
    plaster.color.set(s.hex).lerp(new THREE.Color(0xf2efec), 0.62)
    turn.updateMatrixWorld(true); prop.sway(0); dressed = true
  }
  async function show(s: Scent) {
    if (s.slug === wanted) return
    wanted = s.slug
    const t = await load(s)
    if (gone || wanted !== s.slug) return
    if (still || !dressed) return dress(s, t)
    if (!next) { target += TURN; swapAt = target - TURN + REST + Math.PI * 0.75 }
    next = () => dress(s, t)
  }
  void show(first).catch(() => {})

  const down = (e: PointerEvent) => { drag = true; speed = 0; lastX = e.clientX; lastT = e.timeStamp; host.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => {
    const r = host.getBoundingClientRect()
    if (e.pointerType === 'mouse' && !still) { px = (e.clientX - r.left) / r.width - 0.5; py = (e.clientY - r.top) / r.height - 0.5 }
    if (!drag) return
    const d = (e.clientX - lastX) * 0.011, dt = Math.max(0.008, (e.timeStamp - lastT) / 1000)
    lastX = e.clientX; lastT = e.timeStamp; yaw += d; speed = Math.max(-9, Math.min(9, speed * 0.5 + (d / dt) * 0.5))
  }
  // Let go with a flick and it carries on round to the nearest full turn.
  const end = () => { if (drag) { drag = false; target = Math.round((yaw + speed * 0.3 - REST) / TURN) * TURN; if (next) swapAt = -Infinity } }
  const leave = () => { px = py = 0 }
  host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move); host.addEventListener('pointerleave', leave)
  host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end)
  return {
    show: (s) => void show(s).catch(() => {}),
    dispose() {
      gone = true
      host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerleave', leave)
      host.removeEventListener('pointerup', end); host.removeEventListener('pointercancel', end)
      cache.forEach((p) => p.then((l) => l.forEach((t) => t.dispose())).catch(() => {}))
      wall.dispose(); dark(); stage.dispose()
    },
  }
}
