// Third-person chase camera with a cockpit alternative. The walls are taller
// than the camera, so the boom is shortened whenever a wall sits between the
// kart and where the camera wants to be (2D ray vs the wall boxes).
import * as THREE from '../vendor/three.module.js';
import { RENDER } from './config.js';

const MODES = ['chase', 'far', 'cockpit'];
const BOOM = { chase: { dist: 1.45, height: 0.75, look: 1.4 }, far: { dist: 2.3, height: 1.25, look: 1.8 } };

function rayBoxes(ox, oy, dx, dy, maxT, boxes, pad) {
  let best = maxT;
  for (const b of boxes) {
    const minX = b.minX - pad, maxX = b.maxX + pad, minY = b.minY - pad, maxY = b.maxY + pad;
    let t0 = 0, t1 = best;
    if (Math.abs(dx) < 1e-9) { if (ox < minX || ox > maxX) continue; }
    else {
      let a = (minX - ox) / dx, c = (maxX - ox) / dx;
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      if (t0 > t1) continue;
    }
    if (Math.abs(dy) < 1e-9) { if (oy < minY || oy > maxY) continue; }
    else {
      let a = (minY - oy) / dy, c = (maxY - oy) / dy;
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      if (t0 > t1) continue;
    }
    if (t0 < best) best = t0;
  }
  return best;
}

export class ChaseCam {
  constructor(layer) {
    this.camera = new THREE.PerspectiveCamera(RENDER.fovY, 1, 0.03, 120);
    this.layer = layer;           // own kart's layer
    this.mode = 'chase';
    this.yaw = 0;
    this.dist = BOOM.chase.dist;
    this.shake = 0;
    this.fovKick = 0;
    this.init = false;
    this.applyLayers();
  }

  cycle() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.applyLayers();
  }

  applyLayers() {
    this.camera.layers.enableAll();
    if (this.mode === 'cockpit') this.camera.layers.disable(this.layer);
  }

  update(kart, boxes, dt) {
    const cam = this.camera;
    // Follow the heading, softly, so a spin on ice is visible as a spin.
    if (!this.init) { this.yaw = kart.yaw; this.init = true; }
    let dy = kart.yaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * (this.mode === 'cockpit' ? 30 : 5.5)));

    const speedFx = Math.min(1, kart.speed / 6);
    const boosting = kart.nitroOn || kart.boostTime > 0;
    this.fovKick += ((boosting ? 9 : 0) + speedFx * 5 - this.fovKick) * (1 - Math.exp(-dt * 4));
    cam.fov = RENDER.fovY + this.fovKick;
    cam.updateProjectionMatrix();

    this.shake = Math.max(this.shake * Math.exp(-dt * 9), Math.min(0.12, kart.impact * 0.03));
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;

    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    if (this.mode === 'cockpit') {
      const ex = kart.x + Math.cos(kart.yaw) * 0.05, ey = kart.y + Math.sin(kart.yaw) * 0.05;
      cam.position.set(ex + sx, 0.42 + sy, -ey);
      cam.lookAt(ex + c * 3, 0.32, -(ey + s * 3));
      return;
    }
    const boom = BOOM[this.mode];
    const want = boom.dist + speedFx * 0.25;
    const free = rayBoxes(kart.x, kart.y, -c, -s, want, boxes, 0.12);
    // pull in fast, let out slowly
    const target = Math.max(0.25, free - 0.05);
    this.dist += (target - this.dist) * (1 - Math.exp(-dt * (target < this.dist ? 25 : 3)));
    const px = kart.x - c * this.dist, py = kart.y - s * this.dist;
    const h = boom.height * (0.55 + 0.45 * Math.min(1, this.dist / boom.dist));
    cam.position.set(px + sx, h + sy, -py);
    cam.lookAt(kart.x + c * boom.look, 0.25, -(kart.y + s * boom.look));
  }
}
