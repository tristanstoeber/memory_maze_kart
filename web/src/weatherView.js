// What the weather looks like: a frost layer on the floor whose opacity is
// the ice field (so what you see is exactly what the tyres feel), snowfall
// that thickens as it gets colder, and fog/light that turn grey-blue.
import * as THREE from '../vendor/three.module.js';
import { RENDER } from './config.js';
import { pointsMaterial } from './effects.js';

function frostTexture() {
  const n = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = 215 + Math.random() * 40;
    img.data[i * 4] = v - 12; img.data[i * 4 + 1] = v - 4; img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // cracks
  ctx.strokeStyle = 'rgba(150,185,215,0.55)';
  for (let k = 0; k < 26; k++) {
    let x = Math.random() * n, y = Math.random() * n, a = Math.random() * Math.PI * 2;
    ctx.lineWidth = 0.6 + Math.random() * 0.9;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      a += (Math.random() - 0.5) * 1.2;
      x += Math.cos(a) * 12; y += Math.sin(a) * 12;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // sparkle
  for (let k = 0; k < 140; k++) {
    ctx.fillStyle = `rgba(255,255,255,${0.5 + Math.random() * 0.5})`;
    ctx.fillRect(Math.random() * n, Math.random() * n, 1.5, 1.5);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class WeatherView {
  constructor(scene, field, lights) {
    this.scene = scene;
    this.field = field;
    this.lights = lights;

    // --- frost layer
    const { W, H } = field;
    this.data = new Uint8Array(W * H * 4);
    this.iceTex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat);
    this.iceTex.magFilter = THREE.LinearFilter;
    this.iceTex.minFilter = THREE.LinearFilter;
    const frost = frostTexture();
    frost.repeat.set(field.cols / 1.5, field.rows / 1.5);
    const mat = new THREE.MeshPhongMaterial({
      color: 0xeaf6ff, map: frost, alphaMap: this.iceTex,
      transparent: true, depthWrite: false,
      specular: 0xffffff, shininess: 90,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(field.width, field.height), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(field.x0 + field.width / 2, 0.004, -(field.y0 + field.height / 2));
    plane.renderOrder = 1;
    scene.add(plane);
    this.plane = plane;

    // --- snow
    const S = 1600;
    this.snowN = S;
    const pos = new Float32Array(S * 3), rgba = new Float32Array(S * 4), size = new Float32Array(S);
    this.snowSeed = new Float32Array(S);
    for (let i = 0; i < S; i++) {
      pos[i * 3] = field.x0 + Math.random() * field.width;
      pos[i * 3 + 1] = Math.random() * 4.5;
      pos[i * 3 + 2] = -(field.y0 + Math.random() * field.height);
      rgba.set([1, 1, 1, 0], i * 4);
      size[i] = 0.025 + Math.random() * 0.03;
      this.snowSeed[i] = Math.random() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('rgba', new THREE.BufferAttribute(rgba, 4));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.snowGeo = geo;
    this.snowMaterial = pointsMaterial();
    this.snow = new THREE.Points(geo, this.snowMaterial);
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 6;
    scene.add(this.snow);

    this.bgDry = new THREE.Color(RENDER.background);
    this.bgCold = new THREE.Color(RENDER.frostBackground);
    this.syncTexture();
  }

  syncTexture() {
    const I = this.field.ice, D = this.data;
    for (let i = 0; i < I.length; i++) {
      const a = Math.round(Math.min(1, I[i] * 0.78) * 255);
      D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = a; D[i * 4 + 3] = 255;
    }
    this.iceTex.needsUpdate = true;
  }

  update(dt, changed) {
    if (changed) this.syncTexture();
    const g = this.field.g;

    // snow density follows the cold
    const vis = Math.max(0, Math.min(1, (g - 0.25) / 0.6));
    const pos = this.snowGeo.attributes.position.array;
    const rgba = this.snowGeo.attributes.rgba.array;
    const t = this.field.t;
    const f = this.field;
    for (let i = 0; i < this.snowN; i++) {
      const sd = this.snowSeed[i];
      pos[i * 3 + 1] -= (0.45 + (sd % 1) * 0.35) * dt;
      pos[i * 3] += Math.sin(t * 0.9 + sd) * 0.25 * dt;
      if (pos[i * 3 + 1] < 0) {
        pos[i * 3 + 1] = 4.5;
        pos[i * 3] = f.x0 + Math.random() * f.width;
        pos[i * 3 + 2] = -(f.y0 + Math.random() * f.height);
      }
      // thin out by index so density changes smoothly
      rgba[i * 4 + 3] = i / this.snowN < vis ? 0.85 : 0;
    }
    this.snowGeo.attributes.position.needsUpdate = true;
    this.snowGeo.attributes.rgba.needsUpdate = true;

    // sky / fog / light
    const k = g * 0.75;
    this.scene.background.copy(this.bgDry).lerp(this.bgCold, k);
    this.scene.fog.color.copy(this.scene.background);
    this.scene.fog.far = RENDER.fogFar - 10 * g;
    this.scene.fog.near = RENDER.fogNear - 2 * g;
    this.lights.ambient.color.setRGB(1 - 0.12 * g, 1 - 0.04 * g, 1);
    this.lights.sun.color.setRGB(1, 1 - 0.08 * (1 - g), 1 - 0.18 * (1 - g));
  }
}
