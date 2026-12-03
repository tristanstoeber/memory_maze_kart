// Arcade kart physics in the spirit of SuperTuxKart: throttle / brake /
// steer, a drift (skid) that pays out a speed boost when released, and a
// nitro tank. Grip is a friction coefficient that the weather changes under
// the wheels; the tyre force (drive + cornering) is limited to a friction
// circle, so on ice the kart keeps going where it was going instead of
// where it is pointing.
//
// Pure logic, no three.js: runs in node for tests.
import { WORLD } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Kart {
  constructor(spec) {
    this.spec = spec;
    this.x = 0; this.y = 0; this.yaw = 0;
    this.vx = 0; this.vy = 0; this.omega = 0;
    this.steer = 0;          // smoothed steering, -1..1, left positive
    this.throttle = 0;
    this.nitro = WORLD.nitroStart;
    this.nitroOn = false;
    this.drifting = false; this.driftDir = 0; this.skidTime = 0;
    this.driftAngle = 0;     // visual body angle into the slide (rad)
    this.boostTime = 0; this.boostSpeed = 0; this.boostLevel = 0;
    this.ice = 0; this.grip = spec.gripDry;
    this.slip = 0;           // 0 = tyres holding, 1 = fully sliding
    this.impact = 0;         // strongest wall/kart hit this frame (u/s)
    this.events = [];        // 'boost1' | 'boost2' | 'bump'
  }

  get renderYaw() { return this.yaw + this.driftAngle; }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get forwardSpeed() { return this.vx * Math.cos(this.yaw) + this.vy * Math.sin(this.yaw); }
  get driftLevel() {
    if (!this.drifting) return 0;
    const [l1, l2] = WORLD.driftLevels;
    return this.skidTime >= l2 ? 2 : this.skidTime >= l1 ? 1 : 0;
  }

  place(x, y, yaw) {
    this.x = x; this.y = y; this.yaw = yaw;
    this.vx = this.vy = this.omega = 0;
    this.drifting = false; this.boostTime = 0;
  }

  // cmd: { throttle -1..1, steer -1..1 (left +), drift bool, nitro bool }
  step(h, cmd, ice) {
    const S = this.spec;
    this.ice = ice;
    const grip = S.gripDry + (S.gripIce - S.gripDry) * ice;
    this.grip = grip;
    this.throttle = cmd.throttle;

    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    let vF = this.vx * c + this.vy * s;     // along the kart
    let vL = -this.vx * s + this.vy * c;    // sideways (left +)

    this.steer += (cmd.steer - this.steer) * (1 - Math.exp(-h * 14));

    // --- drift: hold the drift button while steering at speed
    if (cmd.drift && !this.drifting && Math.abs(cmd.steer) > 0.3 && vF > WORLD.driftMinSpeed) {
      this.drifting = true;
      this.driftDir = Math.sign(cmd.steer);
      this.skidTime = 0;
    }
    if (this.drifting) {
      this.skidTime += h;
      if (!cmd.drift || vF < 1.2) {
        const lvl = this.driftLevel;
        if (cmd.drift === false && lvl > 0) {
          this.boostLevel = lvl;
          this.boostTime = WORLD.driftBoostTime[lvl - 1];
          this.boostSpeed = S.driftBoost * (lvl === 2 ? 1 : 0.6);
          this.events.push(`boost${lvl}`);
        }
        this.drifting = false;
      }
    }
    if (this.boostTime > 0) this.boostTime = Math.max(0, this.boostTime - h);

    this.nitroOn = cmd.nitro && this.nitro > 0 && cmd.throttle >= 0;
    if (this.nitroOn) this.nitro = Math.max(0, this.nitro - WORLD.nitroDrain * h);

    const vmax = S.maxSpeed
      + (this.nitroOn ? S.nitroSpeed : 0)
      + (this.boostTime > 0 ? this.boostSpeed : 0);

    // --- longitudinal demand
    const th = cmd.throttle;
    let aE;
    if (th > 0.05) {
      aE = vF < -0.2 ? S.brake * th : S.accel * th * Math.max(0, 1 - vF / vmax);
    } else if (th < -0.05) {
      aE = vF > 0.3 ? -S.brake * -th : -S.accel * 0.6 * -th * Math.max(0, 1 + vF / S.reverseSpeed);
    } else {
      aE = -vF * S.engineBrake;
    }
    if ((this.boostTime > 0 || this.nitroOn) && vF < vmax) aE += S.accel * 0.5;

    // --- lateral demand: cancel all sideways motion this step
    let aL = -vL / h;

    // --- friction circle
    const cap = grip * WORLD.traction * (this.drifting ? S.driftGrip : 1);
    const mag = Math.hypot(aE, aL);
    let k = 1;
    if (mag > cap) k = cap / mag;
    // Slip for effects: how much of the sideways demand the tyres could not meet.
    const slipNow = this.drifting ? 0.5 : Math.abs(vL) > 0.25 ? clamp(Math.abs(vL) / 2.5, 0, 1) * (1 - k * 0.5) : 0;
    this.slip += (slipNow - this.slip) * (1 - Math.exp(-h * 10));
    aE *= k; aL *= k;

    if (this.nitroOn && vF < vmax) aE += WORLD.rocket;   // not grip-limited

    vF += aE * h;
    vL += aL * h;
    // Rolling/air drag: full while coasting (long glides on ice), light under
    // throttle so the kart actually reaches its rated top speed.
    const dr = Math.exp(-h * (th > 0.05 ? 0.04 : S.drag));
    vF *= dr; vL *= dr;

    // --- yaw: steering asks for a rate, the tyres decide how fast it comes
    const sp = Math.abs(vF);
    const dirSign = vF >= -0.1 ? 1 : -1;
    let wT;
    if (this.drifting) {
      // The path turns at a rate set by how hard you lean into the drift;
      // counter-steer widens it. The body is drawn angled into the slide.
      const tight = clamp(this.steer * this.driftDir, -1, 1);
      wT = this.driftDir * S.maxYaw * S.driftYaw * (0.5 + 0.35 * tight);
    } else {
      const geom = Math.min(S.maxYaw, sp * Math.tan(S.maxSteer) / S.wheelbase);
      const pivot = WORLD.pivotYaw * Math.max(0, 1 - sp / 1.2);
      wT = this.steer * (geom + pivot) * dirSign;
    }
    const resp = S.yawResp * Math.min(1, grip * 1.2 + 0.08);
    this.omega += (wT - this.omega) * (1 - Math.exp(-h * resp));
    this.yaw += this.omega * h;
    const angT = this.drifting ? this.driftDir * S.driftSlip * (0.75 + 0.25 * clamp(this.steer * this.driftDir, -1, 1)) : 0;
    this.driftAngle += (angT - this.driftAngle) * (1 - Math.exp(-h * 7));

    // back to world frame (old basis: the grip turns velocity next step)
    this.vx = vF * c - vL * s;
    this.vy = vF * s + vL * c;
    this.x += this.vx * h;
    this.y += this.vy * h;
  }

  // Circle vs wall boxes, with a bounce. Returns the impact speed.
  collideWalls(boxes) {
    const r = this.spec.radius, e = this.spec.bounce;
    let impact = 0;
    for (let pass = 0; pass < 3; pass++) {
      let hit = false;
      for (const b of boxes) {
        const cx = Math.max(b.minX, Math.min(this.x, b.maxX));
        const cy = Math.max(b.minY, Math.min(this.y, b.maxY));
        const dx = this.x - cx, dy = this.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        hit = true;
        let nx, ny;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          nx = dx / d; ny = dy / d;
          this.x += nx * (r - d); this.y += ny * (r - d);
        } else {
          const left = this.x - b.minX, right = b.maxX - this.x;
          const down = this.y - b.minY, up = b.maxY - this.y;
          const m = Math.min(left, right, down, up);
          if (m === left) { this.x = b.minX - r; nx = -1; ny = 0; }
          else if (m === right) { this.x = b.maxX + r; nx = 1; ny = 0; }
          else if (m === down) { this.y = b.minY - r; nx = 0; ny = -1; }
          else { this.y = b.maxY + r; nx = 0; ny = 1; }
        }
        const vn = this.vx * nx + this.vy * ny;
        if (vn < 0) {
          impact = Math.max(impact, -vn);
          this.vx -= (1 + e) * vn * nx;
          this.vy -= (1 + e) * vn * ny;
          // scrub some speed along the wall
          const f = 1 - Math.min(0.25, -vn * 0.06);
          this.vx *= f; this.vy *= f;
          this.omega *= 0.7;
        }
      }
      if (!hit) break;
    }
    if (impact > 1.8 && this.drifting) this.drifting = false;
    this.noteImpact(impact);
    return impact;
  }

  noteImpact(v) {
    if (v > this.impact) this.impact = v;
    if (v > 1.2) this.events.push('bump');
  }
}

// Momentum exchange between two karts (circles), heavier karts win.
export function collideKarts(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const R = a.spec.radius + b.spec.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R || d2 < 1e-9) return 0;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
  const ima = 1 / a.spec.mass, imb = 1 / b.spec.mass;
  const pen = R - d;
  a.x -= nx * pen * ima / (ima + imb); a.y -= ny * pen * ima / (ima + imb);
  b.x += nx * pen * imb / (ima + imb); b.y += ny * pen * imb / (ima + imb);
  const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vrel >= 0) return 0;
  const j = -(1 + WORLD.kartBounce) * vrel / (ima + imb);
  a.vx -= j * ima * nx; a.vy -= j * ima * ny;
  b.vx += j * imb * nx; b.vy += j * imb * ny;
  // a shove spins you a little, depending on where you got hit
  const ta = Math.sin(Math.atan2(ny, nx) - a.yaw), tb = Math.sin(Math.atan2(-ny, -nx) - b.yaw);
  a.omega -= ta * j * ima * 0.8;
  b.omega -= tb * j * imb * 0.8;
  a.drifting = b.drifting = false;
  a.noteImpact(-vrel); b.noteImpact(-vrel);
  return -vrel;
}
