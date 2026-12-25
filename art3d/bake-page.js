import * as THREE from 'three';
import '@fontsource/saira-condensed/800.css';
import { makeMaterials } from './kit.js';
import { build, partsOf } from './modules.js';
import { drawSheet } from './debug.js';
import { LEG_RIGS } from '../src/shared/atlas';
import { getModule } from '../src/shared/catalog';

const PPM = 96, SS = 2, YAW = 0.22, PAGE = 2048, PAD = 3;
// horizontal / vertical fit into the catalog box (keeps overhang within 15%); weapons undo the yaw foreshortening
const FIT = {
  torso_light: [0.86, 0.98], torso_mid: [0.94, 1], torso_heavy: [0.93, 1], thruster_jump: [0.9, 1], thruster_heavy: [0.94, 1], thruster_wing: [0.98, 0.94],
  sns_basic: [0.96, 1], sns_tac: [0.89, 1], wpn_auto: [1.025, 1], wpn_rail: [1.025, 1], wpn_missile: [1.025, 1], wpn_blade: [1.025, 0.98],
};
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
{
  const env = new THREE.Scene(); env.background = new THREE.Color(0x1c2b38);
  for (const [c, i, x, y, z, w, h] of [[0xe8f2ff, 3.2, 6, 26, 16, 34, 14], [0x58c8ff, 3.5, -30, 8, -6, 10, 24], [0x58c8ff, 2.6, 30, 10, -8, 10, 24], [0xffb47a, 0.9, 0, -20, 14, 30, 10], [0xffffff, 0.9, 0, 6, 34, 24, 8]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  }
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.03).texture;
}
scene.add(new THREE.HemisphereLight(0xc4ddf2, 0x1c1a1c, 0.55));
const light = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); return l; };
const key = light(0xfff6ea, 3.2, 2.5, 9, 6);
key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.012;
Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1, far: 30 });
light(0x63ccff, 4.2, -7, 4, -4);
light(0x8fdcff, 3.0, 8, 5, -5);
light(0xffd9b8, 0.5, -4, -1, 8);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
camera.position.set(0, 0, 30);

let materials;
const sprites = new Map(); // key -> {entry, canvas}
const keyOf = (e) => `${e.moduleId}/${e.part}/${e.team}/${e.facing}`;
const round = (v) => Math.round(v * 10000) / 10000;

function render(id, part, team, facing) {
  const shade = id.startsWith('torso_') ? getModule(id).halfH : 0;
  const root = new THREE.Group(), model = new THREE.Group();
  root.add(model);
  const info = build(model, materials[team], id, part, team);
  const [sx, sy] = FIT[id] ?? [1, 1];
  model.scale.set(sx, sy, 1);
  root.rotation.y = facing > 0 ? -YAW : Math.PI + YAW;
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(root);
  // origin lands exactly on output pixel (left, top)
  const left = Math.ceil(-bb.min.x * PPM) + 3, right = Math.ceil(bb.max.x * PPM) + 3;
  const top = Math.ceil(bb.max.y * PPM) + 3, bottom = Math.ceil(-bb.min.y * PPM) + 3;
  const W = left + right, H = top + bottom;
  Object.assign(camera, { left: -left / PPM, right: right / PPM, top: top / PPM, bottom: -bottom / PPM });
  camera.updateProjectionMatrix();
  renderer.setSize(W * SS, H * SS, false);
  scene.add(root);
  renderer.render(scene, camera);
  scene.remove(root);
  root.traverse((o) => o.geometry?.dispose());

  const gl = renderer.getContext(), src = new Uint8Array(W * SS * H * SS * 4);
  gl.readPixels(0, 0, W * SS, H * SS, gl.RGBA, gl.UNSIGNED_BYTE, src);
  const img = new ImageData(W, H), d = img.data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const o = ((H * SS - 1 - (y * SS + j)) * W * SS + x * SS + i) * 4; // GL rows are bottom-up, premultiplied
      r += src[o]; g += src[o + 1]; b += src[o + 2]; a += src[o + 3];
    }
    const alpha = a / (SS * SS);
    if (alpha < 6) continue;
    const o = (y * W + x) * 4;
    // torsos: darker lower half, so the broad plates read as volume
    if (shade && (id === 'torso_heavy' || (top - y) / PPM > -0.6 * shade)) { const k = 1 - 0.26 * Math.min(1, Math.max(0, ((y - top) / PPM + 0.1) / (0.7 * shade))); r *= k; g *= k; b *= k; }
    d[o] = Math.min(255, (r * 255) / a); d[o + 1] = Math.min(255, (g * 255) / a); d[o + 2] = Math.min(255, (b * 255) / a); d[o + 3] = alpha;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').putImageData(img, -x0, -y0);

  // metre points relative to the pivot, through the same transform and camera (ortho: world x, y are screen axes)
  const project = ([x, y]) => { const v = new THREE.Vector3(x, y, 0).applyMatrix4(model.matrixWorld); return { x: round(v.x), y: round(v.y) }; };
  const entry = { moduleId: id, part, team, facing, pivot: { x: left - x0, y: top - y0 }, size: { w: w / PPM, h: h / PPM } };
  if (id.startsWith('legs_')) entry.joint = { x: 0, y: 0 };
  if (info.end) entry.end = project(info.end);
  if (info.muzzle) entry.muzzle = info.muzzle.map(project);
  if (info.nozzle) entry.nozzle = info.nozzle.map(project);
  sprites.set(keyOf(entry), { entry, canvas: c });
}

window.init = async () => {
  await document.fonts.load('800 100px "Saira Condensed"');
  materials = makeMaterials();
};
window.bakeModule = (id) => {
  for (const part of partsOf(id)) for (const team of [0, 1]) for (const facing of [1, -1]) render(id, part, team, facing);
};

/** Cuts an existing atlas back into sprites (for --only). */
window.seedSprites = async (manifest, urls) => {
  const pages = await Promise.all(urls.map(async (u) => createImageBitmap(await (await fetch(u)).blob())));
  for (const { page, frame: f, ...entry } of manifest.entries) {
    const c = new OffscreenCanvas(f.w, f.h);
    c.getContext('2d').drawImage(pages[page], f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    sprites.set(keyOf(entry), { entry, canvas: c });
  }
};

window.pack = () => {
  const list = [...sprites.values()].sort((a, b) => b.canvas.height - a.canvas.height || keyOf(a.entry).localeCompare(keyOf(b.entry)));
  const pages = [[]], heights = [0];
  let x = PAD, y = PAD, row = 0;
  for (const s of list) {
    const { width: w, height: h } = s.canvas;
    if (x + w + PAD > PAGE) { x = PAD; y += row + PAD; row = 0; }
    if (y + h + PAD > PAGE) { pages.push([]); heights.push(0); x = PAD; y = PAD; row = 0; }
    const p = pages.length - 1;
    pages[p].push({ s, x, y });
    heights[p] = Math.max(heights[p], y + h + PAD);
    x += w + PAD; row = Math.max(row, h);
  }
  const entries = [], images = pages.map((items, p) => {
    const c = document.createElement('canvas'); c.width = PAGE; c.height = heights[p];
    const g = c.getContext('2d');
    for (const { s, x, y } of items) {
      g.drawImage(s.canvas, x, y);
      entries.push({ ...s.entry, page: p, frame: { x, y, w: s.canvas.width, h: s.canvas.height } });
    }
    return { url: c.toDataURL('image/webp', 1), w: c.width, h: c.height }; // quality 1 = lossless in Chromium
  });
  entries.sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
  return { manifest: { version: 1, ppm: PPM, pages: images.map((_, i) => `atlas-${i}.webp`), entries, legs: LEG_RIGS }, images };
};

window.drawSheet = drawSheet;
window.ready = true;
