// Episode rules from MemoryMazeTask, per player: one target colour at a time,
// touching it scores +1 and asks for a new one (never the one you're on), the
// maze never changes, the clock ends the episode. Each player chases their own
// sequence of colours; collecting refills nitro.
import { WORLD, KART_BY_ID } from './config.js';
import { Kart, collideKarts } from './kart.js';
import { IceField } from './weatherField.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// distance from (x, y) along a direction until a wall
function freeRun(level, x, y, dx, dy) {
  for (let d = 0.2; d < 20; d += 0.2) {
    const px = x + dx * d, py = y + dy * d;
    for (const b of level.boxes) if (px > b.minX - 0.3 && px < b.maxX + 0.3 && py > b.minY - 0.3 && py < b.maxY + 0.3) return d;
  }
  return 20;
}

export class Game {
  constructor(level, { karts, timeScale = 1, weather = 'cycle', period = 90, seed = Date.now() }) {
    this.level = level;
    this.rng = mulberry32(seed);
    this.duration = level.data.time_limit * timeScale;
    this.elapsed = 0;
    this.finished = false;
    this.acc = 0;
    this.field = new IceField(level.data.grid, level.data.xy_scale, { mode: weather, period, seed: seed & 0xffff });

    const spawns = [...(level.spawns.length ? level.spawns : [[0, 0]])];
    this.players = karts.map((id, i) => {
      const kart = new Kart(KART_BY_ID[id]);
      const si = Math.floor(this.rng() * spawns.length);
      const [x, y] = spawns.splice(si, 1)[0] || [0, 0];
      // face the longest open corridor
      let best = 0, yaw = 0;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        const run = freeRun(level, x, y, Math.cos(a), Math.sin(a));
        if (run > best) { best = run; yaw = a; }
      }
      kart.place(x, y, yaw);
      if (!spawns.length) spawns.push(...level.spawns);
      return { index: i, kart, score: 0, path: [[x, y]], current: -1, rng: mulberry32(seed + 101 * (i + 1)) };
    });
    for (const p of this.players) p.current = this.pickTarget(p, -1);
    this._pathClock = 0;
  }

  pickTarget(p, previous) {
    const n = this.level.targets.length;
    const eligible = [];
    for (let i = 0; i < n; i++) {
      if (i === previous) continue;
      const t = this.level.targets[i];
      if (Math.hypot(p.kart.x - t.x, p.kart.y - t.y) <= WORLD.targetTouch) continue;
      eligible.push(i);
    }
    const pool = eligible.length ? eligible : [...Array(n).keys()];
    return pool[Math.floor(p.rng() * pool.length)];
  }

  target(p) { return this.level.targets[p.current]; }
  get remaining() { return Math.max(0, this.duration - this.elapsed); }

  // cmds: one per player. Returns a list of events {type, player, ...}.
  update(dt, cmds) {
    const events = [];
    if (this.finished) return events;
    for (const p of this.players) { p.kart.impact = 0; p.kart.events.length = 0; }

    this.weatherChanged = this.field.update(dt) || this.weatherChanged;
    this.acc += dt;
    const h = WORLD.step;
    while (this.acc >= h) {
      this.acc -= h;
      this.players.forEach((p, i) => {
        const k = p.kart;
        k.step(h, cmds[i], this.field.iceAt(k.x, k.y));
        k.collideWalls(this.level.boxes);
      });
      for (let i = 0; i < this.players.length; i++)
        for (let j = i + 1; j < this.players.length; j++) {
          const v = collideKarts(this.players[i].kart, this.players[j].kart);
          if (v > 0.8) events.push({ type: 'crash', speed: v });
        }
    }

    this.elapsed += dt;
    this._pathClock += dt;
    const logPath = this._pathClock >= 0.25;
    if (logPath) this._pathClock = 0;

    for (const p of this.players) {
      const k = p.kart;
      if (logPath) p.path.push([k.x, k.y]);
      for (const e of k.events) events.push({ type: e, player: p.index, speed: k.impact });
      const t = this.target(p);
      if (Math.hypot(k.x - t.x, k.y - t.y) <= WORLD.targetTouch) {
        p.score += 1;
        k.nitro = Math.min(1, k.nitro + WORLD.nitroPerTarget);
        events.push({ type: 'collect', player: p.index, target: t });
        p.current = this.pickTarget(p, p.current);
      }
    }
    if (this.elapsed >= this.duration) {
      this.finished = true;
      events.push({ type: 'end' });
    }
    return events;
  }
}
