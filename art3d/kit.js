import * as THREE from 'three';

export const TEAM = [0xff9c3a, 0x46d6ff];
let seed = 7;
export const reseed = () => { seed = 7; };
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function canvas(n, fn, color = true) {
  const c = document.createElement('canvas'); c.width = c.height = n; fn(c.getContext('2d'), n);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Coarse panel map: one tile is about 1.2 m, so lines stay near 2 px at 96 ppm.
function panels() {
  reseed();
  const rects = [[0, 0, 160, 110], [160, 0, 96, 170], [0, 110, 90, 146], [90, 170, 166, 86]];
  const map = canvas(256, (g, n) => {
    g.fillStyle = '#d4d8dd'; g.fillRect(0, 0, n, n);
    for (const [x, y, w, h] of rects) {
      const v = R() - 0.5; g.fillStyle = v > 0 ? `rgba(255,255,255,${v * 0.45})` : `rgba(0,0,0,${-v * 0.3})`; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(8,10,14,.55)'; g.lineWidth = 3; g.strokeRect(x, y, w, h);
      g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    }
    for (let i = 0; i < 70; i++) {
      const x = R() * n, y = R() * n, r = 8 + R() * 26, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, i % 3 ? 'rgba(20,18,20,.2)' : 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 60; i++) {
      const x = R() * n, y = R() * n; g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,.4)' : 'rgba(30,22,16,.4)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + R() * 22 - 11, y + R() * 8 - 4); g.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const x = R() * n, y = R() * n, l = 14 + R() * 40, gr = g.createLinearGradient(x, y, x, y + l);
      gr.addColorStop(0, 'rgba(40,28,16,.28)'); gr.addColorStop(1, 'rgba(40,28,16,0)'); g.fillStyle = gr; g.fillRect(x, y, 4 + R() * 5, l);
    }
  });
  map.repeat.set(0.85, 0.85);
  return map;
}

export function makeMaterials() {
  const map = panels();
  const metal = (color, o = {}) => new THREE.MeshStandardMaterial({ color, map, metalness: 0.55, roughness: 0.44, envMapIntensity: 0.6, ...o });
  const flat = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const hazard = canvas(64, (g) => {
    g.fillStyle = '#e0ab1c'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#111418';
    for (let x = -64; x < 128; x += 64) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 32, 64); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0); g.fill(); }
  });
  const base = {
    hull: metal(0xa3b0c0), dark: metal(0x556174), frame: metal(0x333b46, { map: null, roughness: 0.42 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.95, roughness: 0.25 }),
    rivet: new THREE.MeshStandardMaterial({ color: 0xc3ccd6, metalness: 0.8, roughness: 0.35 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.8 }),
    cyan: flat(0x7ae9ff), white: flat(0xf2fdff), red: flat(0xff4a32),
    hazard,
  };
  return TEAM.map((c) => ({
    ...base,
    paint: metal(c, { metalness: 0.08, roughness: 0.5, envMapIntensity: 0.3, emissive: new THREE.Color(c).multiplyScalar(c === 0xff9c3a ? 0.24 : 0.12) }),
    glow: flat(new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.14)),
    edge: flat(c),
  }));
}

export function add(p, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = o.receiveShadow = true; p.add(o); return o;
}
/** Bevelled armour plate from a side profile, depth d, centred on z. */
export function plate(p, pts, d, mat, z = 0, bevel = 0.035) {
  const s = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1])));
  const b = Math.min(bevel, d * 0.24);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, d - 2 * b), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return add(p, g, mat, 0, 0, z);
}
export function box(p, w, h, d, mat, x = 0, y = 0, z = 0, rz = 0) {
  const c = Math.min(w, h) * 0.2, a = w / 2, b = h / 2;
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = rz; p.add(g);
  plate(g, [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]], d, mat);
  return g;
}
export function cyl(p, r, len, mat, x = 0, y = 0, z = 0, axis = 'z', seg = 24) {
  return add(p, new THREE.CylinderGeometry(r, r, len, seg), mat, x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0);
}
export function rod(p, a, b, r, mat) {
  const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), d = v.clone().sub(u);
  const o = add(p, new THREE.CylinderGeometry(r, r, d.length(), 10), mat);
  o.position.copy(u).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o;
}
export const sides = (fn) => { fn(1); fn(-1); };
/** Rivets on both side faces at |z|. */
export function rivets(p, M, pts, z, r = 0.024) {
  for (const [x, y] of pts) sides((s) => cyl(p, r, 0.04, M.rivet, x, y, s * z, 'z', 8));
}
export function joint(p, M, x, y, r, len) {
  cyl(p, r, len, M.frame, x, y, 0);
  cyl(p, r * 0.68, len + 0.05, M.dark, x, y, 0);
  cyl(p, r * 0.22, len + 0.1, M.hull, x, y, 0);
}
export function stripes(p, M, w, h, x, y, z, rz = 0) {
  sides((s) => {
    const t = M.hazard.clone(); t.repeat.set(w / 0.17, 1); t.needsUpdate = true;
    add(p, new THREE.BoxGeometry(w, h, 0.03), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.2 }), x, y, s * z, 0, 0, rz);
  });
}
/** Glowing slit in a dark recess, both sides. */
export function slit(p, M, w, h, x, y, z, mat = M.glow, rz = 0) {
  sides((s) => {
    add(p, new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03), M.black, x, y, s * z, 0, 0, rz);
    add(p, new THREE.BoxGeometry(w, h, 0.03), mat, x, y, s * (z + 0.012), 0, 0, rz);
  });
}
export function vent(p, M, x, y, z, w, n, gap = 0.085) {
  sides((s) => {
    add(p, new THREE.BoxGeometry(w + 0.08, n * gap + 0.04, 0.03), M.black, x, y - (n - 1) * gap / 2, s * z);
    for (let i = 0; i < n; i++) add(p, new THREE.BoxGeometry(w, gap * 0.48, 0.05), M.rivet, x, y - i * gap + 0.01, s * (z + 0.02), s * 0.5);
  });
}
export function decal(p, text, size, x, y, z) {
  const t = canvas(128, (g) => {
    g.fillStyle = '#f4f7fa'; g.strokeStyle = '#0c1014'; g.lineWidth = 12; g.font = '800 104px "Saira Condensed", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText(text, 64, 68); g.fillText(text, 64, 68);
  });
  const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, alphaTest: 0.05 });
  sides((s) => { add(p, new THREE.PlaneGeometry(size, size), mat, x, y, s * z, 0, s > 0 ? 0 : Math.PI).castShadow = false; });
}
/** Nozzle bell pointing down; (x, y) is the exit centre. */
export function bell(p, M, x, y, r, h, z = 0) {
  add(p, new THREE.CylinderGeometry(r * 0.66, r, h, 24, 1, true), M.chrome, x, y + h / 2, z).material.side = THREE.DoubleSide;
  cyl(p, r * 0.72, h * 0.3, M.frame, x, y + h * 0.95, z, 'y');
  cyl(p, r * 1.06, h * 0.16, M.dark, x, y + h * 0.08, z, 'y');
  cyl(p, r * 0.8, 0.02, M.black, x, y + h * 0.12, z, 'y');
}
