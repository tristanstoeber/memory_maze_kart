// Kart meshes from primitives. Local frame: +x forward, +y up, -z = left
// (maze +y maps to three -z), so group.rotation.y = kart.yaw.
import * as THREE from '../vendor/three.module.js';

const SHAPES = {
  //        len   wid   bodyH  ride  wheelR wheelW track
  slim:  { L: 0.56, Wd: 0.30, H: 0.10, ride: 0.07, wr: 0.085, ww: 0.06, tr: 0.36 },
  block: { L: 0.68, Wd: 0.44, H: 0.17, ride: 0.08, wr: 0.10, ww: 0.10, tr: 0.48 },
  yeti:  { L: 0.60, Wd: 0.38, H: 0.14, ride: 0.11, wr: 0.115, ww: 0.085, tr: 0.44 },
  wedge: { L: 0.62, Wd: 0.34, H: 0.08, ride: 0.06, wr: 0.08, ww: 0.07, tr: 0.40 },
};

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export class KartModel {
  constructor(spec, playerColor) {
    const d = SHAPES[spec.shape] || SHAPES.slim;
    this.d = d;
    this.spec = spec;
    const group = new THREE.Group();
    const body = new THREE.Group();     // rolls and pitches
    group.add(body);
    body.position.y = d.ride;

    const paint = lambert(spec.color);
    const trim = lambert(spec.accent);
    const dark = lambert(0x1c1f24);
    const metal = new THREE.MeshPhongMaterial({ color: 0xbfc6cf, shininess: 80 });

    const add = (geo, mat, x, y, z, parent = body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };

    // chassis floor
    add(new THREE.BoxGeometry(d.L, 0.035, d.Wd * 0.8), dark, 0, 0.0, 0);

    if (spec.shape === 'slim') {
      add(new THREE.BoxGeometry(d.L * 0.75, d.H, d.Wd * 0.55), paint, 0.02, d.H / 2, 0);
      const nose = add(new THREE.ConeGeometry(d.Wd * 0.28, 0.2, 4), paint, d.L * 0.44, d.H * 0.45, 0);
      nose.rotation.z = -Math.PI / 2; nose.rotation.x = Math.PI / 4;
      // spoiler
      add(new THREE.BoxGeometry(0.06, 0.012, d.Wd * 0.95), trim, -d.L * 0.45, d.H + 0.12, 0);
      add(new THREE.BoxGeometry(0.02, 0.12, 0.02), trim, -d.L * 0.45, d.H + 0.06, 0.1);
      add(new THREE.BoxGeometry(0.02, 0.12, 0.02), trim, -d.L * 0.45, d.H + 0.06, -0.1);
    } else if (spec.shape === 'block') {
      add(new THREE.BoxGeometry(d.L * 0.92, d.H, d.Wd * 0.85), paint, 0, d.H / 2, 0);
      add(new THREE.BoxGeometry(0.05, 0.07, d.Wd * 1.05), metal, d.L * 0.5, 0.05, 0);   // bumper
      add(new THREE.BoxGeometry(0.05, 0.07, d.Wd * 1.05), metal, -d.L * 0.5, 0.05, 0);
      add(new THREE.BoxGeometry(d.L * 0.3, 0.03, d.Wd * 0.6), trim, d.L * 0.22, d.H + 0.015, 0); // hood stripe
      for (const z of [-0.12, 0.12]) {  // exhaust stacks
        const p = add(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10), metal, -d.L * 0.36, d.H + 0.06, z);
        p.rotation.z = 0.25;
      }
    } else if (spec.shape === 'yeti') {
      add(new THREE.BoxGeometry(d.L * 0.85, d.H, d.Wd * 0.75), paint, 0, d.H / 2, 0);
      // plough
      const pl = add(new THREE.BoxGeometry(0.03, 0.1, d.Wd * 1.05), trim, d.L * 0.53, 0.02, 0);
      pl.rotation.z = -0.35;
      // roll cage
      const bar = new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6);
      for (const z of [-0.12, 0.12]) {
        add(bar, trim, -0.1, d.H + 0.15, z);
      }
      const top = add(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6), trim, -0.1, d.H + 0.3, 0);
      top.rotation.x = Math.PI / 2;
      // fur trim
      add(new THREE.BoxGeometry(d.L * 0.86, 0.03, d.Wd * 0.78), lambert(0xffffff), 0, d.H + 0.012, 0);
    } else { // wedge
      const shape = new THREE.Shape();
      shape.moveTo(-d.L / 2, 0); shape.lineTo(d.L / 2, 0); shape.lineTo(d.L / 2, 0.02); shape.lineTo(-d.L / 2, d.H * 1.6); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d.Wd * 0.7, bevelEnabled: false });
      geo.translate(0, 0, -d.Wd * 0.35);
      add(geo, paint, 0, 0.01, 0);
      // fin
      const fs = new THREE.Shape();
      fs.moveTo(0, 0); fs.lineTo(0.2, 0); fs.lineTo(0, 0.17); fs.closePath();
      const fin = add(new THREE.ExtrudeGeometry(fs, { depth: 0.015, bevelEnabled: false }), trim, -d.L * 0.48, d.H * 1.5, -0.0075);
      fin.rotation.y = 0;
      add(new THREE.BoxGeometry(0.04, 0.01, d.Wd * 1.0), trim, d.L * 0.48, 0.03, 0); // front blade
    }

    // seat + driver
    add(new THREE.BoxGeometry(0.1, 0.1, 0.14), dark, -0.08, d.H + 0.03, 0);
    add(new THREE.CylinderGeometry(0.055, 0.07, 0.11, 10), lambert(0x2a3340), -0.04, d.H + 0.09, 0);
    const helmet = add(new THREE.SphereGeometry(0.065, 16, 12), new THREE.MeshPhongMaterial({ color: new THREE.Color(playerColor), shininess: 60 }), -0.03, d.H + 0.2, 0);
    add(new THREE.BoxGeometry(0.03, 0.03, 0.09), lambert(0x101418), 0.025, d.H + 0.205, 0); // visor
    // steering wheel
    const sw = add(new THREE.TorusGeometry(0.035, 0.008, 6, 14), dark, 0.06, d.H + 0.1, 0);
    sw.rotation.y = Math.PI / 2; sw.rotation.x = 0.5;
    this.helmet = helmet;

    // wheels
    const wheelGeo = new THREE.CylinderGeometry(d.wr, d.wr, d.ww, 16);
    wheelGeo.rotateX(Math.PI / 2);
    const tyre = lambert(0x16181b);
    const hub = lambert(spec.accent);
    const hubGeo = new THREE.CylinderGeometry(d.wr * 0.45, d.wr * 0.45, d.ww * 1.04, 8);
    hubGeo.rotateX(Math.PI / 2);
    this.wheels = [];
    const ax = d.L * 0.36;
    for (const [x, z, front] of [[ax, -d.tr / 2, true], [ax, d.tr / 2, true], [-ax, -d.tr / 2, false], [-ax, d.tr / 2, false]]) {
      const pivot = new THREE.Group();          // steers
      pivot.position.set(x, d.wr, z);
      const spin = new THREE.Group();           // rolls
      spin.add(new THREE.Mesh(wheelGeo, tyre));
      spin.add(new THREE.Mesh(hubGeo, hub));
      if (spec.shape === 'yeti') {              // studs
        const stud = new THREE.BoxGeometry(0.018, 0.018, d.ww * 1.02);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const m = new THREE.Mesh(stud, metal);
          m.position.set(Math.cos(a) * d.wr, Math.sin(a) * d.wr, 0);
          spin.add(m);
        }
      }
      pivot.add(spin);
      group.add(pivot);
      this.wheels.push({ pivot, spin, front });
    }

    // player marker ring (helps in split screen)
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.34, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(playerColor), transparent: true, opacity: 0.55, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    group.add(ring);

    this.group = group;
    this.body = body;
    this.roll = 0; this.pitch = 0; this.spinAngle = 0;
    this.prevVF = 0; this.bob = 0;
  }

  setLayer(layer) {
    this.group.traverse((o) => o.layers.set(layer));
  }

  update(kart, dt) {
    const g = this.group;
    g.position.set(kart.x, 0, -kart.y);
    g.rotation.y = kart.renderYaw;

    const vF = kart.forwardSpeed;
    const c = Math.cos(kart.yaw), s = Math.sin(kart.yaw);
    const vL = -kart.vx * s + kart.vy * c;
    const aF = (vF - this.prevVF) / Math.max(dt, 1e-3);
    this.prevVF = vF;
    // lean out of the turn, squat under throttle, dip under braking
    const latAcc = vF * kart.omega;
    const tRoll = Math.max(-0.12, Math.min(0.12, latAcc * 0.012)) + (kart.drifting ? kart.driftDir * 0.05 : 0);
    const tPitch = Math.max(-0.08, Math.min(0.08, aF * 0.008));
    const k = 1 - Math.exp(-dt * 8);
    this.roll += (tRoll - this.roll) * k;
    this.pitch += (tPitch - this.pitch) * k;
    this.body.rotation.x = this.roll;      // rotation about forward axis
    this.body.rotation.z = this.pitch;
    // yeti studs chatter on dry tarmac
    this.bob += dt * 40;
    const chatter = this.spec.shape === 'yeti' ? (1 - kart.ice) * Math.min(1, Math.abs(vF) / 3) * 0.006 * Math.sin(this.bob) : 0;
    this.body.position.y = this.d.ride + chatter;

    this.spinAngle -= (vF / this.d.wr) * dt;
    // front wheels follow the steering input (counter-steer visible on ice)
    const steerVis = kart.steer * this.spec.maxSteer + (Math.abs(vF) > 0.5 ? Math.atan2(vL, Math.abs(vF)) * 0.6 : 0);
    for (const w of this.wheels) {
      w.spin.rotation.z = this.spinAngle;
      if (w.front) w.pivot.rotation.y = Math.max(-0.7, Math.min(0.7, steerVis));
    }
  }
}
