// Keyboard (two layouts for split screen) + gamepads, collapsed per player into
//   { throttle -1..1, steer -1..1 (left +), drift, nitro }  plus edge events
//   'camera', 'map' and 'pause'.
// In single-player both keyboard layouts drive player 1.
// Gamepad n drives player n (and pad 0 also drives player 1 in single-player).

const LAYOUTS = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
    drift: ['Space'], nitro: ['ShiftLeft', 'KeyE'], camera: ['KeyC'], map: ['KeyM'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
    drift: ['ShiftRight', 'Period', 'Numpad0'], nitro: ['Enter', 'Slash', 'NumpadEnter', 'ControlRight'], camera: ['KeyL', 'Numpad5'], map: ['KeyM'] },
];
const RELEVANT = new Set(LAYOUTS.flatMap((l) => Object.values(l).flat()));

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();     // edge-triggered key codes since last sample
    this.onPause = null;
    this.padPrev = [];
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.onPause) this.onPause(); return; }
      if (RELEVANT.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  any(codes) { return codes.some((c) => this.keys.has(c)); }
  hit(codes) { return codes.some((c) => this.pressed.has(c)); }

  fromLayout(L) {
    const up = this.any(L.up), down = this.any(L.down);
    return {
      throttle: (up ? 1 : 0) - (down ? 1 : 0),
      steer: (this.any(L.left) ? 1 : 0) - (this.any(L.right) ? 1 : 0),
      drift: this.any(L.drift),
      nitro: this.any(L.nitro),
      camera: this.hit(L.camera),
      map: this.hit(L.map),
    };
  }

  fromPad(i) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = [...pads].filter(Boolean)[i];
    if (!p) return null;
    const b = (n) => (p.buttons[n] ? p.buttons[n].value : 0);
    const prev = this.padPrev[i] || [];
    const edge = (n) => b(n) > 0.5 && !(prev[n] > 0.5);
    let ax = p.axes[0] || 0;
    if (Math.abs(ax) < 0.15) ax = 0;
    const out = {
      throttle: Math.max(b(7), b(0)) - Math.max(b(6), b(2)),
      steer: -ax - b(15) + b(14),
      drift: b(5) > 0.5 || b(1) > 0.5,
      nitro: b(4) > 0.5 || b(3) > 0.5,
      camera: edge(8),
      pause: edge(9),
      map: edge(13),
    };
    this.padPrev[i] = p.buttons.map((x) => x.value);
    return out;
  }

  sample(nPlayers) {
    const out = [];
    for (let i = 0; i < nPlayers; i++) {
      const parts = [];
      if (nPlayers === 1) parts.push(this.fromLayout(LAYOUTS[0]), this.fromLayout(LAYOUTS[1]));
      else parts.push(this.fromLayout(LAYOUTS[i]));
      const pad = this.fromPad(i);
      if (pad) parts.push(pad);
      const cmd = { throttle: 0, steer: 0, drift: false, nitro: false, camera: false, pause: false, map: false };
      for (const p of parts) {
        cmd.throttle += p.throttle; cmd.steer += p.steer;
        cmd.drift ||= p.drift; cmd.nitro ||= p.nitro; cmd.camera ||= p.camera; cmd.pause ||= !!p.pause; cmd.map ||= !!p.map;
      }
      cmd.throttle = Math.max(-1, Math.min(1, cmd.throttle));
      cmd.steer = Math.max(-1, Math.min(1, cmd.steer));
      out.push(cmd);
    }
    this.pressed.clear();
    return out;
  }
}
