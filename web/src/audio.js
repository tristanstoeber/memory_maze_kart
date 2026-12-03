// Small synthesised soundscape: an engine per kart (pitch follows speed), a
// tyre screech/ice hiss that follows slip, and one-shot blips.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engines = [];
  }

  ensure(nPlayers) {
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.8;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      this.stopEngines();
      for (let i = 0; i < nPlayers; i++) this.engines.push(this.makeEngine(nPlayers === 1 ? 0 : i === 0 ? -0.6 : 0.6));
    } catch (e) { this.ctx = null; }
  }

  makeEngine(pan) {
    const c = this.ctx;
    const osc = c.createOscillator(); osc.type = 'sawtooth';
    const osc2 = c.createOscillator(); osc2.type = 'square';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const g = c.createGain(); g.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.35;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    osc.connect(lp); osc2.connect(g2).connect(lp); lp.connect(g);
    // tyre noise
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2500; bp.Q.value = 1.5;
    const ng = c.createGain(); ng.gain.value = 0;
    ns.connect(bp).connect(ng);
    const out = p || this.master;
    g.connect(out); ng.connect(out);
    if (p) { p.pan.value = pan; p.connect(this.master); }
    osc.start(); osc2.start(); ns.start();
    return { osc, osc2, g, ng, bp, nodes: [osc, osc2, ns] };
  }

  stopEngines() {
    for (const e of this.engines) for (const n of e.nodes) { try { n.stop(); } catch (x) { /* */ } }
    this.engines = [];
  }

  update(karts) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    karts.forEach((k, i) => {
      const e = this.engines[i];
      if (!e) return;
      const sp = Math.abs(k.forwardSpeed);
      const f = 48 + sp * 20 + Math.max(0, k.throttle) * 14 + (k.nitroOn ? 25 : 0);
      e.osc.frequency.setTargetAtTime(f, t, 0.05);
      e.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      e.g.gain.setTargetAtTime(0.05 + 0.05 * Math.min(1, sp / 5) + 0.03 * Math.abs(k.throttle), t, 0.08);
      const slide = k.slip * Math.min(1, k.speed / 2) + (k.drifting ? 0.35 : 0);
      e.ng.gain.setTargetAtTime(Math.min(0.12, slide * 0.12), t, 0.06);
      e.bp.frequency.setTargetAtTime(k.ice > 0.5 ? 5200 : 1800, t, 0.1);
    });
  }

  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const e of this.engines) { e.g.gain.setTargetAtTime(0, t, 0.05); e.ng.gain.setTargetAtTime(0, t, 0.05); }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  blip(freq, dur, type = 'triangle', vol = 0.16, slide = 0) {
    if (!this.ctx) return;
    const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, c.currentTime + dur);
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    osc.connect(g).connect(this.master);
    osc.start(); osc.stop(c.currentTime + dur);
  }

  collect() { this.blip(880, 0.09); setTimeout(() => this.blip(1320, 0.12), 70); }
  boost(level) { this.blip(level === 2 ? 300 : 220, 0.35, 'sawtooth', 0.08, 3); }
  bump(v) { this.blip(90, 0.18, 'square', Math.min(0.2, 0.04 * v), 0.5); }
  end() { this.blip(180, 0.6); }
}
