import * as THREE from 'three';
import { add, plate, box, cyl, rod, sides, rivets, joint, stripes, slit, vent, decal, bell } from './kit.js';
import { getModule } from '../src/shared/catalog';
import { LEG_RIGS } from '../src/shared/atlas';

// Every builder works in metres, facing +x, origin = sprite pivot. Returns {muzzle, nozzle, end}.

/** Solid waist column from the box bottom up to the chest, plus a slim yoke whose end bosses sit at the quad hips. */
function hips(g, M, hh, top, w, reach, d) {
  const y = -hh;
  plate(g, [[-w, y], [w, y], [w * 1.08, y + 0.14], [w * 0.62, y + 0.24], [w * 0.7, top], [-w * 0.7, top], [-w * 0.62, y + 0.24], [-w * 1.08, y + 0.14]], d, M.hull);
  for (let r = y + 0.29; r < top - 0.04; r += 0.1) box(g, w * 1.5, 0.045, d + 0.06, M.frame, 0, r);
  plate(g, [[-reach, y + 0.03], [-reach + 0.05, y], [reach - 0.05, y], [reach, y + 0.03], [reach - 0.04, y + 0.14], [w, y + 0.2], [-w, y + 0.2], [-reach + 0.04, y + 0.14]], d * 0.5, M.frame, 0, 0.02);
  sides((s) => rod(g, [-reach + 0.08, y + 0.14, s * d * 0.26], [reach - 0.08, y + 0.14, s * d * 0.26], 0.018, M.rivet));
  for (const x of [-reach, reach]) joint(g, M, x, y + 0.085, 0.085, d * 0.56);
}
/** Compact hull-toned waist for the smaller torsos, narrowing from the box bottom into the chest. */
function waistBlock(g, M, hh, top, w, d) {
  const y = -hh;
  plate(g, [[-w, y + 0.03], [-w + 0.05, y], [w - 0.05, y], [w, y + 0.03], [w * 0.9, y + 0.15], [w * 0.6, top], [-w * 0.6, top], [-w * 0.9, y + 0.15]], d, M.hull);
  box(g, w * 1.55, 0.04, d + 0.05, M.frame, 0, y + 0.18);
  plate(g, [[w * 0.3, y + 0.03], [w * 0.82, y + 0.03], [w * 0.7, y + 0.14], [w * 0.36, y + 0.14]], d + 0.07, M.paint, 0, 0.015);
  stripes(g, M, w * 0.8, 0.07, -w * 0.36, y + 0.085, d / 2 + 0.012);
}
/** Lit upper edges, shadowed lower edges and a few paint chips on a plate face at |z|. */
function wear(g, M, top, bottom, chips, z) {
  const line = (pts, mat, r) => sides((s) => { for (let i = 1; i < pts.length; i++) rod(g, [...pts[i - 1], s * z], [...pts[i], s * z], r, mat); });
  line(top, M.rivet, 0.018);
  line(bottom, M.black, 0.022);
  for (const [x, y, k] of chips) sides((s) => plate(g, [[x, y], [x + 0.09 * k, y + 0.012], [x + 0.05 * k, y - 0.025], [x + 0.02 * k, y - 0.05]], 0.012, M.rivet, s * z, 0.002));
}

function torso_light(g, M, num) {
  hardware(g, M, 0.7, 0.8);
  waistBlock(g, M, 0.8, -0.34, 0.5, 0.6);
  plate(g, [[-0.5, -0.38], [0.12, -0.46], [0.74, -0.02], [0.68, 0.2], [0.24, 0.62], [-0.44, 0.68], [-0.66, 0.24]], 0.66, M.hull, 0, 0.07);
  plate(g, [[0.06, -0.4], [0.62, -0.04], [0.56, 0.06], [-0.04, -0.14]], 0.72, M.dark);
  plate(g, [[0.04, 0.26], [0.82, 0.02], [0.72, 0.28], [0.26, 0.72], [-0.06, 0.74]], 0.56, M.paint);
  sides((s) => {
    plate(g, [[-0.62, 0.34], [-0.5, 0.66], [-0.02, 0.74], [0.18, 0.46], [-0.14, 0.2]], 0.18, M.dark, s * 0.4);
    plate(g, [[-0.82, 0.92], [-0.34, 0.88], [0.1, 0.68], [-0.28, 0.64], [-0.56, 0.68]], 0.1, M.paint, s * 0.48, 0.02);
  });
  decal(g, num, 0.36, -0.2, 0.39, 0.52);
  vent(g, M, -0.28, 0.06, 0.34, 0.3, 3);
  slit(g, M, 0.26, 0.055, 0.34, 0.14, 0.4, M.glow, -0.28);
  rivets(g, M, [[-0.48, 0.0], [-0.02, -0.3], [0.32, -0.08], [-0.46, 0.54]], 0.34);
  stripes(g, M, 0.34, 0.08, -0.16, -0.3, 0.35, -0.08);
  wear(g, M, [[-0.62, 0.25], [-0.44, 0.6]], [[-0.46, -0.34], [0.1, -0.42], [0.6, -0.08]], [[-0.5, 0.18, 0.9], [0.2, -0.2, 0.8]], 0.335);
}

function torso_mid(g, M, num) {
  hardware(g, M, 0.9, 1.0);
  waistBlock(g, M, 1.0, -0.48, 0.48, 0.74);
  plate(g, [[-0.7, -0.52], [0.22, -0.58], [0.84, -0.2], [0.94, 0.3], [0.6, 0.8], [-0.6, 0.86], [-0.92, 0.4]], 0.94, M.hull, 0, 0.08);
  plate(g, [[0.14, -0.55], [0.82, -0.2], [0.9, 0.06], [0.2, -0.12]], 1.02, M.dark);
  plate(g, [[0.34, 0.46], [1.02, 0.3], [0.78, 0.82], [0.28, 0.98], [0.16, 0.7]], 0.82, M.paint);
  box(g, 0.56, 0.16, 0.6, M.frame, 0, 0.9);
  plate(g, [[-0.98, -0.2], [-0.66, -0.4], [-0.6, 0.45], [-0.95, 0.4]], 0.7, M.dark);
  sides((s) => {
    plate(g, [[-0.78, 0.18], [-0.66, 0.72], [-0.14, 0.92], [0.4, 0.74], [0.5, 0.3], [0.22, 0.06], [-0.46, -0.02]], 0.26, M.hull, s * 0.54);
    plate(g, [[-0.82, 0.56], [-0.66, 0.94], [-0.16, 1.1], [0.46, 0.92], [0.56, 0.62], [-0.1, 0.74]], 0.34, M.paint, s * 0.55);
  });
  decal(g, num, 0.5, -0.2, 0.4, 0.69);
  stripes(g, M, 0.55, 0.09, -0.12, 0.12, 0.68, 0.08);
  slit(g, M, 0.07, 0.07, 0.26, 0.5, 0.69);
  slit(g, M, 0.3, 0.055, 0.5, 0.16, 0.49, M.glow, -0.12);
  vent(g, M, -0.3, -0.13, 0.48, 0.42, 4);
  rivets(g, M, [[-0.56, -0.38], [0.14, -0.4], [0.6, -0.18], [-0.56, 0.68], [-0.62, 0.3]], 0.69);
  plate(g, [[0.62, 0.2], [0.98, 0.18], [0.92, 0.3], [0.66, 0.34]], 0.9, M.dark);
  wear(g, M, [[-0.87, 0.4], [-0.6, 0.8]], [[-0.68, -0.48], [0.2, -0.54], [0.8, -0.2]], [[-0.62, -0.1, 1], [0.5, -0.02, 1.2], [-0.02, -0.4, 0.8]], 0.475);
}

function torso_heavy(g, M, num) {
  hardware(g, M, 1.2, 1.25);
  plate(g, [[-0.78, -1.25], [0.78, -1.25], [0.88, -1.1], [0.7, -0.94], [-0.7, -0.94], [-0.88, -1.1]], 0.94, M.dark, 0, 0.06);
  stripes(g, M, 1.2, 0.11, 0, -1.11, 0.48);
  hips(g, M, 1.25, -0.66, 0.68, 1.01, 0.9);
  plate(g, [[-1.12, -0.68], [0.62, -0.76], [1.24, -0.34], [1.28, 0.58], [0.86, 1.02], [-0.96, 1.08], [-1.32, 0.48]], 1.3, M.hull, 0, 0.1);
  plate(g, [[0.48, -0.78], [1.3, -0.3], [1.34, -0.04], [0.5, -0.3]], 1.4, M.dark);
  plate(g, [[0.62, 0.54], [1.38, 0.44], [1.3, 0.82], [0.9, 1.14], [0.5, 1.1]], 1.14, M.paint);
  box(g, 0.8, 0.2, 0.8, M.frame, 0, 1.12);
  for (const x of [-1.14, -0.86]) { cyl(g, 0.11, 0.7, M.dark, x, 1.02, 0, 'y'); cyl(g, 0.135, 0.09, M.frame, x, 1.36, 0, 'y'); cyl(g, 0.135, 0.07, M.chrome, x, 1.14, 0, 'y'); }
  sides((s) => {
    plate(g, [[-1.04, 0.12], [-0.96, 0.98], [-0.5, 1.2], [0.5, 1.14], [0.74, 0.7], [0.64, 0.06], [-0.7, -0.06]], 0.3, M.dark, s * 0.72);
    plate(g, [[-1.1, 0.7], [-0.98, 1.17], [-0.52, 1.38], [0.52, 1.32], [0.82, 0.92], [0.76, 0.66], [-0.2, 0.84]], 0.42, M.paint, s * 0.74, 0.06);
    plate(g, [[-1.14, -0.5], [-0.62, -0.56], [-0.56, -0.1], [-1.2, 0.0]], 0.18, M.paint, s * 0.67);
  });
  decal(g, num, 0.66, -0.36, 0.42, 0.89);
  stripes(g, M, 0.86, 0.12, -0.22, 0.04, 0.89);
  slit(g, M, 0.09, 0.09, 0.3, 0.58, 0.89);
  slit(g, M, 0.09, 0.09, 0.48, 0.58, 0.89);
  sides((s) => {
    cyl(g, 0.34, 0.08, M.frame, 0.56, -0.28, s * 0.67);
    add(g, new THREE.TorusGeometry(0.27, 0.05, 10, 28), M.chrome, 0.56, -0.28, s * 0.72);
    cyl(g, 0.2, 0.03, M.glow, 0.56, -0.28, s * 0.72);
    for (let i = 0; i < 3; i++) add(g, new THREE.BoxGeometry(0.46, 0.04, 0.04), M.frame, 0.56, -0.28, s * 0.75, 0, 0, (i * Math.PI) / 3);
  });
  vent(g, M, -0.3, -0.22, 0.66, 0.5, 5);
  rivets(g, M, [[-0.96, -0.62], [0.1, -0.66], [1.1, 0.14], [1.1, 0.34], [-0.9, 0.84], [0.5, 0.94]], 0.9, 0.032);
  wear(g, M, [[-1.27, 0.46], [-0.98, 1.0]], [[-1.08, -0.64], [0.58, -0.72], [1.18, -0.34]], [[-1.14, -0.02, 1.4], [0.82, 0.36, 1.3], [0.9, -0.34, 1], [-0.7, -0.5, 1.2], [0.0, -0.1, 1]], 0.66);
  // raised side armour breaks up the broad flank
  sides((s) => {
    plate(g, [[0.82, -0.06], [1.2, -0.08], [1.2, 0.46], [0.96, 0.5], [0.8, 0.34]], 0.12, M.hull, s * 0.68, 0.045);
    plate(g, [[-1.22, 0.06], [-0.82, -0.02], [-0.8, -0.16], [-1.2, -0.12]], 0.12, M.dark, s * 0.68, 0.045);
    rod(g, [-1.02, -0.68, s * 0.68], [0.1, -0.73, s * 0.68], 0.05, M.frame);
  });
}

/** The bright ring marks the knee; thigh and shin share it so either draw order shows one hub. */
function knee(g, M, y, k) {
  joint(g, M, 0, y, 0.11 * k, 0.24 * k);
  sides((s) => {
    add(g, new THREE.TorusGeometry(0.087 * k, 0.026 * k, 8, 28), M.chrome, 0, y, s * 0.135 * k);
    cyl(g, 0.035 * k, 0.03, M.glow, 0, y, s * 0.15 * k);
  });
}

function legPart(g, M, id, part) {
  const rig = LEG_RIGS[id], heavy = id === 'legs_heavy', k = heavy ? 1.08 : 1, L = rig.thigh, f = rig.footH;
  const P = (pts) => pts.map(([x, y]) => [x * k, y * L]);
  if (part === 'thigh') {
    plate(g, [[-0.055 * k, 0], [0.06 * k, 0], [0.045 * k, -L], [-0.045 * k, -L]], 0.11, M.frame);
    plate(g, P([[-0.11, -0.14], [0.09, -0.12], [0.13, -0.4], [0.07, -0.72], [-0.06, -0.74], [-0.12, -0.42]]), 0.22 * k, M.hull);
    plate(g, P([[-0.01, -0.18], [0.11, -0.2], [0.14, -0.43], [0.04, -0.56]]), 0.26 * k, heavy ? M.paint : M.dark);
    slit(g, M, 0.035, L * 0.18, -0.045 * k, -L * 0.44, 0.115 * k);
    if (heavy) {
      // quad: inboard bracket from the outer near hip to a narrow torso waist. Forward only (the rear hip is the far-reaching one),
      // pre-tilted against the standing thigh angle so it sits level in game.
      const arm = new THREE.Group(); arm.rotation.z = -0.14; g.add(arm);
      plate(arm, [[-0.14, -0.04], [0.47, -0.035], [0.5, 0], [0.5, 0.06], [0.44, 0.085], [-0.12, 0.085]], 0.16, M.hull, 0, 0.02);
    }
    joint(g, M, 0, 0, 0.115 * k, 0.26 * k);
    knee(g, M, -L, k);
  } else if (part === 'shin') {
    plate(g, [[-0.045 * k, 0], [0.055 * k, 0], [0.038 * k, -L], [-0.038 * k, -L]], 0.1, M.frame);
    plate(g, P([[-0.075, -0.2], [0.08, -0.2], [0.13, -0.42], [0.075, -0.74], [-0.05, -0.76], [-0.1, -0.46]]), 0.21 * k, M.hull);
    plate(g, P([[0.0, -0.44], [0.12, -0.4], [0.09, -0.7], [0.01, -0.68]]), 0.24 * k, M.paint);
    stripes(g, M, 0.12 * k, 0.045, 0.01 * k, -L * 0.69, 0.125 * k, 0.1);
    slit(g, M, 0.035, L * 0.15, -0.025 * k, -L * 0.36, 0.11 * k);
    plate(g, [[0.07 * k, 0.11 * k], [0.15 * k, 0.07 * k], [0.175 * k, -0.04], [0.14 * k, -0.17], [0.075 * k, -0.18], [0.12 * k, -0.03]], 0.28 * k, M.paint);
    knee(g, M, 0, k);
    joint(g, M, 0, -L, 0.065 * k, 0.16 * k);
  } else {
    const q = heavy ? 0.8 : 0.9;
    const Q = (pts) => pts.map(([x, y]) => [x * q, y]);
    plate(g, Q([[-0.24, -f], [0.4, -f], [0.41, -f + 0.06], [0.18, -0.09], [0.05, -0.02], [-0.09, -0.05], [-0.25, -f + 0.08]]), 0.26 * k, M.hull);
    plate(g, Q([[-0.28, -f], [0.44, -f], [0.44, -f + 0.045], [-0.28, -f + 0.045]]), 0.3 * k, M.frame, 0, 0.01);
    plate(g, Q([[0.08, -0.09], [0.22, -0.08], [0.4, -f + 0.08], [0.24, -f + 0.09]]), 0.3 * k, M.paint);
    rivets(g, M, [[-0.09, -f + 0.09], [0.1, -f + 0.09]], 0.135 * k);
    joint(g, M, 0, 0, 0.075 * k, 0.2 * k);
    return { end: [0, -f] };
  }
  return { end: [0, -L] };
}

function legs_skid(g, M) {
  box(g, 0.7, 0.2, 0.56, M.dark, 0, 0.3);
  stripes(g, M, 0.44, 0.07, 0, 0.3, 0.29);
  sides((s) => {
    const z = s * 0.3;
    plate(g, [[-0.9, -0.14], [-0.72, -0.3], [0.62, -0.32], [0.92, -0.16], [0.84, -0.13], [0.6, -0.22], [-0.7, -0.2]], 0.16, M.hull, z, 0.025);
    plate(g, [[-0.74, -0.3], [0.64, -0.32], [0.54, -0.4], [-0.62, -0.4]], 0.12, M.frame, z, 0.02);
    for (const [x0, x1] of [[-0.22, -0.48], [0.2, 0.46]]) {
      rod(g, [x0, 0.26, z * 0.7], [x1, -0.24, z], 0.055, M.frame);
      rod(g, [x0 + (x1 - x0) * 0.45, 0.04, z * 0.85], [x1, -0.24, z], 0.035, M.chrome);
      cyl(g, 0.075, 0.2, M.dark, x1, -0.23, z);
    }
    plate(g, [[-0.42, 0.24], [-0.26, 0.36], [0.3, 0.36], [0.54, 0.22], [0.26, 0.2], [-0.24, 0.2]], 0.12, M.paint, z);
    plate(g, [[0.66, -0.18], [0.92, -0.16], [0.86, -0.1], [0.68, -0.14]], 0.18, M.paint, z, 0.015);
    add(g, new THREE.BoxGeometry(0.34, 0.035, 0.02), M.glow, -0.06, -0.255, z + s * 0.09);
    add(g, new THREE.BoxGeometry(0.16, 0.035, 0.02), M.glow, 0.08, 0.27, z + s * 0.07);
  });
  return { end: [0, -getModule('legs_skid').halfH] };
}

function thruster_jump(g, M) {
  plate(g, [[-0.34, -0.2], [-0.34, 0.4], [-0.18, 0.6], [0.2, 0.6], [0.34, 0.44], [0.34, -0.24], [0.1, -0.34], [-0.24, -0.32]], 0.5, M.hull, 0, 0.06);
  plate(g, [[-0.37, 0.32], [-0.2, 0.62], [0.22, 0.63], [0.34, 0.46], [-0.02, 0.4]], 0.56, M.paint);
  box(g, 0.3, 0.14, 0.4, M.frame, 0.26, 0.04);
  vent(g, M, -0.06, 0.24, 0.26, 0.34, 3);
  stripes(g, M, 0.5, 0.08, -0.03, -0.14, 0.26);
  slit(g, M, 0.2, 0.05, -0.04, 0.4, 0.29);
  rivets(g, M, [[-0.27, -0.24], [0.24, -0.22], [0.26, 0.3]], 0.26);
  const nozzle = [[-0.19, -0.6], [0.17, -0.6]];
  for (const [x, y] of nozzle) bell(g, M, x, y, 0.145, 0.28);
  return { nozzle };
}

function thruster_heavy(g, M) {
  plate(g, [[-0.46, -0.2], [-0.5, 0.52], [-0.3, 0.8], [0.3, 0.8], [0.5, 0.56], [0.48, -0.3], [0.26, -0.42], [-0.3, -0.4]], 0.7, M.hull, 0, 0.08);
  plate(g, [[-0.53, 0.46], [-0.33, 0.83], [0.32, 0.84], [0.5, 0.6], [0.1, 0.52]], 0.78, M.paint);
  sides((s) => {
    cyl(g, 0.17, 0.74, M.dark, -0.24, 0.12, s * 0.34, 'y');
    for (const y of [-0.12, 0.36]) cyl(g, 0.19, 0.07, M.chrome, -0.24, y, s * 0.34, 'y');
    add(g, new THREE.SphereGeometry(0.17, 16, 10), M.paint, -0.24, 0.49, s * 0.34);
  });
  vent(g, M, 0.2, 0.34, 0.36, 0.34, 5);
  stripes(g, M, 0.84, 0.11, 0, -0.22, 0.36);
  slit(g, M, 0.3, 0.06, 0.06, 0.64, 0.4);
  rivets(g, M, [[0.4, -0.3], [0.04, -0.08], [0.4, 0.46], [0.02, 0.42]], 0.37, 0.03);
  const nozzle = [[-0.27, -0.8], [0.27, -0.8]];
  for (const [x, y] of nozzle) { bell(g, M, x, y, 0.245, 0.4); cyl(g, 0.2, 0.08, M.paint, x, -0.4, 0, 'y'); }
  return { nozzle };
}

function thruster_wing(g, M) {
  box(g, 0.4, 0.42, 0.6, M.dark, 0.62, -0.02);
  plate(g, [[0.6, -0.17], [0.94, -0.13], [1.05, -0.06], [1.05, 0.1], [0.94, 0.17], [0.6, 0.21]], 0.3, M.frame);
  plate(g, [[0.84, -0.2], [0.98, -0.18], [0.98, 0.22], [0.84, 0.24]], 0.36, M.hull, 0, 0.025);
  sides((s) => {
    const z = s * 0.22;
    plate(g, [[0.82, 0.14], [0.4, 0.2], [-0.84, 0.4], [-0.98, 0.37], [-0.46, 0.04], [0.5, -0.14], [0.82, -0.06]], 0.1, M.hull, z, 0.025);
    plate(g, [[0.66, 0.17], [-0.84, 0.42], [-1.0, 0.38], [-0.82, 0.29], [0.3, 0.1]], 0.14, M.paint, z, 0.02);
    plate(g, [[0.34, 0.0], [-0.5, 0.1], [-0.66, 0.0], [0.2, -0.1]], 0.12, M.dark, z + s * 0.02, 0.02);
    add(g, new THREE.BoxGeometry(0.6, 0.035, 0.02), M.glow, -0.22, 0.155, z + s * 0.085, 0, 0, -0.17);
  });
  rivets(g, M, [[0.3, 0.02], [-0.04, 0.08], [0.6, 0.06]], 0.31);
  stripes(g, M, 0.26, 0.08, 0.62, -0.14, 0.31);
  const nozzle = [[-0.3, -0.35], [0.34, -0.35]];
  for (const [x, y] of nozzle) {
    cyl(g, 0.125, 0.22, M.hull, x, y + 0.29, 0, 'y'); cyl(g, 0.135, 0.06, M.paint, x, y + 0.34, 0, 'y');
    rod(g, [x, y + 0.36, 0], [x + 0.1, 0.06, 0], 0.05, M.frame);
    bell(g, M, x, y, 0.13, 0.2);
  }
  return { nozzle };
}

function wpn_auto(g, M) {
  joint(g, M, 0.06, 0, 0.11, 0.26);
  plate(g, [[0.02, -0.14], [0.14, -0.2], [0.66, -0.2], [0.78, -0.1], [0.78, 0.17], [0.66, 0.22], [0.12, 0.2], [0.02, 0.1]], 0.36, M.hull);
  plate(g, [[0.1, 0.14], [0.2, 0.27], [0.58, 0.27], [0.74, 0.16]], 0.4, M.paint);
  cyl(g, 0.13, 0.44, M.dark, 0.36, -0.14, 0);
  cyl(g, 0.055, 0.47, M.chrome, 0.36, -0.14, 0);
  stripes(g, M, 0.2, 0.09, 0.62, -0.06, 0.19);
  slit(g, M, 0.22, 0.045, 0.34, 0.08, 0.19);
  rivets(g, M, [[0.15, 0.12], [0.62, 0.12], [0.65, -0.16]], 0.19);
  cyl(g, 0.2, 0.14, M.dark, 0.84, 0, 0, 'x');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    cyl(g, 0.046, 0.72, i % 2 ? M.chrome : M.dark, 1.21, Math.sin(a) * 0.14, Math.cos(a) * 0.14, 'x', 12);
  }
  cyl(g, 0.05, 0.7, M.frame, 1.2, 0, 0, 'x');
  for (const x of [1.14, 1.5]) cyl(g, 0.205, 0.075, M.frame, x, 0, 0, 'x');
  cyl(g, 0.21, 0.03, M.rivet, 1.5, 0, 0, 'x');
  return { muzzle: [[1.6, 0]] };
}

function wpn_rail(g, M) {
  joint(g, M, 0.06, 0, 0.11, 0.26);
  plate(g, [[0.0, -0.2], [0.2, -0.3], [0.82, -0.3], [1.02, -0.2], [1.02, 0.22], [0.8, 0.3], [0.16, 0.28], [0.0, 0.14]], 0.42, M.hull);
  plate(g, [[0.12, 0.18], [0.24, 0.34], [0.7, 0.34], [0.92, 0.22]], 0.46, M.paint);
  vent(g, M, 0.44, 0.06, 0.22, 0.36, 3, 0.08);
  stripes(g, M, 0.55, 0.08, 0.5, -0.23, 0.22);
  rivets(g, M, [[0.14, -0.18], [0.82, -0.18], [0.86, 0.14]], 0.22);
  add(g, new THREE.BoxGeometry(1.5, 0.075, 0.08), M.cyan, 1.74, 0, 0);
  add(g, new THREE.BoxGeometry(1.48, 0.028, 0.02), M.white, 1.74, 0, 0.05);
  for (const s of [1, -1]) {
    box(g, 1.6, 0.11, 0.24, M.dark, 1.8, s * 0.17);
    add(g, new THREE.BoxGeometry(1.5, 0.025, 0.02), M.chrome, 1.8, s * 0.2, 0.135);
  }
  for (let i = 0; i < 4; i++) {
    const x = 1.16 + i * 0.36;
    box(g, 0.13, 0.54, 0.3, i ? M.frame : M.paint, x, 0);
    add(g, new THREE.BoxGeometry(0.045, 0.36, 0.02), M.cyan, x, 0, 0.165);
  }
  box(g, 0.1, 0.46, 0.3, M.hull, 2.54, 0);
  return { muzzle: [[2.6, 0]] };
}

function wpn_missile(g, M) {
  joint(g, M, 0.06, 0, 0.11, 0.26);
  plate(g, [[0.06, -0.32], [0.24, -0.48], [1.02, -0.48], [1.02, 0.42], [0.86, 0.5], [0.22, 0.5], [0.06, 0.34]], 0.6, M.hull, 0, 0.05);
  plate(g, [[0.08, 0.34], [0.22, 0.55], [0.86, 0.55], [1.06, 0.42], [1.02, 0.36]], 0.66, M.paint);
  box(g, 0.14, 1.0, 0.66, M.dark, 1.0, 0);
  const muzzle = [];
  for (const y of [0.27, 0, -0.27]) {
    muzzle.push([1.2, y]);
    sides((s) => {
      cyl(g, 0.11, 0.3, M.frame, 1.0, y, s * 0.2, 'x');
      cyl(g, 0.124, 0.05, M.chrome, 1.14, y, s * 0.2, 'x');
      add(g, new THREE.ConeGeometry(0.075, 0.1, 16), M.red, 1.15, y, s * 0.2, 0, 0, -Math.PI / 2);
    });
    sides((s) => {
      add(g, new THREE.BoxGeometry(0.56, 0.15, 0.03), M.black, 0.62, y - 0.02, s * 0.305);
      cyl(g, 0.055, 0.48, M.chrome, 0.6, y - 0.02, s * 0.29, 'x', 12);
      add(g, new THREE.ConeGeometry(0.055, 0.11, 12), M.red, 0.895, y - 0.02, s * 0.29, 0, 0, -Math.PI / 2);
    });
  }
  slit(g, M, 0.045, 0.5, 0.2, 0.02, 0.31);
  rivets(g, M, [[0.3, -0.4], [0.9, -0.4], [0.9, 0.4], [0.3, 0.4]], 0.31);
  return { muzzle };
}

function wpn_blade(g, M) {
  joint(g, M, 0.06, 0, 0.11, 0.26);
  plate(g, [[0.04, -0.14], [0.22, -0.24], [0.6, -0.22], [0.66, 0.2], [0.24, 0.26], [0.04, 0.12]], 0.36, M.hull);
  plate(g, [[0.14, 0.18], [0.26, 0.33], [0.62, 0.3], [0.74, 0.16]], 0.4, M.paint);
  slit(g, M, 0.22, 0.05, 0.34, 0.05, 0.19);
  stripes(g, M, 0.34, 0.08, 0.36, -0.13, 0.19);
  plate(g, [[0.56, -0.3], [0.74, -0.33], [0.78, 0.3], [0.62, 0.33]], 0.42, M.dark);
  plate(g, [[0.7, -0.25], [1.36, -0.33], [1.82, 0.05], [1.56, 0.04], [1.4, 0.13], [0.72, 0.14]], 0.1, M.edge, 0, 0.02);
  plate(g, [[0.72, -0.17], [1.32, -0.24], [1.64, 0.02], [1.36, 0.07], [0.72, 0.07]], 0.14, M.dark, 0, 0.02);
  rod(g, [0.74, -0.27, 0.06], [1.35, -0.32, 0.06], 0.022, M.white);
  rod(g, [1.35, -0.32, 0.06], [1.78, 0.03, 0.06], 0.022, M.white);
  box(g, 0.56, 0.1, 0.2, M.frame, 1.02, 0.18);
  sides((s) => { for (const x of [0.86, 1.02, 1.18]) add(g, new THREE.BoxGeometry(0.07, 0.045, 0.02), M.glow, x, -0.08, s * 0.08); });
  rivets(g, M, [[0.12, -0.08], [0.66, -0.2], [0.68, 0.22]], 0.22);
  return { muzzle: [[1.8, 0]] };
}

function sns_basic(g, M) {
  cyl(g, 0.13, 0.12, M.frame, -0.02, -0.21, 0, 'y');
  plate(g, [[-0.26, -0.14], [-0.3, 0.06], [-0.16, 0.23], [0.12, 0.25], [0.28, 0.12], [0.26, -0.12], [0.1, -0.2], [-0.14, -0.2]], 0.36, M.hull, 0, 0.06);
  plate(g, [[-0.3, 0.08], [-0.16, 0.27], [0.14, 0.29], [0.32, 0.13], [0.04, 0.17]], 0.42, M.paint);
  sides((s) => {
    cyl(g, 0.155, 0.06, M.frame, 0.11, -0.01, s * 0.2);
    add(g, new THREE.TorusGeometry(0.115, 0.024, 8, 24), M.chrome, 0.11, -0.01, s * 0.23);
    cyl(g, 0.09, 0.02, M.edge, 0.11, -0.01, s * 0.23);
    cyl(g, 0.038, 0.02, M.white, 0.13, 0.01, s * 0.245);
  });
  rivets(g, M, [[-0.2, -0.08], [-0.16, 0.11]], 0.18);
  rod(g, [-0.2, 0.2, 0], [-0.28, 0.42, 0], 0.018, M.rivet);
}

function sns_tac(g, M) {
  cyl(g, 0.15, 0.14, M.frame, -0.04, -0.25, 0, 'y');
  plate(g, [[-0.34, -0.2], [-0.4, 0.04], [-0.22, 0.2], [0.16, 0.22], [0.4, 0.04], [0.36, -0.18], [0.14, -0.26], [-0.18, -0.26]], 0.46, M.hull, 0, 0.06);
  plate(g, [[-0.4, 0.1], [-0.22, 0.28], [0.18, 0.3], [0.44, 0.08], [0.16, 0.12]], 0.52, M.paint);
  slit(g, M, 0.42, 0.085, 0.17, -0.03, 0.235, M.glow, -0.06);
  box(g, 0.05, 0.1, 0.4, M.glow, 0.385, -0.04);
  plate(g, [[0.1, -0.26], [0.34, -0.2], [0.42, -0.11], [0.16, -0.14]], 0.5, M.dark);
  sides((s) => { cyl(g, 0.11, 0.05, M.dark, -0.22, -0.04, s * 0.25); cyl(g, 0.04, 0.02, M.chrome, -0.22, -0.04, s * 0.285); });
  for (const [x, z, h] of [[-0.26, 0.1, 0.72], [-0.12, -0.14, 0.58]]) {
    rod(g, [x, 0.22, z], [x - 0.2, h, z], 0.022, M.rivet);
    add(g, new THREE.SphereGeometry(0.036, 8, 8), M.red, x - 0.2, h, z);
  }
}

function sns_wide(g, M) {
  cyl(g, 0.17, 0.16, M.frame, -0.02, -0.28, 0, 'y');
  plate(g, [[-0.4, -0.28], [-0.46, -0.08], [-0.28, 0.06], [0.3, 0.06], [0.52, -0.08], [0.46, -0.24], [0.24, -0.33], [-0.26, -0.33]], 0.52, M.hull, 0, 0.05);
  slit(g, M, 0.3, 0.07, 0.28, -0.11, 0.265);
  plate(g, [[-0.44, -0.3], [-0.14, -0.31], [-0.2, -0.16], [-0.46, -0.1]], 0.58, M.paint);
  cyl(g, 0.08, 0.24, M.frame, -0.04, 0.12, 0, 'y');
  // dish aimed forward and up, turned to the camera enough to read as a wide ellipse on both facings
  sides((s) => {
    const dish = new THREE.Group(); dish.position.set(0.02, 0.19, s * 0.07); g.add(dish);
    dish.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.62, 0.55, s * 0.56).normalize());
    cyl(dish, 0.32, 0.06, M.hull, 0, 0, 0, 'z', 36);
    add(dish, new THREE.TorusGeometry(0.31, 0.038, 8, 36), M.paint, 0, 0, 0.035);
    add(dish, new THREE.TorusGeometry(0.17, 0.018, 6, 30), M.dark, 0, 0, 0.035);
    cyl(dish, 0.07, 0.04, M.dark, 0, 0, 0.04);
    rod(dish, [0, 0, 0.04], [0, 0, 0.2], 0.02, M.chrome);
    add(dish, new THREE.SphereGeometry(0.045, 10, 8), M.cyan, 0, 0, 0.2);
  });
  box(g, 0.34, 0.2, 0.3, M.dark, -0.4, 0.12);
  slit(g, M, 0.18, 0.04, -0.4, 0.14, 0.16);
  rod(g, [-0.46, 0.2, 0], [-0.55, 0.58, 0], 0.02, M.rivet);
  add(g, new THREE.SphereGeometry(0.038, 8, 8), M.red, -0.55, 0.58, 0);
  rivets(g, M, [[-0.1, -0.12], [0.06, -0.24]], 0.27);
}

// Access hatch and louvre stubs on the lower hull flanks, scaled to the torso.
function hardware(g, M, w, h) {
  sides((s) => {
    const z = s * (w > 1 ? 0.66 : w > 0.8 ? 0.48 : 0.34);
    box(g, 0.24 * w, 0.13 * h, 0.05, M.dark, -0.54 * w, -0.26 * h, z);
    add(g, new THREE.BoxGeometry(0.14 * w, 0.025, 0.03), M.rivet, -0.54 * w, -0.26 * h, z + s * 0.03);
    for (let i = 0; i < 3; i++) add(g, new THREE.BoxGeometry(0.045 * w, 0.1 * h, 0.05), M.frame, (0.42 + i * 0.09) * w, -0.27 * h, z, 0, 0, -0.4);
  });
}
const simple = { torso_light, torso_mid, torso_heavy, thruster_jump, thruster_heavy, thruster_wing, wpn_auto, wpn_rail, wpn_missile, wpn_blade, sns_basic, sns_tac, sns_wide };

export function partsOf(id) {
  if (id === 'legs_skid') return ['foot'];
  if (id.startsWith('legs_')) return ['thigh', 'shin', 'foot'];
  return [{ torso: 'torso', weapon: 'weapon', thruster: 'thruster', sensor: 'sensor' }[getModule(id).socket]];
}
export function build(g, M, id, part, team) {
  if (id === 'legs_skid') return legs_skid(g, M) ?? {};
  if (id.startsWith('legs_')) return legPart(g, M, id, part);
  return simple[id](g, M, team ? '07' : '01') ?? {};
}
