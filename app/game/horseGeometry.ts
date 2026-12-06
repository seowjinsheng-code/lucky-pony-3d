import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// One continuous barrel, with a tucked abdomen, fuller rib cage and rounded croup.
export function horseBarrel() {
  const profile = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-1.62, 0.025, 0.025),
      new THREE.Vector3(-1.4, 0.43, 0.43),
      new THREE.Vector3(-1.03, 0.66, 0.62),
      new THREE.Vector3(-0.45, 0.6, 0.63),
      new THREE.Vector3(0.2, 0.66, 0.64),
      new THREE.Vector3(0.77, 0.71, 0.55),
      new THREE.Vector3(1.16, 0.48, 0.37),
      new THREE.Vector3(1.31, 0.025, 0.025),
    ],
    false,
    "catmullrom",
    0.35,
  );
  const vertices: number[] = [],
    indices: number[] = [];
  const rings = 48,
    sides = 32;
  for (let i = 0; i <= rings; i++) {
    const p = profile.getPoint(i / rings);
    const center =
      2.12 +
      0.12 * Math.exp(-(((p.x - 0.72) / 0.5) ** 2)) +
      0.045 * Math.exp(-(((p.x + 1.1) / 0.5) ** 2));
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      vertices.push(
        p.x,
        center + Math.cos(a) * Math.max(0.015, p.y),
        Math.sin(a) * Math.max(0.015, p.z),
      );
      if (i < rings && j < sides) {
        const k = i * (sides + 1) + j,
          n = k + sides + 1;
        indices.push(k, k + 1, n, k + 1, n + 1, n);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  // Weld the duplicated ring-closing vertices so normals are continuous along
  // the spine instead of leaving a hard shading seam.
  const welded = mergeVertices(g);
  welded.computeVertexNormals();
  return welded;
}

// Tapered continuous skin between joint centers; rounded joints cover the seams.
export function limbSkin(length: number, radii: number[]) {
  const curve = new THREE.CatmullRomCurve3(
    radii
      .map(
        (r, i) => new THREE.Vector3(r, (-length * i) / (radii.length - 1), 0),
      )
      .reverse(),
    false,
    "catmullrom",
    0.25,
  );
  return new THREE.LatheGeometry(
    curve
      .getPoints(12)
      .map((p) => new THREE.Vector2(Math.max(0.035, p.x), p.y)),
    16,
  );
}

export function hoofShape() {
  const g = new THREE.CylinderGeometry(0.13, 0.18, 0.23, 16, 1);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      x = p.getX(i);
    p.setX(i, Math.max(-0.13, x * 1.12 + (0.045 * (0.115 - y)) / 0.23));
    p.setZ(i, p.getZ(i) * 0.89);
  }
  g.computeVertexNormals();
  return g;
}
