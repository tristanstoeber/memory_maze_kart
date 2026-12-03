// Particles: tyre smoke on dry tarmac, ice spray when sliding on ice, drift
// sparks (colour = boost level), nitro flame. One pooled point cloud with a
// small shader so every particle has its own size, colour and alpha.
import * as THREE from '../vendor/three.module.js';

export function pointsMaterial({ additive = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } },
    vertexShader: `
      attribute float size;
      attribute vec4 rgba;
      varying vec4 vC;
      uniform float uScale;
      void main() {
        vC = rgba;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * uScale / max(0.05, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec4 vC;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - d * 2.0));
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

// Called before each viewport render: makes point sizes world-sized.
export function setPointScale(material, camera, viewportHeight) {
  material.uniforms.uScale.value = camera.projectionMatrix.elements[5] * viewportHeight * 0.5;
}

const N = 900;
const SPARK = [null, new THREE.Color(0x6ab8ff), new THREE.Color(0xff9a2e)];

export class Particles {
  constructor(scene) {
    this.pos = new Float32Array(N * 3);
    this.rgba = new Float32Array(N * 4);
    this.size = new Float32Array(N);
    this.p = Array.from({ length: N }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, a: 1, s0: 0.1, s1: 0.2, grav: 0 }));
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('rgba', new THREE.BufferAttribute(this.rgba, 4));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.geo = geo;
    this.material = pointsMaterial();
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.acc = new Map();
  }

  spawn(x, y, z, vx, vy, vz, color, a, life, s0, s1, grav = 0) {
    const i = this.next; this.next = (this.next + 1) % N;
    const q = this.p[i];
    Object.assign(q, { life, max: life, vx, vy, vz, r: color.r, g: color.g, b: color.b, a, s0, s1, grav });
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
  }

  // rate-limited emission per (kart, kind)
  emit(key, rate, dt, fn) {
    let a = (this.acc.get(key) || 0) + rate * dt;
    while (a >= 1) { fn(); a -= 1; }
    this.acc.set(key, a);
  }

  fromKart(i, kart, dt) {
    // three coords: (x, z, -y)
    const c = Math.cos(kart.renderYaw), s = Math.sin(kart.renderYaw);
    const rearX = kart.x - c * 0.25, rearY = kart.y - s * 0.25;
    const sp = kart.speed;
    const jit = () => (Math.random() - 0.5);

    if (kart.slip > 0.15 && sp > 0.8) {
      const onIce = kart.ice > 0.5;
      const col = onIce ? ICE : SMOKE;
      this.emit(`slip${i}`, 70 * kart.slip, dt, () => {
        const side = Math.random() < 0.5 ? -1 : 1;
        const wx = rearX - s * 0.16 * side, wy = rearY + c * 0.16 * side;
        this.spawn(wx, 0.05, -wy, -kart.vx * 0.15 + jit() * 0.4, onIce ? 0.6 + Math.random() * 0.6 : 0.3, kart.vy * 0.15 + jit() * 0.4,
          col, onIce ? 0.85 : 0.35, onIce ? 0.55 : 0.9, onIce ? 0.04 : 0.08, onIce ? 0.03 : 0.3, onIce ? 2.5 : -0.2);
      });
    }
    const lvl = kart.driftLevel;
    if (kart.drifting) {
      const col = SPARK[lvl] || SMOKE;
      this.emit(`drift${i}`, lvl ? 60 : 18, dt, () => {
        const side = -kart.driftDir;   // outside rear wheel
        const wx = rearX - s * 0.17 * side, wy = rearY + c * 0.17 * side;
        this.spawn(wx, 0.04, -wy, jit() * 1.2 - c * 0.5, 0.6 + Math.random() * 0.8, jit() * 1.2 + s * 0.5,
          col, lvl ? 1 : 0.3, lvl ? 0.35 : 0.6, lvl ? 0.05 : 0.07, lvl ? 0.01 : 0.18, lvl ? 5 : 0);
      });
    }
    if (kart.nitroOn || kart.boostTime > 0) {
      const col = kart.nitroOn ? FLAME : SPARK[kart.boostLevel] || FLAME;
      this.emit(`fire${i}`, 80, dt, () => {
        const ex = kart.x - c * 0.36, ey = kart.y - s * 0.36;
        this.spawn(ex + jit() * 0.05, 0.17, -(ey + jit() * 0.05), -c * 1.5 + jit() * 0.3, 0.1, s * 1.5 + jit() * 0.3,
          col, 0.9, 0.25, 0.09, 0.02);
      });
    }
  }

  update(dt) {
    for (let i = 0; i < N; i++) {
      const q = this.p[i];
      if (q.life <= 0) { this.rgba[i * 4 + 3] = 0; this.size[i] = 0; continue; }
      q.life -= dt;
      q.vy -= q.grav * dt;
      this.pos[i * 3] += q.vx * dt;
      this.pos[i * 3 + 1] = Math.max(0.01, this.pos[i * 3 + 1] + q.vy * dt);
      this.pos[i * 3 + 2] += q.vz * dt;
      const f = Math.max(0, q.life / q.max);
      this.rgba[i * 4] = q.r; this.rgba[i * 4 + 1] = q.g; this.rgba[i * 4 + 2] = q.b;
      this.rgba[i * 4 + 3] = q.a * f;
      this.size[i] = q.s1 + (q.s0 - q.s1) * f;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.rgba.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }

  burst(x, y, color, n = 30) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2;
      this.spawn(x, 0.4, -y, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, color, 1, 0.7, 0.09, 0.02, 4);
    }
  }
}

const SMOKE = new THREE.Color(0.75, 0.75, 0.78);
const ICE = new THREE.Color(0.85, 0.95, 1.0);
const FLAME = new THREE.Color(1.0, 0.55, 0.2);
