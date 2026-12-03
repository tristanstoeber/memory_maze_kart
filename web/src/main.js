import * as THREE from '../vendor/three.module.js';
import { KARTS, KART_BY_ID, WEATHER, DEFAULT_SETTINGS, SETTINGS_KEY, SCORES_KEY, HUMAN_BASELINE, PLAYER_COLORS } from './config.js';
import { loadLevel, loadLevelIndex } from './level.js';
import { Game } from './game.js';
import { Input } from './input.js';
import { drawMinimap } from './minimap.js';
import { KartModel } from './kartModel.js';
import { ChaseCam } from './chaseCam.js';
import { Particles, setPointScale } from './effects.js';
import { WeatherView } from './weatherView.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');

const settings = { ...DEFAULT_SETTINGS, ...readJSON(SETTINGS_KEY, {}) };
settings.karts = [...(settings.karts || DEFAULT_SETTINGS.karts)];
const scores = readJSON(SCORES_KEY, {});

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setScissorTest(true);

const input = new Input();
input.onPause = () => { if (state === 'play') pause(); else if (state === 'paused') resume(); };
const sound = new Sound();
sound.setMuted(settings.muted);

let levelIndex = [];
let level = null, game = null, world = null;
let state = 'menu'; // menu | loading | play | paused | end
let selected = { size: '9x9', seed: 1, timeScale: 0.5 };
let lastTime = performance.now();
let mapClock = 0;
const params = new URLSearchParams(location.search);
const autopilot = params.get('auto') === '1';

init().catch((err) => {
  $('menuError').textContent = String(err.stack || err.message || err);
  $('menuError').hidden = false;
});

async function init() {
  levelIndex = await loadLevelIndex();
  buildSizeCards();
  buildWeatherUI();
  buildKartPickers();
  bindUI();
  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(frame);
  applyDeepLink();
}

// ?players=2&k1=pip&k2=yeti&size=9x9&maze=3&weather=icy&period=60&short=1&start=1
function applyDeepLink() {
  const q = params;
  if (q.get('players')) setPlayers(parseInt(q.get('players'), 10) === 2 ? 2 : 1);
  for (const i of [0, 1]) { const k = q.get(`k${i + 1}`); if (k && KART_BY_ID[k]) settings.karts[i] = k; }
  buildKartPickers();
  const size = q.get('size');
  if (size && levelIndex.some((l) => l.size === size)) selectSize(size);
  const maze = q.get('maze');
  if (maze && [...$('levelSelect').options].some((o) => o.value === maze)) $('levelSelect').value = maze;
  if (q.get('short') === '1') { $('timeSelect').value = '0.25'; selected.timeScale = 0.25; }
  const w = q.get('weather');
  if (w && WEATHER.modes[w]) { settings.weather = w; $('weatherSelect').value = w; syncPeriodUI(); }
  if (q.get('period')) { settings.period = +q.get('period'); syncPeriodUI(); }
  if (q.get('practice') === '1') { settings.practice = true; $('practiceToggle').checked = true; }
  if (q.get('start') === '1') start();
}

// ---------------------------------------------------------------- menu

function setPlayers(n) {
  settings.players = n;
  for (const b of $('playersSeg').children) b.classList.toggle('on', +b.dataset.n === n);
  buildKartPickers();
  save();
}

const STAT_RANGE = {
  maxSpeed: [4.0, 6.0], accel: [4, 10.5], mass: [0.5, 2.1], gripDry: [0, 1.15], gripIce: [0, 1.15],
};
const statPct = (k, v) => Math.round(100 * Math.max(0.04, Math.min(1, (v - STAT_RANGE[k][0]) / (STAT_RANGE[k][1] - STAT_RANGE[k][0]))));

function buildKartPickers() {
  const host = $('kartPickers');
  host.innerHTML = '';
  for (let p = 0; p < settings.players; p++) {
    const wrap = document.createElement('div');
    wrap.className = 'picker';
    const keys = settings.players === 1 ? 'keyboard or gamepad' : p === 0 ? 'W A S D · Space · Shift' : 'arrows · Right Shift · Enter';
    wrap.innerHTML = `<div class="picker-title" style="color:${PLAYER_COLORS[p]}">Player ${p + 1} <span style="color:var(--muted);font-weight:400">— ${keys}</span></div>`;
    const grid = document.createElement('div');
    grid.className = 'kgrid';
    for (const k of KARTS) {
      const b = document.createElement('button');
      b.className = 'kcard' + (settings.karts[p] === k.id ? ' on' : '');
      b.style.setProperty('--pc', PLAYER_COLORS[p]);
      b.innerHTML = `
        <span class="kname"><span class="dot" style="background:#${k.color.toString(16).padStart(6, '0')}"></span>${k.name}</span>
        <span class="ktag">${k.tag}</span>
        <div class="kblurb">${k.blurb}</div>
        ${stat('top speed', 'maxSpeed', k)}${stat('accel', 'accel', k)}${stat('weight', 'mass', k)}
        ${stat('grip dry', 'gripDry', k, 'dry')}${stat('grip ice', 'gripIce', k, 'ice')}`;
      b.addEventListener('click', () => { settings.karts[p] = k.id; save(); buildKartPickers(); });
      grid.appendChild(b);
    }
    wrap.appendChild(grid);
    host.appendChild(wrap);
  }
}
const stat = (label, key, k, cls = '') =>
  `<div class="stat ${cls}"><span>${label}</span><span class="sb"><i style="width:${statPct(key, k[key])}%"></i></span></div>`;

function buildWeatherUI() {
  const sel = $('weatherSelect');
  sel.innerHTML = Object.entries(WEATHER.modes).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  sel.value = settings.weather in WEATHER.modes ? settings.weather : WEATHER.defaultMode;
  $('periodRange').value = settings.period;
  syncPeriodUI();
}
function syncPeriodUI() {
  $('periodValue').textContent = `${settings.period} s`;
  $('periodRange').value = settings.period;
  $('periodLabel').style.visibility = settings.weather === 'cycle' || settings.weather === 'wander' ? 'visible' : 'hidden';
}

function buildSizeCards() {
  const sizes = [...new Set(levelIndex.map((l) => l.size))];
  const grid = $('sizeGrid');
  grid.innerHTML = '';
  for (const size of sizes) {
    const meta = levelIndex.find((l) => l.size === size);
    const best = scores[size]?.best ?? 0;
    const card = document.createElement('button');
    card.className = 'card';
    card.dataset.size = size;
    card.innerHTML = `
      <span class="card-size">${size}</span>
      <span class="card-meta">${meta.n_targets} objects · ${fmtTime(meta.time_limit)}</span>
      <span class="card-stat">best <b>${best}</b> · human ${HUMAN_BASELINE[size] ?? '–'}</span>`;
    card.addEventListener('click', () => selectSize(size));
    grid.appendChild(card);
  }
  selectSize(sizes.includes(selected.size) ? selected.size : sizes[0]);
}

function selectSize(size) {
  selected.size = size;
  for (const card of $('sizeGrid').children) card.classList.toggle('on', card.dataset.size === size);
  const levels = levelIndex.filter((l) => l.size === size);
  const sel = $('levelSelect');
  sel.innerHTML = '<option value="random">Random maze</option>' +
    levels.map((l) => `<option value="${l.seed}">Maze ${l.seed}</option>`).join('');
  sel.value = 'random';
}

function bindUI() {
  for (const b of $('playersSeg').children) b.addEventListener('click', () => setPlayers(+b.dataset.n));
  $('startBtn').addEventListener('click', start);
  $('resumeBtn').addEventListener('click', resume);
  $('quitBtn').addEventListener('click', toMenu);
  $('againBtn').addEventListener('click', start);
  $('endMenuBtn').addEventListener('click', toMenu);
  $('timeSelect').value = String(selected.timeScale);
  $('timeSelect').addEventListener('change', (e) => { selected.timeScale = parseFloat(e.target.value); });
  $('weatherSelect').addEventListener('change', (e) => { settings.weather = e.target.value; syncPeriodUI(); save(); });
  $('periodRange').addEventListener('input', (e) => { settings.period = +e.target.value; syncPeriodUI(); save(); });
  $('practiceToggle').checked = settings.practice;
  $('practiceToggle').addEventListener('change', (e) => { settings.practice = e.target.checked; save(); });
  $('muteToggle').checked = settings.muted;
  $('muteToggle').addEventListener('change', (e) => { settings.muted = e.target.checked; sound.setMuted(settings.muted); save(); });
}

// ---------------------------------------------------------------- episode

async function start() {
  const choice = $('levelSelect').value;
  const pool = levelIndex.filter((l) => l.size === selected.size);
  const entry = choice === 'random'
    ? pool[Math.floor(Math.random() * pool.length)]
    : pool.find((l) => String(l.seed) === choice);
  selected.seed = entry.seed;

  setState('loading');
  level = await loadLevel(entry.file);
  const n = settings.players;
  game = new Game(level, {
    karts: settings.karts.slice(0, n),
    timeScale: selected.timeScale,
    weather: settings.weather,
    period: settings.period,
  });
  game.usedMap = settings.practice;
  if (params.get('wt')) { game.field.t = +params.get('wt'); game.field.recompute(); }

  // scene dressing for this episode
  const particles = new Particles(level.scene);
  const weatherView = new WeatherView(level.scene, game.field, level.lights);
  const models = game.players.map((p, i) => {
    const m = new KartModel(p.kart.spec, PLAYER_COLORS[i]);
    m.setLayer(i + 1);
    level.scene.add(m.group);
    return m;
  });
  const cams = game.players.map((p, i) => new ChaseCam(i + 1));
  world = { particles, weatherView, models, cams };
  buildPlayerViews(n);
  sound.ensure(n);
  mapClock = 1;
  setState('play');
  resize();
  lastTime = performance.now();
}

// Global map on/off, during a run (M / D-pad down) or from the menu.
// Any run that showed the map at some point is unranked.
function toggleMap() {
  settings.practice = !settings.practice;
  $('practiceToggle').checked = settings.practice;
  save();
  if (game && settings.practice) game.usedMap = true;
  $('practiceMap').hidden = !settings.practice;
  mapClock = 1;
}

function pause() {
  if (state !== 'play') return;
  setState('paused');
  sound.silence();
}

function resume() {
  if (state !== 'paused') return;
  setState('play');
  lastTime = performance.now();
}

function toMenu() {
  setState('menu');
  sound.stopEngines();
  level = null; game = null; world = null;
  buildSizeCards();
  buildKartPickers();
}

function finish() {
  setState('end');
  sound.stopEngines();
  sound.end();
  const solo = game.players.length === 1;
  const scored = solo && selected.timeScale === 1 && !game.usedMap;
  const rec = scores[selected.size] || { best: 0, played: 0 };
  rec.played += 1;
  let isBest = false;
  if (scored && game.players[0].score > rec.best) { rec.best = game.players[0].score; isBest = true; }
  scores[selected.size] = rec;
  writeJSON(SCORES_KEY, scores);

  $('endScores').innerHTML = game.players.map((p, i) =>
    `<div class="es"><b style="color:${PLAYER_COLORS[i]}">${p.score}</b><span>${solo ? 'objects found' : `Player ${i + 1} · ${p.kart.spec.name}`}</span></div>`).join('');
  if (solo) {
    $('endTitle').textContent = isBest ? 'New personal best' : 'Time';
  } else {
    const [a, b] = game.players;
    $('endTitle').textContent = a.score === b.score ? 'Draw' : `Player ${a.score > b.score ? 1 : 2} wins`;
  }
  $('endNote').innerHTML = `${selected.size} maze ${selected.seed} · weather: ${WEATHER.modes[settings.weather].split(' —')[0].toLowerCase()}` +
    (scored ? ` · your best <b>${rec.best}</b> · human mean (on foot) ${HUMAN_BASELINE[selected.size] ?? '–'}`
      : solo ? ' · unranked run' : '');
  drawMinimap($('endMap'), level, { players: mapPlayers() });
}

function mapPlayers() {
  return game.players.map((p, i) => ({ x: p.kart.x, y: p.kart.y, yaw: p.kart.yaw, color: PLAYER_COLORS[i], path: p.path, current: p.current }));
}

// ---------------------------------------------------------------- player views (HUD per viewport)

let views = [];
function buildPlayerViews(n) {
  const host = $('views');
  host.innerHTML = '';
  views = [];
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'pv';
    el.innerHTML = `
      <div class="frame"></div>
      <div class="toast"></div>
      <div class="phud">
        ${n > 1 ? `<span class="who" style="color:${PLAYER_COLORS[i]}">P${i + 1}</span>` : ''}
        <span class="swatch"></span>
        <span class="score">0</span>
        <span class="speed">0 km/h</span>
        <span class="meter">nitro<span class="bar nitro"><i></i></span></span>
        <span class="meter">grip<span class="bar grip"><i></i></span></span>
      </div>`;
    host.appendChild(el);
    views.push({
      el, frame: el.querySelector('.frame'), toast: el.querySelector('.toast'),
      swatch: el.querySelector('.swatch'), score: el.querySelector('.score'), speed: el.querySelector('.speed'),
      nitro: el.querySelector('.nitro i'), grip: el.querySelector('.grip i'), toastTimer: 0,
    });
  }
  layoutViews();
}

function viewRects() {
  const w = window.innerWidth, h = window.innerHeight;
  const n = game ? game.players.length : 1;
  if (n === 1) return [{ x: 0, y: 0, w, h }];
  const half = Math.floor(w / 2);
  return [{ x: 0, y: 0, w: half, h }, { x: half, y: 0, w: w - half, h }];
}

function layoutViews() {
  const rects = viewRects();
  views.forEach((v, i) => {
    const r = rects[i];
    Object.assign(v.el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  });
}

function toast(i, text, color = '#fff') {
  const v = views[i];
  if (!v) return;
  v.toast.textContent = text;
  v.toast.style.color = color;
  v.toast.classList.add('show');
  clearTimeout(v.toastTimer);
  v.toastTimer = setTimeout(() => v.toast.classList.remove('show'), 900);
}

// ---------------------------------------------------------------- loop

function autoCmd(t) {
  return { throttle: 1, steer: Math.sin(t * 0.9) > 0.3 ? 1 : Math.sin(t * 0.9) < -0.6 ? -1 : 0, drift: Math.sin(t * 0.5) > 0.6, nitro: false };
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state === 'play' && game) {
    const cmds = input.sample(game.players.length);
    if (autopilot) cmds.forEach((c, i) => Object.assign(c, autoCmd(game.elapsed + i * 2)));
    cmds.forEach((c, i) => { if (c.camera) world.cams[i].cycle(); });
    if (cmds.some((c) => c.map)) toggleMap();
    if (cmds.some((c) => c.pause)) { pause(); return; }
    const events = game.update(dt, cmds);
    for (const e of events) handleEvent(e);
    if (state === 'play') {
      world.particles.update(dt);
      game.players.forEach((p, i) => world.particles.fromKart(i, p.kart, dt));
      world.weatherView.update(dt, game.weatherChanged);
      game.weatherChanged = false;
      sound.update(game.players.map((p) => p.kart));
      updateHud(dt);
    }
  } else {
    const c = input.sample(1); // drain edge events
    if (state === 'paused' && c[0].pause) resume();
  }

  if (game && world && (state === 'play' || state === 'paused')) {
    game.players.forEach((p, i) => world.models[i].update(p.kart, state === 'play' ? dt : 0));
    const rects = viewRects();
    const H = window.innerHeight;
    game.players.forEach((p, i) => {
      const r = rects[i];
      const cc = world.cams[i];
      cc.camera.aspect = r.w / r.h;
      cc.camera.updateProjectionMatrix();
      if (state === 'play') cc.update(p.kart, level.boxes, dt);
      setPointScale(world.particles.material, cc.camera, r.h);
      setPointScale(world.weatherView.snowMaterial, cc.camera, r.h);
      // three.js viewports are bottom-left based
      renderer.setViewport(r.x, H - r.y - r.h, r.w, r.h);
      renderer.setScissor(r.x, H - r.y - r.h, r.w, r.h);
      renderer.render(level.scene, cc.camera);
    });
  }
}

function handleEvent(e) {
  if (e.type === 'collect') {
    sound.collect();
    const v = views[e.player];
    if (v) { v.frame.classList.remove('flash'); void v.frame.offsetWidth; v.frame.classList.add('flash'); }
    world.particles.burst(e.target.x, e.target.y, e.target.color);
    toast(e.player, '+1 · nitro', '#ffd23e');
  } else if (e.type === 'boost1' || e.type === 'boost2') {
    sound.boost(e.type === 'boost2' ? 2 : 1);
    toast(e.player, e.type === 'boost2' ? 'BIG BOOST' : 'boost', e.type === 'boost2' ? '#ff9a2e' : '#6ab8ff');
  } else if (e.type === 'bump' || e.type === 'crash') {
    sound.bump(e.speed || 2);
  } else if (e.type === 'end') {
    finish();
  }
}

function updateHud(dt) {
  game.players.forEach((p, i) => {
    const v = views[i];
    const t = game.target(p);
    const k = p.kart;
    v.frame.style.borderColor = `rgb(${t.color.r * 255 * 0.8 | 0},${t.color.g * 255 * 0.8 | 0},${t.color.b * 255 * 0.8 | 0})`;
    v.swatch.style.background = t.hex;
    v.score.textContent = p.score;
    // 1 maze cell = 2 units; call a cell 4 m, so 1 u/s = 7.2 km/h
    v.speed.textContent = `${Math.round(k.speed * 7.2)} km/h`;
    v.nitro.style.width = `${Math.round(k.nitro * 100)}%`;
    const g = Math.max(0, Math.min(1, k.grip / 1.1));
    v.grip.style.width = `${Math.round(g * 100)}%`;
    v.grip.style.background = g > 0.6 ? '#6bd48a' : g > 0.3 ? '#e6c14a' : '#7cc8ff';
  });
  $('hudTime').textContent = fmtTime(game.remaining);
  const f = game.field;
  $('hudTemp').textContent = `${f.temperature.toFixed(0)}°C`;
  $('hudIceBar').firstElementChild.style.left = `calc(${(f.g * 100).toFixed(1)}% - 1.5px)`;
  const cov = f.coverage();
  $('hudIceLabel').textContent = cov < 0.03 ? 'dry' : cov > 0.95 ? 'frozen' : `${Math.round(cov * 100)}% ice`;

  if (settings.practice) {
    mapClock += dt;
    if (mapClock > 0.15) {
      mapClock = 0;
      drawMinimap($('practiceMap'), level, { players: mapPlayers().map((p) => ({ ...p, path: null })), field: game.field });
    }
  }
}

// ---------------------------------------------------------------- plumbing

function setState(next) {
  state = next;
  $('menu').hidden = next !== 'menu';
  $('pause').hidden = next !== 'paused';
  $('end').hidden = next !== 'end';
  const inGame = next === 'play' || next === 'paused';
  $('views').hidden = !inGame;
  $('topbar').hidden = !inGame;
  $('loading').hidden = next !== 'loading';
  $('practiceMap').hidden = !(settings.practice && inGame);
  document.body.classList.toggle('playing', next === 'play');
  if (!inGame) {
    renderer.setScissor(0, 0, window.innerWidth, window.innerHeight);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x0c1016);
    renderer.clear();
  }
}

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  layoutViews();
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function save() { writeJSON(SETTINGS_KEY, settings); }
function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
}

// debugging handle
window.__mmk = { get game() { return game; }, get world() { return world; } };
