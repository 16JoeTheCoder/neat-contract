import { PRESETS, getModule, socketAnchor, weaponPivot, standHeight } from '../src/shared/catalog';

/** Assembles presets purely from the manifest and its page images. */
export async function drawSheet(manifest, urls, opts = {}) {
  const pages = await Promise.all(urls.map(async (u) => createImageBitmap(await (await fetch(u)).blob())));
  const find = (moduleId, part, team, facing) => manifest.entries.find((e) => e.moduleId === moduleId && e.part === part && e.team === team && e.facing === facing);
  const scale = opts.scale ?? 1;
  const c = document.createElement('canvas'); const height = opts.parts ? 900 : 1200;
  c.width = 1440 * scale; c.height = height * scale;
  const g = c.getContext('2d'); g.scale(scale, scale);
  g.fillStyle = '#101a22'; g.fillRect(0, 0, 1440, height);

  const mech = (bp, team, facing, ox, floor, ppm) => {
    const toPx = (x, y) => [ox + x * ppm, floor - y * ppm];
    const draw = (e, x, y, rot = 0, dim = false) => {
      const [px, py] = toPx(x, y), k = ppm / manifest.ppm, f = e.frame;
      g.save(); g.translate(px, py); g.rotate(rot); g.scale(k, k); if (dim) g.filter = 'brightness(.55)';
      g.drawImage(pages[e.page], f.x, f.y, f.w, f.h, -e.pivot.x, -e.pivot.y, f.w, f.h); g.restore();
    };
    const cy = standHeight(bp) - (bp.legsId === 'legs_skid' ? 0 : 0);
    const legs = getModule(bp.legsId), legsAt = socketAnchor(bp, 'legs', facing), rig = manifest.legs[bp.legsId];
    const leg = (i, dim) => {
      const quad = rig.hips.length > 2, ox = !dim ? 0 : quad ? -Math.sign(rig.hips[i]) * facing * 0.26 : 0.13 * facing, oy = !dim ? 0 : quad ? 0.18 : 0.09;
      const hx = legsAt.x + rig.hips[i] * facing + ox, hy = cy + legsAt.y + legs.halfH + oy;
      const stride = (quad ? Math.sign(rig.hips[i]) * 0.3 : i ? -0.26 : 0.24) * facing;
      const ax = hx + stride, ay = rig.footH + oy;
      const dx = ax - hx, dy = ay - hy, d = Math.min(Math.hypot(dx, dy), rig.thigh + rig.shin - 1e-4);
      const a = Math.atan2(dy, dx), off = Math.acos((rig.thigh ** 2 + d * d - rig.shin ** 2) / (2 * rig.thigh * d));
      const ta = a + off * facing; // knee forward
      const kx = hx + Math.cos(ta) * rig.thigh, ky = hy + Math.sin(ta) * rig.thigh;
      const sa = Math.atan2(ay - ky, ax - kx);
      const rot = (ang) => Math.atan2(-Math.cos(ang), -Math.sin(ang));
      draw(find(bp.legsId, 'thigh', team, facing), hx, hy, rot(ta), dim);
      draw(find(bp.legsId, 'shin', team, facing), kx, ky, rot(sa), dim);
      draw(find(bp.legsId, 'foot', team, facing), ax, ay, 0, dim);
    };
    const n = rig.hips.length;
    for (let i = 0; i < n / 2; i++) leg(i, true);
    const t = socketAnchor(bp, 'thruster', facing);
    draw(find(bp.thrusterId, 'thruster', team, facing), t.x, cy + t.y);
    draw(find(bp.torsoId, 'torso', team, facing), 0, cy);
    if (rig.kind === 'skid') draw(find(bp.legsId, 'foot', team, facing), legsAt.x, cy + legsAt.y);
    for (let i = n / 2; i < n; i++) leg(i, false);
    const s = socketAnchor(bp, 'sensor', facing);
    draw(find(bp.sensorId, 'sensor', team, facing), s.x, cy + s.y);
    const w = weaponPivot(bp, facing);
    draw(find(bp.weaponId, 'weapon', team, facing), w.x, cy + w.y);
  };

  const floor = (y, ppm) => { g.fillStyle = '#31434f'; g.fillRect(0, y, 1440, 2); };
  if (opts.parts) {
    g.save();
    let x = 10, y = 10, row = 0;
    for (const e of manifest.entries.filter((e) => e.team === opts.team && e.facing === opts.facing)) {
      const f = e.frame, k = opts.parts;
      if (x + f.w * k > 1430) { x = 10; y += row + 10; row = 0; }
      g.drawImage(pages[e.page], f.x, f.y, f.w, f.h, x, y, f.w * k, f.h * k); x += f.w * k + 12; row = Math.max(row, f.h * k);
    }
    g.restore();
  } else {
    const list = [PRESETS.soldier, PRESETS.heavy, PRESETS.flying];
    const swap = (bp, o) => ({ ...bp, ...o });
    const mix = opts.mix ? [swap(PRESETS.soldier, {}), swap(PRESETS.heavy, { torsoId: 'torso_light' }), swap(PRESETS.heavy, { torsoId: 'torso_mid' })] : list;
    floor(500); floor(1010); floor(1170);
    mix.forEach((bp, i) => {
      mech(bp, 0, 1, 200 + i * 480, 500, 96);
      mech(bp, 1, -1, 250 + i * 470, 1010, 96);
      mech(bp, 0, 1, 170 + i * 440, 1170, 40);
      mech(bp, 1, -1, 360 + i * 440, 1170, 40);
    });
  }
  return c.toDataURL('image/png');
}
