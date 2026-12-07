/* Neon Drift — an original one-thumb arcade game for YouTube Playables. */
(() => {
  'use strict';

  // ---------- YouTube Playables SDK (safe when running outside YouTube) ----------
  const YT = (typeof ytgame !== 'undefined' && ytgame.IN_PLAYABLES_ENV) ? ytgame : null;

  // ---------- Canvas & scaling ----------
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const VW = 480;
  let VH = 800, scale = 1, offX = 0, offY = 0, dpr = 1;
  let lowFx = false;                 // turned on automatically if the device can't hold ~40 fps
  let bgGrad = null, bgGradSlow = null;
  const media = q => !!(window.matchMedia && window.matchMedia(q).matches);
  const reduceMotion = media('(prefers-reduced-motion: reduce)');
  const coarsePointer = media('(pointer: coarse)');

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------- Persistent save ----------
  const SAVE_KEY = 'neondrift_save_v1';
  const save = {
    v: 1, best: 0, xp: 0, runs: 0, orbs: 0, ach: [], skin: 0,
    lastDay: '', streak: 0, daily: false,
    sound: true, shake: !reduceMotion, tutorial: false,
  };
  let ready = false;

  function applySave(d) {
    if (!d || typeof d !== 'object') return;
    for (const k in save) if (k in d && typeof d[k] === typeof save[k]) save[k] = d[k];
    if (!Array.isArray(save.ach)) save.ach = [];
  }
  async function loadSave() {
    try {
      if (YT) {
        const s = await YT.game.loadData();
        if (s) applySave(JSON.parse(s));
      } else {
        const s = localStorage.getItem(SAVE_KEY);
        if (s) applySave(JSON.parse(s));
        else save.best = parseInt(localStorage.getItem('neondrift_best'), 10) || 0;
      }
    } catch (e) {}
  }
  function persist() {
    const s = JSON.stringify(save);
    try {
      if (YT) YT.game.saveData(s).catch(() => {});
      else localStorage.setItem(SAVE_KEY, s);
    } catch (e) {}
  }

  // ---------- Progression ----------
  const levelOf = xp => Math.floor(Math.sqrt(xp / 120)) + 1;
  const xpFor = lv => 120 * (lv - 1) * (lv - 1);

  const SKINS = [
    { name: 'Pulse',   lv: 1,  c: '#ff3df2', f: '#ffd6fb' },
    { name: 'Glacier', lv: 2,  c: '#3cf2ff', f: '#dffcff' },
    { name: 'Solar',   lv: 4,  c: '#ffcc33', f: '#fff4cc' },
    { name: 'Venom',   lv: 6,  c: '#66ff66', f: '#e2ffe2' },
    { name: 'Ember',   lv: 9,  c: '#ff6a2d', f: '#ffe0d1' },
    { name: 'Prism',   lv: 12, c: 'rainbow', f: '#ffffff' },
  ];

  const ACH = [
    ['orb1',    'First Spark',    'Collect your first orb'],
    ['s100',    'Warming Up',     'Score 100 in one run'],
    ['s500',    'In The Zone',    'Score 500 in one run'],
    ['s1500',   'Neon Legend',    'Score 1500 in one run'],
    ['c10',     'Chain Reaction', 'Reach a 10 combo'],
    ['c30',     'Unstoppable',    'Reach a 30 combo'],
    ['close5',  'Daredevil',      'Get 5 CLOSE! bonuses in one run'],
    ['t60',     'Survivor',       'Survive for 60 seconds'],
    ['shield',  'Saved!',         'Get saved by a shield'],
    ['runs10',  'Regular',        'Play 10 runs'],
    ['streak3', 'Dedicated',      'Play 3 days in a row'],
    ['lv5',     'Rising Star',    'Reach level 5'],
  ];
  let toasts = [];
  function unlock(id) {
    if (save.ach.includes(id)) return;
    save.ach.push(id);
    const a = ACH.find(x => x[0] === id);
    if (a) toasts.push({ s: a[1], life: 2.6 });
    tone(784, 0.12, 'triangle', 0.06); tone(1175, 0.2, 'triangle', 0.05);
    persist();
  }

  function dayStr(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function checkDaily() {
    const now = new Date(), today = dayStr(now);
    if (save.lastDay === today) return;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    save.streak = save.lastDay === dayStr(y) ? save.streak + 1 : 1;
    save.lastDay = today;
    save.daily = true;
    persist();
    if (save.streak >= 3) unlock('streak3');
  }

  // ---------- Pre-rendered glow sprites (cheap to draw every frame) ----------
  function makeSprite(size, draw) {
    const S = 2, c = document.createElement('canvas');
    c.width = c.height = size * S;
    const g = c.getContext('2d');
    g.scale(S, S); g.translate(size / 2, size / 2);
    draw(g);
    return { c, size };
  }
  function drawSprite(sp, x, y, rot, k) {
    const s = sp.size * (k || 1);
    if (rot) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.drawImage(sp.c, -s / 2, -s / 2, s, s);
      ctx.restore();
    } else ctx.drawImage(sp.c, x - s / 2, y - s / 2, s, s);
  }
  const POWER_COL = { shield: '#4ffcff', slow: '#b77bff', magnet: '#ffe94d' };
  const POWER_LET = { shield: 'S', slow: 'T', magnet: 'M' };
  const SPR = {};
  function buildSprites() {
    SPR.orb = makeSprite(44, g => {
      g.shadowColor = '#3cf2ff'; g.shadowBlur = 14;
      g.fillStyle = '#3cf2ff'; g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0; g.fillStyle = '#e8feff';
      g.beginPath(); g.arc(-2, -2, 3.6, 0, Math.PI * 2); g.fill();
    });
    SPR.saw = makeSprite(96, g => {
      g.shadowColor = '#ff8a00'; g.shadowBlur = 16;
      g.fillStyle = 'rgba(255,138,0,0.25)'; g.strokeStyle = '#ff8a00'; g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8, rr = i % 2 ? 26 * 0.6 : 26;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath(); g.fill(); g.stroke();
      g.shadowBlur = 0; g.fillStyle = '#ff8a00';
      g.beginPath(); g.arc(0, 0, 4, 0, Math.PI * 2); g.fill();
    });
    for (const t in POWER_COL) {
      const c = POWER_COL[t];
      SPR[t] = makeSprite(70, g => {
        g.shadowColor = c; g.shadowBlur = 18;
        g.strokeStyle = c; g.lineWidth = 3; g.fillStyle = 'rgba(0,0,0,0.5)';
        g.beginPath();
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); }
        g.closePath(); g.fill(); g.stroke();
        g.shadowBlur = 0; g.fillStyle = c;
        g.font = '800 18px "Segoe UI", system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(POWER_LET[t], 0, 1);
      });
    }
  }

  // ---------- Layout ----------
  const player = { x: VW / 2, tx: VW / 2, y: 690, r: 15, vx: 0, shield: 0 };
  let stars = [];

  function resize() {
    dpr = lowFx ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    VH = Math.max(640, Math.min(1040, VW * h / w));
    scale = Math.min(w / VW, h / VH);
    offX = (w - VW * scale) / 2;
    offY = (h - VH * scale) / 2;
    player.y = VH - 110;
    stars = [];
    for (let i = 0; i < (lowFx ? 50 : 90); i++) stars.push({ x: rand(0, VW), y: rand(0, VH), z: rand(0.2, 1) });
    bgGrad = ctx.createLinearGradient(0, 0, 0, VH);
    bgGrad.addColorStop(0, '#0b0326'); bgGrad.addColorStop(1, '#24063d');
    bgGradSlow = ctx.createLinearGradient(0, 0, 0, VH);
    bgGradSlow.addColorStop(0, '#0b0326'); bgGradSlow.addColorStop(1, '#2a0b55');
  }

  // ---------- Game state ----------
  let state = 'menu';            // 'menu' | 'play' | 'over' | 'ships' | 'awards'
  let paused = false;
  let finalScore = 0, newBest = false, lastGain = 0, levelUp = 0, newSkin = null;
  let hazards = [], orbs = [], powers = [], parts = [], texts = [];
  let score = 0, time = 0, spawnT = 0, orbT = 0, powT = 0;
  let combo = 0, comboT = 0, slowT = 0, magnetT = 0;
  let shake = 0, overT = 0, gridOff = 0, menuT = 0;
  let runOrbs = 0, runClose = 0, runDouble = false;
  let tutorial = false, hints = [], hintSeen = {}, firstHazard = true, firstSaw = true, firstPower = true, firstOrb = true;

  const curSpeed = () => Math.min(640, 260 + time * 7);
  const mult = () => Math.min(5, 1 + Math.floor(combo / 5));

  function hint(key, s) {
    if (!tutorial || hintSeen[key]) return;
    hintSeen[key] = true;
    hints.push({ s, key, life: 2.8 });
  }

  function reset() {
    hazards = []; orbs = []; powers = []; parts = []; texts = [];
    player.x = player.tx = VW / 2; player.vx = 0; player.shield = 0;
    score = 0; time = 0; spawnT = 0.8; orbT = 0.5; powT = rand(8, 12);
    combo = 0; comboT = 0; slowT = 0; magnetT = 0; shake = 0; newBest = false;
    runOrbs = 0; runClose = 0; runDouble = false;
    hints = []; hintSeen = {}; firstHazard = firstSaw = firstPower = firstOrb = true;
  }

  function start() {
    if (!ready) return;
    ensureAudio();
    reset();
    state = 'play';
    paused = false;
    tutorial = !save.tutorial;
    if (tutorial) {
      spawnT = 2.6; orbT = 0.7; powT = 9;
      hint('steer', coarsePointer ? 'DRAG LEFT / RIGHT TO STEER' : 'USE ← → OR THE MOUSE TO STEER');
    }
    if (save.daily) {
      save.daily = false;
      player.shield = 1;
      runDouble = true;
      popText('DAILY BONUS: SHIELD + 2x XP', VW / 2, VH * 0.58, '#ffe94d', 2.4, true);
      persist();
    }
    tone(330, 0.15, 'square', 0.05, 500);
  }

  function die() {
    burst(player.x, player.y, SKINS[save.skin].c === 'rainbow' ? '#ffffff' : SKINS[save.skin].c, 50, 420);
    burst(player.x, player.y, '#ffffff', 20, 260);
    shake = 18;
    boom();
    state = 'over';
    overT = 0;
    finalScore = Math.floor(score);

    save.runs++;
    save.orbs += runOrbs;
    lastGain = (finalScore + runOrbs * 2) * (runDouble ? 2 : 1);
    const oldLv = levelOf(save.xp);
    save.xp += lastGain;
    const lv = levelOf(save.xp);
    levelUp = lv > oldLv ? lv : 0;
    newSkin = SKINS.find(s => s.lv > oldLv && s.lv <= lv) || null;
    if (finalScore > save.best) { save.best = finalScore; newBest = true; }
    save.tutorial = true;
    persist();
    if (save.runs >= 10) unlock('runs10');
    if (lv >= 5) unlock('lv5');
    if (YT) { try { YT.engagement.sendScore({ value: finalScore }).catch(() => {}); } catch (e) {} }
  }

  // ---------- Spawning ----------
  function block(x, w, sm) { return { kind: 'block', x, y: -30, w, h: 26, sm }; }

  function spawnHazard() {
    const r = Math.random();
    if (time > 25 && r < 0.18) {
      const gap = clamp(175 - time * 1.1, 115, 175);
      const gx = rand(30, VW - 30 - gap);
      hazards.push(block(0, gx, 1), block(gx + gap, VW - (gx + gap), 1));
      spawnT += 0.35;
      hint('gate', 'FLY THROUGH THE GAP!');
    } else if (time > 15 && r < 0.42) {
      const R = rand(18, 26), amp = rand(40, 120);
      const cx = rand(R + amp, VW - R - amp);
      hazards.push({ kind: 'saw', r: R, cx, x: cx, y: -R, amp, f: rand(1.5, 3), ph: rand(0, 6.28), rot: 0, sm: 0.85 });
      if (firstSaw) { firstSaw = false; hint('saw', 'SAWS SWING SIDE TO SIDE!'); }
    } else {
      const w = rand(60, Math.min(200, 110 + time * 2));
      hazards.push(block(rand(0, VW - w), w, rand(0.9, 1.15)));
    }
    if (firstHazard) { firstHazard = false; hint('block', 'DODGE THE PINK BLOCKS'); }
  }

  function spawnOrb() {
    // in the tutorial the first orbs drop right near the ship for a quick early win
    const x = tutorial && runOrbs < 3 ? clamp(player.x + rand(-70, 70), 25, VW - 25) : rand(25, VW - 25);
    orbs.push({ x, y: -12, r: 9, sm: 0.8, ph: rand(0, 6.28) });
    if (firstOrb) { firstOrb = false; hint('orb', 'GRAB BLUE ORBS FOR POINTS'); }
  }

  function spawnPower() {
    const types = ['shield', 'slow', 'magnet'];
    powers.push({ x: rand(40, VW - 40), y: -20, type: types[Math.floor(Math.random() * 3)], sm: 0.7, rot: 0 });
    if (firstPower) { firstPower = false; hint('power', 'POWER-UPS HELP YOU - GRAB THEM!'); }
  }

  // ---------- Collision ----------
  const hzTop = h => h.kind === 'block' ? h.y : h.y - h.r;

  function hits(h) {
    const pr = player.r * 0.8;
    if (h.kind === 'block') {
      const cx = clamp(player.x, h.x, h.x + h.w), cy = clamp(player.y, h.y, h.y + h.h);
      return (player.x - cx) ** 2 + (player.y - cy) ** 2 < pr * pr;
    }
    return Math.hypot(player.x - h.x, player.y - h.y) < h.r * 0.85 + pr;
  }

  function edgeDist(h) {
    const pr = player.r * 0.8;
    if (h.kind === 'block') {
      if (player.x < h.x) return h.x - player.x - pr;
      if (player.x > h.x + h.w) return player.x - (h.x + h.w) - pr;
      return 999;
    }
    return Math.abs(player.x - h.x) - h.r - pr;
  }

  // ---------- Effects ----------
  const MAX_PARTS = 320;
  function burst(x, y, c, n, sp) {
    for (let i = 0; i < n && parts.length < MAX_PARTS; i++) {
      const a = rand(0, Math.PI * 2), v = rand(sp * 0.2, sp);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.9), max: 0.9, c, s: rand(2, 5) });
    }
  }
  function popText(s, x, y, c, life, still) { texts.push({ s, x, y, c, life: life || 0.9, still: !!still }); }

  // ---------- Update ----------
  function update(dt) {
    menuT += dt;
    const ts = slowT > 0 ? 0.5 : 1;
    const bg = state === 'play' ? curSpeed() * ts : 140;
    for (const s of stars) {
      s.y += bg * s.z * 0.4 * dt;
      if (s.y > VH) { s.y -= VH; s.x = rand(0, VW); }
    }
    gridOff = (gridOff + bg * dt) % 80;

    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; p.life -= dt; }
    parts = parts.filter(p => p.life > 0);
    for (const t of texts) { if (!t.still) t.y -= 50 * dt; t.life -= dt; }
    texts = texts.filter(t => t.life > 0);
    if (toasts.length) { toasts[0].life -= dt; if (toasts[0].life <= 0) toasts.shift(); }
    if (hints.length) { hints[0].life -= dt; if (hints[0].life <= 0) hints.shift(); }
    if (shake > 0) shake = Math.max(0, shake - dt * 40);

    if (state === 'over') { overT += dt; return; }
    if (state !== 'play') return;

    time += dt;
    if (keys.left) player.tx -= 560 * dt;
    if (keys.right) player.tx += 560 * dt;
    player.tx = clamp(player.tx, 20, VW - 20);
    const px = player.x;
    player.x += (player.tx - player.x) * Math.min(1, dt * 14);
    player.vx = (player.x - px) / dt;

    if (slowT > 0) slowT -= dt;
    if (magnetT > 0) magnetT -= dt;
    if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 0; }

    const sp = curSpeed() * ts;
    score += dt * 12 * (curSpeed() / 260);

    spawnT -= dt * ts;
    if (spawnT <= 0) { spawnT = Math.max(0.3, 0.95 - time * 0.011) * rand(0.8, 1.2); spawnHazard(); }
    orbT -= dt * ts;
    if (orbT <= 0) { spawnOrb(); orbT = rand(0.45, 0.9); }
    powT -= dt;
    if (powT <= 0) { spawnPower(); powT = rand(10, 16); }

    // engine trail
    if (parts.length < MAX_PARTS && Math.random() < (lowFx ? 0.35 : 0.7)) {
      const sk = SKINS[save.skin];
      parts.push({ x: player.x + rand(-4, 4), y: player.y + 14, vx: rand(-20, 20), vy: rand(100, 180),
        life: 0.35, max: 0.35, c: player.shield ? '#4ffcff' : (sk.c === 'rainbow' ? 'hsl(' + ((menuT * 200) % 360) + ',100%,60%)' : sk.c), s: rand(2, 4) });
    }

    // hazards
    for (const h of hazards) {
      h.y += sp * h.sm * dt;
      if (h.kind === 'saw') { h.rot += dt * 8; h.x = h.cx + Math.sin(time * h.f + h.ph) * h.amp; }
      if (!h.dead && hits(h)) {
        if (player.shield > 0) {
          player.shield = 0; h.dead = true; shake = 10;
          const cx = h.kind === 'block' ? h.x + h.w / 2 : h.x;
          burst(cx, h.y, '#4ffcff', 30, 300);
          popText('SHIELD SAVED YOU', player.x, player.y - 50, '#4ffcff');
          tone(200, 0.3, 'sawtooth', 0.06, -120);
          unlock('shield');
        } else { die(); return; }
      }
      if (!h.passed && !h.dead && hzTop(h) > player.y + player.r) {
        h.passed = true;
        if (edgeDist(h) < 22) {
          const b = 25 * mult();
          score += b;
          runClose++;
          popText('CLOSE! +' + b, player.x, player.y - 45, '#ffe94d');
          tone(900, 0.08, 'triangle', 0.05, 400);
          if (runClose >= 5) unlock('close5');
        }
      }
    }
    hazards = hazards.filter(h => !h.dead && hzTop(h) < VH + 40);

    // orbs
    for (const o of orbs) {
      o.y += sp * o.sm * dt;
      const d = Math.hypot(player.x - o.x, player.y - o.y);
      if (magnetT > 0 && d < 240 && d > 0.001) {
        o.x += (player.x - o.x) / d * 650 * dt;
        o.y += (player.y - o.y) / d * 650 * dt;
      }
      if (d < o.r + player.r + 4) {
        o.got = true;
        combo++; comboT = 2.5; runOrbs++;
        const v = 10 * mult();
        score += v;
        burst(o.x, o.y, '#3cf2ff', 10, 160);
        popText('+' + v, o.x, o.y - 10, '#3cf2ff');
        tone(520 + Math.min(combo, 25) * 35, 0.09, 'sine', 0.08);
        unlock('orb1');
        if (combo >= 10) unlock('c10');
        if (combo >= 30) unlock('c30');
      }
    }
    orbs = orbs.filter(o => !o.got && o.y < VH + 20);

    // power-ups
    for (const p of powers) {
      p.y += sp * p.sm * dt; p.rot += dt * 2;
      if (Math.hypot(player.x - p.x, player.y - p.y) < 20 + player.r) {
        p.got = true;
        if (p.type === 'shield') { player.shield = 1; popText('SHIELD', p.x, p.y, '#4ffcff'); }
        if (p.type === 'slow') { slowT = 4; popText('SLOW-MO', p.x, p.y, '#b77bff'); }
        if (p.type === 'magnet') { magnetT = 6; popText('MAGNET', p.x, p.y, '#ffe94d'); }
        burst(p.x, p.y, POWER_COL[p.type], 24, 240);
        tone(600, 0.2, 'square', 0.05, 600);
      }
    }
    powers = powers.filter(p => !p.got && p.y < VH + 30);

    if (score >= 100) unlock('s100');
    if (score >= 500) unlock('s500');
    if (score >= 1500) unlock('s1500');
    if (time >= 60) unlock('t60');
  }

  // ---------- Rendering helpers ----------
  let buttons = [];

  function glow(c, b) { if (!lowFx) { ctx.shadowColor = c; ctx.shadowBlur = b; } }

  function txt(s, x, y, size, color, glowAmt, align) {
    ctx.font = '800 ' + size + 'px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    if (glowAmt) glow(color, glowAmt);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.shadowBlur = 0;
  }

  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function button(x, y, w, h, label, color, action, size) {
    buttons.push({ x, y, w, h, action });
    rrect(x, y, w, h, 12);
    ctx.fillStyle = 'rgba(10,2,30,0.85)'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
    txt(label, x + w / 2, y + h / 2 + 1, size || 18, color, 0);
  }

  function skinColor(s) { return s.c === 'rainbow' ? 'hsl(' + ((menuT * 120) % 360) + ',100%,60%)' : s.c; }

  function drawShip(x, y, tilt, skinIdx) {
    const s = SKINS[skinIdx], c = skinColor(s);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    glow(c, 20);
    ctx.fillStyle = s.f;
    ctx.strokeStyle = c; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(15, 15); ctx.lineTo(0, 8); ctx.lineTo(-15, 15);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  function drawBG() {
    ctx.fillStyle = slowT > 0 && state === 'play' ? bgGradSlow : bgGrad;
    ctx.fillRect(0, 0, VW, VH);

    ctx.strokeStyle = 'rgba(255,61,242,0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = gridOff - 80; y < VH; y += 80) { ctx.moveTo(0, y); ctx.lineTo(VW, y); }
    for (let x = 0; x <= VW; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, VH); }
    ctx.stroke();

    const streak = state === 'play' ? 6 : 0;
    ctx.fillStyle = '#ffffff';
    for (const s of stars) {
      ctx.globalAlpha = s.z * 0.8;
      ctx.fillRect(s.x, s.y, s.z * 2.2, s.z * (2.2 + streak));
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Render ----------
  function render() {
    buttons = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07021a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sh = save.shake ? shake : 0;
    const sx = sh ? rand(-sh, sh) : 0, sy = sh ? rand(-sh, sh) : 0;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (offX + sx * scale), dpr * (offY + sy * scale));
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();

    drawBG();

    if (state === 'play' || state === 'over') drawWorld();

    if (state === 'play') drawHUD();
    else if (state === 'menu') drawMenu();
    else if (state === 'over') drawOver();
    else if (state === 'ships') drawShips();
    else if (state === 'awards') drawAwards();

    if (hints.length && state === 'play' && !paused) drawHint(hints[0]);
    if (toasts.length) drawToast(toasts[0]);
    if (paused && state === 'play') drawPause();

    ctx.restore();
  }

  function drawWorld() {
    for (const o of orbs) drawSprite(SPR.orb, o.x, o.y, 0, 1 + Math.sin(menuT * 6 + o.ph) * 0.12);
    for (const p of powers) drawSprite(SPR[p.type], p.x, p.y, Math.sin(p.rot) * 0.4);

    for (const h of hazards) {
      if (h.kind === 'block') {
        ctx.fillStyle = 'rgba(255,45,111,0.13)';
        ctx.fillRect(h.x - 5, h.y - 5, h.w + 10, h.h + 10);
        ctx.fillStyle = 'rgba(255,45,111,0.32)';
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeStyle = '#ff2d6f'; ctx.lineWidth = 3;
        ctx.strokeRect(h.x + 1.5, h.y + 1.5, h.w - 3, h.h - 3);
      } else {
        drawSprite(SPR.saw, h.x, h.y, h.rot, h.r / 26);
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (state === 'play') {
      drawShip(player.x, player.y, clamp(player.vx / 1600, -0.4, 0.4), save.skin);
      if (player.shield) {
        ctx.strokeStyle = 'rgba(79,252,255,' + (0.6 + Math.sin(menuT * 8) * 0.3) + ')';
        ctx.lineWidth = 3; glow('#4ffcff', 16);
        ctx.beginPath(); ctx.arc(player.x, player.y, 28, 0, Math.PI * 2); ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    for (const t of texts) {
      ctx.globalAlpha = Math.min(1, t.life * 2);
      txt(t.s, t.x, t.y, 20, t.c, 10);
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    txt(String(Math.floor(score)), VW / 2, 52, 46, '#ffffff', 16);
    txt('BEST ' + save.best, VW / 2, 90, 15, 'rgba(255,255,255,0.65)', 0);

    // pause button (touch-friendly, 48x48)
    buttons.push({ x: 8, y: 8, w: 56, h: 56, action: () => setPaused(true) });
    rrect(14, 14, 44, 44, 10);
    ctx.fillStyle = 'rgba(10,2,30,0.6)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(28, 25, 5, 22); ctx.fillRect(39, 25, 5, 22);

    if (combo >= 2) {
      txt('COMBO ' + combo, VW - 20, 40, 18, '#3cf2ff', 8, 'right');
      txt('x' + mult(), VW - 20, 68, 26, '#ffe94d', 12, 'right');
    }
    let y = 86;
    const bar = (label, t, max, c) => {
      txt(label, 16, y, 14, c, 0, 'left');
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(16, y + 11, 90, 5);
      ctx.fillStyle = c; ctx.fillRect(16, y + 11, 90 * clamp(t / max, 0, 1), 5);
      y += 32;
    };
    if (slowT > 0) bar('SLOW-MO', slowT, 4, '#b77bff');
    if (magnetT > 0) bar('MAGNET', magnetT, 6, '#ffe94d');
    if (player.shield) txt('SHIELD ON', 16, y, 14, '#4ffcff', 0, 'left');
  }

  function drawHint(h) {
    const a = Math.min(1, h.life * 2, (2.8 - h.life) * 4);
    ctx.globalAlpha = a;
    const y = VH * 0.42;
    rrect(VW / 2 - 200, y - 30, 400, 60, 30);
    ctx.fillStyle = 'rgba(10,2,30,0.75)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    txt(h.s, VW / 2, y + 1, 20, '#ffffff', 0);
    if (h.key === 'steer') {
      const o = Math.sin(menuT * 6) * 14;
      txt('◀', VW / 2 - 120 - o, player.y, 36, '#ffffff', 12);
      txt('▶', VW / 2 + 120 + o, player.y, 36, '#ffffff', 12);
    }
    ctx.globalAlpha = 1;
  }

  function drawToast(t) {
    const a = Math.min(1, t.life * 3, (2.6 - t.life) * 5);
    const y = state === 'play' ? 132 : 40;
    ctx.globalAlpha = a;
    rrect(VW / 2 - 170, y - 24, 340, 48, 24);
    ctx.fillStyle = 'rgba(40,30,0,0.88)'; ctx.fill();
    ctx.strokeStyle = '#ffe94d'; ctx.lineWidth = 2; ctx.stroke();
    txt('★ ' + t.s, VW / 2, y + 1, 18, '#ffe94d', 0);
    ctx.globalAlpha = 1;
  }

  function drawPause() {
    ctx.fillStyle = 'rgba(5,0,20,0.78)'; ctx.fillRect(0, 0, VW, VH);
    txt('PAUSED', VW / 2, VH * 0.3, 54, '#ff3df2', 24);
    const bx = VW / 2 - 120, by = VH * 0.42;
    button(bx, by, 240, 56, 'RESUME', '#3cf2ff', () => setPaused(false), 22);
    button(bx, by + 72, 240, 56, 'SOUND: ' + (save.sound ? 'ON' : 'OFF'), '#ffffff', toggleSound);
    button(bx, by + 144, 240, 56, 'SCREEN SHAKE: ' + (save.shake ? 'ON' : 'OFF'), '#ffffff', () => { save.shake = !save.shake; persist(); });
    button(bx, by + 216, 240, 56, 'QUIT TO MENU', '#ff2d6f', () => { setPaused(false); state = 'menu'; });
  }

  function drawMenu() {
    const cy = VH * 0.2;
    txt('NEON', VW / 2, cy - 40, 74, '#ff3df2', 30);
    txt('DRIFT', VW / 2, cy + 34, 74, '#3cf2ff', 30);
    txt('Dodge. Collect. Survive.', VW / 2, cy + 92, 20, 'rgba(255,255,255,0.85)', 0);

    // level card
    const lv = levelOf(save.xp), cur = save.xp - xpFor(lv), need = xpFor(lv + 1) - xpFor(lv);
    const ly = cy + 140;
    txt('LEVEL ' + lv, VW / 2 - 130, ly, 18, '#ffe94d', 0, 'left');
    txt(cur + ' / ' + need + ' XP', VW / 2 + 130, ly, 14, 'rgba(255,255,255,0.7)', 0, 'right');
    rrect(VW / 2 - 130, ly + 14, 260, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
    if (cur > 0) { rrect(VW / 2 - 130, ly + 14, Math.max(10, 260 * cur / need), 10, 5); ctx.fillStyle = '#ffe94d'; ctx.fill(); }

    if (save.daily) {
      const pulse = 0.75 + Math.sin(menuT * 3) * 0.25;
      ctx.globalAlpha = pulse;
      txt('DAY ' + save.streak + ' BONUS: next run starts with', VW / 2, ly + 52, 15, '#ffe94d', 0);
      txt('a SHIELD and earns 2x XP!', VW / 2, ly + 72, 15, '#ffe94d', 0);
      ctx.globalAlpha = 1;
    } else if (save.streak > 1) {
      txt(save.streak + '-day streak! Come back tomorrow for a bonus', VW / 2, ly + 60, 14, 'rgba(255,233,77,0.75)', 0);
    }

    // quick how-to-play tips, shown when the screen is tall enough to fit them
    const tipsTop = ly + (save.daily ? 100 : 80), tipsBottom = VH - (save.best > 0 ? 305 : 268);
    if (tipsBottom - tipsTop >= 100) {
      const tips = [
        [coarsePointer ? 'Drag to steer your ship' : 'Steer with ← → or the mouse', '#ffffff'],
        ['Grab blue orbs in a row for combos', '#3cf2ff'],
        ['Skim past blocks for CLOSE! bonus', '#ffe94d'],
        ['Power-ups: S shield · T slow · M magnet', '#b77bff'],
      ];
      const ty = tipsTop + (tipsBottom - tipsTop - 78) / 2;
      tips.forEach((t, i) => txt(t[0], VW / 2, ty + i * 26, 16, t[1], 0));
    }

    if (save.best > 0) txt('BEST ' + save.best, VW / 2, VH - 285, 20, '#ffffff', 0);

    if (ready) {
      ctx.globalAlpha = 0.55 + Math.sin(menuT * 4) * 0.45;
      txt('TAP TO PLAY', VW / 2, VH - 240, 36, '#ffffff', 18);
      ctx.globalAlpha = 1;
    } else txt('LOADING...', VW / 2, VH - 240, 28, 'rgba(255,255,255,0.7)', 0);

    button(VW / 2 - 160, VH - 185, 150, 52, 'SHIPS', '#3cf2ff', () => { state = 'ships'; tone(600, 0.06, 'sine', 0.05); });
    button(VW / 2 + 10, VH - 185, 150, 52, 'AWARDS ' + save.ach.length + '/' + ACH.length, '#ffe94d', () => { state = 'awards'; tone(600, 0.06, 'sine', 0.05); }, 16);
    button(VW - 132, 14, 118, 40, save.sound ? 'SOUND ON' : 'SOUND OFF', 'rgba(255,255,255,0.8)', toggleSound, 14);

    drawShip(VW / 2 + Math.sin(menuT * 1.5) * 60, VH - 75 + Math.sin(menuT * 3) * 6, Math.cos(menuT * 1.5) * 0.3, save.skin);
  }

  function drawOver() {
    ctx.fillStyle = 'rgba(5,0,20,' + Math.min(0.75, overT * 1.5) + ')';
    ctx.fillRect(0, 0, VW, VH);
    const cy = VH * 0.3;
    txt('CRASHED', VW / 2, cy - 70, 58, '#ff2d6f', 28);
    txt(String(finalScore), VW / 2, cy + 8, 68, '#ffffff', 20);
    txt('BEST ' + save.best, VW / 2, cy + 64, 22, '#ffe94d', 0);
    if (newBest) {
      const s = 1 + Math.sin(overT * 6) * 0.06;
      ctx.save(); ctx.translate(VW / 2, cy + 104); ctx.scale(s, s);
      txt('NEW BEST!', 0, 0, 30, '#3cf2ff', 20);
      ctx.restore();
    }
    txt('+' + lastGain + ' XP' + (runDouble ? '  (2x daily bonus)' : ''), VW / 2, cy + 144, 18, 'rgba(255,255,255,0.85)', 0);
    if (levelUp) txt('LEVEL UP!  You are now level ' + levelUp, VW / 2, cy + 176, 18, '#ffe94d', 10);
    if (newSkin) txt('New ship unlocked: ' + newSkin.name + '!', VW / 2, cy + 204, 17, '#3cf2ff', 0);
    if (!levelUp) {
      const lv = levelOf(save.xp);
      txt((xpFor(lv + 1) - save.xp) + ' XP to level ' + (lv + 1), VW / 2, cy + 176, 15, 'rgba(255,255,255,0.6)', 0);
    }
    if (overT > 0.7) {
      ctx.globalAlpha = 0.55 + Math.sin(menuT * 4) * 0.45;
      txt('TAP TO RETRY', VW / 2, VH - 205, 32, '#ffffff', 16);
      ctx.globalAlpha = 1;
      button(VW / 2 - 80, VH - 150, 160, 52, 'MENU', 'rgba(255,255,255,0.8)', () => { state = 'menu'; });
    }
  }

  function drawShips() {
    txt('SHIPS', VW / 2, 56, 40, '#3cf2ff', 20);
    txt('Level up to unlock new ships', VW / 2, 92, 15, 'rgba(255,255,255,0.7)', 0);
    const lv = levelOf(save.xp);
    SKINS.forEach((s, i) => {
      const x = 40 + (i % 2) * 210, y = 112 + Math.floor(i / 2) * 144, w = 190, h = 130;
      const open = lv >= s.lv, sel = save.skin === i;
      buttons.push({ x, y, w, h, action: () => {
        if (open) { save.skin = i; persist(); tone(700, 0.1, 'sine', 0.06); }
        else tone(150, 0.12, 'square', 0.04);
      } });
      rrect(x, y, w, h, 14);
      ctx.fillStyle = sel ? 'rgba(60,242,255,0.12)' : 'rgba(10,2,30,0.8)'; ctx.fill();
      ctx.strokeStyle = sel ? '#3cf2ff' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = sel ? 3 : 1.5; ctx.stroke();
      ctx.globalAlpha = open ? 1 : 0.3;
      drawShip(x + w / 2, y + 48, 0, i);
      ctx.globalAlpha = 1;
      txt(s.name, x + w / 2, y + 90, 18, open ? '#ffffff' : 'rgba(255,255,255,0.5)', 0);
      txt(sel ? 'SELECTED' : open ? 'TAP TO USE' : 'LEVEL ' + s.lv, x + w / 2, y + 113, 14,
        sel ? '#3cf2ff' : open ? 'rgba(255,255,255,0.7)' : '#ffe94d', 0);
    });
    button(VW / 2 - 90, VH - 72, 180, 50, 'BACK', '#ffffff', () => { state = 'menu'; });
  }

  function drawAwards() {
    txt('AWARDS', VW / 2, 50, 38, '#ffe94d', 20);
    txt(save.ach.length + ' / ' + ACH.length + ' unlocked', VW / 2, 84, 15, 'rgba(255,255,255,0.7)', 0);
    ACH.forEach((a, i) => {
      const y = 102 + i * 38, got = save.ach.includes(a[0]);
      txt(got ? '★' : '☆', 40, y + 17, 22, got ? '#ffe94d' : 'rgba(255,255,255,0.3)', 0);
      txt(a[1], 64, y + 9, 16, got ? '#ffffff' : 'rgba(255,255,255,0.5)', 0, 'left');
      txt(a[2], 64, y + 27, 14, got ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.4)', 0, 'left');
    });
    button(VW / 2 - 90, VH - 72, 180, 50, 'BACK', '#ffffff', () => { state = 'menu'; });
  }

  // ---------- Audio (synthesized, no asset files) ----------
  let actx = null, ytAudio = true;
  const soundOn = () => save.sound && ytAudio;
  function ensureAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (actx && actx.state === 'suspended' && !paused && soundOn()) actx.resume().catch(() => {});
  }
  function syncAudio() {
    if (!actx) return;
    if (soundOn() && !paused) actx.resume().catch(() => {});
    else actx.suspend().catch(() => {});
  }
  function toggleSound() {
    save.sound = !save.sound;
    persist();
    ensureAudio();
    syncAudio();
    tone(660, 0.08, 'sine', 0.06);
  }
  function tone(freq, dur, type, vol, slide) {
    if (!soundOn() || !actx || paused) return;
    try {
      const t = actx.currentTime;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
      g.gain.setValueAtTime(vol || 0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  }
  let noiseBuf = null;
  function boom() {
    if (!soundOn() || !actx) return;
    try {
      if (!noiseBuf) {
        const len = Math.floor(actx.sampleRate * 0.6);
        noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
      }
      const s = actx.createBufferSource(), g = actx.createGain();
      s.buffer = noiseBuf; g.gain.value = 0.3;
      s.connect(g).connect(actx.destination); s.start();
      tone(160, 0.5, 'sawtooth', 0.08, -110);
    } catch (e) {}
  }

  // ---------- Pause ----------
  function setPaused(p) {
    paused = p;
    if (p) ptr = null;
    syncAudio();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') setPaused(true); });
  window.addEventListener('blur', () => { if (state === 'play') setPaused(true); });

  // ---------- Input ----------
  const keys = { left: false, right: false };
  let ptr = null;

  function toGame(e) { return { x: (e.clientX - offX) / scale, y: (e.clientY - offY) / scale }; }

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    ensureAudio();
    const g = toGame(e);
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (g.x >= b.x && g.x <= b.x + b.w && g.y >= b.y && g.y <= b.y + b.h) { b.action(); return; }
    }
    if (paused) return;
    if (state === 'menu') start();
    else if (state === 'over') { if (overT > 0.7) start(); else return; }
    if (state !== 'play') return;
    ptr = { id: e.pointerId, sx: g.x, px: player.tx };
    if (e.pointerType === 'mouse') player.tx = g.x;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('pointermove', e => {
    if (state !== 'play' || paused) return;
    const g = toGame(e);
    if (e.pointerType === 'mouse') { player.tx = g.x; return; }
    if (ptr && ptr.id === e.pointerId) player.tx = ptr.px + (g.x - ptr.sx) * 1.3; // relative drag: thumb never covers the ship
  });
  const endPtr = e => { if (ptr && ptr.id === e.pointerId) ptr = null; };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  window.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = true;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = true;
    else if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      ensureAudio();
      if (paused) setPaused(false);
      else if (state === 'menu') start();
      else if (state === 'over' && overT > 0.7) start();
    } else if (k === 'p' || k === 'P' || k === 'Escape') {
      if (state === 'play') setPaused(!paused);
      else if (state === 'ships' || state === 'awards') state = 'menu';
    } else if (k === 'm' || k === 'M') {
      toggleSound();
    }
    if (k.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  });

  // ---------- Playables system hooks ----------
  if (YT) {
    try {
      ytAudio = YT.system.isAudioEnabled();
      YT.system.onAudioEnabledChange(on => { ytAudio = on; syncAudio(); });
      YT.system.onPause(() => setPaused(true));
      // On resume, menus continue; a run in progress waits on the pause screen so the player isn't hit instantly.
      YT.system.onResume(() => { if (state !== 'play') setPaused(false); });
    } catch (e) {}
  }

  // ---------- Main loop ----------
  buildSprites();
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now(), firstFrame = false, fAcc = 0, fN = 0, errLogged = false;
  function frame(now) {
    const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
    last = now;
    try {
      if (!paused) update(dt);
      render();
      // adaptive quality: if the device averages under ~40 fps, drop glow effects and resolution
      if (state === 'play' && !paused && !lowFx) {
        fAcc += dt; fN++;
        if (fN >= 90) {
          if (fAcc / fN > 0.025) { lowFx = true; resize(); }
          fAcc = 0; fN = 0;
        }
      }
      if (!firstFrame) {
        firstFrame = true;
        if (YT) { try { YT.game.firstFrameReady(); } catch (e) {} }
        loadSave()
          .then(() => checkDaily())
          .finally(() => {
            ready = true;
            if (YT) { try { YT.game.gameReady(); } catch (e) {} }
          });
      }
    } catch (err) {
      if (!errLogged) { errLogged = true; console.error(err); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // read-only hook used by the automated test suite (tests/sim.test.mjs); inactive in normal play
  if (window.__ND_TEST__) {
    window.__nd = {
      get state() { return state; }, get paused() { return paused; }, get score() { return score; },
      get time() { return time; }, get VH() { return VH; }, get shield() { return player.shield; },
      get hints() { return hints; }, get ready() { return ready; }, get lowFx() { return lowFx; }, save,
    };
  }
})();
