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

  const player = { x: VW / 2, tx: VW / 2, y: 690, r: 15, vx: 0, shield: 0 };
  let stars = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    VH = Math.max(640, Math.min(1040, VW * h / w));
    scale = Math.min(w / VW, h / VH);
    offX = (w - VW * scale) / 2;
    offY = (h - VH * scale) / 2;
    player.y = VH - 110;
    stars = [];
    for (let i = 0; i < 90; i++) stars.push({ x: rand(0, VW), y: rand(0, VH), z: rand(0.2, 1) });
  }

  // ---------- Helpers ----------
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- Game state ----------
  let state = 'menu';            // 'menu' | 'play' | 'over'
  let paused = false;
  let best = 0, finalScore = 0, newBest = false;
  let hazards = [], orbs = [], powers = [], parts = [], texts = [];
  let score = 0, time = 0, spawnT = 0, orbT = 0, powT = 0;
  let combo = 0, comboT = 0, slowT = 0, magnetT = 0;
  let shake = 0, overT = 0, gridOff = 0, menuT = 0;

  const curSpeed = () => Math.min(640, 260 + time * 7);
  const mult = () => Math.min(5, 1 + Math.floor(combo / 5));

  function reset() {
    hazards = []; orbs = []; powers = []; parts = []; texts = [];
    player.x = player.tx = VW / 2; player.vx = 0; player.shield = 0;
    score = 0; time = 0; spawnT = 0.8; orbT = 0.5; powT = rand(8, 12);
    combo = 0; comboT = 0; slowT = 0; magnetT = 0; shake = 0; newBest = false;
  }

  function start() {
    ensureAudio();
    reset();
    state = 'play';
    paused = false;
    tone(330, 0.15, 'square', 0.05, 500);
  }

  function die() {
    burst(player.x, player.y, '#ff3df2', 50, 420);
    burst(player.x, player.y, '#ffffff', 20, 260);
    shake = 18;
    boom();
    state = 'over';
    overT = 0;
    finalScore = Math.floor(score);
    if (finalScore > best) { best = finalScore; newBest = true; saveBest(); }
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
      spawnT += 0.35; // give the player room after a gate
    } else if (time > 15 && r < 0.42) {
      const R = rand(18, 26), amp = rand(40, 120);
      const cx = rand(R + amp, VW - R - amp);
      hazards.push({ kind: 'saw', r: R, cx, x: cx, y: -R, amp, f: rand(1.5, 3), ph: rand(0, 6.28), rot: 0, sm: 0.85 });
    } else {
      const w = rand(60, Math.min(200, 110 + time * 2));
      hazards.push(block(rand(0, VW - w), w, rand(0.9, 1.15)));
    }
  }

  function spawnOrb() { orbs.push({ x: rand(25, VW - 25), y: -12, r: 9, sm: 0.8, ph: rand(0, 6.28) }); }

  function spawnPower() {
    const types = ['shield', 'slow', 'magnet'];
    powers.push({ x: rand(40, VW - 40), y: -20, type: types[Math.floor(Math.random() * 3)], sm: 0.7, rot: 0 });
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
  function burst(x, y, c, n, sp) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = rand(sp * 0.2, sp);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.4, 0.9), max: 0.9, c, s: rand(2, 5) });
    }
  }
  function popText(s, x, y, c) { texts.push({ s, x, y, c, life: 0.9 }); }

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
    for (const t of texts) { t.y -= 50 * dt; t.life -= dt; }
    texts = texts.filter(t => t.life > 0);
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
    if (Math.random() < 0.7) {
      parts.push({ x: player.x + rand(-4, 4), y: player.y + 14, vx: rand(-20, 20), vy: rand(100, 180),
        life: 0.35, max: 0.35, c: player.shield ? '#4ffcff' : '#ff3df2', s: rand(2, 4) });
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
        } else { die(); return; }
      }
      if (!h.passed && !h.dead && hzTop(h) > player.y + player.r) {
        h.passed = true;
        if (edgeDist(h) < 22) {
          const b = 25 * mult();
          score += b;
          popText('CLOSE! +' + b, player.x, player.y - 45, '#ffe94d');
          tone(900, 0.08, 'triangle', 0.05, 400);
        }
      }
    }
    hazards = hazards.filter(h => !h.dead && hzTop(h) < VH + 40);

    // orbs
    for (const o of orbs) {
      o.y += sp * o.sm * dt;
      const d = Math.hypot(player.x - o.x, player.y - o.y);
      if (magnetT > 0 && d < 240) {
        o.x += (player.x - o.x) / d * 650 * dt;
        o.y += (player.y - o.y) / d * 650 * dt;
      }
      if (d < o.r + player.r + 4) {
        o.got = true;
        combo++; comboT = 2.5;
        const v = 10 * mult();
        score += v;
        burst(o.x, o.y, '#3cf2ff', 10, 160);
        popText('+' + v, o.x, o.y - 10, '#3cf2ff');
        tone(520 + Math.min(combo, 25) * 35, 0.09, 'sine', 0.08);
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
  }

  // ---------- Rendering ----------
  const POWER_COL = { shield: '#4ffcff', slow: '#b77bff', magnet: '#ffe94d' };
  const POWER_LET = { shield: 'S', slow: 'T', magnet: 'M' };

  function txt(s, x, y, size, color, glow, align) {
    ctx.font = '800 ' + size + 'px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    if (glow) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.shadowBlur = 0;
  }

  function drawBG() {
    const g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, '#0b0326');
    g.addColorStop(1, slowT > 0 ? '#2a0b55' : '#24063d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VW, VH);

    ctx.strokeStyle = 'rgba(255,61,242,0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = gridOff - 80; y < VH; y += 80) { ctx.moveTo(0, y); ctx.lineTo(VW, y); }
    for (let x = 0; x <= VW; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, VH); }
    ctx.stroke();

    for (const s of stars) {
      ctx.fillStyle = 'rgba(255,255,255,' + (s.z * 0.8) + ')';
      ctx.fillRect(s.x, s.y, s.z * 2.2, s.z * 2.2 + (state === 'play' ? s.z * 6 : 0));
    }
  }

  function drawShip(x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.shadowColor = '#ff3df2'; ctx.shadowBlur = 20;
    ctx.fillStyle = '#ffd6fb';
    ctx.strokeStyle = '#ff3df2'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(15, 15); ctx.lineTo(0, 8); ctx.lineTo(-15, 15);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07021a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sx = shake ? rand(-shake, shake) : 0, sy = shake ? rand(-shake, shake) : 0;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (offX + sx * scale), dpr * (offY + sy * scale));
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();

    drawBG();

    // orbs
    for (const o of orbs) {
      const pr = o.r + Math.sin(menuT * 6 + o.ph) * 1.5;
      ctx.shadowColor = '#3cf2ff'; ctx.shadowBlur = 14;
      ctx.fillStyle = '#3cf2ff';
      ctx.beginPath(); ctx.arc(o.x, o.y, pr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8feff';
      ctx.beginPath(); ctx.arc(o.x - 2, o.y - 2, pr * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.shadowBlur = 0;

    // power-ups
    for (const p of powers) {
      const c = POWER_COL[p.type];
      ctx.save(); ctx.translate(p.x, p.y);
      ctx.shadowColor = c; ctx.shadowBlur = 18;
      ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.rotate(p.rot);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      txt(POWER_LET[p.type], p.x, p.y + 1, 18, c, 0);
    }

    // hazards
    for (const h of hazards) {
      if (h.kind === 'block') {
        ctx.shadowColor = '#ff2d6f'; ctx.shadowBlur = 14;
        ctx.fillStyle = 'rgba(255,45,111,0.28)';
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeStyle = '#ff2d6f'; ctx.lineWidth = 3;
        ctx.strokeRect(h.x + 1.5, h.y + 1.5, h.w - 3, h.h - 3);
      } else {
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.rot);
        ctx.shadowColor = '#ff8a00'; ctx.shadowBlur = 16;
        ctx.fillStyle = 'rgba(255,138,0,0.25)'; ctx.strokeStyle = '#ff8a00'; ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8, rr = i % 2 ? h.r * 0.6 : h.r;
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.shadowBlur = 0;

    // particles
    ctx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // player
    if (state === 'play') {
      drawShip(player.x, player.y, clamp(player.vx / 1600, -0.4, 0.4));
      if (player.shield) {
        ctx.strokeStyle = 'rgba(79,252,255,' + (0.6 + Math.sin(menuT * 8) * 0.3) + ')';
        ctx.lineWidth = 3; ctx.shadowColor = '#4ffcff'; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.arc(player.x, player.y, 28, 0, Math.PI * 2); ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    // floating texts
    for (const t of texts) {
      ctx.globalAlpha = Math.min(1, t.life * 2);
      txt(t.s, t.x, t.y, 20, t.c, 10);
    }
    ctx.globalAlpha = 1;

    if (state === 'play') drawHUD();
    if (state === 'menu') drawMenu();
    if (state === 'over') drawOver();
    if (paused && state === 'play') {
      ctx.fillStyle = 'rgba(5,0,20,0.7)'; ctx.fillRect(0, 0, VW, VH);
      txt('PAUSED', VW / 2, VH / 2 - 20, 54, '#ff3df2', 24);
      txt('Tap to resume', VW / 2, VH / 2 + 40, 22, '#ffffff', 0);
    }

    ctx.restore();
  }

  function drawHUD() {
    txt(String(Math.floor(score)), VW / 2, 52, 46, '#ffffff', 16);
    txt('BEST ' + best, VW / 2, 90, 15, 'rgba(255,255,255,0.6)', 0);
    if (combo >= 2) {
      txt('COMBO ' + combo, VW - 20, 40, 18, '#3cf2ff', 8, 'right');
      txt('x' + mult(), VW - 20, 68, 26, '#ffe94d', 12, 'right');
    }
    let y = 34;
    const bar = (label, t, max, c) => {
      txt(label, 20, y, 13, c, 0, 'left');
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(20, y + 11, 90, 5);
      ctx.fillStyle = c; ctx.fillRect(20, y + 11, 90 * clamp(t / max, 0, 1), 5);
      y += 32;
    };
    if (slowT > 0) bar('SLOW-MO', slowT, 4, '#b77bff');
    if (magnetT > 0) bar('MAGNET', magnetT, 6, '#ffe94d');
    if (player.shield) txt('SHIELD ON', 20, y, 13, '#4ffcff', 0, 'left');
  }

  function drawMenu() {
    const cy = VH * 0.32;
    txt('NEON', VW / 2, cy - 40, 76, '#ff3df2', 30);
    txt('DRIFT', VW / 2, cy + 36, 76, '#3cf2ff', 30);
    txt('Dodge. Collect. Survive.', VW / 2, cy + 100, 20, 'rgba(255,255,255,0.85)', 0);

    const lines = [
      ['Drag (or ← →) to steer', '#ffffff'],
      ['Grab orbs to build combos', '#3cf2ff'],
      ['Skim past blocks for CLOSE! bonus', '#ffe94d'],
      ['S shield  ·  T slow-mo  ·  M magnet', '#b77bff'],
    ];
    lines.forEach((l, i) => txt(l[0], VW / 2, cy + 160 + i * 30, 17, l[1], 0));

    const a = 0.55 + Math.sin(menuT * 4) * 0.45;
    ctx.globalAlpha = a;
    txt('TAP TO PLAY', VW / 2, VH - 210, 34, '#ffffff', 18);
    ctx.globalAlpha = 1;
    if (best > 0) txt('BEST ' + best, VW / 2, VH - 160, 20, '#ffe94d', 0);
    drawShip(VW / 2 + Math.sin(menuT * 1.5) * 60, VH - 90 + Math.sin(menuT * 3) * 6, Math.cos(menuT * 1.5) * 0.3);
  }

  function drawOver() {
    ctx.fillStyle = 'rgba(5,0,20,' + Math.min(0.7, overT * 1.5) + ')';
    ctx.fillRect(0, 0, VW, VH);
    const cy = VH * 0.36;
    txt('CRASHED', VW / 2, cy - 60, 60, '#ff2d6f', 28);
    txt(String(finalScore), VW / 2, cy + 30, 72, '#ffffff', 20);
    txt('BEST ' + best, VW / 2, cy + 90, 22, '#ffe94d', 0);
    if (newBest) {
      const s = 1 + Math.sin(overT * 6) * 0.06;
      ctx.save(); ctx.translate(VW / 2, cy + 140); ctx.scale(s, s);
      txt('NEW BEST!', 0, 0, 30, '#3cf2ff', 20);
      ctx.restore();
    }
    if (overT > 0.7) {
      ctx.globalAlpha = 0.55 + Math.sin(menuT * 4) * 0.45;
      txt('TAP TO RETRY', VW / 2, VH - 200, 32, '#ffffff', 16);
      ctx.globalAlpha = 1;
    }
  }

  // ---------- Audio (synthesized, no asset files) ----------
  let actx = null, audioOn = true;
  function ensureAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (actx && actx.state === 'suspended' && !paused) actx.resume().catch(() => {});
  }
  function tone(freq, dur, type, vol, slide) {
    if (!audioOn || !actx || paused) return;
    const t = actx.currentTime;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol || 0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function boom() {
    if (!audioOn || !actx) return;
    const len = Math.floor(actx.sampleRate * 0.6);
    const buf = actx.createBuffer(1, len, actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
    const s = actx.createBufferSource(), g = actx.createGain();
    s.buffer = buf; g.gain.value = 0.3;
    s.connect(g).connect(actx.destination); s.start();
    tone(160, 0.5, 'sawtooth', 0.08, -110);
  }

  // ---------- Pause ----------
  function setPaused(p) {
    paused = p;
    if (actx) {
      if (p) actx.suspend().catch(() => {});
      else if (audioOn) actx.resume().catch(() => {});
    }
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
    if (paused) { setPaused(false); return; }
    if (state === 'menu') start();
    else if (state === 'over') { if (overT > 0.7) start(); else return; }
    const g = toGame(e);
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
    } else if ((k === 'm' || k === 'M') && !YT) {
      audioOn = !audioOn;
    }
    if (k.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  });

  // ---------- Save data ----------
  async function loadBest() {
    try {
      if (YT) {
        const s = await YT.game.loadData();
        if (s) best = JSON.parse(s).best || 0;
      } else {
        best = parseInt(localStorage.getItem('neondrift_best'), 10) || 0;
      }
    } catch (e) {}
  }
  function saveBest() {
    try {
      if (YT) YT.game.saveData(JSON.stringify({ best })).catch(() => {});
      else localStorage.setItem('neondrift_best', String(best));
    } catch (e) {}
  }

  // ---------- Playables system hooks ----------
  if (YT) {
    try {
      audioOn = YT.system.isAudioEnabled();
      YT.system.onAudioEnabledChange(on => {
        audioOn = on;
        if (actx) { if (on && !paused) actx.resume().catch(() => {}); else actx.suspend().catch(() => {}); }
      });
      YT.system.onPause(() => setPaused(true));
      // On resume, menus continue; a run in progress waits for a tap so the player isn't hit instantly.
      YT.system.onResume(() => { if (state !== 'play') setPaused(false); });
    } catch (e) {}
  }

  // ---------- Main loop ----------
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now(), firstFrame = false;
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (!paused) update(dt);
    render();
    if (!firstFrame) {
      firstFrame = true;
      if (YT) { try { YT.game.firstFrameReady(); } catch (e) {} }
      loadBest().finally(() => { if (YT) { try { YT.game.gameReady(); } catch (e) {} } });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
