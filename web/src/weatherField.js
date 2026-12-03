// The ice field, without any rendering (so it can be tested in node).
//
// A global cold value g(t) in 0..1 follows the chosen weather mode. Every
// texel of the floor has its own freezing threshold th(x, y) from smooth noise
// that drifts slowly; local ice = smoothstep(th - edge, th + edge, g).
// At g = 0 the whole maze is dry, at g = 1 all of it is frozen, and in
// between the ice grows out of the cold spots and melts back continuously.
import { WEATHER } from './config.js';

function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) % 100000) / 100000;   // 0..1
}
const smooth = (t) => t * t * (3 - 2 * t);
function valueNoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export class IceField {
  // grid: level.data.grid, scale: xy_scale
  constructor(grid, scale, { mode = WEATHER.defaultMode, period = WEATHER.defaultPeriod, seed = 1 } = {}) {
    this.mode = mode;
    this.period = period;
    this.seed = seed;
    this.t = 0;
    this.rows = grid.entity.length;
    this.cols = grid.entity[0].length;
    this.scale = scale;
    this.res = WEATHER.texelsPerCell;
    this.W = this.cols * this.res;
    this.H = this.rows * this.res;
    this.x0 = (-grid.x_offset - 0.5) * scale;
    this.y0 = (grid.y_offset - (this.rows - 1) - 0.5) * scale;
    this.ice = new Float32Array(this.W * this.H);
    this.g = 0;
    this._clock = Infinity;
    this.recompute();
  }

  get width() { return this.cols * this.scale; }
  get height() { return this.rows * this.scale; }
  get temperature() { return WEATHER.warmC + (WEATHER.coldC - WEATHER.warmC) * this.g; }

  cold(t) {
    const P = this.period;
    switch (this.mode) {
      case 'dry': return 0;
      case 'icy': return 1;
      case 'patchy': return 0.5;
      case 'wander': {
        const v = 0.5
          + 0.32 * Math.sin((2 * Math.PI * t) / P - 1.2)
          + 0.22 * Math.sin((2 * Math.PI * t) / (P * 0.43) + 0.7)
          + 0.12 * Math.sin((2 * Math.PI * t) / (P * 0.17) + 2.9);
        return Math.max(0, Math.min(1, v));
      }
      case 'cycle':
      default:
        // Start dry, freeze over, thaw again.
        return 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / P);
    }
  }

  update(dt) {
    this.t += dt;
    this._clock += dt;
    if (this._clock >= 0.1) { this.recompute(); return true; }
    return false;
  }

  recompute() {
    this._clock = 0;
    this.g = this.cold(this.t);
    const { W, H, res, seed } = this;
    const k = WEATHER.noiseScale / res;
    const drift = this.t * 0.015;
    const spread = WEATHER.thresholdSpread, e = WEATHER.edge;
    const g = this.g;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const n = 0.65 * valueNoise(i * k + drift, j * k - drift * 0.6, seed)
          + 0.35 * valueNoise(i * k * 2.3 + 17.1, j * k * 2.3 + drift * 1.7, seed + 7);
        const th = Math.max(0.1, Math.min(0.9, 0.5 + spread * (2 * n - 1)));
        this.ice[j * W + i] = smoothstep(th - e, th + e, g);
      }
    }
  }

  // Bilinear sample at maze coordinates.
  iceAt(x, y) {
    const u = ((x - this.x0) / this.scale) * this.res - 0.5;
    const v = ((y - this.y0) / this.scale) * this.res - 0.5;
    const i0 = Math.max(0, Math.min(this.W - 1, Math.floor(u)));
    const j0 = Math.max(0, Math.min(this.H - 1, Math.floor(v)));
    const i1 = Math.min(this.W - 1, i0 + 1), j1 = Math.min(this.H - 1, j0 + 1);
    const fx = Math.max(0, Math.min(1, u - i0)), fy = Math.max(0, Math.min(1, v - j0));
    const I = this.ice, W = this.W;
    const a = I[j0 * W + i0], b = I[j0 * W + i1], c = I[j1 * W + i0], d = I[j1 * W + i1];
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
  }

  // Fraction of the floor that is (mostly) frozen.
  coverage() {
    let n = 0;
    for (const v of this.ice) if (v > 0.5) n++;
    return n / this.ice.length;
  }
}
