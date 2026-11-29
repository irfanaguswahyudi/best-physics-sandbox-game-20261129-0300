// Verlet physics engine: points, distance constraints, circles, ground
// spans and sloped surfaces. No DOM, no canvas, no Math.random inside
// step() — the same seed and inputs always give the same simulation.
//
// A particle is { x, y, px, py, radius, mass, invMass, fixed, friction,
// restitution, material, dead, group, angle, grounded }.
// A constraint is { a, b, rest, stiffness, breakForce, kind, broken,
// material, springK, radius, collidable, visible } where kind is
// 'stick' (rigid both ways), 'rope' (pulls only) or 'spring' (soft pull).
import { FIELD, GRAVITY, STEP, PHYSICS } from './config.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function pairKey(a, b) {
  return a.serial < b.serial ? `${a.serial}:${b.serial}` : `${b.serial}:${a.serial}`;
}

export function createPhysics(rng, opts = {}) {
  const tune = { ...PHYSICS, ...opts };
  const particles = [];
  const constraints = [];
  const surfaces = []; // sloped ground pieces: { x1, y1, x2, y2, id }
  const events = [];
  const grid = new Map();
  const linked = new Set(); // pairs joined by a live constraint
  const seenImpacts = new Set();
  let serial = 1;
  let groupId = 1;
  let wind = 0;
  let lastDt = STEP;

  const engine = {
    particles,
    constraints,
    surfaces,
    events,
    groundSpans: null, // [{ x1, x2, y }] — null means one flat span at groundY
  };

  function emit(ev) {
    if (events.length < tune.eventLimit) events.push(ev);
  }

  function liveParticles() {
    let n = 0;
    for (const p of particles) if (!p.dead) n++;
    return n;
  }

  function liveConstraints() {
    let n = 0;
    for (const c of constraints) if (!c.broken && !c.a.dead && !c.b.dead) n++;
    return n;
  }

  function invMass(p) {
    return p.fixed || p.dead ? 0 : p.invMass;
  }

  function addParticle(x, y, o = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (liveParticles() >= tune.maxParticles) return null;
    const mass = Math.max(tune.minMass, o.mass ?? 1);
    const jitter = Math.max(0, o.jitter || 0);
    if (jitter && rng) {
      x += (rng.next() - 0.5) * jitter;
      y += (rng.next() - 0.5) * jitter;
    }
    const p = {
      x, y, px: x, py: y,
      serial: serial++,
      radius: Math.max(0, o.radius ?? tune.defaultRadius),
      mass,
      invMass: o.fixed ? 0 : 1 / mass,
      fixed: !!o.fixed,
      friction: clamp(o.friction ?? tune.defaultFriction, 0, 1),
      restitution: clamp(o.restitution ?? tune.defaultRestitution, 0, 1),
      material: o.material ?? 'beam',
      dead: false,
      group: o.group ?? 0,
      angle: o.angle ?? 0,
      grounded: false,
    };
    particles.push(p);
    return p;
  }

  function addConstraint(a, b, o = {}) {
    if (!a || !b || a === b || a.dead || b.dead) return null;
    if (liveConstraints() >= tune.maxConstraints) return null;
    const c = {
      a, b,
      rest: Math.max(0, o.restLength ?? Math.hypot(b.x - a.x, b.y - a.y)),
      stiffness: clamp(o.stiffness ?? 1, 0, 1),
      breakForce: Math.max(0, o.breakForce ?? Infinity),
      kind: o.kind ?? 'stick',
      broken: false,
      material: o.material ?? 'beam',
      springK: Math.max(0, o.springK ?? tune.defaultSpringK),
      radius: Math.max(0, o.radius ?? tune.defaultJointRadius),
      collidable: o.collidable ?? ((o.kind ?? 'stick') === 'stick'),
      visible: o.visible !== false,
    };
    constraints.push(c);
    return c;
  }

  // A box is 4 corner particles + 4 edge constraints + 2 diagonals.
  function addBox(cx, cy, w, h, o = {}) {
    if (!(w > 0 && h > 0)) return null;
    if (liveParticles() + 4 > tune.maxParticles || liveConstraints() + 6 > tune.maxConstraints) return null;
    const group = o.group ?? groupId++;
    const angle = o.angle ?? 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const dx = (sx * w) / 2;
      const dy = (sy * h) / 2;
      return addParticle(cx + dx * cos - dy * sin, cy + dx * sin + dy * cos, {
        ...o, group, mass: (o.mass ?? 4) / 4,
        radius: o.radius ?? tune.defaultJointRadius,
        material: o.material ?? 'box',
      });
    });
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
    const joints = edges.map(([i, j], k) => addConstraint(corners[i], corners[j], {
      ...o, material: o.material ?? 'box', kind: 'stick',
      visible: k < 4, collidable: k < 4 && o.collidable !== false,
    }));
    const box = {
      particles: corners, constraints: joints, cx, cy, width: w, height: h,
      center() {
        const alive = corners.filter((p) => !p.dead);
        if (alive.length) {
          box.cx = alive.reduce((s, p) => s + p.x, 0) / alive.length;
          box.cy = alive.reduce((s, p) => s + p.y, 0) / alive.length;
        }
        return { x: box.cx, y: box.cy };
      },
    };
    return box;
  }

  function breakConstraint(c, strength) {
    if (!c || c.broken) return;
    c.broken = true;
    linked.delete(pairKey(c.a, c.b));
    emit({
      type: 'break',
      x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2,
      strength, material: c.material,
    });
  }

  function removeConstraint(c) {
    if (!c || c.broken) return false;
    c.broken = true;
    linked.delete(pairKey(c.a, c.b));
    return true;
  }

  function removeParticle(p) {
    if (!p || p.dead) return false;
    p.dead = true;
    for (const c of constraints) {
      if (c.a === p || c.b === p) removeConstraint(c);
    }
    return true;
  }

  function noteImpact(p, speed, key) {
    if (speed < tune.impactThreshold || seenImpacts.has(key)) return;
    seenImpacts.add(key);
    emit({ type: 'impact', x: p.x, y: p.y, strength: speed, material: p.material });
  }

  // Push two bodies apart along a normal and bounce/friction their velocity.
  function resolveContact(a, b, nx, ny, depth, dt, key) {
    const wa = invMass(a);
    const wb = b ? invMass(b) : 0;
    const total = wa + wb;
    if (!total || depth <= 0) return;
    let avx = (a.x - a.px) / dt;
    let avy = (a.y - a.py) / dt;
    let bvx = b ? (b.x - b.px) / dt : 0;
    let bvy = b ? (b.y - b.py) / dt : 0;
    a.x += nx * depth * (wa / total);
    a.y += ny * depth * (wa / total);
    if (b) {
      b.x -= nx * depth * (wb / total);
      b.y -= ny * depth * (wb / total);
    }
    const closing = (avx - bvx) * nx + (avy - bvy) * ny;
    if (closing < 0) {
      const bounce = -closing > tune.bounceThreshold
        ? Math.min(a.restitution, b ? b.restitution : a.restitution) : 0;
      const impulse = (-(1 + bounce) * closing) / total;
      const tx = -ny;
      const ty = nx;
      const tangent = (avx - bvx) * tx + (avy - bvy) * ty;
      const friction = b ? Math.sqrt(a.friction * b.friction) : a.friction;
      const tImpulse = clamp(-tangent / total, -impulse * friction, impulse * friction);
      avx += (nx * impulse + tx * tImpulse) * wa;
      avy += (ny * impulse + ty * tImpulse) * wa;
      bvx -= (nx * impulse + tx * tImpulse) * wb;
      bvy -= (ny * impulse + ty * tImpulse) * wb;
      noteImpact(a, -closing, key);
    }
    a.px = a.x - avx * dt;
    a.py = a.y - avy * dt;
    if (b) {
      b.px = b.x - bvx * dt;
      b.py = b.y - bvy * dt;
    }
    if (ny < -0.45) a.grounded = true;
    if (b && ny > 0.45) b.grounded = true;
  }

  function rebuildGrid() {
    grid.clear();
    for (const p of particles) {
      if (p.dead || p.radius <= 0) continue;
      const x0 = Math.floor((p.x - p.radius) / tune.cellSize);
      const x1 = Math.floor((p.x + p.radius) / tune.cellSize);
      const y0 = Math.floor((p.y - p.radius) / tune.cellSize);
      const y1 = Math.floor((p.y + p.radius) / tune.cellSize);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const key = `${gx},${gy}`;
          let bucket = grid.get(key);
          if (!bucket) { bucket = []; grid.set(key, bucket); }
          bucket.push(p);
        }
      }
    }
  }

  function collideCircles(dt) {
    const checked = new Set();
    for (const bucket of grid.values()) {
      for (let i = 0; i < bucket.length; i++) {
        for (let j = i + 1; j < bucket.length; j++) {
          const a = bucket[i];
          const b = bucket[j];
          const key = pairKey(a, b);
          if (checked.has(key)) continue;
          checked.add(key);
          if (linked.has(key)) continue;
          if (a.group && a.group === b.group) continue;
          if (!invMass(a) && !invMass(b)) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const r = a.radius + b.radius;
          const sq = dx * dx + dy * dy;
          if (sq >= r * r) continue;
          const dist = Math.sqrt(sq);
          resolveContact(a, b, dist ? dx / dist : 1, dist ? dy / dist : 0, r - dist, dt, `circle:${key}`);
        }
      }
    }
  }

  // A ball resting on a beam: treat the beam as a thick segment.
  function collideBeam(c, dt) {
    if (c.broken || !c.collidable || c.kind !== 'stick') return;
    const a = c.a;
    const b = c.b;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const sq = dx * dx + dy * dy;
    if (sq < 0.000001) return;
    const x0 = Math.floor((Math.min(a.x, b.x) - c.radius) / tune.cellSize);
    const x1 = Math.floor((Math.max(a.x, b.x) + c.radius) / tune.cellSize);
    const y0 = Math.floor((Math.min(a.y, b.y) - c.radius) / tune.cellSize);
    const y1 = Math.floor((Math.max(a.y, b.y) + c.radius) / tune.cellSize);
    const checked = new Set();
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        for (const p of grid.get(`${gx},${gy}`) ?? []) {
          if (checked.has(p.serial) || p === a || p === b || p.dead) continue;
          checked.add(p.serial);
          if (p.group && (p.group === a.group || p.group === b.group)) continue;
          if (linked.has(pairKey(p, a)) || linked.has(pairKey(p, b))) continue;
          const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / sq, 0, 1);
          if (t <= 0 || t >= 1) continue;
          const ox = p.x - a.x - dx * t;
          const oy = p.y - a.y - dy * t;
          const dist = Math.hypot(ox, oy);
          const r = p.radius + c.radius;
          if (dist >= r) continue;
          const len = Math.sqrt(sq);
          const nx = dist ? ox / dist : dy / len;
          const ny = dist ? oy / dist : -dx / len;
          const u = 1 - t;
          const wp = invMass(p);
          const wa = invMass(a);
          const wb = invMass(b);
          const total = wp + wa * u * u + wb * t * t;
          if (!total) continue;
          const pvx = (p.x - p.px) / dt;
          const pvy = (p.y - p.py) / dt;
          const avx = (a.x - a.px) / dt;
          const avy = (a.y - a.py) / dt;
          const bvx = (b.x - b.px) / dt;
          const bvy = (b.y - b.py) / dt;
          const speed = (pvx - avx * u - bvx * t) * nx + (pvy - avy * u - bvy * t) * ny;
          const push = (r - dist) / total;
          const bounce = -speed > tune.bounceThreshold ? p.restitution : 0;
          const impulse = speed < 0 ? (-(1 + bounce) * speed) / total : 0;
          for (const [node, w, vx, vy] of [
            [p, wp, pvx, pvy], [a, -wa * u, avx, avy], [b, -wb * t, bvx, bvy],
          ]) {
            node.x += nx * push * w;
            node.y += ny * push * w;
            node.px = node.x - (vx + nx * impulse * w) * dt;
            node.py = node.y - (vy + ny * impulse * w) * dt;
          }
          if (ny < -0.45) p.grounded = true;
          noteImpact(p, -speed, `beam:${p.serial}:${pairKey(a, b)}`);
        }
      }
    }
  }

  function collideTerrain(p, dt) {
    if (p.dead || !invMass(p)) return;
    const r = p.radius;
    if (p.x < r) resolveContact(p, null, 1, 0, r - p.x, dt, `left:${p.serial}`);
    if (p.x > FIELD.width - r) resolveContact(p, null, -1, 0, p.x + r - FIELD.width, dt, `right:${p.serial}`);
    const spans = engine.groundSpans ?? [{ x1: 0, x2: FIELD.width, y: FIELD.groundY }];
    for (const span of spans) {
      if (p.x < span.x1 || p.x > span.x2) continue;
      // Falling through the gap from below must not snap back up.
      if (engine.groundSpans && p.py - r > span.y) continue;
      if (p.y + r > span.y) {
        resolveContact(p, null, 0, -1, p.y + r - span.y, dt, `ground:${p.serial}`);
      }
    }
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const sq = dx * dx + dy * dy;
      if (!sq) continue;
      const t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / sq;
      if (t < 0 || t > 1) continue;
      const len = Math.sqrt(sq);
      const nx = dy / len;
      const ny = -dx / len;
      const dist = (p.x - s.x1) * nx + (p.y - s.y1) * ny;
      const prev = (p.px - s.x1) * nx + (p.py - s.y1) * ny;
      if (dist < r && (dist >= -r || prev >= r)) {
        resolveContact(p, null, nx, ny, r - dist, dt, `surface:${i}:${p.serial}`);
      }
    }
  }

  function solveConstraint(c, dt) {
    if (c.broken || c.a.dead || c.b.dead) return;
    const a = c.a;
    const b = c.b;
    const wa = invMass(a);
    const wb = invMass(b);
    const total = wa + wb;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const err = len - c.rest;
    if (!total || (c.kind === 'rope' && err <= 0)) return;
    // Break check: strain load scaled the same way the solver sees it.
    const load = c.kind === 'spring'
      ? Math.abs(err) * c.springK * c.stiffness
      : (Math.abs(err) * c.stiffness) / (dt * dt * total);
    // Remember the load so the renderer can paint live stress and the
    // HUD can show how close the build is to snapping.
    c.lastLoad = load * tune.forceScale;
    if (load * tune.forceScale > c.breakForce) {
      breakConstraint(c, load * tune.forceScale);
      return;
    }
    if (!len || !c.stiffness) return;
    const perPass = 1 - Math.pow(1 - c.stiffness, 1 / tune.iterations);
    const slack = c.kind === 'spring' ? 1 / (Math.max(0.000001, c.springK) * dt * dt) : 0;
    const fix = (err * perPass) / ((total + slack) * len);
    a.x += dx * fix * wa;
    a.y += dy * fix * wa;
    b.x -= dx * fix * wb;
    b.y -= dy * fix * wb;
  }

  function compact() {
    let n = 0;
    for (const p of particles) if (!p.dead) particles[n++] = p;
    particles.length = n;
    n = 0;
    for (const c of constraints) {
      if (!c.broken && !c.a.dead && !c.b.dead) constraints[n++] = c;
    }
    constraints.length = n;
  }

  function step(dt = STEP) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    lastDt = dt;
    seenImpacts.clear();
    linked.clear();
    for (const c of constraints) {
      if (!c.broken && !c.a.dead && !c.b.dead) linked.add(pairKey(c.a, c.b));
    }
    for (const p of particles) {
      if (p.dead) continue;
      p.grounded = false;
      if (p.fixed) { p.px = p.x; p.py = p.y; continue; }
      let dx = (p.x - p.px) * tune.damping;
      let dy = (p.y - p.py) * tune.damping;
      const speed = Math.hypot(dx, dy);
      const cap = tune.maxSpeed * dt;
      if (speed > cap) { dx *= cap / speed; dy *= cap / speed; }
      p.px = p.x;
      p.py = p.y;
      p.x += dx + wind * dt * dt;
      p.y += dy + GRAVITY * dt * dt;
      if (p.material === 'wheel' && p.radius) p.angle += dx / p.radius;
      if (p.y > FIELD.height + tune.abyssMargin) removeParticle(p);
    }
    for (let pass = 0; pass < tune.iterations; pass++) {
      for (const c of constraints) solveConstraint(c, dt);
      rebuildGrid();
      collideCircles(dt);
      for (const c of constraints) collideBeam(c, dt);
      for (const p of particles) collideTerrain(p, dt);
    }
    compact();
  }

  function applyImpulse(x, y, radius, force) {
    if (!(radius > 0) || !Number.isFinite(force)) return;
    for (const p of particles) {
      if (!invMass(p)) continue;
      let dx = p.x - x;
      let dy = p.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist >= radius) continue;
      if (!dist) { dx = Math.cos(p.serial); dy = Math.sin(p.serial); }
      else { dx /= dist; dy /= dist; }
      const push = (force * (1 - dist / radius)) / Math.sqrt(p.mass);
      p.px -= dx * push * lastDt;
      p.py -= dy * push * lastDt;
    }
    for (const c of constraints) {
      if (c.broken) continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const t = clamp(((x - c.a.x) * dx + (y - c.a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const dist = Math.hypot(c.a.x + t * dx - x, c.a.y + t * dy - y);
      const load = Math.abs(force) * Math.max(0, 1 - dist / radius) * tune.explosionBreakScale;
      if (load > c.breakForce) breakConstraint(c, load);
    }
  }

  function applyQuake(strength) {
    if (!Number.isFinite(strength)) return;
    for (const p of particles) {
      if (invMass(p)) p.px -= strength * (0.8 + 0.2 * Math.sin(p.serial * 2.4)) * lastDt;
    }
  }

  function clear() {
    particles.length = 0;
    constraints.length = 0;
    events.length = 0;
    surfaces.length = 0;
    grid.clear();
    linked.clear();
    seenImpacts.clear();
    serial = 1;
    groupId = 1;
    wind = 0;
    lastDt = STEP;
    engine.groundSpans = null;
  }

  Object.assign(engine, {
    addParticle, addConstraint, addBox,
    addBall: (x, y, radius, o = {}) => addParticle(x, y, { ...o, radius }),
    removeParticle, removeConstraint, clear,
    particleCount: liveParticles, constraintCount: liveConstraints,
    step, applyImpulse, applyQuake,
    setWind(v) { wind = Number.isFinite(v) ? v : 0; },
    takeEvents() { return events.splice(0); },
  });
  return engine;
}
