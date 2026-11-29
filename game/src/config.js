// Every tuning number, colour and mission definition in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it
// to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720, groundY: 580 };
export const STEP = 1 / 60;
export const GRAVITY = 1500;
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'tumbleforge.best';

export const MATERIALS = {
  beam: {
    label: 'Timber beam', color: '#b77b4b', dark: '#6e421f', light: '#e8b878',
    breakForce: 3200, density: 1.3, friction: 0.26, restitution: 0.12, kind: 'stick',
  },
  plank: {
    label: 'Pine plank', color: '#dfba79', dark: '#8f6a38', light: '#ffe1a3',
    breakForce: 1800, density: 0.75, friction: 0.3, restitution: 0.1, kind: 'stick',
  },
  steel: {
    label: 'Steel girder', color: '#9baab9', dark: '#4d5d6d', light: '#e2eef6',
    breakForce: 9000, density: 3.2, friction: 0.18, restitution: 0.08, kind: 'stick',
  },
  ball: {
    label: 'Rubber ball', color: '#f27c83', dark: '#a03a52', light: '#ffc5b5',
    breakForce: Infinity, density: 1.0, friction: 0.12, restitution: 0.78, kind: 'circle',
  },
  box: {
    label: 'Cargo crate', color: '#c99b62', dark: '#6f4a28', light: '#f4d39a',
    breakForce: 3000, density: 1.5, friction: 0.32, restitution: 0.1, kind: 'box',
  },
  wheel: {
    label: 'Rolling wheel', color: '#384955', dark: '#141f27', light: '#a8bac5',
    breakForce: 4000, density: 1.6, friction: 0.004, restitution: 0.12, kind: 'circle',
  },
  rope: {
    label: 'Braided rope', color: '#d2b891', dark: '#7a5f42', light: '#f7e0b5',
    breakForce: 2000, density: 0.35, friction: 0.24, restitution: 0.04, kind: 'stick',
  },
  spring: {
    label: 'Coil spring', color: '#75d5c9', dark: '#2e7d84', light: '#c6fff1',
    breakForce: 3000, density: 0.8, friction: 0.12, restitution: 0.2, kind: 'stick',
  },
};

export const PALETTE = {
  skyTop: '#131c33', skyMid: '#3a4a6b', skyGlow: '#e8a56b',
  ground: '#2b4237', groundTop: '#8fb8a4', groundDark: '#16281f',
  hillFar: '#2c4453', hillNear: '#22384a',
  panel: '#13222e', panelLight: '#1e3547', panelBorder: '#3f5f73',
  text: '#f2f3e8', muted: '#9db6bf', accent: '#ffbb68',
  mint: '#79e5c6', coral: '#ff7d82', blue: '#83bded', gold: '#ffdb78',
  danger: '#ff655e',
};

export const TOOLS = [
  'beam', 'plank', 'steel', 'ball', 'box', 'wheel',
  'rope', 'spring', 'wreck', 'bomb', 'erase', 'grab',
];

export const TOOL_LABELS = {
  beam: 'Beam', plank: 'Plank', steel: 'Steel', ball: 'Ball',
  box: 'Crate', wheel: 'Wheel', rope: 'Rope', spring: 'Spring',
  wreck: 'Wrecking ball', bomb: 'Bomb', erase: 'Erase', grab: 'Grab',
};

// Physics solver tuning.
export const PHYSICS = {
  iterations: 3,
  maxParticles: 900,
  maxConstraints: 1400,
  damping: 0.999,
  cellSize: 64,
  maxSpeed: 2400,
  minMass: 0.05,
  forceScale: 0.12,
  impactThreshold: 180,
  bounceThreshold: 45,
  eventLimit: 256,
  abyssMargin: 280,
  explosionBreakScale: 2.4,
  defaultRadius: 6,
  defaultFriction: 0.2,
  defaultRestitution: 0.1,
  defaultSpringK: 65,
  defaultJointRadius: 5,
};

// Build interaction tuning.
export const BUILD = {
  grid: 20,
  snapRadius: 11,
  minimumBeam: 12,
  beamRadius: 6,
  plankRadius: 8,
  boxSize: 44,
  ballRadius: 16,
  wheelRadius: 22,
  ropeLength: 140,
  ropeLinks: 5,
  ropeRadius: 3,
  springLength: 120,
  springK: 65,
  cartWidth: 74,
  cartHeight: 26,
  cartWheelOffsetX: 27,
  cartWheelOffsetY: 24,
  wreckRadius: 30,
  wreckMass: 26,
  wreckAnchorY: 42,
  wreckLinks: 7,
  bombRadius: 12,
  bombFuse: 1.4,
  explosionRadius: 230,
  explosionForce: 1650,
  grabRadius: 30,
  eraseRadius: 26,
  quakeStrength: 180,
  quakeSeconds: 6,
  windAcceleration: 210,
  windSeconds: 7,
  messageSeconds: 3.5,
  eventLimit: 320,
  maxFrame: 0.25,
};

// Mission definitions: name, goal line, scoring.
export const MISSIONS = {
  free: {
    name: 'Open Workshop',
    objective: 'Build anything. Break everything.',
    hint: 'No clock, no rules. Try a tower, a bridge, a catapult.',
    par: 200, starThresholds: [150, 400, 800], timeLimit: 0,
  },
  tower: {
    name: 'Shake the Sky',
    objective: 'Build a tower past the red line — then survive the quake.',
    hint: 'Wide base, triangles, steel at the bottom.',
    par: 500, starThresholds: [500, 700, 900], timeLimit: 0,
    towerLine: 420, towerHoldSeconds: 3, quakeAt: 20,
  },
  bridge: {
    name: 'Mind the Gap',
    objective: 'Bridge the chasm so the cart rolls to the far side.',
    hint: 'Ropes hang, beams push. Triangulate the span.',
    par: 650, starThresholds: [650, 800, 1000], timeLimit: 0,
    gapLeft: 400, gapRight: 880, finishX: 1080,
  },
  launch: {
    name: 'Special Delivery',
    objective: 'Build a ramp and launch the cart into the mint target zone.',
    hint: 'Ride the scaffold ramp, kiss the lip, land in the mint.',
    par: 800, starThresholds: [800, 950, 1200], timeLimit: 0,
    targetLeft: 1000, targetRight: 1180,
    minimumAirTime: 0.35,
    // A long descending straight (low friction loss) flowing through a
    // two-step lip — the angle changes in two gentle steps instead of
    // one kink, which is what lets the cart keep its speed. Play-tested
    // in the shipped scene: released at the top, the cart lands in the
    // zone (x 1045–1110 across spawn offsets) with ~0.6 s of air.
    rampSegments: [
      { x1: 90, y1: 150, x2: 690, y2: 435 },
      { x1: 690, y1: 435, x2: 770, y2: 415 },
      { x1: 770, y1: 415, x2: 835, y2: 368 },
    ],
    cartStart: { x: 150, y: 122 },
  },
  wreck: {
    name: 'Wrecking Day',
    objective: 'Knock every crate off the platform. All six, no mercy.',
    hint: 'The wrecking ball swings free. Bombs finish arguments.',
    par: 700, starThresholds: [700, 900, 1100], timeLimit: 0,
    platform: { x1: 830, y1: 400, x2: 1180, y2: 400 },
    crateFallY: 500,
  },
};

// Scrap economy: every part a player builds costs scrap, and missions
// cap the budget. Steel is three times as strong as timber and costs
// twice the scrap — that tradeoff is the game. Unspent scrap converts
// to score when a mission is won, so lean builds beat brute force.
export const PART_COSTS = {
  beam: 2, plank: 1, steel: 4, ball: 1, box: 2, wheel: 2,
  rope: 1, spring: 3, wreck: 5, cart: 3,
};

export const MISSION_BUDGETS = {
  free: Infinity, tower: 160, bridge: 180, launch: 160, wreck: 90,
};

export const SCORING = {
  break: 10, impact: 5, bigImpact: 300, distance: 15, distanceStep: 100,
  towerBonus: 500, bridgeBonus: 650, launchBonus: 800, wreckBonus: 700,
};
