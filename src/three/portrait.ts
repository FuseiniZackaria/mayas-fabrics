import * as THREE from 'three'
import { createStage } from './stage'

/** Size of the photo she was cut from */
const RATIO = 736 / 1124

/** A woman in wax print, in relief, in front of a wall of the same cloth that moves in the air. */
export async function mountPortrait(host: HTMLElement, still: boolean, cancelled: () => boolean) {
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous')
  const [model, print, depth] = await Promise.all(['model', 'print', 'depth'].map((n) => loader.loadAsync(`/images/african-${n}.webp`)))
  const drop = () => [model, print, depth].forEach((t) => t.dispose())
  if (cancelled()) { drop(); return () => {} }

  let px = 0, py = 0, cx = 0, cy = 0, aim = 0, dist = 4
  const air = { uTime: { value: 0 } }
  const stage = createStage(host, 28, (t, dt) => {
    const k = Math.min(1, dt * 2.6)
    cx += (px - cx) * k; cy += (py - cy) * k
    const idle = still ? 0 : Math.sin(t * 0.42)
    air.uTime.value = still ? 2 : t
    figure.rotation.y = cx * 0.3 + idle * 0.07; figure.rotation.x = cy * 0.07
    shadow.position.x = figure.position.x + 0.13 - cx * 0.1 - idle * 0.02
    // Moving the camera slides the near figure across the far cloth.
    stage.camera.position.set(aim + cx * 0.34 + idle * 0.1, -cy * 0.12, dist); stage.camera.lookAt(aim, 0, -0.2)
  }, (w, h) => {
    const wide = w / h > 1.05
    dist = 1 / Math.tan((14 * Math.PI) / 180) // the view is 2 units high at the figure
    const half = w / h, tall = wide ? 2.2 : Math.min(2, (half * 2 * 1.02) / RATIO)
    figure.scale.setScalar(tall); shadow.scale.setScalar(tall * 1.03)
    figure.position.set(wide ? half * 0.46 : 0, wide ? 0.93 - tall / 2 : 0.97 - tall / 2, 0)
    shadow.position.y = figure.position.y - 0.05
    const r = Math.max(5.6, half * 2 + 2.6); wall.scale.set(r, 4.2, 1)
    print.repeat.set(r / 0.5, 4.2 / 0.5)
  })
  const { scene } = stage

  // The wall: four slow waves cross the cloth, and the light follows their slopes.
  print.colorSpace = THREE.SRGBColorSpace; print.wrapS = print.wrapT = THREE.RepeatWrapping; print.anisotropy = 8
  const cloth = new THREE.MeshPhysicalMaterial({ map: print, bumpMap: print, bumpScale: 0.6, roughness: 0.72, sheen: 0.35, sheenRoughness: 0.5 })
  cloth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, air)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
uniform float uTime;
vec3 wave(vec2 p) {
  vec3 o = vec3(0.);
  vec4 k[4]; k[0] = vec4(2.1, .5, .62, .100); k[1] = vec4(-1.2, 1.6, .48, .070); k[2] = vec4(4.4, -.9, .9, .034); k[3] = vec4(1.1, 3.4, .75, .024);
  for (int i = 0; i < 4; i++) { float a = dot(p, k[i].xy) + uTime * k[i].z + float(i) * 1.7; o += vec3(cos(a) * k[i].xy * k[i].w, sin(a) * k[i].w); }
  return o;
}`)
      .replace('#include <beginnormal_vertex>', 'vec2 wp = (modelMatrix * vec4(position, 1.)).xy; vec3 wv = wave(wp);\nvec3 objectNormal = normalize(vec3(-wv.xy * vec2(modelMatrix[0][0], modelMatrix[1][1]), 1.));')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + vec3(0., 0., wv.z);')
  }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 150, 90), cloth); wall.position.z = -0.75; scene.add(wall)
  scene.add(new THREE.HemisphereLight(0xfff2e2, 0x6a5a70, 1.5))
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6); key.position.set(2.2, 1.8, 2.1); scene.add(key)
  // The violet lamp from the original photo
  const lamp = new THREE.PointLight(0x5a3cff, 5, 5, 1.6); lamp.position.set(-1.6, -0.9, 0.35); scene.add(lamp)

  // Her: the photo itself, untouched, laid over a shallow relief so she has real depth as the view moves.
  model.colorSpace = THREE.SRGBColorSpace; model.anisotropy = 8
  const shape = new THREE.PlaneGeometry(RATIO, 1, 140, 210)
  const c = document.createElement('canvas'), im = depth.image as HTMLImageElement; c.width = im.width; c.height = im.height
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height).data, pos = shape.attributes.position, uv = shape.attributes.uv
  const at = (x: number, y: number) => d[(Math.min(c.height - 1, y) * c.width + Math.min(c.width - 1, x)) * 4] / 255
  for (let i = 0; i < pos.count; i++) {
    const x = uv.getX(i) * (c.width - 1), y = (1 - uv.getY(i)) * (c.height - 1), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b
    pos.setZ(i, ((at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v) * 0.17)
  }
  const figure = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map: model, transparent: true, toneMapped: false })); figure.renderOrder = 2; scene.add(figure)

  // Her soft shadow on the cloth
  const sc = document.createElement('canvas'); sc.width = 184; sc.height = 281
  const sg = sc.getContext('2d')!; sg.filter = 'blur(9px) brightness(0)'; sg.drawImage(model.image as HTMLImageElement, 14, 14, 156, 253)
  const shade = new THREE.CanvasTexture(sc)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(RATIO, 1), new THREE.MeshBasicMaterial({ map: shade, transparent: true, opacity: 0.62, depthWrite: false, depthTest: false })); shadow.position.z = -0.42; shadow.renderOrder = 1; scene.add(shadow)

  const move = (e: PointerEvent) => { if (still) return; const r = host.getBoundingClientRect(); px = ((e.clientX - r.left) / r.width - 0.5) * 2; py = ((e.clientY - r.top) / r.height - 0.5) * 2 }
  const rest = () => { px = py = 0 }
  const zone = host.parentElement ?? host
  zone.addEventListener('pointermove', move); zone.addEventListener('pointerleave', rest); zone.addEventListener('pointerup', rest); zone.addEventListener('pointercancel', rest)
  return () => {
    zone.removeEventListener('pointermove', move); zone.removeEventListener('pointerleave', rest); zone.removeEventListener('pointerup', rest); zone.removeEventListener('pointercancel', rest)
    stage.dispose(); drop()
  }
}
