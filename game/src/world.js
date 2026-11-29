// World state: build operations, missions, scoring and win checks, on top
// of the verlet engine. Everything the player places is a "part" so the
// renderer and the scoring can tell player-built work from scene props.
import { createPhysics } from './physics.js';
import { makeRng } from './random.js';
import {
  FIELD, MATERIALS, PHYSICS, BUILD, MISSIONS, SCORING,
  PART_COSTS, MISSION_BUDGETS,
} from './config.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createWorld(rng) {
  const random = typeof rng === 'number' ? makeRng(rng) : rng ?? makeRng();
  const physics = createPhysics(random, PHYSICS);
  const parts = [];
  const carts = [];
  const bombs = [];
  const worldEvents = [];
  const buildLog = []; // player build ops, for undo + blueprint retry
  const demoCrates = []; // scene crates the wreck mission counts
  const state = {
    mode: 'title', mission: 'free', score: 0, best: 0, stars: 0, time: 0,
    built: 0, broken: 0, impacts: 0, launched: false, won: false,
    message: '', quakeT: 0, windT: 0, wind: 0, holdTime: 0,
    quakeFired: false, cartBestX: 0, airTime: 0,
    scrap: 0, budget: Infinity, peakStress: 0,
    lastAirTime: 0, landAge: 99,
  };
  let messageT = 0;
  let buildingScene = false;
  let snap = true;

  function setMessage(text, seconds = BUILD.messageSeconds) {
    state.message = String(text);
    messageT = Math.max(0, seconds);
  }

  function snapPoint(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (snap) {
      x = Math.round(x / BUILD.grid) * BUILD.grid;
      y = Math.round(y / BUILD.grid) * BUILD.grid;
    }
    return {
      x: clamp(x, BUILD.beamRadius, FIELD.width - BUILD.beamRadius),
      y: clamp(y, -FIELD.height, FIELD.groundY - BUILD.beamRadius),
    };
  }

  function matProps(material, extra = {}) {
    const info = MATERIALS[material] ?? MATERIALS.beam;
    return {
      material, mass: info.density, friction: info.friction,
      restitution: info.restitution, breakForce: info.breakForce, ...extra,
    };
  }

  function hasRoom(nParticles, nConstraints) {
    const ok = physics.particleCount() + nParticles <= PHYSICS.maxParticles
      && physics.constraintCount() + nConstraints <= PHYSICS.maxConstraints;
    if (!ok) setMessage('Workshop full — erase some parts to make room.');
    return ok;
  }

  // Reuse a nearby joint particle so beams connect; otherwise plant a new one.
  function jointAt(pos, material, radius) {
    let best = null;
    let bestD = snap ? BUILD.snapRadius : 0.001;
    for (const p of physics.particles) {
      if (p.dead || !p.joinable) continue;
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d <= bestD) { bestD = d; best = p; }
    }
    if (best) return best;
    const p = physics.addParticle(pos.x, pos.y, matProps(material, { radius }));
    if (p) p.joinable = true;
    return p;
  }

  function registerPart(type, plist, clist = [], extra = {}) {
    const part = { type, particles: plist, constraints: clist, ...extra };
    if (!buildingScene) {
      // Scrap economy: a player part costs scrap, and a mission's
      // budget is a hard cap. Over budget, the part is refused and
      // its particles are removed again — nothing half-built remains.
      const cost = PART_COSTS[type] ?? 1;
      if (Number.isFinite(state.budget) && state.scrap + cost > state.budget) {
        for (const p of plist) physics.removeParticle(p);
        setMessage(`Out of scrap! ${type} costs ${cost}, you have ${state.budget - state.scrap} left. Erase or undo (Z).`);
        return null;
      }
      state.scrap += cost;
      part.cost = cost;
      state.built++;
      for (const p of plist) p.playerBuilt = true;
      if (extra.op) buildLog.push({ op: extra.op, args: extra.args, part });
    }
    parts.push(part);
    return part;
  }

  // Undo the most recent player build: remove its particles (their
  // constraints go with them) and refund its scrap.
  function undoLast() {
    const entry = buildLog.pop();
    if (!entry) { setMessage('Nothing to undo.'); return false; }
    const { part } = entry;
    for (const p of part.particles) physics.removeParticle(p);
    const pi = parts.indexOf(part);
    if (pi >= 0) parts.splice(pi, 1);
    if (part.cart) {
      const ci = carts.indexOf(part.cart);
      if (ci >= 0) carts.splice(ci, 1);
    }
    state.scrap = Math.max(0, state.scrap - (part.cost ?? 0));
    state.built = Math.max(0, state.built - 1);
    setMessage('Undone. Scrap refunded.');
    return true;
  }

  // Retry-from-blueprint: reset the mission, then replay every build
  // op the player made, in order. The structure comes back exactly;
  // the physics gets a fresh chance. An optional saved op list (from
  // localStorage, restored by the boot code) is used when the current
  // session has no builds of its own yet.
  function replayBlueprint(savedOps) {
    const ops = buildLog.length
      ? buildLog.map((e) => ({ op: e.op, args: e.args }))
      : (Array.isArray(savedOps) ? savedOps : []);
    const missionId = state.mission;
    reset(missionId);
    state.mode = 'play';
    for (const { op, args } of ops) {
      if (typeof world[op] === 'function') world[op](...args);
    }
    setMessage(ops.length
      ? `Blueprint restored — ${ops.length} parts rebuilt. Try again!`
      : MISSIONS[missionId].objective);
    return ops.length;
  }

  function buildBeam(x1, y1, x2, y2, material = 'beam') {
    if (!MATERIALS[material]) material = 'beam';
    const a = snapPoint(x1, y1);
    const b = snapPoint(x2, y2);
    if (!a || !b) return null;
    if (Math.hypot(b.x - a.x, b.y - a.y) < BUILD.minimumBeam) return null;
    if (!hasRoom(2, 1)) return null;
    const radius = material === 'plank' ? BUILD.plankRadius : BUILD.beamRadius;
    const pa = jointAt(a, material, radius);
    const pb = jointAt(b, material, radius);
    if (!pa || !pb || pa === pb) return null;
    const joint = physics.addConstraint(pa, pb, matProps(material, {
      kind: 'stick', stiffness: 1, radius,
    }));
    return joint ? registerPart(material, [pa, pb], [joint], {
      op: 'buildBeam', args: [x1, y1, x2, y2, material],
    }) : null;
  }

  function buildPlank(x1, y1, x2 = x1 + BUILD.grid * 5, y2 = y1) {
    return buildBeam(x1, y1, x2, y2, 'plank');
  }

  function buildBox(x, y, size = BUILD.boxSize, material = 'box') {
    const pos = snapPoint(x, y);
    if (!pos || !hasRoom(4, 6)) return null;
    const box = physics.addBox(pos.x, pos.y, size, size, matProps(material, {
      radius: 5, mass: MATERIALS.box.density * 4,
    }));
    if (!box) return null;
    for (const p of box.particles) p.joinable = true;
    const part = registerPart('box', box.particles, box.constraints, {
      handle: box, op: 'buildBox', args: [x, y, size, material],
    });
    return part ? box : null;
  }

  function buildBall(x, y, radius = BUILD.ballRadius, material = 'ball') {
    const pos = snapPoint(x, y);
    if (!pos || !hasRoom(1, 0)) return null;
    const info = MATERIALS[material] ?? MATERIALS.ball;
    const p = physics.addBall(pos.x, pos.y, radius, matProps(material, {
      mass: info.density * ((radius / BUILD.ballRadius) ** 2),
    }));
    if (p) {
      const part = registerPart(material, [p], [], {
        op: 'buildBall', args: [x, y, radius, material],
      });
      if (!part) return null;
    }
    return p;
  }

  function buildWheel(x, y, radius = BUILD.wheelRadius) {
    return buildBall(x, y, radius, 'wheel');
  }

  function buildRope(x1, y1, x2 = x1, y2 = y1 + BUILD.ropeLength) {
    const start = snapPoint(x1, y1);
    const end = snapPoint(x2, y2);
    const n = BUILD.ropeLinks;
    if (!start || !end) return null;
    if (Math.hypot(end.x - start.x, end.y - start.y) < BUILD.minimumBeam) return null;
    if (!hasRoom(n, n - 1)) return null;
    const nodes = [];
    const joints = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const px = start.x + (end.x - start.x) * t;
      const py = start.y + (end.y - start.y) * t;
      const node = (i === 0 || i === n - 1)
        ? jointAt({ x: px, y: py }, 'rope', BUILD.ropeRadius)
        : physics.addParticle(px, py, matProps('rope', { radius: BUILD.ropeRadius }));
      if (!node) return null;
      node.joinable = true;
      nodes.push(node);
      if (i) {
        joints.push(physics.addConstraint(nodes[i - 1], node, matProps('rope', {
          kind: 'rope', stiffness: 1, collidable: false,
        })));
      }
    }
    return registerPart('rope', nodes, joints, {
      op: 'buildRope', args: [x1, y1, x2, y2],
    });
  }

  function buildSpring(x1, y1, x2 = x1, y2 = y1 + BUILD.springLength) {
    const a = snapPoint(x1, y1);
    const b = snapPoint(x2, y2);
    if (!a || !b) return null;
    if (Math.hypot(b.x - a.x, b.y - a.y) < BUILD.minimumBeam) return null;
    if (!hasRoom(2, 1)) return null;
    const pa = jointAt(a, 'spring', BUILD.beamRadius);
    const pb = jointAt(b, 'spring', BUILD.beamRadius);
    if (!pa || !pb || pa === pb) return null;
    const joint = physics.addConstraint(pa, pb, matProps('spring', {
      kind: 'spring', stiffness: 1, springK: BUILD.springK,
      restLength: Math.hypot(b.x - a.x, b.y - a.y),
    }));
    return joint ? registerPart('spring', [pa, pb], [joint], {
      op: 'buildSpring', args: [x1, y1, x2, y2],
    }) : null;
  }

  // A cart: crate body on two wheels, axles held by short sticks.
  function spawnCart(x, y) {
    if (!hasRoom(6, 8)) return null;
    const pos = snapPoint(x, y) ?? { x, y };
    const body = physics.addBox(pos.x, pos.y - 20, BUILD.cartWidth, BUILD.cartHeight,
      matProps('box', { mass: 6, radius: 5 }));
    if (!body) return null;
    const wheels = [];
    for (const sx of [-BUILD.cartWheelOffsetX, BUILD.cartWheelOffsetX]) {
      const w = physics.addBall(pos.x + sx, pos.y + BUILD.cartWheelOffsetY,
        BUILD.wheelRadius, matProps('wheel', { mass: 2.0 }));
      if (w) { w.joinable = true; wheels.push(w); }
    }
    const axles = [];
    const corners = body.particles;
    const pairs = [[3, 0], [2, 1]]; // bottom corners to the wheels below them
    for (const [ci, wi] of pairs) {
      const j = physics.addConstraint(corners[ci], wheels[wi], {
        material: 'steel', kind: 'stick', stiffness: 1,
        breakForce: 4000, radius: 4,
      });
      if (j) axles.push(j);
    }
    const cart = { body, wheels, axles, startX: pos.x, bestX: pos.x };
    const part = registerPart('cart', [...body.particles, ...wheels], [...body.constraints, ...axles], {
      cart, op: 'spawnCart', args: [x, y],
    });
    if (!part) return null;
    carts.push(cart);
    return cart;
  }

  // A wrecking ball: fixed ceiling anchor + chain of rope links + heavy ball.
  function spawnWreckingBall(x, y) {
    const anchorX = clamp(x, 100, FIELD.width - 100);
    const anchorY = BUILD.wreckAnchorY;
    if (!hasRoom(BUILD.wreckLinks + 1, BUILD.wreckLinks)) return null;
    const anchor = physics.addParticle(anchorX, anchorY, {
      fixed: true, radius: 4, material: 'steel',
    });
    const nodes = [anchor];
    let prev = anchor;
    const joints = [];
    for (let i = 1; i <= BUILD.wreckLinks; i++) {
      const t = i / BUILD.wreckLinks;
      const nx = anchorX + (x - anchorX) * t;
      const ny = anchorY + (y - anchorY) * t;
      const node = i === BUILD.wreckLinks
        ? physics.addBall(nx, ny, BUILD.wreckRadius, matProps('steel', {
          mass: BUILD.wreckMass, friction: 0.05, restitution: 0.2,
        }))
        : physics.addParticle(nx, ny, matProps('rope', { radius: 3 }));
      if (!node) return null;
      node.joinable = true;
      nodes.push(node);
      joints.push(physics.addConstraint(prev, node, {
        material: 'rope', kind: 'rope', stiffness: 1,
        breakForce: 24000, collidable: false, radius: 3,
      }));
      prev = node;
    }
    // Give it a swing so the first screenshot already shows motion.
    const ball = nodes[nodes.length - 1];
    ball.px = ball.x - 90 * (1 / 60);
    const part = registerPart('wreck', nodes, joints, {
      op: 'spawnWreckingBall', args: [x, y],
    });
    return part ? { anchor, ball, nodes, joints } : null;
  }

  function detonateBomb(x, y) {
    const pos = snapPoint(x, y) ?? { x, y };
    physics.applyImpulse(pos.x, pos.y, BUILD.explosionRadius, BUILD.explosionForce);
    worldEvents.push({ type: 'explosion', x: pos.x, y: pos.y, strength: 1000 });
    return true;
  }

  function eraseAt(x, y, radius = BUILD.eraseRadius) {
    let removed = 0;
    for (const p of [...physics.particles]) {
      if (!p.dead && !p.fixed && Math.hypot(p.x - x, p.y - y) <= radius + p.radius) {
        if (physics.removeParticle(p)) removed++;
      }
    }
    return removed;
  }

  function grabAt(x, y, radius = BUILD.grabRadius) {
    let best = null;
    let bestD = radius;
    for (const p of physics.particles) {
      if (p.dead || p.fixed) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function dragTo(p, x, y) {
    if (!p || p.dead) return;
    p.px = x;
    p.py = y;
    p.x = x;
    p.y = y;
  }

  function triggerQuake(strength = BUILD.quakeStrength) {
    state.quakeT = BUILD.quakeSeconds;
    physics.applyQuake(strength);
    worldEvents.push({ type: 'quake', x: FIELD.width / 2, y: FIELD.groundY, strength });
  }

  function triggerWind(dir = 1) {
    state.windT = BUILD.windSeconds;
    state.wind = dir * BUILD.windAcceleration;
    physics.setWind(state.wind);
    worldEvents.push({ type: 'wind', x: FIELD.width / 2, y: 200, strength: Math.abs(state.wind) });
  }

  // ---- mission scenes (built as props, not counted as player-built) ----
  function addAnchor(x, y) {
    const p = physics.addParticle(x, y, { fixed: true, radius: 6, material: 'steel' });
    if (p) p.joinable = true;
    return p;
  }  function buildTowerScene() {
    buildingScene = true;
    // Two fixed anchor posts the tower can lean on, low and out of the way.
    addAnchor(430, FIELD.groundY);
    addAnchor(650, FIELD.groundY);
    // A starter stub: two crossed planks, so the scene is never empty.
    buildPlank(500, 620, 580, 620);
    buildPlank(500, 600, 580, 600);
    buildingScene = false;
  }

  function buildBridgeScene() {
    buildingScene = true;
    physics.groundSpans = [
      { x1: 0, x2: MISSIONS.bridge.gapLeft, y: FIELD.groundY },
      { x1: MISSIONS.bridge.gapRight, x2: FIELD.width, y: FIELD.groundY },
    ];
    addAnchor(MISSIONS.bridge.gapLeft - 10, FIELD.groundY - 4);
    addAnchor(MISSIONS.bridge.gapRight + 10, FIELD.groundY - 4);
    // Stone approach ramps on both banks, rising from ground level to
    // deck height (540): a cart pushed along the ground rolls straight
    // up them onto a player deck built at that height. (Loose planks
    // here pivot and throw the cart back — win-test finding.)
    physics.surfaces.push(
      { x1: 270, y1: FIELD.groundY, x2: MISSIONS.bridge.gapLeft, y2: 540, id: 'approach' },
      { x1: MISSIONS.bridge.gapRight, y1: 540, x2: 1010, y2: FIELD.groundY, id: 'approach' },
    );
    buildingScene = false;
  }

  function buildLaunchScene() {
    buildingScene = true;
    // The scaffold ramp: a long descending straight with one short
    // upturned lip, held up by a timber trestle. Play-tested end to
    // end: release a cart at the top and it lands in the target zone.
    for (const s of MISSIONS.launch.rampSegments) {
      physics.surfaces.push({ ...s, id: 'ramp' });
    }
    // No plank skin on the ramp: a chain of plank joints on the
    // rolling surface grinds the cart to a stop (win-test finding).
    // The renderer paints the surface itself as a timber deck; the
    // trestle below is what makes it read as built.
    // Trestle legs + cross braces under the high end and the lip.
    // Every top ends ~14 px BELOW the surface line: a joint poking
    // even 3 px through the deck stops a rolling wheel dead. And
    // every trestle joint is a fixed anchor — a free trestle leans
    // into the rolling line and eats the cart's speed (win-test
    // finding: unanchored trestle, no flight; anchored, 0.62 s air).
    for (const [x, y] of [[190, 212], [450, 335], [700, 446],
      [190, FIELD.groundY], [450, FIELD.groundY], [700, FIELD.groundY]]) {
      addAnchor(x, y);
    }
    buildBeam(190, FIELD.groundY, 190, 212, 'beam');
    buildBeam(450, FIELD.groundY, 450, 335, 'beam');
    buildBeam(700, FIELD.groundY, 700, 446, 'beam');
    buildBeam(190, FIELD.groundY, 450, 335, 'beam');
    buildBeam(450, FIELD.groundY, 190, 212, 'beam');
    buildBeam(450, FIELD.groundY, 700, 446, 'beam');
    buildingScene = false;
  }

  function buildWreckScene() {
    buildingScene = true;
    const plat = MISSIONS.wreck.platform;
    physics.surfaces.push({ ...plat, id: 'platform' });
    // Platform legs so the slab reads as built, not floating.
    buildBeam(880, FIELD.groundY, 880, plat.y1, 'beam');
    buildBeam(1130, FIELD.groundY, 1130, plat.y2, 'beam');
    buildBeam(880, FIELD.groundY, 1130, plat.y2, 'beam');
    // Six crates on the slab: a pyramid of three, a pair, a single.
    const stacks = [[925, 3], [1015, 2], [1100, 1]];
    for (const [cx, high] of stacks) {
      for (let i = 0; i < high; i++) {
        const box = buildBox(cx, plat.y1 - 22 - i * 44, 44, 'box');
        if (box) demoCrates.push(box);
      }
    }
    // The wrecking ball hangs over the slab, already swinging.
    spawnWreckingBall(990, 250);
    buildingScene = false;
  }

  function reset(missionId = 'free', seed) {
    physics.clear();
    parts.length = 0;
    carts.length = 0;
    bombs.length = 0;
    worldEvents.length = 0;
    buildLog.length = 0;
    demoCrates.length = 0;
    const id = MISSIONS[missionId] ? missionId : 'free';
    Object.assign(state, {
      mode: 'title', mission: id, score: 0, stars: 0, time: 0,
      built: 0, broken: 0, impacts: 0, launched: false, won: false,
      message: '', quakeT: 0, windT: 0, wind: 0, holdTime: 0,
      quakeFired: false, cartBestX: 0, airTime: 0,
      scrap: 0, budget: MISSION_BUDGETS[id] ?? Infinity, peakStress: 0,
      lastAirTime: 0, landAge: 99,
    });
    messageT = 0;
    if (id === 'tower') buildTowerScene();
    else if (id === 'bridge') buildBridgeScene();
    else if (id === 'launch') buildLaunchScene();
    else if (id === 'wreck') buildWreckScene();
    setMessage(MISSIONS[id].objective);
    return state;
  }

  function starCount() {
    // Free play has no finish line, so it earns no stars — stars mean
    // a mission was completed, not just that things broke loudly.
    if (state.mission === 'free') return 0;
    const th = MISSIONS[state.mission].starThresholds;
    let n = 0;
    for (const t of th) if (state.score >= t) n++;
    return n;
  }

  function winMission(bonus, label) {
    if (state.won) return;
    state.won = true;
    state.score += bonus;
    // Lean builds win twice: unspent scrap converts straight to score.
    if (Number.isFinite(state.budget)) {
      const unspent = Math.max(0, state.budget - state.scrap);
      if (unspent > 0) {
        state.score += unspent;
        label += ` Scrap bonus +${unspent}.`;
      }
    }
    state.stars = starCount();
    setMessage(label, 6);
    worldEvents.push({ type: 'win', x: FIELD.width / 2, y: 300, strength: 100 });
  }

  function checkWins(dt) {
    const m = MISSIONS[state.mission];
    if (state.won) return;
    if (state.mission === 'tower') {
      // A player-built structural particle above the red line.
      let top = null;
      for (const p of physics.particles) {
        if (!p.dead && p.playerBuilt && p.y < m.towerLine) { top = p; break; }
      }
      if (top && state.quakeT > 0) {
        state.holdTime += dt;
        if (state.holdTime >= m.towerHoldSeconds) {
          winMission(SCORING.towerBonus, 'TOWER HELD! The quake could not bring it down.');
        }
      } else {
        state.holdTime = 0;
      }
    } else if (state.mission === 'bridge') {
      for (const cart of carts) {
        const c = cart.body.center();
        if (c.x > m.finishX && c.y < FIELD.groundY + 40) {
          winMission(SCORING.bridgeBonus, 'BRIDGE COMPLETE! The cart reached the far bank.');
          break;
        }
      }
    } else if (state.mission === 'launch') {
      for (const cart of carts) {
        const c = cart.body.center();
        const inZone = c.x >= m.targetLeft && c.x <= m.targetRight && c.y > FIELD.groundY - 120;
        const wheelsDown = cart.wheels.some((w) => w.grounded);
        const flew = state.airTime > m.minimumAirTime
          || (state.lastAirTime > m.minimumAirTime && state.landAge <= 1.5);
        if (inZone && wheelsDown && flew) {
          winMission(SCORING.launchBonus, 'SPECIAL DELIVERY! The cart landed in the zone.');
          break;
        }
      }
    } else if (state.mission === 'wreck') {
      if (demoCrates.length > 0
        && demoCrates.every((b) => b.center().y > MISSIONS.wreck.crateFallY)) {
        winMission(SCORING.wreckBonus, 'TOTAL DEMOLITION! Every crate is off the platform.');
      }
    }
  }

  function step(dt) {
    state.time += dt;
    state.landAge += dt;
    if (messageT > 0) {
      messageT -= dt;
      if (messageT <= 0) state.message = '';
    }
    if (state.quakeT > 0) {
      state.quakeT -= dt;
      if (Math.floor(state.time * 8) !== Math.floor((state.time - dt) * 8)) {
        physics.applyQuake(BUILD.quakeStrength * 0.35);
      }
      if (state.quakeT <= 0) physics.setWind(0);
    }
    if (state.windT > 0) {
      state.windT -= dt;
      if (state.windT <= 0) { state.wind = 0; physics.setWind(0); }
    }
    // Tower mission: the quake arrives on schedule.
    if (state.mission === 'tower' && !state.quakeFired && state.time >= MISSIONS.tower.quakeAt) {
      state.quakeFired = true;
      triggerQuake();
      setMessage('QUAKE! Hold the tower above the line!', 4);
    }
    physics.step(dt);
    // Live stress: the highest load-to-strength ratio in the build,
    // for the HUD meter and the renderer's strain colours. The meter
    // is peak-hold with a slow decay (as on real load gauges): a
    // member that nearly snapped a second ago still reads hot.
    let peak = 0;
    for (const c of physics.constraints) {
      if (c.broken || !Number.isFinite(c.breakForce) || !c.lastLoad) continue;
      const ratio = c.lastLoad / c.breakForce;
      if (ratio > peak) peak = ratio;
    }
    state.peakStress = Math.max(peak, state.peakStress * 0.985);
    // Score the physics events.
    for (const ev of physics.takeEvents()) {
      if (ev.type === 'break') {
        state.broken++;
        state.score += SCORING.break;
        worldEvents.push(ev);
      } else if (ev.type === 'impact') {
        state.impacts++;
        state.score += SCORING.impact;
        worldEvents.push(ev);
      }
    }
    // Cart progress: distance milestones + air time.
    for (const cart of carts) {
      const c = cart.body.center();
      if (c.x > cart.bestX) {
        const gained = Math.floor((c.x - cart.bestX) / SCORING.distanceStep);
        if (gained > 0) {
          state.score += gained * SCORING.distance;
          cart.bestX += gained * SCORING.distanceStep;
        }
      }
      const airborne = cart.wheels.every((w) => !w.grounded) && !cart.body.particles.some((p) => p.grounded);
      if (airborne) {
        state.airTime += dt;
      } else if (state.airTime > 0) {
        // Touchdown: bank the flight time for the win check, which
        // runs after this loop. (Resetting it here, as the code used
        // to do, erased every real flight before checkWins saw it.)
        state.lastAirTime = state.airTime;
        state.landAge = 0;
        state.airTime = 0;
      }
      if (c.x > FIELD.width * 0.5 && !state.launched) state.launched = true;
    }
    // Stars are earned only by winning a mission — a high score from
    // breaking things in free play or mid-mission earns none.
    if (state.won) state.stars = starCount();
    checkWins(dt);
  }

  function takeWorldEvents() {
    return worldEvents.splice(0);
  }

  const world = {
    state, physics, parts, carts, bombs, buildLog, demoCrates,
    get snap() { return snap; },
    set snap(v) { snap = !!v; },
    reset, step, setMessage, starCount, takeWorldEvents, addAnchor,
    undoLast, replayBlueprint,
    buildBeam, buildPlank, buildBox, buildBall, buildWheel,
    buildRope, buildSpring, spawnCart, spawnWreckingBall,
    detonateBomb, eraseAt, grabAt, dragTo,
    triggerQuake, triggerWind,
  };
  return world;
}
