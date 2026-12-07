// Headless test: runs the real game code with a fake browser, taps through every screen,
// plays hundreds of runs with a bot, and checks the YouTube Playables SDK calls.
// Run: npm test
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  PASS ' : '  FAIL ') + msg); if (!ok) failures++; };

// A universal fake for Web Audio: every property/call returns itself.
const fake = new Proxy(function () {}, {
  get: (t, k) => k === 'then' ? undefined : k === 'state' ? 'running' : k === 'currentTime' ? 0 : k === 'sampleRate' ? 44100 : fake,
  apply: () => fake, construct: () => fake,
});

function makeCtx() {
  return new Proxy({}, {
    get: (t, k) => k in t ? t[k] : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {},
    set: (t, k, v) => { t[k] = v; return true; },
  });
}

function boot({ width = 390, height = 844, storage = {}, yt = null } = {}) {
  const handlers = {}, winHandlers = {};
  const errors = [];
  let raf = null;
  const canvas = { width: 0, height: 0, getContext: makeCtx, addEventListener: (t, f) => { handlers[t] = f; }, setPointerCapture() {} };
  const sandbox = {
    innerWidth: width, innerHeight: height, devicePixelRatio: 3,
    addEventListener: (t, f) => { winHandlers[t] = f; },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: cb => { raf = cb; },
    performance: { now: () => 0 },
    localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
    AudioContext: fake,
    document: { getElementById: () => canvas, createElement: () => ({ width: 0, height: 0, getContext: makeCtx }), addEventListener() {}, hidden: false },
    console: { error: e => errors.push(e), log() {} },
    __ND_TEST__: true,
    Math, JSON, Date, Promise, Array, Object, String, parseInt,
  };
  if (yt) sandbox.ytgame = yt;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);

  let now = 0;
  const nd = sandbox.__nd;
  const api = {
    nd, errors, storage, winHandlers,
    async frames(n) { for (let i = 0; i < n; i++) { now += 1000 / 60; raf(now); if (i % 30 === 0) await Promise.resolve(); } await new Promise(r => setImmediate(r)); },
    // tap/drag in game coordinates
    toClient(gx, gy) {
      const VH = nd.VH, scale = Math.min(width / 480, height / VH);
      return { clientX: (width - 480 * scale) / 2 + gx * scale, clientY: (height - VH * scale) / 2 + gy * scale };
    },
    down(gx, gy, type = 'touch') { handlers.pointerdown({ preventDefault() {}, pointerId: 1, pointerType: type, ...api.toClient(gx, gy) }); },
    move(gx, gy, type = 'touch') { handlers.pointermove({ pointerId: 1, pointerType: type, ...api.toClient(gx, gy) }); },
    up() { handlers.pointerup({ pointerId: 1 }); },
    key(k, type = 'keydown') { winHandlers[type]({ key: k, preventDefault() {} }); },
  };
  return api;
}

// ---------------------------------------------------------------- browser mode
console.log('\n[1] Menus, buttons and settings (phone 390x844)');
{
  const g = boot();
  await g.frames(10);
  const VH = g.nd.VH;
  check(g.nd.ready && g.nd.state === 'menu', 'boots to menu and finishes loading');
  g.down(240 - 85, VH - 160); await g.frames(2);
  check(g.nd.state === 'ships', 'SHIPS button opens ship screen');
  g.down(140, 170); await g.frames(2);
  check(g.nd.save.skin === 0, 'locked ship cannot be selected at level 1');
  g.down(240, VH - 47); await g.frames(2);
  check(g.nd.state === 'menu', 'BACK returns to menu');
  g.down(240 + 85, VH - 160); await g.frames(2);
  check(g.nd.state === 'awards', 'AWARDS button opens awards screen');
  g.key('Escape'); await g.frames(2);
  check(g.nd.state === 'menu', 'Escape key returns to menu');
  g.down(400, 34); await g.frames(2);
  check(g.nd.save.sound === false, 'SOUND button mutes');
  g.key('m'); await g.frames(2);
  check(g.nd.save.sound === true, 'M key unmutes');

  console.log('\n[2] First session: tutorial, pause menu, game over');
  g.down(240, VH * 0.5); await g.frames(2);
  check(g.nd.state === 'play', 'tap starts a run');
  check(g.nd.hints.some(h => h.key === 'steer'), 'first run shows the steering tutorial');
  g.up();
  await g.frames(60);
  g.down(36, 36); await g.frames(2);
  check(g.nd.paused, 'on-screen pause button pauses');
  const t = g.nd.time; await g.frames(60);
  check(g.nd.time === t, 'game time is frozen while paused');
  g.down(240, VH * 0.42 + 72 + 28); await g.frames(2);
  check(g.nd.save.sound === false, 'pause menu SOUND toggle works');
  g.down(240, VH * 0.42 + 72 + 28); await g.frames(2);
  g.down(240, VH * 0.42 + 28); await g.frames(2);
  check(!g.nd.paused && g.nd.state === 'play', 'RESUME button resumes');
  let guard = 0;
  while (g.nd.state === 'play' && guard++ < 60 * 300) await g.frames(30);
  check(g.nd.state === 'over', 'run ends in game over when the ship is hit');
  check(g.nd.save.runs === 1 && g.nd.save.tutorial === true && g.nd.save.xp > 0, 'run is saved: runs=1, tutorial done, XP earned');
  const stored = JSON.parse(g.storage.neondrift_save_v1);
  check(stored.runs === 1 && stored.best === g.nd.save.best, 'progress written to localStorage');
  check(g.errors.length === 0, 'no runtime errors (' + g.errors.length + ')');

  console.log('\n[3] Stress: 300 runs with a random bot');
  const times = [];
  for (let run = 0; run < 300; run++) {
    await g.frames(45);
    g.down(240, VH * 0.6);
    let n = 0;
    while (g.nd.state === 'play' && n++ < 60 * 400) {
      if (Math.random() < 0.08) g.move(Math.random() * 480, VH * 0.6);
      await g.frames(6);
    }
    times.push(g.nd.time);
    g.up();
  }
  times.sort((a, b) => a - b);
  check(g.nd.save.runs === 301, 'all 300 runs completed and counted');
  check(g.errors.length === 0, 'no runtime errors across 300 runs (' + g.errors.length + ')');
  console.log('    random-bot survival: median ' + times[150].toFixed(1) + 's, best ' + times[299].toFixed(1) + 's; level ' +
    (Math.floor(Math.sqrt(g.nd.save.xp / 120)) + 1) + ', awards ' + g.nd.save.ach.length + '/12');
}

// ---------------------------------------------------------------- daily reward
console.log('\n[4] Daily reward and streak');
{
  const d = new Date(); d.setDate(d.getDate() - 1);
  const y = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  const g = boot({ storage: { neondrift_save_v1: JSON.stringify({ v: 1, best: 50, runs: 3, tutorial: true, lastDay: y, streak: 2 }) } });
  await g.frames(10);
  check(g.nd.save.streak === 3 && g.nd.save.daily === true, 'coming back next day increases streak to 3 and grants bonus');
  check(g.nd.save.ach.includes('streak3'), '3-day streak award unlocked');
  check(g.nd.save.best === 50, 'old best score kept');
  g.down(240, 500); await g.frames(2);
  check(g.nd.shield === 1 && g.nd.save.daily === false, 'bonus run starts with a shield and the bonus is used up');
  check(!g.nd.hints.length, 'returning players do not see the tutorial again');
}

// ---------------------------------------------------------------- old save migration
{
  const g = boot({ storage: { neondrift_best: '321' } });
  await g.frames(10);
  check(g.nd.save.best === 321, 'best score from version 1.0 is migrated');
}

// ---------------------------------------------------------------- desktop + keyboard
console.log('\n[5] Desktop size 1920x1080 with keyboard only');
{
  const g = boot({ width: 1920, height: 1080 });
  await g.frames(10);
  g.key('Enter'); await g.frames(2);
  check(g.nd.state === 'play', 'Enter starts the game');
  g.key('ArrowLeft'); await g.frames(20); g.key('ArrowLeft', 'keyup');
  g.key('p'); await g.frames(2);
  check(g.nd.paused, 'P pauses');
  g.key(' '); await g.frames(2);
  check(!g.nd.paused, 'Space resumes');
  check(g.errors.length === 0, 'no runtime errors');
}

// ---------------------------------------------------------------- YouTube Playables SDK
console.log('\n[6] YouTube Playables SDK integration');
{
  const calls = [];
  let saved = JSON.stringify({ v: 1, best: 999, xp: 500, runs: 5, tutorial: true });
  const sys = {};
  const yt = {
    IN_PLAYABLES_ENV: true,
    game: {
      firstFrameReady: () => calls.push('firstFrameReady'),
      gameReady: () => calls.push('gameReady'),
      loadData: () => { calls.push('loadData'); return Promise.resolve(saved); },
      saveData: s => { calls.push('saveData'); saved = s; return Promise.resolve(); },
    },
    engagement: { sendScore: s => { calls.push('sendScore:' + s.value); return Promise.resolve(); } },
    system: {
      isAudioEnabled: () => false,
      onAudioEnabledChange: f => { sys.audio = f; },
      onPause: f => { sys.pause = f; },
      onResume: f => { sys.resume = f; },
    },
  };
  const g = boot({ yt });
  await g.frames(10);
  const i1 = calls.indexOf('firstFrameReady'), i2 = calls.indexOf('loadData'), i3 = calls.indexOf('gameReady');
  check(i1 >= 0 && i1 < i2 && i2 < i3, 'order: firstFrameReady -> loadData -> gameReady');
  check(calls.filter(c => c === 'gameReady').length === 1, 'gameReady called exactly once');
  check(g.nd.save.best === 999 && g.nd.save.xp === 500, 'cloud save loaded');
  check(!('neondrift_save_v1' in g.storage), 'does not use localStorage inside YouTube');
  g.down(240, 500); await g.frames(30);
  sys.pause(); await g.frames(5);
  check(g.nd.paused, 'onPause pauses the game');
  sys.resume(); await g.frames(5);
  check(g.nd.paused, 'onResume during a run keeps the pause screen until the player taps');
  g.key(' '); await g.frames(2);
  let guard = 0;
  while (g.nd.state === 'play' && guard++ < 60 * 300) await g.frames(30);
  const sc = calls.find(c => c.startsWith('sendScore:'));
  check(!!sc && Number(sc.split(':')[1]) >= 0, 'score sent on game over (' + sc + ')');
  check(JSON.parse(saved).runs === 6, 'progress saved to YouTube cloud');
  check(JSON.stringify(saved).length < 2000, 'save data is tiny (' + saved.length + ' bytes)');
  check(g.errors.length === 0, 'no runtime errors');
}

console.log(failures ? `\n${failures} FAILED` : '\nALL TESTS PASSED');
process.exit(failures ? 1 : 0);
