import * as THREE from 'three'

/** A photo studio made of soft light panels. Glass, metal and gloss need something real to reflect. */
export function studioLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene, strength: number) {
  const room = new THREE.Scene(), made: { dispose: () => void }[] = []
  const box = new THREE.BoxGeometry(8, 6, 8), wall = new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: 0x343230 })
  room.add(new THREE.Mesh(box, wall)); made.push(box, wall)
  const panel = (w: number, h: number, x: number, y: number, z: number, power: number, tint = 0xffffff) => {
    const g = new THREE.PlaneGeometry(w, h), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide })
    const p = new THREE.Mesh(g, m); p.position.set(x, y, z); p.lookAt(0, 0.3, 0); room.add(p); made.push(g, m)
  }
  panel(1.7, 3.6, -3.3, 0.9, 1.9, 9, 0xfff6ea)   // tall window on the left
  panel(0.7, 3.4, 3.4, 0.5, 1.2, 6, 0xeef3ff)    // narrow strip on the right
  panel(3.4, 1.7, 0, 2.9, 0.6, 5)                // overhead
  panel(2.6, 0.5, 0.4, 0.2, -3.6, 3)             // glow behind, for the edges
  panel(2.6, 2.2, 1.5, 1.9, 3.6, 2.6)            // soft light over the shoulder
  panel(1, 2.8, -1.6, 0, 3.7, 0.9)               // faint one beside the camera
  panel(7, 7, 0, -2.7, 0, 0.75, 0xf4e9df)        // light bouncing off the floor
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(room, 0.012)
  pm.dispose(); made.forEach((x) => x.dispose())
  scene.environment = env.texture; scene.environmentIntensity = strength
  return () => env.dispose()
}

/** The soft dark patch right under a thing that touches the table */
export function contactShadow(w: number, d: number, strength: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d')!
  g.filter = 'blur(12px)'; g.fillStyle = '#000'; g.fillRect(28, 28, 72, 72)
  const map = new THREE.CanvasTexture(c)
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.78, d * 1.78), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: strength, depthWrite: false, toneMapped: false }))
  m.rotation.x = -Math.PI / 2; m.position.y = 0.0015; m.renderOrder = -1
  return m
}
