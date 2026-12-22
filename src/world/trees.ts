import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { groundHeight, type TreeSpot } from './terrain'
import { fbm2, rng } from './noise'

/*
  A few trees around the lake. Each canopy is a cluster of spheres pushed
  out by noise so the silhouette is lumpy and organic, with light baked
  into the vertex colours: bright on top, dark underneath where little
  sky reaches. They cast soft shadows onto the ground.
*/

export const TREES: TreeSpot[] = [
  { x: -44, z: -103, r: 3.6 },
  { x: -34, z: -111, r: 3.0 },
  { x: -53, z: -119, r: 3.3 },
  { x: 58, z: -98, r: 3.5 },
  { x: 71, z: -106, r: 3.9 },
  { x: 24, z: -152, r: 4.3 },
  { x: 21, z: -58, r: 2.7 },
]

const top = new THREE.Color('#a9d769')
const mid = new THREE.Color('#5ca24b')
const under = new THREE.Color('#2c623a')
const toLight = new THREE.Vector3(0.35, 0.85, 0.4).normalize()

function canopy(seed: number) {
  const r = rng(seed)
  const parts: THREE.BufferGeometry[] = []
  const blobs = 7
  for (let i = 0; i < blobs; i++) {
    const radius = 1.9 + r() * 1.3
    const cx = (r() * 2 - 1) * 1.8
    const cy = 4.6 + r() * 2.6
    const cz = (r() * 2 - 1) * 1.6
    const g = mergeVertices(new THREE.IcosahedronGeometry(radius, 3))
    const pos = g.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k)
      const n = v.clone().normalize()
      // Displacement: push the surface in and out so it reads as leaves.
      const bump = fbm2(n.x * 2.2 + seed, n.z * 2.2 + n.y * 1.7, seed + i, 3) - 0.5
      v.addScaledVector(n, bump * radius * 0.55)
      pos.setXYZ(k, v.x + cx, v.y + cy, v.z + cz)
    }
    g.computeVertexNormals()
    parts.push(g)
  }
  const merged = mergeGeometries(parts)
  merged.computeBoundingBox()
  const box = merged.boundingBox!
  const pos = merged.attributes.position as THREE.BufferAttribute
  const nor = merged.attributes.normal as THREE.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  const n = new THREE.Vector3()
  for (let k = 0; k < pos.count; k++) {
    n.fromBufferAttribute(nor, k)
    const h = (pos.getY(k) - box.min.y) / (box.max.y - box.min.y)
    const light = Math.max(0, n.dot(toLight))
    const t = 0.55 * h + 0.45 * light
    if (t < 0.5) c.copy(under).lerp(mid, t * 2)
    else c.copy(mid).lerp(top, (t - 0.5) * 2)
    colors[k * 3] = c.r
    colors[k * 3 + 1] = c.g
    colors[k * 3 + 2] = c.b
  }
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return merged
}

export function buildTrees() {
  const group = new THREE.Group()
  const bark = new THREE.MeshLambertMaterial({ color: '#5b4637' })
  const leaves = new THREE.MeshLambertMaterial({ vertexColors: true })
  const trunk = new THREE.CylinderGeometry(0.28, 0.48, 4.6, 7)
  trunk.translate(0, 2.3, 0)
  TREES.forEach((spot, i) => {
    const tree = new THREE.Group()
    const t = new THREE.Mesh(trunk, bark)
    const c = new THREE.Mesh(canopy(101 + i * 13), leaves)
    for (const m of [t, c]) {
      m.castShadow = true
      m.receiveShadow = true
    }
    tree.add(t, c)
    const s = spot.r / 3.4
    tree.scale.setScalar(s)
    tree.position.set(spot.x, groundHeight(spot.x, spot.z) - 0.25, spot.z)
    tree.rotation.y = i * 1.7
    group.add(tree)
  })
  return group
}
