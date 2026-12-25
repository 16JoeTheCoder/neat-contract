// Stand-in part art for any atlas entry that is missing.
import { LEG_RIGS, type AtlasPart, type Pt } from '../shared/atlas';
import { getModule } from '../shared/catalog';

const PPM = 96, PAD = 2;
const PAINT = ['#d9832c', '#2ba9cc'];

export function placeholderPart(moduleId: string, part: AtlasPart, team: number, facing: 1 | -1) {
  const m = getModule(moduleId);
  const rig = LEG_RIGS[moduleId];
  // box in metres around the pivot, facing +1, +y up
  let x0 = -m.halfW, x1 = m.halfW, y0 = -m.halfH, y1 = m.halfH;
  let end: Pt | undefined, muzzle: Pt[] | undefined, nozzle: Pt[] | undefined;
  const heavy = moduleId === 'legs_heavy';
  if (part === 'thigh' || part === 'shin') {
    const len = part === 'thigh' ? rig.thigh : rig.shin, w = heavy ? 0.22 : 0.18;
    x0 = -w; x1 = w; y1 = 0.14; y0 = -len - 0.12; end = { x: 0, y: -len };
  } else if (part === 'foot' && m.socket === 'legs' && rig.kind === 'step') {
    x0 = -0.26; x1 = heavy ? 0.4 : 0.46; y1 = 0.12; y0 = -rig.footH;
  } else if (part === 'weapon') {
    x0 = 0; x1 = 2 * m.halfW; muzzle = [{ x: 2 * m.halfW * facing, y: 0 }];
  } else if (part === 'thruster') {
    nozzle = [{ x: -m.halfW * 0.4 * facing, y: -m.halfH * 0.85 }];
  }
  const w = x1 - x0, h = y1 - y0;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * PPM) + PAD * 2; canvas.height = Math.ceil(h * PPM) + PAD * 2;
  const g = canvas.getContext('2d')!;
  // draw in metres relative to pivot, +y up, mirrored for facing -1
  const px = facing === 1 ? -x0 * PPM + PAD : x1 * PPM + PAD, py = y1 * PPM + PAD;
  g.translate(px, py); g.scale(PPM * facing, -PPM);

  const poly = (pts: number[][], fill: string) => {
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = fill; g.fill(); g.lineWidth = 0.035; g.strokeStyle = '#141a20'; g.stroke();
  };
  const plate = (ax: number, ay: number, bx: number, by: number, fill: string, cut = 0.09) => {
    const c = Math.min(cut, (bx - ax) * 0.3, (by - ay) * 0.3);
    poly([[ax + c, ay], [bx - c, ay], [bx, ay + c], [bx, by - c], [bx - c, by], [ax + c, by], [ax, by - c], [ax, ay + c]], fill);
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(ax + c, by - 0.05, bx - ax - 2 * c, 0.03);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(ax + 0.02, ay + 0.02, bx - ax - 0.04, (by - ay) * 0.22);
  };
  const joint = (x: number, y: number, r: number) => {
    for (const [k, c] of [[1, '#1c232b'], [0.62, '#49545f'], [0.24, '#b9c4ce']] as const) {
      g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fillStyle = c; g.fill();
    }
  };
  const paint = PAINT[team], hull = '#8d99a5', dark = '#4b5560', frame = '#2a323b';

  switch (part) {
    case 'torso': {
      const W = m.halfW, H = m.halfH;
      poly([[-W * 0.7, -H], [W * 0.55, -H], [W * 0.95, -H * 0.45], [W * 0.95, H * 0.45], [W * 0.5, H * 0.95], [-W * 0.6, H], [-W, H * 0.55], [-W, -H * 0.4]], hull);
      plate(-W * 0.85, -H * 0.55, W * 0.1, H * 0.35, dark);
      poly([[W * 0.05, H * 0.45], [W, H * 0.45], [W * 0.55, H], [-W * 0.1, H]], paint);
      plate(-W, H * 0.55, -W * 0.15, H * 0.95, paint);
      plate(W * 0.15, -H * 0.7, W * 0.85, -H * 0.15, dark);
      for (let i = 0; i < 4; i++) { g.fillStyle = '#10151a'; g.fillRect(-W * 0.7, -H * 0.4 + i * H * 0.14, W * 0.55, H * 0.06); }
      joint(W * 0.45, H * 0.12, H * 0.2);
      g.fillStyle = PAINT[team]; g.fillRect(W * 0.45 - 0.06, H * 0.12 - 0.04, 0.12, 0.08);
      plate(-W * 0.6, -H, W * 0.5, -H * 0.78, frame);
      break;
    }
    case 'thigh': case 'shin': {
      const len = -end!.y, a = x1;
      plate(-a * 0.45, -len, a * 0.45, 0, frame);
      if (part === 'thigh') { plate(-a * 0.95, -len * 0.82, a * 0.85, -len * 0.1, hull); plate(-a * 0.75, -len * 0.5, a * 0.95, -len * 0.14, paint); }
      else {
        poly([[-a * 0.55, -len + 0.08], [a * 0.5, -len + 0.08], [a, -len * 0.3], [a * 0.75, -0.06], [-a * 0.6, -0.1], [-a, -len * 0.42]], hull);
        plate(-a * 0.2, -len * 0.62, a * 0.7, -len * 0.18, dark);
        poly([[a * 0.25, -0.02], [a, -0.06], [a, -len * 0.28], [a * 0.45, -len * 0.3]], paint);
      }
      joint(0, 0, a * 0.72); joint(0, -len, a * 0.55);
      break;
    }
    case 'foot': {
      if (rig.kind === 'skid') {
        const W = m.halfW, H = m.halfH;
        plate(-W * 0.55, H * 0.1, W * 0.55, H, dark);
        for (const s of [-0.55, 0.55]) poly([[s * W - 0.07, H * 0.25], [s * W + 0.07, H * 0.25], [s * W + 0.16, -H * 0.55], [s * W + 0.02, -H * 0.55]], frame);
        poly([[-W, -H * 0.45], [W * 0.7, -H * 0.45], [W, -H * 0.15], [W, -H * 0.55], [W * 0.75, -H], [-W * 0.85, -H]], hull);
        plate(-W * 0.45, H * 0.4, W * 0.35, H * 0.85, paint);
        g.fillStyle = '#7fe6ff'; g.fillRect(-W * 0.6, -H * 0.86, W * 1.2, H * 0.14);
      } else {
        poly([[x0, y0], [x1, y0], [x1, y0 + 0.08], [x1 * 0.45, -0.02], [x0 * 0.6, 0.02], [x0, y0 + 0.1]], hull);
        plate(x0 * 0.9, y0, x1 * 0.9, y0 + 0.07, frame, 0.02);
        joint(0, 0, 0.11);
      }
      break;
    }
    case 'weapon': {
      const L = 2 * m.halfW, H = m.halfH;
      if (m.weaponKind === 'autocannon') {
        plate(0, -H, L * 0.45, H, hull); plate(L * 0.05, H * 0.2, L * 0.4, H * 0.95, paint);
        for (const y of [-0.55, -0.08, 0.4]) plate(L * 0.42, H * y, L, H * (y + 0.3), frame, 0.01);
        for (const x of [0.66, 0.9]) plate(L * x, -H * 0.7, L * x + 0.08, H * 0.85, dark, 0.01);
      } else if (m.weaponKind === 'railgun') {
        plate(0, -H, L * 0.36, H, hull); plate(L * 0.04, H * 0.15, L * 0.3, H * 0.9, paint);
        for (const y of [-0.8, 0.28]) plate(L * 0.34, H * y, L, H * (y + 0.52), dark, 0.02);
        g.fillStyle = '#8fe8ff'; g.fillRect(L * 0.36, -H * 0.12, L * 0.6, H * 0.24);
        for (let i = 0; i < 5; i++) plate(L * (0.42 + i * 0.115), -H * 0.9, L * (0.45 + i * 0.115), H * 0.9, frame, 0.01);
      } else if (m.weaponKind === 'missiles') {
        plate(0, -H * 0.4, L * 0.25, H * 0.4, frame); plate(L * 0.15, -H, L * 0.96, H, hull); plate(L * 0.2, H * 0.55, L * 0.9, H * 0.95, paint);
        for (let i = 0; i < 3; i++) joint(L * 0.86, H * (0.3 - i * 0.55), H * 0.22);
      } else {
        plate(0, -H * 0.8, L * 0.4, H * 0.8, hull); plate(L * 0.08, H * 0.1, L * 0.34, H * 0.75, paint);
        poly([[L * 0.36, H * 0.75], [L * 0.8, H * 0.55], [L, 0], [L * 0.8, -H * 0.55], [L * 0.36, -H * 0.75], [L * 0.5, 0]], team ? '#9af0ff' : '#ffd39a');
      }
      joint(0.1, 0, Math.min(H * 0.6, 0.16));
      break;
    }
    case 'thruster': {
      const W = m.halfW, H = m.halfH;
      if (moduleId === 'thruster_wing') {
        poly([[W, H * 0.1], [W * 0.2, H], [-W, H * 0.75], [-W * 0.45, H * 0.1]], hull);
        poly([[-W, H * 0.75], [W * 0.2, H], [W * 0.05, H * 0.55], [-W * 0.7, H * 0.5]], paint);
        plate(-W * 0.6, -H * 0.55, W, H * 0.25, dark);
      } else {
        plate(-W, -H * 0.55, W, H, dark); plate(-W * 0.8, H * 0.35, W * 0.85, H * 0.8, paint);
        plate(-W * 0.85, -H * 0.35, W * 0.6, H * 0.15, hull);
      }
      poly([[-W * 0.7, -H * 0.55], [-W * 0.1, -H * 0.55], [W * 0.02, -H], [-W * 0.82, -H]], frame);
      break;
    }
    case 'sensor': {
      const W = m.halfW, H = m.halfH;
      plate(-W * 0.55, -H * 1.0, W * 0.3, -H * 0.3, frame);
      poly([[-W * 0.8, -H * 0.5], [W * 0.85, -H * 0.5], [W, H * 0.25], [W * 0.45, H * 0.8], [-W * 0.6, H * 0.65], [-W, 0]], hull);
      poly([[-W * 0.6, H * 0.65], [W * 0.45, H * 0.8], [W * 0.62, H * 0.45], [-W * 0.75, H * 0.35]], paint);
      g.fillStyle = team ? '#bff3ff' : '#ffe2b0'; g.fillRect(W * 0.35, -H * 0.15, W * 0.55, H * 0.28);
      g.fillStyle = frame; g.fillRect(-W * 0.6, H * 0.6, 0.035, H * 0.4);
      break;
    }
  }
  return { canvas, pivot: { x: px, y: py }, size: { w: canvas.width / PPM, h: canvas.height / PPM }, end, muzzle, nozzle };
}
