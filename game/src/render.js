// Canvas renderer: sky, ground, textured materials, particles, HUD,
// toolbar, title screen and overlays. Everything is drawn from the world
// state each frame; the logical field is 1280x720 and scaled to fit.
import { FIELD, PALETTE, FONT, MATERIALS, TOOLS, TOOL_LABELS } from './config.js';
import { MISSIONS, MISSION_ORDER } from './levels.js';
import { createEffects } from './effects.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
// Deterministic pseudo-random from an index (for speckles, stars, cracks).
const hashRand = (i) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('TUMBLEFORGE needs a Canvas 2D context.');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dpr = 1;
  let viewW = FIELD.width;
  let viewH = FIELD.height;
  let visualTime = 0;
  let prevDraw = performance.now();
  let rngState = 0x71f04a3d;
  const hitRegions = [];

  function nextRand() {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return (rngState >>> 0) / 4294967296;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    viewW = rect.width || window.innerWidth || FIELD.width;
    viewH = rect.height || window.innerHeight || FIELD.height;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(viewW * dpr));
    canvas.height = Math.max(1, Math.round(viewH * dpr));
    scale = Math.min(viewW / FIELD.width, viewH / FIELD.height);
    offsetX = (viewW - FIELD.width * scale) / 2;
    offsetY = (viewH - FIELD.height * scale) / 2;
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  function worldToScreen(x, y) {
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + offsetX + x * scale, y: rect.top + offsetY + y * scale };
  }

  // ---- small drawing helpers ----
  function text(str, x, y, size = 16, color = PALETTE.text, align = 'left', weight = 600) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    ctx.fillText(String(str), x, y);
  }

  function panel(x, y, w, h, fill, stroke = 'rgba(255,255,255,0.12)', radius = 12) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function dot(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function bolt(x, y, r = 2.4) {
    dot(x, y, r + 1, 'rgba(24,35,51,0.7)');
    dot(x - 0.4, y - 0.5, r, '#d9d5bd');
    line(x - 1, y, x + 1, y, '#52606b', 0.8);
  }

  const fx = createEffects({ ctx, line, dot, nextRand });

  function addHit(type, id, x, y, w, h) {
    hitRegions.push({ type, id, x, y, width: w, height: h });
  }

  function hitTest(x, y) {
    for (let i = hitRegions.length - 1; i >= 0; i--) {
      const r = hitRegions[i];
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) return r;
    }
    return null;
  }

  // ---- background & ground ----
  function drawBackground(isTitle) {
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.44, '#71516b');
    sky.addColorStop(0.82, '#e89a72');
    sky.addColorStop(1, '#f7c686');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const glow = ctx.createRadialGradient(1040, 230, 20, 1040, 230, 175);
    glow.addColorStop(0, 'rgba(255,213,149,0.27)');
    glow.addColorStop(1, 'rgba(255,213,149,0)');
    dot(1040, 230, 175, glow);
    dot(1040, 230, 54, '#ffdba3');
    if (isTitle) {
      for (let i = 0; i < 48; i++) {
        const x = hashRand(i + 10) * FIELD.width;
        const y = hashRand(i + 90) * 290;
        ctx.globalAlpha = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(visualTime + i));
        dot(x, y, 0.7 + hashRand(i + 230) * 1.2, '#fff4da');
      }
      ctx.globalAlpha = 1;
    }
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      ctx.moveTo(0, FIELD.height);
      for (let x = 0; x <= FIELD.width + 20; x += 20) {
        const phase = visualTime * (layer ? 0.009 : 0.004);
        const y = (layer ? 556 : 478)
          + Math.sin(x * 0.006 + layer * 3 + phase) * 39
          + Math.sin(x * 0.013 + 2 + layer) * 19;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(FIELD.width, FIELD.height);
      ctx.closePath();
      ctx.fillStyle = layer ? PALETTE.hillNear : PALETTE.hillFar;
      ctx.fill();
    }
    // Distant crane silhouette on the right.
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.lineCap = 'square';
    line(1120, 590, 1120, 318, '#29374a', 8);
    line(958, 343, 1232, 343, '#29374a', 6);
    line(968, 343, 1120, 309, '#29374a', 3);
    line(1120, 309, 1227, 343, '#29374a', 3);
    line(1120, 318, 1120, 294, '#29374a', 3);
    for (let y = 365; y < 580; y += 30) {
      line(1110, y, 1130, y + 25, '#29374a', 2);
      line(1130, y, 1110, y + 25, '#29374a', 2);
    }
    line(986, 347, 986, 440, '#29374a', 2);
    ctx.beginPath();
    ctx.arc(986, 445, 7, 0, Math.PI * 1.6);
    ctx.strokeStyle = '#29374a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawGround(mission, quakeT, carts) {
    const ground = FIELD.groundY;
    const dirt = ctx.createLinearGradient(0, ground, 0, FIELD.height);
    dirt.addColorStop(0, '#5f514d');
    dirt.addColorStop(1, '#2c303e');
    ctx.fillStyle = dirt;
    ctx.fillRect(0, ground, FIELD.width, FIELD.height - ground);
    line(0, ground + 3, FIELD.width, ground + 3, '#b6b77c', 7);
    line(0, ground + 8, FIELD.width, ground + 8, '#70694f', 3);
    for (let i = 0; i < 180; i++) {
      const x = hashRand(i + 600) * FIELD.width;
      const y = ground + 12 + hashRand(i + 900) * (FIELD.height - ground - 14);
      dot(x, y, 0.6 + hashRand(i + 1200) * 1.6, i % 2 ? 'rgba(191,160,130,0.38)' : 'rgba(18,29,48,0.29)');
    }
    // Bridge chasm.
    if (mission.gapLeft !== undefined) {
      const pit = ctx.createLinearGradient(mission.gapLeft, ground, mission.gapLeft, FIELD.height);
      pit.addColorStop(0, '#171f33');
      pit.addColorStop(1, '#080e1b');
      ctx.fillStyle = pit;
      ctx.fillRect(mission.gapLeft, ground - 2, mission.gapRight - mission.gapLeft, FIELD.height - ground + 2);
      line(mission.gapLeft - 3, ground, mission.gapLeft - 3, FIELD.height, '#ae9874', 5);
      line(mission.gapRight + 3, ground, mission.gapRight + 3, FIELD.height, '#ae9874', 5);
      for (const edge of [mission.gapLeft - 18, mission.gapRight + 18]) {
        for (let i = 0; i < 4; i++) {
          line(edge - 8, ground - 5 - i * 10, edge + 8, ground - 12 - i * 10, '#f5c879', 3);
        }
      }
      text('THE GAP', (mission.gapLeft + mission.gapRight) / 2, ground + 26, 13, '#8b93a6', 'center', 700);
    }
    // Launch target zone.
    if (mission.targetLeft !== undefined) {
      const top = ground - 110;
      ctx.fillStyle = 'rgba(173,226,173,0.09)';
      ctx.fillRect(mission.targetLeft, top, mission.targetRight - mission.targetLeft, ground - top);
      ctx.setLineDash([8, 6]);
      line(mission.targetLeft, top, mission.targetLeft, ground - 5, '#b4e5b0', 2);
      line(mission.targetRight, top, mission.targetRight, ground - 5, '#b4e5b0', 2);
      line(mission.targetLeft, ground - 5, mission.targetRight, ground - 5, '#b4e5b0', 3);
      ctx.setLineDash([]);
      text('LAND HERE', (mission.targetLeft + mission.targetRight) / 2, top - 12, 16, '#d1f0c5', 'center');
      for (let x = mission.targetLeft + 8; x < mission.targetRight; x += 20) {
        line(x, ground - 2, x + 10, ground - 12, 'rgba(180,229,176,0.4)', 2);
      }
    }
    // Tower quake line.
    if (mission.towerLine !== undefined) {
      const y = mission.towerLine;
      ctx.setLineDash([9, 8]);
      line(40, y, 1240, y, 'rgba(255,143,135,0.47)', 2);
      ctx.setLineDash([]);
      text('QUAKE LINE', 48, y - 12, 14, '#ffd0bd', 'left', 700);
      for (let mark = ground - 80; mark > 120; mark -= 80) {
        line(24, mark, 36, mark, 'rgba(246,211,185,0.36)', 2);
      }
    }
    // Quake cracks.
    if (quakeT > 0) {
      for (let i = 0; i < 10; i++) {
        const x = 65 + i * 121;
        if (mission.gapLeft !== undefined && x > mission.gapLeft - 10 && x < mission.gapRight + 10) continue;
        ctx.beginPath();
        ctx.moveTo(x, ground + 7);
        for (let j = 1; j < 5; j++) {
          ctx.lineTo(x + (hashRand(i * 8 + j) - 0.5) * 25, ground + 7 + j * 10);
        }
        ctx.strokeStyle = '#161d2e';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
    // Cart marker: a bobbing arrow above the first cart.
    if (carts && carts.length) {
      const c = carts[0].body.center();
      text('▼', c.x, c.y - 52 + Math.sin(visualTime * 3) * 4, 24, PALETTE.accent, 'center');
      text('CART', c.x, c.y - 76, 13, PALETTE.text, 'center');
    }
  }

  // Physics surfaces (the launch ramp, the wreck platform) painted as
  // solid timber decks with a shaded underside and bolted ends.
  function drawSurfaces(surfaces) {
    for (const s of surfaces || []) {
      line(s.x1, s.y1 + 9, s.x2, s.y2 + 9, 'rgba(16,27,44,0.35)', 10);
      line(s.x1, s.y1 + 4, s.x2, s.y2 + 4, '#6e421f', 12);
      line(s.x1, s.y1, s.x2, s.y2, '#b77b4b', 9);
      line(s.x1, s.y1 - 3, s.x2, s.y2 - 3, '#e8b878', 2.4);
      bolt(s.x1, s.y1);
      bolt(s.x2, s.y2);
    }
  }

  // ---- materials: beams, ropes, springs, boxes, balls ----
  function drawBeam(a, b, material, width) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.1) return;
    const nx = -dy / len;
    const ny = dx / len;
    const mat = MATERIALS[material] ?? MATERIALS.beam;
    const steel = material === 'steel';
    ctx.lineCap = 'round';
    line(a.x, a.y + 3, b.x, b.y + 3, 'rgba(16,27,44,0.21)', width + 5);
    line(a.x, a.y, b.x, b.y, mat.dark, width + 3);
    line(a.x, a.y, b.x, b.y, mat.color, width);
    line(
      a.x + nx * -width * 0.2, a.y + ny * -width * 0.2,
      b.x + nx * -width * 0.2, b.y + ny * -width * 0.2,
      mat.light, steel ? 2.4 : 1.5,
    );
    for (let t = 0.17; t < 0.9; t += steel ? 0.3 : 0.22) {
      const end = Math.min(0.96, t + 0.12);
      line(
        a.x + dx * t + nx * 2, a.y + dy * t + ny * 2,
        a.x + dx * end + nx * 2, a.y + dy * end + ny * 2,
        steel ? 'rgba(255,255,255,0.19)' : 'rgba(81,55,39,0.33)', 1,
      );
    }
    bolt(a.x, a.y);
    bolt(b.x, b.y);
  }

  function drawRope(c) {
    const { a, b } = c;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const rest = num(c.rest, dist);
    const sag = Math.min(35, Math.max(2, (rest - dist) * 0.45));
    const chain = c.material === 'steel';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
    ctx.lineWidth = chain ? 4 : 3;
    ctx.strokeStyle = chain ? '#87919a' : '#d0b481';
    ctx.stroke();
    const knots = Math.min(60, Math.max(1, Math.floor(dist / (chain ? 10 : 25))));
    for (let i = 1; i < knots; i++) {
      const t = i / knots;
      const x = a.x + dx * t;
      const y = a.y + dy * t + 2 * (1 - t) * t * sag;
      if (chain) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 3, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#273242';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      } else {
        dot(x, y, 2.3, '#8d704f');
      }
    }
  }

  function drawSpring(c) {
    const { a, b } = c;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const nx = -dy / len;
    const ny = dx / len;
    const turns = clamp(Math.round(len / 9), 6, 26);
    const mat = MATERIALS[c.material] ?? MATERIALS.spring;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(a.x + dx * 0.1, a.y + dy * 0.1);
    for (let i = 0; i <= turns; i++) {
      const t = 0.1 + (0.8 * i) / turns;
      const off = i === 0 || i === turns ? 0 : (i % 2 ? 5 : -5);
      ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
    }
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = '#253448';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = mat.color;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    bolt(a.x, a.y, 2);
    bolt(b.x, b.y, 2);
  }

  function drawBoxPanel(points) {
    const mat = MATERIALS.box;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = mat.color;
    ctx.fill();
    ctx.strokeStyle = mat.dark;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.save();
    ctx.clip();
    const center = points.reduce(
      (s, p) => ({ x: s.x + p.x / points.length, y: s.y + p.y / points.length }),
      { x: 0, y: 0 },
    );
    const angle = Math.atan2(points[1].y - points[0].y, points[1].x - points[0].x);
    const extent = Math.max(...points.map((p) => Math.hypot(p.x - center.x, p.y - center.y))) + 5;
    ctx.translate(center.x, center.y);
    ctx.rotate(angle);
    for (let y = -extent; y < extent; y += 13) {
      line(-extent, y, extent, y, mat.dark, 1.5);
      line(-extent, y + 2, extent, y + 2, 'rgba(255,225,168,0.3)', 1);
    }
    line(-extent, -extent, extent, extent, 'rgba(92,66,46,0.38)', 5);
    line(-extent, extent, extent, -extent, 'rgba(92,66,46,0.38)', 5);
    ctx.restore();
    for (const p of points) bolt(p.x, p.y, 2.3);
  }

  function drawBomb(x, y, radius = 15) {
    dot(x + 2, y + 3, radius + 1, 'rgba(20,32,50,0.27)');
    const g = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, 1, x, y, radius);
    g.addColorStop(0, '#626375');
    g.addColorStop(1, '#111929');
    dot(x, y, radius, g);
    line(x + 2, y - radius, x + 5, y - radius - 7, '#ab946b', 3);
    line(x + 5, y - radius - 7, x + 11, y - radius - 10, '#e6b871', 2);
    for (let i = 0; i < 5; i++) {
      const a = visualTime * 9 + i * Math.PI * 0.4;
      const sx = x + 11;
      const sy = y - radius - 10;
      line(sx, sy, sx + Math.cos(a) * 7, sy + Math.sin(a) * 7, '#ffe7a0', 1.5);
    }
    dot(x + 11, y - radius - 10, 2, '#fff4cb');
  }

  function drawParticle(p) {
    const x = p.x;
    const y = p.y;
    const r = Math.max(2, num(p.radius, 5));
    const id = p.material ?? 'beam';
    const mat = MATERIALS[id] ?? MATERIALS.beam;
    if (id === 'bomb') { drawBomb(x, y, r); return; }
    if (id === 'box') {
      const angle = num(p.angle);
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({
        x: x + (sx * Math.cos(angle) - sy * Math.sin(angle)) * r,
        y: y + (sx * Math.sin(angle) + sy * Math.cos(angle)) * r,
      }));
      drawBoxPanel(pts);
      return;
    }
    if (r < 8 && id !== 'ball' && id !== 'wheel') {
      dot(x, y, r, mat.dark);
      bolt(x, y, Math.min(2.4, r * 0.5));
      return;
    }
    const wreck = id === 'wreck' || (id === 'steel' && r >= 24);
    const wheel = id === 'wheel';
    dot(x + 2, y + 4, r, 'rgba(21,32,51,0.21)');
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r);
    g.addColorStop(0, wreck ? '#858e98' : mat.light);
    g.addColorStop(1, wreck ? '#263342' : mat.color);
    dot(x, y, r, wheel ? '#243044' : g);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, r - 1.5), 0, Math.PI * 2);
    ctx.strokeStyle = wreck ? '#a4a7ac' : mat.dark;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (wheel) {
      const rot = num(p.angle);
      dot(x, y, r * 0.76, '#9b9b93');
      dot(x, y, r * 0.64, '#3d4d5b');
      for (let i = 0; i < 8; i++) {
        const a = rot + (i * Math.PI) / 4;
        line(x, y, x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, '#c7c4ac', 2.5);
      }
      dot(x, y, r * 0.22, '#dcc799');
      bolt(x, y, Math.max(2, r * 0.1));
    } else if (wreck) {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.73, 3.4, 5.05);
      ctx.strokeStyle = 'rgba(210,210,204,0.44)';
      ctx.lineWidth = 3;
      ctx.stroke();
      bolt(x - r * 0.35, y + r * 0.25, 2.5);
      bolt(x + r * 0.38, y + r * 0.15, 2.5);
    } else {
      dot(x - r * 0.3, y - r * 0.35, r * 0.18, 'rgba(255,242,213,0.42)');
      dot(x, y, Math.max(2, r * 0.12), mat.dark);
    }
  }

  function drawAnchors(particles) {
    for (const p of particles) {
      if (p.dead || !p.fixed) continue;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 5);
      ctx.lineTo(p.x - 9, p.y + 9);
      ctx.lineTo(p.x + 9, p.y + 9);
      ctx.closePath();
      ctx.fillStyle = '#344451';
      ctx.fill();
      ctx.strokeStyle = '#e2c88f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      bolt(p.x, p.y, 2.5);
    }
  }

  // Boxes are drawn as one filled panel (convex hull of their corners)
  // instead of four separate beams, so a crate reads as a solid crate.
  function collectBoxPanels(particles, constraints) {
    const parents = new Map();
    const members = new Map();
    const find = (pt) => {
      if (!parents.has(pt)) parents.set(pt, pt);
      let root = pt;
      while (parents.get(root) !== root) root = parents.get(root);
      let cur = pt;
      while (parents.get(cur) !== cur) {
        const nxt = parents.get(cur);
        parents.set(cur, root);
        cur = nxt;
      }
      return root;
    };
    const boxJoints = constraints.filter((c) => !c.broken && c.a && c.b
      && !c.a.dead && !c.b.dead && (!c.kind || c.kind === 'stick')
      && (c.material === 'box'
        || (c.a.material === 'box' && c.b.material === 'box')));
    for (const c of boxJoints) parents.set(find(c.b), find(c.a));
    for (const p of particles) {
      if (parents.has(p) && !p.dead) {
        const root = find(p);
        if (!members.has(root)) members.set(root, []);
        members.get(root).push(p);
      }
    }
    const panels = [];
    const hiddenParticles = new Set();
    const hiddenJoints = new Set();
    for (const pts of members.values()) {
      if (pts.length < 3) continue;
      // Corners of a box are axis-ish; sort around the centroid.
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      const hull = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
      panels.push(hull);
      for (const p of pts) hiddenParticles.add(p);
    }
    for (const c of boxJoints) {
      if (hiddenParticles.has(c.a) && hiddenParticles.has(c.b)) hiddenJoints.add(c);
    }
    return { panels, hiddenJoints, hiddenParticles };
  }

  // ---- ghost preview, toolbar icons, HUD, title, overlays ----
  function drawGhost(ui) {
    const ghost = ui.ghost;
    const tool = ui.tool || 'beam';
    const buildTools = new Set(['beam', 'plank', 'steel', 'ball', 'box', 'wheel', 'rope', 'spring']);
    if (ghost && buildTools.has(tool)) {
      ctx.fillStyle = 'rgba(255,235,188,0.15)';
      for (let x = 20; x < FIELD.width; x += 20) {
        for (let y = 100; y < FIELD.groundY; y += 20) {
          ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
        }
      }
    }
    if (ghost) {
      const x1 = num(ghost.x1, num(ghost.x));
      const y1 = num(ghost.y1, num(ghost.y));
      const x2 = num(ghost.x2, x1);
      const y2 = num(ghost.y2, y1);
      const kind = ghost.kind || tool;
      ctx.save();
      ctx.globalAlpha = 0.6;
      if (['beam', 'plank', 'steel'].includes(kind)) {
        drawBeam({ x: x1, y: y1 }, { x: x2, y: y2 }, kind, kind === 'plank' ? 14 : 10);
      } else if (kind === 'rope' || kind === 'spring') {
        const c = {
          a: { x: x1, y: y1 }, b: { x: x2, y: y2 },
          rest: Math.hypot(x2 - x1, y2 - y1), material: kind,
        };
        if (kind === 'rope') drawRope(c);
        else drawSpring(c);
      } else if (kind === 'bomb') {
        drawBomb(x2, y2, 16);
      } else if (kind === 'erase' || kind === 'grab') {
        ctx.beginPath();
        ctx.arc(x2, y2, kind === 'erase' ? 28 : 18, 0, Math.PI * 2);
        ctx.strokeStyle = kind === 'erase' ? '#ff9b8f' : '#c1edee';
        ctx.lineWidth = 2;
        ctx.stroke();
        line(x2 - 6, y2, x2 + 6, y2, ctx.strokeStyle, 2);
        if (kind === 'grab') line(x2, y2 - 6, x2, y2 + 6, ctx.strokeStyle, 2);
      } else {
        if (kind === 'wreck') {
          drawRope({
            a: { x: x2, y: Math.max(96, y2 - 130) }, b: { x: x2, y: y2 - 25 },
            rest: 130, material: 'steel',
          });
        }
        drawParticle({
          x: x2, y: y2,
          radius: kind === 'wreck' ? 29 : kind === 'box' ? 23 : 18,
          material: kind === 'wreck' ? 'steel' : kind,
        });
      }
      // Endpoint dots mark exactly where the piece will attach.
      dot(x1, y1, 6, '#fff0bb');
      dot(x2, y2, 6, '#fff0bb');
      ctx.beginPath(); ctx.arc(x1, y1, 10, 0, Math.PI * 2); ctx.strokeStyle = '#ffdf95'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(x2, y2, 10, 0, Math.PI * 2); ctx.strokeStyle = '#ffdf95'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
    const hover = ui.hover;
    if (hover && !hover.dead && Number.isFinite(hover.x) && Number.isFinite(hover.y)) {
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, num(hover.radius, 6) + 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffdf95';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawToolIcon(id, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineCap = 'round';
    if (['beam', 'plank', 'steel'].includes(id)) {
      drawBeam({ x: -15, y: 6 }, { x: 15, y: -6 }, id, id === 'plank' ? 9 : 7);
    } else if (id === 'rope') {
      drawRope({ a: { x: -16, y: -5 }, b: { x: 16, y: -5 }, rest: 55, material: 'rope' });
    } else if (id === 'spring') {
      drawSpring({ a: { x: -17, y: 0 }, b: { x: 17, y: 0 }, material: 'spring' });
    } else if (id === 'bomb') {
      drawBomb(0, 3, 10);
    } else if (id === 'box') {
      drawBoxPanel([{ x: -11, y: -11 }, { x: 11, y: -11 }, { x: 11, y: 11 }, { x: -11, y: 11 }]);
    } else if (id === 'ball' || id === 'wheel' || id === 'wreck') {
      if (id === 'wreck') line(0, -20, 0, -8, '#aeb5b5', 3);
      drawParticle({ x: 0, y: 2, radius: 12, material: id === 'wreck' ? 'steel' : id });
    } else if (id === 'erase') {
      ctx.rotate(-0.5);
      panel(-12, -8, 24, 16, '#edaa9c', 'rgba(255,240,212,0.33)', 3);
      ctx.fillStyle = '#765f77';
      ctx.fillRect(3, -7, 8, 14);
    } else {
      // grab: a simple hand cursor
      ctx.beginPath();
      ctx.moveTo(-10, 12);
      ctx.lineTo(-10, -2);
      ctx.lineTo(-5, -4);
      ctx.lineTo(-5, -13);
      ctx.lineTo(0, -13);
      ctx.lineTo(0, -4);
      ctx.lineTo(10, -2);
      ctx.lineTo(12, 6);
      ctx.lineTo(6, 13);
      ctx.closePath();
      ctx.fillStyle = '#c6dfd3';
      ctx.fill();
      ctx.strokeStyle = '#42606c';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStars(stars, x, y, size = 23, centered = false) {
    const count = clamp(Math.floor(num(stars)), 0, 3);
    for (let i = 0; i < 3; i++) {
      text('★', x + (i - (centered ? 1 : 0)) * (size + 5), y, size,
        i < count ? PALETTE.accent : '#657080', 'center');
    }
  }

  function drawHud(mission, data, interactive) {
    panel(18, 14, 1244, 66, 'rgba(20,33,50,0.93)', 'rgba(255,225,176,0.16)', 13);
    text('TUMBLEFORGE', 36, 44, 24, PALETTE.accent, 'left', 900);
    text('FREE WORKSHOP · 4 MISSIONS', 38, 64, 10, '#b5bdc9', 'left', 700);
    line(286, 29, 286, 64, 'rgba(200,209,222,0.19)');
    text(mission.name, 307, 44, 21);
    text(mission.hint, 308, 63, 11, PALETTE.muted);
    text('SCORE', 601, 32, 10, PALETTE.muted);
    text(Math.floor(data.score).toLocaleString(), 601, 59, 24, PALETTE.text, 'left', 800);
    text('BEST', 748, 32, 10, PALETTE.muted);
    text(Math.floor(data.best).toLocaleString(), 748, 59, 22, PALETTE.text);
    drawStars(data.stars, 906, 54, 23);
    const seconds = Math.max(0, Math.floor(data.time));
    const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    text('ELAPSED', 1061, 32, 10, PALETTE.muted);
    text(clock, 1061, 59, 23, PALETTE.text);
    panel(1202, 27, 39, 39, 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0.13)', 8);
    line(1216, 39, 1216, 54, PALETTE.text, 3);
    line(1227, 39, 1227, 54, PALETTE.text, 3);
    if (interactive) addHit('pause', 'pause', 1202, 27, 39, 39);
    panel(18, 592, 1244, 40, 'rgba(20,33,50,0.87)', 'rgba(255,255,255,0.09)', 9);
    text(mission.objective, 33, 618, 15, PALETTE.text);
    const scrapLabel = Number.isFinite(data.budget)
      ? `SCRAP ${Math.floor(data.scrap)}/${Math.floor(data.budget)}`
      : `SCRAP ${Math.floor(data.scrap)}`;
    const stressPct = Math.round(clamp(data.peakStress, 0, 1) * 100);
    const stressColor = stressPct > 80 ? '#ff7a6e' : stressPct > 50 ? '#ffb03a' : '#9db6bf';
    panel(492, 597, 322, 30, 'rgba(10,18,30,0.55)', 'rgba(255,255,255,0.07)', 7);
    text(scrapLabel, 640, 620, 18, '#ffd98f', 'right', 800);
    text(`PEAK STRESS ${stressPct}%`, 802, 620, 18, stressColor, 'right', 800);
    if (data.slowmo) text('SLOW ×0.3', 884, 618, 13, '#83bded', 'right', 800);
    text('SPACE cart · X quake · C wind · Z undo · R blueprint · S slow-mo', 1245, 617, 11, '#c8ced6', 'right');
    panel(18, 640, 1244, 70, 'rgba(18,32,50,0.96)', 'rgba(255,225,176,0.16)', 12);
    const width = 1232 / Math.max(1, TOOLS.length);
    TOOLS.forEach((id, index) => {
      const x = 24 + index * width;
      const active = id === data.tool;
      if (active) panel(x + 2, 645, width - 4, 60, 'rgba(183,123,52,0.24)', '#ffd386', 8);
      else if (index) line(x, 653, x, 698, 'rgba(255,255,255,0.06)');
      drawToolIcon(id, x + width / 2, 665);
      const label = TOOL_LABELS[id] || MATERIALS[id]?.label || id;
      text(label, x + width / 2, 698, 13, active ? '#ffe3ac' : '#d7d9d8', 'center', active ? 800 : 600);
      if (index < 10) text((index + 1) % 10, x + 9, 657, 9, '#a9b2bf');
      if (interactive) addHit('tool', id, x, 642, width, 66);
    });
    if (data.message) {
      ctx.font = `700 17px ${FONT}`;
      const w = Math.min(1110, ctx.measureText(data.message).width + 48);
      panel(640 - w / 2, 94, w, 42, 'rgba(23,36,53,0.93)', 'rgba(255,213,139,0.4)', 10);
      text(data.message, 640, 121, 17, '#ffe0a8', 'center', 700);
    }
  }

  function wrappedText(value, x, y, maxWidth, size, color, lineHeight, maxLines = 3) {
    ctx.font = `500 ${size}px ${FONT}`;
    const words = String(value).split(/\s+/);
    let row = '';
    let lines = 0;
    for (const word of words) {
      const candidate = row ? `${row} ${word}` : word;
      if (row && ctx.measureText(candidate).width > maxWidth) {
        text(row, x, y + lines * lineHeight, size, color, 'left', 500);
        row = word;
        lines++;
        if (lines >= maxLines) return;
      } else {
        row = candidate;
      }
    }
    if (row) text(row, x, y + lines * lineHeight, size, color, 'left', 500);
  }

  function drawTitle(selectedMission) {
    ctx.fillStyle = 'rgba(17,30,53,0.35)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('THE WORKSHOP AT THE END OF THE WORLD', 640, 110, 14, '#ffdfb1', 'center', 700);
    text('TUMBLEFORGE', 643, 193, 83, 'rgba(20,35,56,0.73)', 'center', 900);
    text('TUMBLEFORGE', 640, 186, 83, '#ffda99', 'center', 900);
    text('Make something magnificent. Discover how it falls.', 640, 226, 23, '#fff1d9', 'center', 500);
    const five = MISSION_ORDER.length > 4;
    const cardW = five ? 222 : 282;
    const gap = 16;
    const startX = five ? 51 : 52;
    MISSION_ORDER.forEach((id, index) => {
      const mission = MISSIONS[id];
      const x = startX + index * (cardW + gap);
      const active = selectedMission === id;
      panel(x, 274, cardW, 190, active ? 'rgba(35,52,71,0.96)' : 'rgba(23,38,61,0.91)',
        active ? '#ffd18a' : 'rgba(213,200,176,0.23)', 14);
      text(`0${index + 1}`, x + 18, 302, 12, active ? PALETTE.accent : '#aeb8c7');
      const iconX = x + cardW - 34;
      const iconY = 307;
      if (id === 'free') {
        drawToolIcon('beam', iconX, iconY);
      } else if (id === 'tower') {
        for (let level = 0; level < 3; level++) {
          line(iconX - 12 + level * 2, iconY + 9 - level * 7,
            iconX + 12 - level * 2, iconY + 9 - level * 7, '#edbf83', 4);
        }
      } else if (id === 'bridge') {
        line(iconX - 15, iconY + 6, iconX + 15, iconY + 6, '#edbf83', 4);
        line(iconX - 15, iconY + 7, iconX - 15, iconY - 8, '#edbf83', 3);
        line(iconX + 15, iconY + 7, iconX + 15, iconY - 8, '#edbf83', 3);
      } else if (id === 'wreck') {
        line(iconX - 14, iconY + 10, iconX + 14, iconY + 10, '#edbf83', 4);
        dot(iconX - 8, iconY - 2, 6, '#c99b62');
        dot(iconX + 3, iconY - 2, 6, '#c99b62');
        dot(iconX - 2, iconY - 13, 6, '#ff7d82');
      } else {
        line(iconX - 15, iconY + 11, iconX + 13, iconY - 8, '#edbf83', 4);
        dot(iconX + 8, iconY - 13, 5, '#b9d9c2');
      }
      text(mission.name, x + 18, 338, five ? 20 : 24, active ? '#ffe0a5' : '#f2e3cd', 'left', 800);
      wrappedText(mission.objective, x + 18, 369, cardW - 36, five ? 14 : 15, '#cbd0d4', 21, 3);
      text(active ? 'SELECTED  ●' : 'CLICK TO SELECT', x + 18, 447, 11, active ? '#ffd38c' : '#a0afc1');
      addHit('mission', id, x, 274, cardW, 190);
    });
    panel(472, 506, 336, 62, '#f3c17e', '#ffe6b4', 12);
    text('Click to start', 640, 546, 26, '#213043', 'center', 800);
    addHit('start', selectedMission, 472, 506, 336, 62);
    text('Drag to build  ·  1–0 tools  ·  SPACE cart  ·  X quake  ·  C wind  ·  Z undo  ·  R retry from blueprint  ·  S slow-mo', 640, 606, 15, '#f2dbc2', 'center');
    text('A tiny physics workshop with spectacularly questionable engineering.', 640, 685, 14, '#bfbdc7', 'center', 500);
  }

  function drawOverlay(screen, mission, data) {
    ctx.fillStyle = 'rgba(9,21,36,0.66)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const paused = screen === SCREEN_PAUSED;
    panel(390, 177, 500, paused ? 330 : 365, 'rgba(25,41,59,0.94)', 'rgba(247,207,140,0.4)', 20);
    text(paused ? 'WORKSHOP PAUSED' : data.won ? 'BUILT TO AMAZE' : 'WHAT A BEAUTIFUL MESS',
      640, 229, paused ? 29 : 27, PALETTE.accent, 'center', 900);
    text(mission.name, 640, 264, 20, '#d7d6d1', 'center');
    if (paused) {
      text('Your next terrible idea can wait a moment.', 640, 313, 17, '#c3cad1', 'center', 500);
      panel(474, 348, 332, 51, '#efbf7c', '#ffe0a2', 10);
      text('Continue building', 640, 382, 22, '#203044', 'center', 800);
      addHit('resume', 'resume', 474, 348, 332, 51);
      text('P / ESC to resume   ·   R retry from blueprint', 640, 454, 16, '#d5d7d8', 'center');
    } else {
      drawStars(data.stars, 640, 311, 36, true);
      text(Math.floor(data.score).toLocaleString(), 640, 365, 44, '#fff0d3', 'center', 900);
      text(`BEST ${Math.floor(data.best).toLocaleString()}`, 640, 393, 14, '#bbc6ce', 'center');
      panel(474, 423, 332, 52, '#efbf7c', '#ffe0a2', 10);
      text('Press R — retry from blueprint', 640, 458, 20, '#203044', 'center', 800);
      addHit('restart', mission.id ?? 'free', 474, 423, 332, 52);
      text(data.won ? 'Engineering triumph. Demolition optional.' : 'Every collapse is a new blueprint.',
        640, 514, 15, '#c5cbd0', 'center');
    }
  }

  function draw(world = {}, screen = SCREEN_PLAY, ui = {}) {
    world = world || {};
    ui = ui || {};
    if (dpr !== (window.devicePixelRatio || 1)) resize();
    const now = performance.now();
    const dt = screen === SCREEN_PAUSED ? 0 : clamp((now - prevDraw) / 1000, 0, 0.05);
    prevDraw = now;
    visualTime += dt;
    hitRegions.length = 0;
    const state = world.state || {};
    const physics = world.physics || {};
    const missionId = typeof ui.mission === 'string' ? ui.mission : (state.mission ?? 'free');
    const mission = MISSIONS[missionId] ?? MISSIONS.free;
    const particles = (physics.particles || []).filter((p) => !p.dead);
    const constraints = physics.constraints || [];
    // Drain world events (scored, with win/explosion info) for effects.
    if (typeof world.takeWorldEvents === 'function') {
      for (const ev of world.takeWorldEvents()) fx.receiveEvent(ev);
    } else if (typeof physics.takeEvents === 'function') {
      for (const ev of physics.takeEvents()) fx.receiveEvent(ev);
    }
    const message = ui.message ?? state.message ?? '';
    const data = {
      tool: ui.tool || 'beam',
      score: num(ui.score, num(state.score)),
      best: num(ui.best, num(state.best)),
      stars: num(ui.stars, num(state.stars)),
      time: num(ui.time, num(state.time)),
      scrap: num(ui.scrap, num(state.scrap)),
      budget: ui.budget ?? state.budget ?? Infinity,
      peakStress: num(ui.peakStress, num(state.peakStress)),
      slowmo: !!(ui.slowmo ?? false),
      won: ui.won ?? state.won ?? false,
      message: typeof message === 'object' ? String(message.text || '') : String(message),
    };
    const windT = num(ui.windT, num(state.windT));
    const quakeT = num(ui.quakeT, num(state.quakeT));
    fx.update(dt, windT > 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0c1422';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, FIELD.width, FIELD.height);
    ctx.clip();
    ctx.save();
    const shake = screen === SCREEN_PAUSED
      ? 0
      : clamp(num(ui.shake) + fx.getShake() + (quakeT > 0 ? 2.5 : 0), 0, 18);
    ctx.translate(Math.sin(visualTime * 81) * shake, Math.cos(visualTime * 67) * shake * 0.6);
    drawBackground(screen === SCREEN_TITLE);
    // The chasm is drawn from the physics ground spans when they
    // exist, so any mode staged over the gap (e.g. a Free Workshop
    // build shot) shows the pit it actually has.
    const spans = physics.groundSpans;
    const missionView = spans && spans.length === 2
      ? { ...mission, gapLeft: spans[0].x2, gapRight: spans[1].x1 }
      : mission;
    drawGround(missionView, quakeT, world.carts);
    drawSurfaces(physics.surfaces);
    const boxes = collectBoxPanels(particles, constraints);
    for (const c of constraints) {
      if (c.broken || !c.a || !c.b || c.a.dead || c.b.dead || boxes.hiddenJoints.has(c)) continue;
      if (c.kind === 'rope') drawRope(c);
      else if (c.kind === 'spring') drawSpring(c);
      else {
        drawBeam(c.a, c.b, c.material, c.material === 'plank' ? 14 : c.material === 'steel' ? 9 : 11);
        // Live stress paint: a member past half its breaking load
        // glows amber, then red — you can see the failure coming.
        if (Number.isFinite(c.breakForce) && c.lastLoad) {
          const ratio = c.lastLoad / c.breakForce;
          if (ratio > 0.5) {
            ctx.save();
            ctx.globalAlpha = Math.min(0.85, (ratio - 0.5) * 1.7);
            line(c.a.x, c.a.y, c.b.x, c.b.y, ratio > 0.8 ? '#ff5347' : '#ffb03a', 5);
            ctx.restore();
          }
        }
      }
    }
    for (const panelPts of boxes.panels) drawBoxPanel(panelPts);
    for (const p of particles) {
      if (!boxes.hiddenParticles.has(p)) drawParticle(p);
    }
    drawAnchors(particles);
    fx.draw();
    if (screen === SCREEN_PLAY) drawGhost(ui);
    ctx.restore();
    if (screen === SCREEN_TITLE) drawTitle(missionId);
    else {
      drawHud({ ...mission, id: missionId }, data, screen === SCREEN_PLAY);
      if (screen === SCREEN_PAUSED || screen === SCREEN_OVER) {
        drawOverlay(screen, { ...mission, id: missionId }, data);
      }
    }
    ctx.restore();
  }

  function destroy() {
    window.removeEventListener('resize', resize);
    fx.clear();
    hitRegions.length = 0;
  }

  window.addEventListener('resize', resize);
  resize();
  return {
    draw, resize, screenToWorld, worldToScreen, hitTest, destroy,
    spawnDust: fx.spawnDust, spawnSplinters: fx.spawnSplinters, spawnExplosion: fx.spawnExplosion, receiveEvent: fx.receiveEvent,
    get hitRegions() { return hitRegions.map((r) => ({ ...r })); },
  };
}
