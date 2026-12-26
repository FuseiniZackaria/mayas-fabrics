import * as THREE from 'three'

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  dispose: () => void
}

/** Shared set-up: sizes the canvas, draws only while it is on screen, and cleans up after itself. */
export function createStage(host: HTMLElement, fov: number, onFrame: (t: number, dt: number) => void, onSize: (w: number, h: number) => void): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  const el = renderer.domElement
  el.style.cssText = 'display:block;width:100%;height:100%'
  el.setAttribute('aria-hidden', 'true')
  host.appendChild(el)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100)

  let raf = 0, last = 0, clock = 0, visible = false
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now; clock += dt
    onFrame(clock, dt)
    renderer.render(scene, camera)
    raf = visible ? requestAnimationFrame(loop) : 0
  }
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(loop) }
  })
  io.observe(host)
  const size = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    onSize(w, h)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(size)
  ro.observe(host)
  queueMicrotask(size)

  return {
    renderer, scene, camera,
    dispose() {
      visible = false
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        for (const mat of ([] as THREE.Material[]).concat(m.material ?? [])) {
          ;(mat as THREE.MeshStandardMaterial).map?.dispose()
          mat.dispose()
        }
      })
      renderer.dispose()
      renderer.forceContextLoss()
      el.remove()
    },
  }
}
