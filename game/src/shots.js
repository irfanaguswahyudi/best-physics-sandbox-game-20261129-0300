// Deterministic screenshot staging: each shot builds a rich scene with the
// world's own build functions, steps the simulation a fixed number of
// steps, paints twice and sets window.__shotReady. Seed is fixed at 1 by
// main.js, so every shot is reproducible.
import { STEP, FIELD, MISSIONS } from './config.js';

export function stageShot(name, world, renderer, input) {
  const shot = ['cover', 'flight', 'build', 'win'].includes(name) ? name : 'cover';
  // The build shot is staged in the Free Workshop itself (the mode
  // name shows in the HUD), over the same chasm terrain the bridge
  // mission uses — stageBuild installs that terrain explicitly.
  const mission = shot === 'cover' ? 'tower' : shot === 'win' ? 'wreck' : shot === 'flight' ? 'launch' : 'free';

  world.reset(mission);
  world.state.mode = 'play';
  world.state.won = false;

  if (shot === 'cover') stageCover(world);
  else if (shot === 'flight') stageFlight(world);
  else if (shot === 'build') stageBuild(world);
  else stageWin(world);

  const tool = shot === 'build' ? 'plank' : 'beam';
  if (input && typeof input.setTool === 'function') input.setTool(tool);

  const steps = shot === 'cover' ? 72 : shot === 'flight' ? 25 : shot === 'build' ? 10 : 60;
  for (let i = 0; i < steps; i++) world.step(STEP);

  if (shot === 'win') {
    world.state.won = true;
    world.state.score = Math.max(Number(world.state.score) || 0, 1840);
    world.state.stars = 3;
  }

  const ui = {
    tool,
    ghost: shot === 'build'
      ? { x1: 648, y1: 540, x2: 728, y2: 540, kind: 'plank' }
      : null,
    hover: null,
    message: shot === 'cover'
      ? 'Shake the Sky — survive the quake!'
      : shot === 'flight'
        ? 'Special Delivery — cart away!'
        : shot === 'build'
          ? 'Open Workshop — bridge build, keep it standing!'
          : 'Wrecking Day — total demolition!',
    score: world.state.score,
    best: world.state.best || 0,
    stars: shot === 'win' ? 3 : world.state.stars || 0,
    time: world.state.time,
    mission,
    shake: 0,
    windT: 0,
    quakeT: 0,
    won: shot === 'win',
    muted: false,
  };

  paintTwice(renderer, world, ui);
}

// A tall cross-braced timber tower with a wrecking ball swinging into it,
// loose beams flying and a quake shaking the ground. Wide base + steel
// bottom story so the collapse reads mid-flight instead of flat.
function stageCover(world) {
  const groundY = FIELD.groundY;
  const left = 430;
  const right = 630;
  const storyH = 48;
  for (let story = 0; story < 8; story++) {
    const yTop = groundY - (story + 1) * storyH;
    const yBottom = groundY - story * storyH;
    const post = story === 0 ? 'steel' : 'beam';
    world.buildBeam(left, yBottom, left, yTop, post);
    world.buildBeam(right, yBottom, right, yTop, post);
    world.buildPlank(left, yTop, right, yTop);
    if (story % 2 === 0) {
      world.buildBeam(left, yBottom, right, yTop, 'beam');
      world.buildBeam(right, yBottom, left, yTop, 'beam');
    } else {
      world.buildBeam(left, yTop, right, yBottom, 'beam');
    }
  }
  world.buildPlank(left - 36, groundY - 8 * storyH, right + 36, groundY - 8 * storyH);
  // A stack of cargo crates rides the top: real sustained load, so the
  // frame below is visibly straining (amber/red members) in the shot.
  world.buildBox(530, groundY - 8 * storyH - 24, 44, 'box');
  world.buildBox(530, groundY - 8 * storyH - 68, 44, 'box');
  // The ball hangs close and low, already swinging into the frame's
  // left third so the composition has no dead space.
  world.spawnWreckingBall(345, 265);
  // Loose members and a hard shove make the collapse readable mid-flight:
  // the ball has already hit, braces are separating, the top leans, and
  // the surviving members carry enough load to glow amber and red.
  world.buildBeam(665, 390, 735, 350, 'beam');
  world.buildBeam(675, 455, 749, 428, 'beam');
  world.buildPlank(665, 520, 733, 510);
  world.buildBeam(690, 300, 760, 268, 'beam');
  world.physics.applyImpulse(560, 500, 340, 200);
  world.triggerQuake(26);
}

// Give every particle of a cart the same launch velocity (px/s).
function launchCart(cart, vx, vy) {
  if (!cart) return;
  for (const p of [...cart.body.particles, ...cart.wheels]) {
    p.px = p.x - vx * STEP;
    p.py = p.y - vy * STEP;
  }
}

// Extra bracing under the lip for the staged shots. The ramp surface
// itself is painted by the renderer; loose planks on the rolling line
// would grind a real cart to a stop, so the deck stays clean.
function buildRamp(world) {
  world.addAnchor(812, 399);
  world.addAnchor(760, FIELD.groundY);
  world.addAnchor(700, FIELD.groundY);
  world.buildBeam(760, FIELD.groundY, 812, 399, 'beam');
  world.buildBeam(700, FIELD.groundY, 812, 399, 'beam');
}

// The cart just off the lip, mid-air and arcing toward the target zone.
function stageFlight(world) {
  buildRamp(world);
  const cart = world.spawnCart(900, 320);
  launchCart(cart, 500, -170);
}

// A half-built suspension bridge, staged to read at a glance: three
// deck bays out from the near bank, a king post with ropes fanning to
// the deck, the truss below, the ghost plank previewing the next bay,
// and the cart waiting on the stone approach ramp.
function stageBuild(world) {
  const deckY = 540;
  const gapLeft = MISSIONS.bridge.gapLeft;
  const lowerY = deckY + 44;
  // Free Workshop staging over the chasm: install the bridge
  // mission's terrain (gap spans + stone approach ramps) so the
  // workshop build has somewhere real to span.
  world.physics.groundSpans = [
    { x1: 0, x2: MISSIONS.bridge.gapLeft, y: FIELD.groundY },
    { x1: MISSIONS.bridge.gapRight, x2: FIELD.width, y: FIELD.groundY },
  ];
  world.physics.surfaces.push(
    { x1: 270, y1: FIELD.groundY, x2: MISSIONS.bridge.gapLeft, y2: 540, id: 'approach' },
    { x1: MISSIONS.bridge.gapRight, y1: 540, x2: 1010, y2: FIELD.groundY, id: 'approach' },
  );
  world.addAnchor(gapLeft, deckY);
  for (let i = 0; i < 3; i++) {
    const x1 = gapLeft + i * 80;
    const x2 = gapLeft + (i + 1) * 80;
    world.buildPlank(x1, deckY, x2, deckY);
    world.buildPlank(x1, lowerY, x2, lowerY);
    world.buildBeam(x1, deckY, x1, lowerY, 'beam');
    // One diagonal is a coil spring — the kit of parts is combinable,
    // and the spring visibly works as a truss member.
    if (i === 1) world.buildSpring(x1, lowerY, x2, deckY);
    else world.buildBeam(x1, lowerY, x2, deckY, 'beam');
  }
  // King post + fan ropes: the suspension silhouette. The posts rise
  // 168 px so the structure reaches into the middle of the frame.
  const postX = gapLeft + 160;
  const postTop = deckY - 168;
  world.buildBeam(postX, deckY, postX, postTop, 'steel');
  world.buildRope(postX, postTop, gapLeft + 8, deckY);
  world.buildRope(postX, postTop, gapLeft + 232, deckY);
  world.buildRope(gapLeft - 10, FIELD.groundY - 4, gapLeft + 90, deckY);
  // A through-truss top chord over the built bays, so the structure
  // fills the frame vertically instead of hugging the ground line.
  world.buildBeam(gapLeft + 8, deckY, gapLeft + 8, postTop, 'beam');
  world.buildBeam(gapLeft + 232, deckY, gapLeft + 232, postTop, 'beam');
  world.buildPlank(gapLeft + 8, postTop, gapLeft + 232, postTop);
  world.buildRope(gapLeft + 232, postTop, gapLeft + 330, deckY);
  // The cart waits on the scene's stone approach ramp.
  world.spawnCart(350, 500);
}

// The wreck mission, won: every crate is off the platform — five in a
// heap on the ground, the last one caught mid-fall off the edge — and
// the wrecking ball is still swinging over the empty slab.
function stageWin(world) {
  // Clear the scene's stacked crates (their particles are erased; the
  // heap below is placed as the demolition's result).
  for (const b of world.demoCrates) {
    const c = b.center();
    world.eraseAt(c.x, c.y, 30);
  }
  const groundCrateY = FIELD.groundY - 22;
  world.buildBox(895, groundCrateY, 44, 'box');
  world.buildBox(985, groundCrateY, 44, 'box');
  world.buildBox(1075, groundCrateY, 44, 'box');
  world.buildBox(1155, groundCrateY, 44, 'box');
  world.buildBox(940, groundCrateY - 44, 44, 'box');
  // The last crate, just knocked off the platform edge.
  world.buildBox(1215, 455, 44, 'box');
  world.state.score = 1840;
  world.state.stars = 3;
  world.state.won = true;
}

function paintTwice(renderer, world, ui) {
  let paints = 0;
  function paint() {
    renderer.draw(world, 'play', ui);
    paints++;
    if (paints >= 2) {
      window.__shotReady = true;
      return;
    }
    requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
}
