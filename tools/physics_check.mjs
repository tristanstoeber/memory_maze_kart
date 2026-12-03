// Prints how each kart behaves on dry vs ice: top speed, 0->4 u/s time,
// stopping distance from full speed, and how far it slides sideways in a turn.
import { Kart } from '../web/src/kart.js';
import { KARTS, WORLD } from '../web/src/config.js';
const h = WORLD.step;
for (const spec of KARTS) for (const ice of [0, 0.5, 1]) {
  const k = new Kart(spec); let t = 0, t4 = null;
  for (; t < 10; t += h) { k.step(h, { throttle: 1, steer: 0, drift: false, nitro: false }, ice); if (t4 === null && k.speed >= 4) t4 = t; }
  const top = k.speed; const x0 = k.x;
  for (let i = 0; i < 1200 && k.speed > 0.05; i++) k.step(h, { throttle: -1, steer: 0 }, ice);
  const stop = k.x - x0;
  // full speed, then steer hard left for 0.6 s: heading change vs velocity change
  const k2 = new Kart(spec); for (let i = 0; i < 600; i++) k2.step(h, { throttle: 1, steer: 0 }, ice);
  for (let i = 0; i < 72; i++) k2.step(h, { throttle: 1, steer: 1 }, ice);
  const head = k2.yaw * 180 / Math.PI, vel = Math.atan2(k2.vy, k2.vx) * 180 / Math.PI;
  console.log(`${spec.name.padEnd(6)} ice=${ice}  top=${top.toFixed(2)}  0-4=${t4 === null ? '  -  ' : t4.toFixed(2) + 's'}  stop=${stop.toFixed(2)}  turn: heading ${head.toFixed(0)}° velocity ${vel.toFixed(0)}°`);
}

// drift: hold drift + steer for 2.2 s at speed, release -> expect a level-2 boost
import { collideKarts } from '../web/src/kart.js';
{
  const k = new Kart(KARTS[3]);
  for (let i = 0; i < 300; i++) k.step(h, { throttle: 1, steer: 0, drift: false }, 0);
  for (let i = 0; i < 264; i++) k.step(h, { throttle: 1, steer: 1, drift: true }, 0);
  const lvl = k.driftLevel;
  k.step(h, { throttle: 1, steer: 0, drift: false }, 0);
  console.log(`drift: level while skidding=${lvl}, events=${k.events.join(',')}, boostTime=${k.boostTime.toFixed(2)}`);
}
// collision: Brick (2.0) hits a parked Pip (0.75) head-on at 4 u/s
{
  const a = new Kart(KARTS[1]), b = new Kart(KARTS[0]);
  a.place(0, 0, 0); b.place(0.58, 0, 0); a.vx = 4;
  collideKarts(a, b);
  console.log(`crash: Brick after ${a.vx.toFixed(2)} u/s, Pip after ${b.vx.toFixed(2)} u/s`);
}
