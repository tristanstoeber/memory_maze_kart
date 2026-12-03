// All tunable numbers live here: the world, the karts, the weather.
// Units are maze units (one maze cell = 2.0), seconds, radians.
// Maze coordinates: x right, y "north"; yaw 0 faces +x, positive yaw turns left.

export const WORLD = {
  targetTouch: 0.81,   // kart centre to object centre, as in the original task
  step: 1 / 120,       // fixed physics step
  traction: 14,        // max tyre acceleration at grip 1.0 (u/s^2)
  pivotYaw: 0.7,       // a little turn-on-the-spot so nobody gets stuck in a dead end
  rocket: 3.0,         // part of nitro that pushes regardless of grip (u/s^2)
  nitroDrain: 0.45,    // tank fraction per second
  nitroStart: 0.5,
  nitroPerTarget: 0.35,
  driftMinSpeed: 2.2,
  driftLevels: [0.9, 1.9],       // seconds of skidding for boost level 1 / 2
  driftBoostTime: [0.7, 1.25],
  kartBounce: 0.6,
};

// Grip is a friction coefficient: 1.0 is good dry tarmac. Each kart has its
// own grip on dry and on full ice; in between it is interpolated by the local
// ice level, so the same patch of ice hurts some karts far more than others.
export const KARTS = [
  {
    id: 'pip', name: 'Pip', tag: 'featherweight',
    blurb: 'Rockets off the line. Slick tyres turn ice into a skating rink.',
    color: 0xf2b134, accent: 0x2b2d42, shape: 'slim',
    mass: 0.75, radius: 0.26,
    maxSpeed: 5.0, accel: 10.0, brake: 12, reverseSpeed: 2.0, drag: 0.25, engineBrake: 1.2,
    gripDry: 1.05, gripIce: 0.10,
    wheelbase: 0.42, maxSteer: 0.52, maxYaw: 3.3, yawResp: 13,
    driftGrip: 1.0, driftSlip: 0.35, driftYaw: 1.0, driftBoost: 1.4, nitroSpeed: 1.8,
    bounce: 0.45,
  },
  {
    id: 'brick', name: 'Brick', tag: 'heavyweight',
    blurb: 'Slow to wake up, fastest flat out, shoves everyone aside. Wide tyres keep some bite on ice.',
    color: 0xc8443a, accent: 0x3a3a3a, shape: 'block',
    mass: 2.0, radius: 0.33,
    maxSpeed: 5.8, accel: 5.2, brake: 10, reverseSpeed: 1.8, drag: 0.22, engineBrake: 1.0,
    gripDry: 1.1, gripIce: 0.22,
    wheelbase: 0.5, maxSteer: 0.46, maxYaw: 2.8, yawResp: 10,
    driftGrip: 1.0, driftSlip: 0.3, driftYaw: 0.95, driftBoost: 1.2, nitroSpeed: 1.6,
    bounce: 0.2,
  },
  {
    id: 'yeti', name: 'Yeti', tag: 'studded tyres',
    blurb: 'Snow tyres with steel studs: shrugs off ice, but chatters and slides on dry tarmac.',
    color: 0xe9eef2, accent: 0x2f7fbf, shape: 'yeti',
    mass: 1.3, radius: 0.3,
    maxSpeed: 4.5, accel: 7.0, brake: 11, reverseSpeed: 2.0, drag: 0.3, engineBrake: 1.4,
    gripDry: 0.72, gripIce: 0.68,
    wheelbase: 0.46, maxSteer: 0.5, maxYaw: 3.0, yawResp: 12,
    driftGrip: 1.0, driftSlip: 0.3, driftYaw: 1.0, driftBoost: 1.0, nitroSpeed: 1.5,
    bounce: 0.3,
  },
  {
    id: 'comet', name: 'Comet', tag: 'drift specialist',
    blurb: 'Loose tail and quick steering. Long drifts pay out the biggest boosts.',
    color: 0x7b4fd6, accent: 0x29e0c4, shape: 'wedge',
    mass: 1.0, radius: 0.28,
    maxSpeed: 5.4, accel: 7.5, brake: 12, reverseSpeed: 2.0, drag: 0.25, engineBrake: 1.2,
    gripDry: 0.82, gripIce: 0.13,
    wheelbase: 0.42, maxSteer: 0.6, maxYaw: 3.6, yawResp: 14,
    driftGrip: 1.12, driftSlip: 0.5, driftYaw: 1.15, driftBoost: 2.0, nitroSpeed: 1.8,
    bounce: 0.35,
  },
];
export const KART_BY_ID = Object.fromEntries(KARTS.map((k) => [k.id, k]));

// Weather: a global "cold" value g in 0..1 drives a spatial ice field. Every
// spot on the floor has its own freezing point, so as it gets colder the cold
// corners freeze first and the ice spreads; when it warms up it melts back.
export const WEATHER = {
  modes: {
    cycle:  'Changing — dry, freezing, thawing, on a cycle',
    wander: 'Unpredictable — drifts between dry and icy',
    dry:    'Always dry',
    patchy: 'Patchy — fixed ice patches',
    icy:    'Always icy',
  },
  defaultMode: 'cycle',
  defaultPeriod: 90,   // seconds for one full dry -> icy -> dry cycle
  texelsPerCell: 4,
  noiseScale: 0.55,    // ice blobs per cell (lower = bigger patches)
  thresholdSpread: 0.85, // freezing points spread over most of the cold range
  edge: 0.12,          // width of the freezing transition
  warmC: 9, coldC: -7, // temperature shown on the HUD at g = 0 and g = 1
};

export const RENDER = {
  fovY: 72,
  fogNear: 6,
  fogFar: 28,
  background: 0x0c1016,
  frostBackground: 0x7d8fa3,
};

export const SETTINGS_KEY = 'mmk.settings';
export const SCORES_KEY = 'mmk.scores';

export const DEFAULT_SETTINGS = {
  players: 1,
  karts: ['pip', 'brick'],
  weather: WEATHER.defaultMode,
  period: WEATHER.defaultPeriod,
  practice: false,
  muted: false,
};

export const HUMAN_BASELINE = { '9x9': 26.4, '11x11': 44.3, '13x13': 55.5, '15x15': 67.7 };
export const PLAYER_COLORS = ['#5ac8fa', '#ff8a5c'];
