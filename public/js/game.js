(() => {
  'use strict';
  const C = window.CONFIG, SDK = window.GameSDK;
  const TAU = Math.PI * 2;
  const cv = document.getElementById('game');
  let g = cv.getContext('2d', { alpha: false });
  const $ = (id) => document.getElementById(id);
  const rnd = Math.random;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

  const NAMES = ['Viper Vic', 'Slinky', 'Cobra Kai', 'Noodle', 'Mamba', 'Zigzag', 'Pythonista', 'Wiggles', 'Sir Hiss', 'Anaconda',
    'Coily', 'Sneko', 'Ouroboros', 'Rattler', 'Danger Noodle', 'Slither Sam', 'Fang', 'Hissteria', 'Taipan', 'Basil'];
  const TOTAL = C.BOTS + 1;
  const THEMES = [
    { f0: '#1b2860', f1: '#121d47', f2: '#0b1233', tint: '150,180,255', hue: 215, blobs: ['90,60,220', '30,170,170', '220,60,150', '60,110,240'] },
    { f0: '#12452f', f1: '#0c2e26', f2: '#071a18', tint: '120,255,190', hue: 150, blobs: ['40,200,120', '120,220,60', '30,150,170', '60,200,200'] },
    { f0: '#4a2030', f1: '#2f1426', f2: '#1a0b17', tint: '255,170,150', hue: 15, blobs: ['240,90,60', '220,60,120', '250,160,60', '160,60,200'] },
    { f0: '#35215f', f1: '#241649', f2: '#140c2e', tint: '200,160,255', hue: 275, blobs: ['160,80,255', '255,90,200', '90,120,255', '60,200,230'] }
  ];

  // ---------- skins ----------
  // k = look, h = hue; u = how it unlocks (g games, w wins, b best length, k eliminations)
  const SKINS = [
    { n: 'Emerald', k: 'stripe', h: 145 },
    { n: 'Amber', k: 'spark', h: 28 },
    { n: 'Bubblegum', k: 'candy', h: 335, u: { g: 3 }, t: 'Play 3 games' },
    { n: 'Rainbow', k: 'rainbow', h: 300, u: { g: 6 }, t: 'Play 6 games' },
    { n: 'Dragon', k: 'scales', h: 150, u: { w: 1 }, t: 'Win 1 game' },
    { n: 'Frost', k: 'ice', h: 195, u: { b: 60 }, t: 'Reach length 60' },
    { n: 'Lava', k: 'lava', h: 14, u: { k: 15 }, t: 'Get 15 eliminations' },
    { n: 'Galaxy', k: 'galaxy', h: 262, u: { b: 120 }, t: 'Reach length 120' },
    { n: 'Neon', k: 'neon', h: 165, u: { k: 40 }, t: 'Get 40 eliminations' },
    { n: 'Golden', k: 'gold', h: 46, u: { w: 5 }, t: 'Win 5 games' }
  ];
  const BOT_SKINS = [0, 1, 2, 3, 4];   // looks that follow a snake's own hue
  const skinKind = (s) => (SKINS[s.skin] ? SKINS[s.skin].k : 'stripe');

  // ---------- state ----------
  let W = 0, H = 0, dpr = 1, dprCap = 1.5, emaDt = 0.0167, lastAdapt = 0;
  let snakes = [], foods = [], parts = [], msgs = [], humans = [], respawnQ = [];
  let mode = 1, arena = 'zone', demo = false, theme = 0;
  let time = 0, phase = 'play', zone = null, lastZoneKey = '', lead = null, lastCull = 0;
  let shake = 0, uid = 0, sinceEat = 0, overTimer = 0;
  let paused = false, adPaused = false, menuOpen = false, touchMode = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches), hintUntil = 8;
  let coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const profile = { best: 0, wins: 0, games: 0, kills: 0, skin: 0, muted: false, name: '' };
  let kflash = 0;
  const skinOpen = (i) => { const u = SKINS[i] && SKINS[i].u; return !!SKINS[i] && (!u || (u.g && profile.games >= u.g) || (u.w && profile.wins >= u.w) || (u.b && profile.best >= u.b) || (u.k && profile.kills >= u.k)); };
  const mySkin = () => (skinOpen(profile.skin) ? profile.skin : 0);
  const dbg = { auto: false };
  const endless = () => arena === 'endless';
  // online state: online = null | 'host' | 'client'
  let online = null, netH = null, conns = [], cliSnakes = new Map(), cliInfo = Object.create(null), cliBoard = { top: [], rk: 0, alive: 0, n: 1 }, myId = 0, cconn = null;
  let shownN = 0, roomCode = '', snapT = 0, snapN = 0, roundT = 0, deadSince = 0, sendIn = 0, joinState = null;
  const me = () => humans[0] || null;
  const totalPh = C.PHASES.reduce((a, p) => a + p.hold + p.shrink, 0);
  const qEv = (c, ev) => { if (c && c.q) { c.q.push(ev); if (c.q.length > 60) c.q.shift(); } };
  const bcEv = (ev) => { for (const c of conns) qEv(c, ev); };

  // Pause freezes this screen. Only a host with friends in the room keeps going, because the match runs on their device.
  let redraw = false;
  const frozen = () => menuOpen && !demo && (!online || online === 'client' || (online === 'host' && !conns.some((c) => c.open && c.snake)));

  // ---------- sound ----------
  const Snd = {
    ctx: null, master: null, sfx: null, mus: null, nbuf: null, mt: 0, stp: 0, timer: 0, combo: 0, lastEat: 0,
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
        this.master = c.createGain(); this.master.gain.value = 1;
        this.sfx = c.createGain(); this.sfx.gain.value = 2.6;
        this.mus = c.createGain(); this.mus.gain.value = 0;
        this.sfx.connect(this.master); this.mus.connect(this.master); this.master.connect(comp); comp.connect(c.destination);
        const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), d = nb.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.nbuf = nb; this.mt = c.currentTime + 0.1;
        this.timer = setInterval(() => this.sched(), 120);
      } catch (e) { this.ctx = null; }
    },
    muted() { return profile.muted || SDK.sdkMute || adPaused || frozen(); },
    off() { return this.muted() || demo; },
    voice(t, f, d, type, v, att, bus, slide) {
      const c = this.ctx, o = c.createOscillator(), a = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + d);
      a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(v, t + (att || 0.005)); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(a); a.connect(bus); o.start(t); o.stop(t + d + 0.05);
    },
    noise(t, d, v, fc, type, bus) {
      const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), a = c.createGain();
      src.buffer = this.nbuf; f.type = type || 'highpass'; f.frequency.value = fc;
      a.gain.setValueAtTime(v, t); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
      src.connect(f); f.connect(a); a.connect(bus || this.sfx); src.start(t, Math.random() * 0.5); src.stop(t + d + 0.02);
    },
    // ---- background music: a calm four-chord loop (pad, bass, soft arpeggio, light drums) ----
    sched() {
      const c = this.ctx; if (!c) return;
      const mute = this.muted();
      this.mus.gain.setTargetAtTime(mute ? 0 : (menuOpen || phase === 'over' ? 0.45 : 0.28), c.currentTime, 0.4);
      if (mute || c.state !== 'running') { this.mt = Math.max(this.mt, c.currentTime + 0.05); return; }
      const spb = 60 / 92 / 2;
      while (this.mt < c.currentTime + 0.35) { this.beat(this.mt, this.stp); this.mt += spb; this.stp++; }
    },
    beat(t, n) {
      const CH = [{ r: 110, n: [220, 261.63, 329.63] }, { r: 87.31, n: [174.61, 220, 261.63, 349.23] }, { r: 130.81, n: [196, 261.63, 329.63] }, { r: 98, n: [196, 246.94, 293.66] }];
      const ch = CH[((n / 8) | 0) % 4], pos = n % 8, spb = 60 / 92 / 2, bus = this.mus;
      if (pos === 0) { for (const f of ch.n) { this.voice(t, f, spb * 8.4, 'sine', 0.035, 0.5, bus); this.voice(t, f * 1.004, spb * 8.4, 'triangle', 0.012, 0.6, bus); } }
      if (pos === 0 || pos === 4 || pos === 6) this.voice(t, ch.r, spb * (pos === 4 ? 1.6 : 2.2), 'sine', pos === 0 ? 0.16 : 0.1, 0.01, bus);
      const arp = ch.n[[0, 1, 2, 1, 2, 1, 2, 1][pos] % ch.n.length] * 2;
      this.voice(t, arp, 0.3, 'triangle', n % 16 < 8 ? 0.05 : 0.065, 0.004, bus);
      if (pos === 0 || pos === 4) this.voice(t, 120, 0.16, 'sine', 0.2, 0.002, bus, 0.35);
      if (pos % 2 === 1) this.noise(t, 0.035, 0.05, 7000, 'highpass', bus);
      if (pos === 2 || pos === 6) this.noise(t, 0.09, 0.05, 2500, 'bandpass', bus);
    },
    // ---- sound effects ----
    tone(f, d, type, v, slide, delay) {
      if (!this.ctx || this.off()) return;
      try { this.voice(this.ctx.currentTime + (delay || 0), f, d, type || 'sine', v || 0.1, 0.004, this.sfx, slide); } catch (e) { /* ignore */ }
    },
    ui(f) { if (!this.ctx || this.muted()) return; this.tone(f || 620, 0.07, 'triangle', 0.06, 1.25); },
    eat() {
      const nw = performance.now(); this.combo = nw - this.lastEat < 450 ? Math.min(this.combo + 1, 7) : 0; this.lastEat = nw;
      const f = 523.25 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][this.combo] / 12);
      this.tone(f, 0.1, 'sine', 0.07, 1.01); this.tone(f * 2, 0.06, 'triangle', 0.02, 1, 0.01);
    },
    level() { [659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.08, 1, i * 0.08)); },
    power() { this.tone(523, 0.12, 'triangle', 0.1); this.tone(784, 0.2, 'triangle', 0.1, 1, 0.09); this.tone(1047, 0.25, 'sine', 0.05, 1, 0.18); },
    kill() {
      [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.16, 'square', 0.05, 1, i * 0.06));
      if (this.ctx && !this.off()) this.noise(this.ctx.currentTime, 0.18, 0.12, 1800, 'highpass');
    },
    die() {
      this.tone(330, 0.7, 'sawtooth', 0.1, 0.2);
      if (this.ctx && !this.off()) this.noise(this.ctx.currentTime, 0.5, 0.16, 900, 'lowpass');
    },
    boom() {
      if (!this.ctx || this.off()) return;
      this.noise(this.ctx.currentTime, 0.28, 0.2, 500, 'lowpass'); this.tone(110, 0.25, 'sine', 0.14, 0.35);
    },
    alarm() { this.tone(330, 0.12, 'square', 0.04, 0.8); this.tone(330, 0.12, 'square', 0.04, 0.8, 0.16); },
    zone() { this.tone(220, 0.35, 'square', 0.05, 0.7); this.tone(220, 0.35, 'square', 0.05, 0.7, 0.5); this.tone(220, 0.35, 'square', 0.05, 0.7, 1.0); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.32, 'triangle', 0.09, 1, i * 0.12)); }
  };

  // ---------- helpers ----------
  const rad = (s) => Math.min(20, 9 + Math.sqrt(s.len) * 0.42);
  const turnRate = (s) => 4.8 - Math.min(1.5, s.len / 260);
  const spacing = (s) => Math.max(6, rad(s) * 0.8);
  const aliveCount = () => snakes.reduce((n, s) => n + (s.alive ? 1 : 0), 0);
  const anyHumanAlive = () => humans.some((h) => h.alive);

  // The danger zone is different every round: random centre, random sizes and random timings.
  // Every circle sits inside the one before it, so the safe area only ever gets smaller.
  let zonePlan = null, zonePlanId = 0;
  function makePlan() {
    const R0 = C.ARENA_R, base = C.PHASES, n = 5 + (rnd() < 0.5 ? 1 : 0), ph = [];
    const r1 = 1450 + rnd() * 450, last = 55 + rnd() * 45, ratio = Math.pow(last / r1, 1 / (n - 1));
    let cx = 0, cy = 0, r = R0;
    for (let i = 0; i < n; i++) {
      const rn = i === 0 ? r1 : i === n - 1 ? last : r * ratio * (0.9 + rnd() * 0.2);
      const room = Math.max(0, r - rn) * 0.92, d = Math.pow(rnd(), 0.55) * room, a = rnd() * TAU;
      cx += Math.cos(a) * d; cy += Math.sin(a) * d; r = rn;
      const bp = base[Math.min(base.length - 1, i + (n < base.length ? 1 : 0))];
      ph.push({ cx: Math.round(cx), cy: Math.round(cy), r: Math.round(rn), hold: Math.round((bp.hold * (0.7 + rnd() * 0.6) + (i === 0 ? rnd() * 5 : 0)) * 10) / 10, shrink: Math.round(bp.shrink * (0.75 + rnd() * 0.5) * 10) / 10 });
    }
    zonePlanId++;
    return { id: zonePlanId, ph };
  }
  function zoneAt(t) {
    if (endless()) return { r: Infinity, next: Infinity, mode: 'endless', rem: 0, n: 0, cx: 0, cy: 0 };
    if (!zonePlan) zonePlan = makePlan();
    let r = C.ARENA_R, cx = 0, cy = 0;
    const P = zonePlan.ph;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (t < p.hold) return { r, cx, cy, next: p.r, mode: 'hold', rem: p.hold - t, n: i + 1 };
      t -= p.hold;
      if (t < p.shrink) { const k = t / p.shrink; return { r: lerp(r, p.r, k), cx: lerp(cx, p.cx, k), cy: lerp(cy, p.cy, k), next: p.r, mode: 'shrink', rem: p.shrink - t, n: i + 1 }; }
      t -= p.shrink;
      r = p.r; cx = p.cx; cy = p.cy;
    }
    return { r, cx, cy, next: r, mode: 'final', rem: 0, n: P.length };
  }
  const zoneDist = (o) => Math.hypot(o.x - zone.cx, o.y - zone.cy);

  function say(text, color, life, only) {
    if (only && only.remote) { qEv(only.remote, ['m', text, color || '#fff', life || 4]); return; }
    if (!only && online === 'host') bcEv(['m', text, color || '#fff', life || 4]);
    msgs.push({ text, color: color || '#fff', t: time, life: life || 4 }); if (msgs.length > 4) msgs.shift();
  }

  // ---------- creating things ----------
  function makeSnake(name, hue, human, x, y, angle) {
    const s = { id: ++uid, name, hue, human, isPlayer: human >= 0, x, y, angle, tgt: angle, len: 12, segs: [], alive: true, boost: false, kills: 0,
      shield: 0, magnet: 0, protect: human >= 0 ? 3.5 : 2.5, trail: 0, think: rnd() * 0.1, aggr: rnd(), wander: rnd() * 6, rank: 0, diedAt: 0,
      skin: human === 0 ? 0 : human === 1 ? 1 : BOT_SKINS[Math.floor(rnd() * BOT_SKINS.length)], pulse: 0, lvl: 0, dist: 0, maxLen: 12, cam: { x, y, z: 1 } };
    for (let i = 0; i < 12; i++) s.segs.push({ x: x - Math.cos(angle) * i * 7, y: y - Math.sin(angle) * i * 7 });
    return s;
  }

  function addFood(x, y, special) {
    const f = { x, y, v: 1, h: Math.floor(rnd() * 360), t: 0, ph: rnd() * 6 };
    if (special && rnd() < 0.012) { f.t = rnd() < 0.5 ? 1 : 2; f.v = 0; }
    foods.push(f);
  }
  function spawnFood(inZone) {
    const R = inZone ? Math.max(40, zone.r - 40) : C.ARENA_R * 0.98, ox = inZone ? zone.cx : 0, oy = inZone ? zone.cy : 0;
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * R;
    addFood(ox + Math.cos(a) * d, oy + Math.sin(a) * d, inZone);
  }
  function spawnFoodNear() {
    const alive = snakes.filter((s) => s.alive);
    if (!alive.length) return;
    const s = alive[(rnd() * alive.length) | 0], a = rnd() * TAU, d = 120 + Math.sqrt(rnd()) * 1000;
    addFood(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, true);
  }
  const foodTarget = () => clamp(Math.floor(Math.PI * zone.r * zone.r / 12000), 60, 1300);

  function resetBody(s, x, y, angle, len) {
    s.x = x; s.y = y; s.angle = angle; s.tgt = angle; s.len = len; s.segs = [];
    for (let i = 0; i < 12; i++) s.segs.push({ x: x - Math.cos(angle) * i * 7, y: y - Math.sin(angle) * i * 7 });
    s.cam.x = x; s.cam.y = y;
  }

  /** Endless mode: a fallen or far-away snake comes back near the action. */
  function revive(s, keepLen) {
    const refs = snakes.filter((q) => q.alive && q !== s && q.isPlayer);
    const pool = refs.length ? refs : snakes.filter((q) => q.alive && q !== s);
    const ref = pool.length ? pool[(rnd() * pool.length) | 0] : { x: 0, y: 0 };
    const a = rnd() * TAU, d = 850 + rnd() * 500;
    resetBody(s, ref.x + Math.cos(a) * d, ref.y + Math.sin(a) * d, a + Math.PI + (rnd() - 0.5), keepLen ? s.len : (s.hunter ? 30 + rnd() * 40 : 12 + rnd() * 30));
    s.alive = true; s.boost = false; s.shield = 0; s.magnet = 0; s.protect = 2.5; s.maxLen = Math.max(s.maxLen, s.len);
  }

  function newGame(m, a, isDemo) {
    if (m) mode = m;
    if (a) arena = a;
    demo = !!isDemo;
    if (demo) { mode = 1; arena = 'endless'; }
    theme = Math.floor(rnd() * THEMES.length);
    clearTimeout(overTimer);
    $('over').hidden = true; $('again').textContent = 'Play again'; roundT = 0; deadSince = 0; tpClear();
    snakes = []; foods = []; parts = []; msgs = []; humans = []; respawnQ = []; time = 0; shake = 0; phase = 'play'; hintUntil = 9; lastZoneKey = ''; lastCull = 0;
    zonePlan = makePlan(); zone = zoneAt(0);
    const off = rnd() * TAU, names = NAMES.slice().sort(() => rnd() - 0.5);
    const slots = []; for (let i = 0; i < TOTAL; i++) slots.push(i);
    slots.sort(() => rnd() - 0.5);
    const nh = mode === 2 ? 2 : 1;
    for (let i = 0; i < TOTAL; i++) {
      const ang = off + slots[i] * TAU / TOTAL, r = endless() ? 450 + rnd() * 900 : 1300 + rnd() * 700;
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r, head = ang + Math.PI + (rnd() - 0.5) * 0.8;
      let s;
      if (i < nh) {
        s = makeSnake(mode === 2 ? `P${i + 1}` : playerName(), i === 0 ? 145 : 28, i, x, y, head);
        if (mode === 1) { s.skin = mySkin(); s.hue = SKINS[s.skin].h; }
        humans.push(s);
      } else s = makeSnake(names[i - nh], Math.floor((i * 360 / TOTAL + 70) % 360), -1, x, y, head);
      snakes.push(s);
    }
    if (endless() && !demo) snakes.filter((q) => !q.isPlayer).sort(() => rnd() - 0.5).slice(0, C.HUNTERS || 0).forEach((q) => { q.hunter = true; });
    if (endless()) { for (let i = 0; i < 70 * TOTAL; i++) spawnFoodNear(); }
    else { const target = foodTarget(); while (foods.length < target) spawnFood(false); }
    if (!demo) SDK.gameplayStart();
  }

  // ---------- AI ----------
  function hit(s, x, y, margin) {
    for (let k = 0; k < snakes.length; k++) {
      const o = snakes[k];
      if (!o.alive) continue;
      const r = rad(o) + margin, r2 = r * r, segs = o.segs;
      for (let i = o === s ? 12 : 0; i < segs.length; i += 2) {
        const dx = segs[i].x - x, dy = segs[i].y - y;
        if (dx * dx + dy * dy < r2) return true;
      }
    }
    return false;
  }

  function think(s) {
    const R = zone.r, dist = zoneDist(s);
    let want = null, chase = false;
    if (dist > R - 110) want = Math.atan2(zone.cy - s.y, zone.cx - s.x);
    if (want === null && s.hunter && time > 12) {
      let tg = null, bd = 1700 * 1700;
      for (const o of snakes) {
        if (!o.alive || !o.isPlayer || o.protect > 0) continue;
        const dx = o.x - s.x, dy = o.y - s.y, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; tg = o; }
      }
      if (tg) {
        const d = Math.sqrt(bd), lead = Math.min(d * 0.6, 300 + tg.len * 0.5);
        want = Math.atan2(tg.y + Math.sin(tg.angle) * lead - s.y, tg.x + Math.cos(tg.angle) * lead - s.x);
        chase = d < 950;
      }
    }
    if (want === null && s.aggr > 0.35) {
      let best = null, bd = 380 * 380;
      for (const o of snakes) {
        if (o === s || !o.alive) continue;
        const dx = o.x - s.x, dy = o.y - s.y, d2 = dx * dx + dy * dy;
        if (d2 < bd && o.len * 1.1 < s.len) { bd = d2; best = o; }
      }
      if (best) {
        want = Math.atan2(best.y + Math.sin(best.angle) * 120 - s.y, best.x + Math.cos(best.angle) * 120 - s.x);
        chase = true;
      }
    }
    if (want === null) {
      let best = null, bd = 700 * 700;
      const lim = (R - 70) * (R - 70);
      for (let i = 0; i < foods.length; i++) {
        const f = foods[i];
        if (f.x * f.x + f.y * f.y > lim) continue;
        const dx = f.x - s.x, dy = f.y - s.y;
        let d2 = dx * dx + dy * dy;
        if (f.t) d2 *= 0.3; else if (f.v > 1.5) d2 *= 0.6;
        if (d2 < bd) { bd = d2; best = f; }
      }
      if (best) want = Math.atan2(best.y - s.y, best.x - s.x);
    }
    if (want === null) { s.wander += (rnd() - 0.5) * 0.8; want = s.angle + Math.sin(s.wander) * 0.9; }
    const margin = rad(s) * 0.7 + 4, cands = [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6];
    let pick = s.angle, bestScore = 1e9;
    for (let k = 0; k < cands.length; k++) {
      const a = s.angle + cands[k];
      const blocked = hit(s, s.x + Math.cos(a) * 45, s.y + Math.sin(a) * 45, margin) || hit(s, s.x + Math.cos(a) * 100, s.y + Math.sin(a) * 100, margin);
      const score = Math.abs(angDiff(want, a)) + (blocked ? 100 : 0);
      if (score < bestScore) { bestScore = score; pick = a; }
    }
    s.tgt = pick;
    s.boost = chase && s.len > 18 && rnd() < 0.7 && bestScore < 100;
  }

  // ---------- human input ----------
  const keys = {};
  const ptr = { x: 0, y: 0, active: false, down: false, steerId: null, boostId: null };
  // touch controls for "2 players, one screen": each half has turn-left, turn-right and boost buttons
  const tp = [{ L: 0, R: 0, B: 0 }, { L: 0, R: 0, B: 0 }], tpIds = new Map();
  function tpButtons(v) {
    const bs = clamp(Math.min(v.w, v.h) * 0.16, 46, 70), y = v.y + v.h - bs * 0.95, c = bs * 0.5 + 12;
    return [{ k: 'L', x: v.x + c + bs * 0.1, y, r: bs * 0.5 }, { k: 'R', x: v.x + c + bs * 1.3, y, r: bs * 0.5 }, { k: 'B', x: v.x + v.w - c - bs * 0.1, y, r: bs * 0.56 }];
  }
  function tpHit(e) {
    for (const v of layoutViews()) {
      if (e.clientX < v.x || e.clientX > v.x + v.w || e.clientY < v.y || e.clientY > v.y + v.h) continue;
      for (const b of tpButtons(v)) if (Math.hypot(e.clientX - b.x, e.clientY - b.y) < b.r * 1.35) return { i: v.i, k: b.k };
    }
    return null;
  }
  function tpClear() { tpIds.clear(); for (const t of tp) { t.L = 0; t.R = 0; t.B = 0; } }

  function controlHuman(s) {
    let L, R, B;
    if (mode === 2) {
      const t = tp[s.human] || tp[0];
      if (s.human === 0) { L = keys.KeyA || t.L; R = keys.KeyD || t.R; B = keys.KeyW || keys.ShiftLeft || t.B; }
      else { L = keys.ArrowLeft || t.L; R = keys.ArrowRight || t.R; B = keys.ArrowUp || keys.ShiftRight || t.B; }
    } else {
      L = keys.KeyA || keys.ArrowLeft; R = keys.KeyD || keys.ArrowRight;
      B = keys.Space || keys.ShiftLeft || keys.ShiftRight || keys.KeyW || keys.ArrowUp || ptr.down || ptr.boostId !== null;
    }
    if (L || R) s.tgt = s.angle + ((R ? 1 : 0) - (L ? 1 : 0)) * 1.3;
    else if (mode === 1 && ptr.active) {
      const c = s.cam, sc = clamp(Math.min(W, H) / 700, 0.55, 1.25) * c.z;
      s.tgt = Math.atan2(ptr.y - (H / 2 + (s.y - c.y) * sc), ptr.x - (W / 2 + (s.x - c.x) * sc));
    }
    s.boost = !!B && s.len > 10;
  }

  // ---------- gameplay ----------
  function dropFood(x, y, v, hue) {
    if (foods.length < 2600) foods.push({ x, y, v, h: hue, t: 0, ph: rnd() * 6 });
  }

  function spark(x, y, hue, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, v = (0.3 + rnd()) * speed;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.35 + rnd() * 0.3, m: 0.6, c: `hsl(${hue},95%,70%)`, r: 1.5 + rnd() * 2 });
    }
  }

  function die(s, killer, cause) {
    if (!s.alive) return;
    s.alive = false; s.diedAt = time;
    s.rank = endless() ? snakes.filter((q) => q.alive && q.len > s.len).length + 1 : aliveCount() + 1;
    if (online === 'host') bcEv(['d', Math.round(s.x), Math.round(s.y), s.hue]);
    for (let i = 0; i < s.segs.length; i += 2) {
      const q = s.segs[i];
      dropFood(q.x + (rnd() - 0.5) * 12, q.y + (rnd() - 0.5) * 12, 2.2, s.hue);
    }
    for (let i = 0; i < 30; i++) {
      const a = rnd() * TAU, v = 60 + rnd() * 260;
      parts.push({ x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.7 + rnd() * 0.5, m: 1.2, c: `hsl(${s.hue},90%,62%)`, r: 3 + rnd() * 4 });
    }
    parts.push({ ring: true, x: s.x, y: s.y, vx: 0, vy: 0, l: 0.6, m: 0.6, c: `hsl(${s.hue},95%,70%)`, r: 10 });
    if (humans.some((h) => Math.hypot(s.x - h.x, s.y - h.y) < 900) || s === me()) {   // the body pops piece by piece, from head to tail
      const sg = s.segs;
      for (let i = 0; i < sg.length; i += 3) {
        const q = sg[i], dl = i * 0.006;
        for (let j = 0; j < 3; j++) { const a = rnd() * TAU, v = 40 + rnd() * 170; parts.push({ x: q.x, y: q.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.5 + rnd() * 0.4, m: 0.8, c: `hsl(${(s.hue + rnd() * 40) % 360},95%,${60 + rnd() * 20}%)`, r: 2 + rnd() * 3.5, d: dl }); }
        if (i % 9 === 0) parts.push({ ring: true, x: q.x, y: q.y, vx: 0, vy: 0, l: 0.45, m: 0.45, c: `hsl(${s.hue},95%,72%)`, r: 6, g: 55, d: dl });
      }
    }
    if (killer && killer !== s) {
      killer.kills++;
      killer.pulse = 1;
      if (killer.isPlayer && !demo && !killer.remote) { kflash = 1; shake = Math.max(shake, 8); parts.push({ txt: '+1 ELIMINATION', x: s.x, y: s.y - 34, vx: 0, vy: -55, l: 1.4, m: 1.4, c: '#ffe066' }); }
      if (killer.isPlayer) { say(`${killer.name} eliminated ${s.name}!`, '#ffe066'); if (!killer.remote) Snd.kill(); }
      else say(`${killer.name} eliminated ${s.name}`, '#cfd8ff', 3);
    } else if (!s.isPlayer) {
      say(`${s.name} ${cause === 'zone' ? 'was caught by the danger' : 'crashed'}`, '#9aa7d8', 3);
    }
    const near = humans.some((h) => h.alive && Math.hypot(s.x - h.x, s.y - h.y) < 700) || s === me();
    if (near && !demo) { shake = Math.max(shake, s === me() ? 18 : 7); Snd.boom(); }
    if (endless() && (!s.isPlayer || demo)) respawnQ.push({ s, t: time + 2.5 });
    if (s.remote) say('You are out!', '#ff8a9b', 3, s);
    else if (s.isPlayer && !demo) {
      Snd.die();
      say(mode === 2 ? `${s.name} is out!` : 'You are out!', '#ff8a9b', 3);
      if (!online && !anyHumanAlive()) endGame(false);
    }
    if (!online && !endless() && phase === 'play' && aliveCount() === 1 && anyHumanAlive()) endGame(true);
  }

  function endGame(won) {
    if (demo || phase !== 'play') return;
    phase = 'over';
    SDK.gameplayStop();
    const secs = Math.floor(time), clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const rk = (h) => (h.alive ? 1 : h.rank);
    $('o-unlock').hidden = true;
    $('over').classList.toggle('win', !!won);
    if (mode === 1) {
      const p = humans[0];
      const open0 = SKINS.map((_, i) => skinOpen(i));
      profile.games++;
      profile.best = Math.max(profile.best, Math.floor(p.maxLen));
      profile.kills += p.kills;
      if (won) profile.wins++;
      const fresh = SKINS.filter((_, i) => !open0[i] && skinOpen(i));
      $('o-unlock').hidden = !fresh.length;
      if (fresh.length) { $('o-unlock-t').textContent = `New skin unlocked: ${fresh.map((k) => k.n).join(', ')}`; drawSkinPreview($('o-unlock-cv'), SKINS.indexOf(fresh[0])); Snd.level(); }
      SDK.save(C.SAVE_KEY, profile);
      $('o-title').textContent = won ? 'VICTORY!' : (endless() ? 'Game over' : 'Eliminated');
      $('o-sub').textContent = won ? 'Last snake standing!' : (endless() ? `You were #${p.rank} by length` : `You placed #${p.rank} of ${TOTAL}`);
      $('o-l1').textContent = 'Length'; $('o-l2').textContent = 'Eliminations'; $('o-l3').textContent = 'Survived';
      $('o-len').textContent = Math.floor(p.maxLen); $('o-kills').textContent = p.kills;
      const ps = Math.floor(p.alive ? time : p.diedAt);
      $('o-time').textContent = ps < 60 ? `${ps}s` : `${Math.floor(ps / 60)}:${String(ps % 60).padStart(2, '0')}`;
      $('best').textContent = `Best length ${profile.best}  |  Wins ${profile.wins}  |  Games ${profile.games}`;
    } else {
      const [a, b] = humans;
      let win;
      if (endless()) win = a.maxLen >= b.maxLen ? a : b;
      else { win = rk(a) < rk(b) ? a : rk(b) < rk(a) ? b : (a.len >= b.len ? a : b); if (won && !(a.alive && b.alive)) win = a.alive ? a : b; }
      $('o-title').textContent = `${win.name} wins!`;
      $('o-sub').textContent = endless() ? 'The longest snake wins' : `P1 placed #${rk(a)}, P2 placed #${rk(b)} of ${TOTAL}`;
      $('o-l1').textContent = 'P1 length'; $('o-l2').textContent = 'P2 length'; $('o-l3').textContent = 'Match time';
      $('o-len').textContent = Math.floor(a.maxLen); $('o-kills').textContent = Math.floor(b.maxLen); $('o-time').textContent = clock;
      $('best').textContent = `Eliminations: P1 ${a.kills}  |  P2 ${b.kills}`;
    }
    if (won) { Snd.win(); SDK.happytime(); }
    clearTimeout(overTimer);
    overTimer = setTimeout(() => { if (phase === 'over' && !menuOpen) { $('over').hidden = false; $('again').focus(); } }, won ? 1200 : 1000);
  }

  function restart() {
    if (online) {
      const p = me();
      if (p && !p.alive) { if (online === 'host') respawnSnake(p); else if (cconn) cconn.send({ t: 'respawn' }); }
      return;
    }
    if (phase !== 'over' || $('over').hidden) return;
    const go = () => newGame();
    if (C.ADS_ENABLED && SDK.available()) {
      $('over').hidden = true;
      SDK.midgame(go, { start() { adPaused = true; }, end() { adPaused = false; } });
    } else go();
  }

  function moveBody(s) {
    const segs = s.segs, sp = spacing(s), n = Math.max(5, Math.floor(s.len));
    while (segs.length < n) { const t = segs[segs.length - 1]; segs.push({ x: t.x, y: t.y }); }
    while (segs.length > n) segs.pop();
    segs[0].x = s.x; segs[0].y = s.y;
    let px = s.x, py = s.y;
    for (let i = 1; i < segs.length; i++) {
      const q = segs[i], dx = px - q.x, dy = py - q.y, d = Math.hypot(dx, dy);
      if (d > sp) { const k = (d - sp) / d; q.x += dx * k; q.y += dy * k; }
      px = q.x; py = q.y;
    }
  }

  function stepSnake(s, dt) {
    if (s.remote) { const i = s.remote.inp; s.tgt = i.a; s.boost = !!i.b && s.len > 10; }
    else if (s.isPlayer && !dbg.auto && !demo) controlHuman(s);
    else { s.think -= dt; if (s.think <= 0) { s.think = 0.09 + rnd() * 0.04; think(s); } }
    if (s.pulse > 0) s.pulse = Math.max(0, s.pulse - dt * 5);
    s.protect = Math.max(0, s.protect - dt); s.shield = Math.max(0, s.shield - dt); s.magnet = Math.max(0, s.magnet - dt);
    if (s.len <= 10) s.boost = false;
    const turn = turnRate(s) * dt;
    s.angle += clamp(angDiff(s.tgt, s.angle), -turn, turn);
    const speed = s.boost ? 310 : 170;
    if (s.boost) {
      s.len -= 4 * dt;
      s.trail += dt;
      const t = s.segs[s.segs.length - 1];
      if (rnd() < 30 * dt) spark(t.x, t.y, s.hue, 1, 70);
      if (rnd() < 45 * dt) { const q = s.segs[Math.min(s.segs.length - 1, 1 + ((rnd() * 8) | 0))], rr0 = rad(s); parts.push({ x: q.x + (rnd() - 0.5) * rr0, y: q.y + (rnd() - 0.5) * rr0, vx: -Math.cos(s.angle) * 60 + (rnd() - 0.5) * 60, vy: -Math.sin(s.angle) * 60 + (rnd() - 0.5) * 60, l: 0.35, m: 0.35, c: `hsl(${s.hue},100%,76%)`, r: 2 + rnd() * 2.5 }); }
      if (s.trail > 0.25) { s.trail = 0; dropFood(t.x, t.y, 1.2, s.hue); }
    }
    s.x += Math.cos(s.angle) * speed * dt; s.y += Math.sin(s.angle) * speed * dt; s.dist += speed * dt;
    moveBody(s);
    if (s.len > s.maxLen) s.maxLen = s.len;
  }

  function step(dt) {
    time += dt;
    zone = zoneAt(time);
    const key = zone.mode + zone.n;
    if (key !== lastZoneKey) {
      lastZoneKey = key;
      if (zone.mode === 'shrink') { say('The danger is closing in! Watch your step.', '#ff8a9b', 4); Snd.zone(); }
    }
    for (const s of snakes) if (s.alive) stepSnake(s, dt);

    // eating (orbs are pulled into the mouth), power-ups
    for (const s of snakes) {
      if (!s.alive) continue;
      const er = rad(s) + 9, pr = s.magnet > 0 ? 200 : er * 2.6, ps = s.magnet > 0 ? 460 : 380;
      for (let i = foods.length - 1; i >= 0; i--) {
        const f = foods[i];
        let dx = f.x - s.x, dy = f.y - s.y, d2 = dx * dx + dy * dy;
        if (d2 < pr * pr && d2 > 1) {
          const d = Math.sqrt(d2);
          f.x -= dx / d * ps * dt; f.y -= dy / d * ps * dt;
          dx = f.x - s.x; dy = f.y - s.y; d2 = dx * dx + dy * dy;
        }
        if (d2 < er * er) {
          if (f.t === 0) {
            s.len += f.v * 0.6; s.pulse = Math.min(1, s.pulse + 0.5);
            if (s.isPlayer && !demo) {
              const lv = Math.floor(s.len / 50);
              if (lv > s.lvl) { s.lvl = lv; if (!s.remote) Snd.level(); say(`${s.name}: Length ${lv * 50}!`, '#9dffd2', 2.5, s); parts.push({ ring: true, x: s.x, y: s.y, vx: 0, vy: 0, l: 0.7, m: 0.7, c: `hsl(${s.hue},95%,72%)`, r: 14, g: 120 }); }
              parts.push({ ring: true, x: f.x, y: f.y, vx: 0, vy: 0, l: 0.28, m: 0.28, c: `hsl(${f.h},95%,75%)`, r: 4, g: 26 });
            }
            if (s.isPlayer && !demo) { spark(f.x, f.y, f.h, 3, 90); if (!s.remote && time - sinceEat > 0.04) { sinceEat = time; Snd.eat(); } }
          } else if (f.t === 1) { s.shield = 6; if (s.isPlayer && !demo) { say(`${s.name}: Shield! Safe from crashes for 6s`, '#7ee8ff', 3, s); if (!s.remote) Snd.power(); spark(s.x, s.y, 190, 14, 160); } }
          else { s.magnet = 8; if (s.isPlayer && !demo) { say(`${s.name}: Magnet! Orbs fly to you for 8s`, '#e0a6ff', 3, s); if (!s.remote) Snd.power(); spark(s.x, s.y, 285, 14, 160); } }
          foods[i] = foods[foods.length - 1]; foods.pop();
        }
      }
    }

    // crashes, zone, wall
    for (const s of snakes) {
      if (!s.alive) continue;
      if (!endless()) {
        const dist = Math.hypot(s.x, s.y);
        if (dist > C.ARENA_R + 30) { die(s, null, 'wall'); continue; }
        const zd = zoneDist(s);
        if (zd > zone.r) {
          s.len -= (3 + 0.04 * s.len) * dt * (1 + Math.min(2, (zd - zone.r) / 500));
          if (s.len < 6) { die(s, null, 'zone'); continue; }
          if (s.isPlayer && !s.remote && !demo && time - (s.warnT || 0) > 0.7) { s.warnT = time; Snd.alarm(); }
        }
      }
      if (s.protect > 0 || s.shield > 0) continue;
      const rh = rad(s) * 0.9;
      for (const o of snakes) {
        if (o === s || !o.alive) continue;
        const ro = rad(o) * 0.9, lim = rh + ro, reach = o.segs.length * spacing(o) + lim;
        const hx = o.x - s.x, hy = o.y - s.y;
        if (hx * hx + hy * hy > reach * reach) continue;
        const lim2 = lim * lim, segs = o.segs;
        let crashed = false;
        for (let i = 0; i < segs.length; i++) {
          const dx = segs[i].x - s.x, dy = segs[i].y - s.y;
          if (dx * dx + dy * dy < lim2) { crashed = true; break; }
        }
        if (crashed) { die(s, o, 'crash'); break; }
      }
    }

    // food supply
    if (endless()) {
      const want = 70 * Math.max(4, aliveCount());
      for (let k = 0; k < 6 && foods.length < want; k++) spawnFoodNear();
      for (let i = respawnQ.length - 1; i >= 0; i--) if (time >= respawnQ[i].t) { revive(respawnQ[i].s, false); respawnQ.splice(i, 1); }
      if (time - lastCull > 1) {
        lastCull = time;
        const al = snakes.filter((q) => q.alive);
        foods = foods.filter((f) => al.some((q) => { const dx = f.x - q.x, dy = f.y - q.y; return dx * dx + dy * dy < 2300 * 2300; }));
        const hs = snakes.filter((q) => q.alive && q.isPlayer);
        if (hs.length) for (const s of snakes) {
          if (!s.alive || s.isPlayer) continue;
          if (!hs.some((q) => { const dx = s.x - q.x, dy = s.y - q.y; return dx * dx + dy * dy < 2600 * 2600; })) revive(s, true);
        }
      }
    } else {
      let inside = 0;
      const zr2 = zone.r * zone.r;
      for (let i = 0; i < foods.length; i++) { const fx = foods[i].x - zone.cx, fy = foods[i].y - zone.cy; if (fx * fx + fy * fy < zr2) inside++; }
      const want = foodTarget();
      for (let k = 0; k < 2 && inside + k < want; k++) spawnFood(true);
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.d > 0) { p.d -= dt; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; { const dm = Math.pow(0.96, dt * 60); p.vx *= dm; p.vy *= dm; } p.l -= dt;
      if (p.l <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); }
    }
    if (parts.length > 1200) parts.splice(0, parts.length - 1200);
    shake = Math.max(0, shake - dt * 30); kflash = Math.max(0, kflash - dt * 2.2);
    if (msgs.length && time - msgs[0].t > msgs[0].life) msgs.shift();
    if (online === 'host') { hostRound(dt); snapT += dt; if (snapT >= 0.05) { snapT -= 0.05; snapN++; sendSnaps(); } }
  }

  // ---------- art ----------
  const glowSprites = {}, coreSprites = {};
  function orbSprite(h) {
    const key = Math.round(h / 15) % 24;
    if (glowSprites[key]) return glowSprites[key];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), hue = key * 15, gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, `hsla(${hue},100%,78%,1)`);
    gr.addColorStop(0.34, `hsla(${hue},100%,58%,.85)`); gr.addColorStop(0.62, `hsla(${hue},100%,50%,.22)`); gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (glowSprites[key] = c);
  }
  const gemSprites = {};
  function gemSprite(h, kind) {
    const q = Math.round(h / 15) % 24, key = q * 3 + kind;
    if (gemSprites[key]) return gemSprites[key];
    const hue = q * 15, c = document.createElement('canvas'); c.width = c.height = 96;
    const x = c.getContext('2d'), col = (l, sat, a) => `hsla(${hue},${sat === undefined ? 95 : sat}%,${l}%,${a === undefined ? 1 : a})`;
    x.translate(48, 48);
    const halo = x.createRadialGradient(0, 0, 8, 0, 0, 48); halo.addColorStop(0, `hsla(${hue},100%,62%,.55)`); halo.addColorStop(0.45, `hsla(${hue},100%,55%,.2)`); halo.addColorStop(1, `hsla(${hue},100%,50%,0)`);
    x.fillStyle = halo; x.fillRect(-48, -48, 96, 96); x.lineJoin = 'round';
    if (kind === 0) { // glossy pearl
      const gr = x.createRadialGradient(-8, -9, 2, 0, 0, 27); gr.addColorStop(0, '#fff'); gr.addColorStop(0.22, col(82)); gr.addColorStop(0.65, col(56)); gr.addColorStop(1, col(34));
      x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 24, 0, TAU); x.fill();
      x.strokeStyle = col(20, 80, 0.75); x.lineWidth = 2; x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.32)'; x.lineWidth = 2.6; x.beginPath(); x.arc(0, 0, 19, 0.2, 1.4); x.stroke();
      x.fillStyle = 'rgba(255,255,255,.92)'; x.beginPath(); x.ellipse(-8, -10, 7.5, 4.2, -0.7, 0, TAU); x.fill();
      x.fillStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.arc(9, 11, 2.3, 0, TAU); x.fill();
    } else if (kind === 1) { // cut gem
      const R = 25, P = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 - Math.PI / 2; P.push([R * Math.cos(a), R * Math.sin(a)]); }
      const L = [74, 52, 62, 40, 58, 46];
      for (let i = 0; i < 6; i++) { const A = P[i], B = P[(i + 1) % 6]; x.fillStyle = col(L[i]); x.beginPath(); x.moveTo(0, 0); x.lineTo(A[0], A[1]); x.lineTo(B[0], B[1]); x.closePath(); x.fill(); }
      x.strokeStyle = col(18, 85, 0.85); x.lineWidth = 2; x.beginPath(); P.forEach((q2, i) => x[i ? 'lineTo' : 'moveTo'](q2[0], q2[1])); x.closePath(); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 1.2; P.forEach((q2) => { x.beginPath(); x.moveTo(0, 0); x.lineTo(q2[0], q2[1]); x.stroke(); });
      x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.moveTo(-4, -20); x.lineTo(-13, -11); x.lineTo(-5, -8); x.closePath(); x.fill();
    } else { // sparkle star
      const gr = x.createRadialGradient(0, 0, 1, 0, 0, 27); gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, col(78)); gr.addColorStop(1, col(48));
      x.beginPath();
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 - Math.PI / 2, a2 = a + Math.PI / 4; x[i ? 'lineTo' : 'moveTo'](27 * Math.cos(a), 27 * Math.sin(a)); x.lineTo(9 * Math.cos(a2), 9 * Math.sin(a2)); }
      x.closePath(); x.fillStyle = gr; x.fill(); x.strokeStyle = col(22, 85, 0.85); x.lineWidth = 2; x.stroke();
      x.fillStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.arc(0, 0, 4.2, 0, TAU); x.fill();
    }
    return (gemSprites[key] = c);
  }
  const flare = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    for (const [w, h2] of [[64, 3], [3, 64]]) { const gr = x.createLinearGradient(w > h2 ? 0 : 32, w > h2 ? 32 : 0, w > h2 ? 64 : 32, w > h2 ? 32 : 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(w > h2 ? 0 : 30.5, w > h2 ? 30.5 : 0, w, h2); }
    const rg = x.createRadialGradient(32, 32, 0, 32, 32, 12); rg.addColorStop(0, 'rgba(255,255,255,.9)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.fillRect(0, 0, 64, 64);
    return c;
  })();
  const stars = [];
  { let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) { const a = r() * TAU, d = Math.sqrt(r()) * C.ARENA_R * 1.9; stars.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, s: 1 + r() * 2.4, p: r() * 6 }); } }
  const bokeh = [];
  { let sd = 99; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9; i++) bokeh.push({ x: r(), y: r(), s: 26 + r() * 60, h: (r() - 0.5) * 80, par: 0.25 + r() * 0.7 }); }

  const hexPats = [], hexOpaque = [];
  let hazPat = null;
  function buildPatterns() {
    try {
      const sz = 46, w = Math.round(3 * sz), h = Math.round(Math.sqrt(3) * sz), k = 2;
      THEMES.forEach((T, ti) => {
        const c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
        const x = c.getContext('2d'); x.scale(k, k);
        const hex = (cx, cy, tint) => {
          x.beginPath();
          for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; x[i ? 'lineTo' : 'moveTo'](cx + sz * 0.95 * Math.cos(a), cy + sz * 0.95 * Math.sin(a)); }
          x.closePath();
          if (tint) { x.fillStyle = tint; x.fill(); }
          x.strokeStyle = `rgba(${T.tint},.15)`; x.lineWidth = 1.8; x.stroke();
        };
        [[0, 0], [0, h], [w, 0], [w, h]].forEach(([a, b]) => hex(a, b, 'rgba(255,255,255,.02)'));
        [[1.5 * sz, h / 2], [1.5 * sz, -h / 2], [1.5 * sz, 1.5 * h], [-1.5 * sz, h / 2], [-1.5 * sz, 1.5 * h], [-1.5 * sz, -h / 2]].forEach(([a, b]) => hex(a, b, `rgba(${T.tint},.04)`));
        const p = g.createPattern(c, 'repeat');
        if (p && p.setTransform) p.setTransform(new DOMMatrix().scale(1 / k));
        hexPats[ti] = p;
        const c2 = document.createElement('canvas'); c2.width = c.width; c2.height = c.height; const x2 = c2.getContext('2d');
        x2.fillStyle = T.f1; x2.fillRect(0, 0, c2.width, c2.height); x2.drawImage(c, 0, 0);
        const p2 = g.createPattern(c2, 'repeat'); if (p2 && p2.setTransform) p2.setTransform(new DOMMatrix().scale(1 / k));
        hexOpaque[ti] = p2;
      });
      const z = document.createElement('canvas'); z.width = z.height = 64;
      const y = z.getContext('2d'); y.strokeStyle = 'rgba(255,70,100,.3)'; y.lineWidth = 14;
      for (let i = -1; i <= 2; i++) { y.beginPath(); y.moveTo(i * 32, 64); y.lineTo(i * 32 + 64, 0); y.stroke(); }
      hazPat = g.createPattern(z, 'repeat');
    } catch (e) { hazPat = null; }
  }
  buildPatterns();

  function circle(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  function rr(x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function panel(x, y, w, h, acc) {
    rr(x, y, w, h, 14);
    const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, 'rgba(26,38,88,.82)'); gr.addColorStop(1, 'rgba(9,13,34,.82)');
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(140,170,255,.3)'; g.lineWidth = 1.5; g.stroke();
    if (acc) { g.save(); rr(x, y, w, h, 14); g.clip(); g.fillStyle = acc; g.fillRect(x, y, 4, h); g.restore(); }
  }
  function pill(t, x, y, size, color) {
    g.font = `800 ${size}px system-ui, sans-serif`;
    const w = g.measureText(t).width + size * 1.8, h = size * 1.9;
    rr(x - w / 2, y - h / 2, w, h, h / 2); g.fillStyle = 'rgba(8,12,32,.62)'; g.fill(); g.strokeStyle = color; g.globalAlpha *= 0.55; g.lineWidth = 1.5; g.stroke(); g.globalAlpha /= 0.55;
    label(t, x, y, size, color, 'center', 800);
  }
  function fitLabel(t, x, y, size, color, align, weight, maxW) {   // like label, but shrinks the text to fit maxW
    g.font = `${weight || 700} ${size}px system-ui, sans-serif`;
    const w = g.measureText(t).width;
    label(t, x, y, w > maxW ? Math.max(9, size * maxW / w) : size, color, align, weight);
  }
  function label(t, x, y, size, color, align, weight) {
    g.font = `${weight || 700} ${size}px system-ui, sans-serif`;
    g.textAlign = align || 'left'; g.textBaseline = 'middle';
    g.lineWidth = Math.max(2, size / 5); g.lineJoin = 'round';
    g.strokeStyle = 'rgba(5,8,20,.85)'; g.strokeText(t, x, y);
    g.fillStyle = color || '#fff'; g.fillText(t, x, y);
  }
  function crown(x, y, s) {
    g.fillStyle = '#ffd34d'; g.strokeStyle = '#7a5300'; g.lineWidth = Math.max(1, s * 0.12);
    g.beginPath(); g.moveTo(x - s, y + s * 0.6); g.lineTo(x - s, y - s * 0.4); g.lineTo(x - s * 0.5, y + s * 0.1); g.lineTo(x, y - s * 0.7);
    g.lineTo(x + s * 0.5, y + s * 0.1); g.lineTo(x + s, y - s * 0.4); g.lineTo(x + s, y + s * 0.6); g.closePath(); g.fill(); g.stroke();
  }
  const hash = (a, b) => (((a * 73856093) ^ (b * 19349663)) >>> 0);

  function drawSnake(s, sc, view) {
    const r = rad(s), segs = s.segs, n = segs.length, pl = s.isPlayer;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n; i += 3) { const q = segs[i]; if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
    if (x1 < view.x0 - 80 || x0 > view.x1 + 80 || y1 < view.y0 - 80 || y0 > view.y1 + 80) return;
    const body = Math.max(3, n - 7), h = s.hue, hx = s.x, hy = s.y, tl = segs[n - 1];
    g.save();
    if (s.protect > 0 && !s.shield) g.globalAlpha = 0.5 + 0.4 * Math.sin(time * 22);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const P2 = new Path2D();
    P2.moveTo(segs[0].x, segs[0].y);
    for (let i = 1; i < body - 1; i++) { const a = segs[i], b = segs[i + 1]; P2.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2); }
    P2.lineTo(segs[body - 1].x, segs[body - 1].y);
    const kind = skinKind(s);
    const outline = kind === 'neon' ? `hsl(${h},100%,${pl ? 78 : 58}%)` : pl ? 'rgba(255,255,255,.92)' : `hsl(${h},60%,17%)`;
    g.save(); g.translate(4, 8);  g.lineWidth = r * 2; g.strokeStyle = 'rgba(0,0,0,.32)'; g.stroke(P2); g.restore();
    if (s.boost || pl) { g.lineWidth = r * 2 + (s.boost ? 30 : 16); g.strokeStyle = `hsla(${h},95%,60%,${s.boost ? 0.3 : 0.13})`; g.stroke(P2); }
    g.lineWidth = r * 2 + 5; g.strokeStyle = outline; g.stroke(P2);
    for (let i = body; i < n; i++) {
      const q = segs[i], t = 0.95 - 0.5 * (i - body) / Math.max(1, n - body);
      g.fillStyle = outline; circle(q.x, q.y, r * t + 2.5);
    }
    const PAL = { lava: ['#4a0e08', '#c2410e'], galaxy: ['#150f55', '#4b2394'], ice: ['#d9f6ff', '#58aee6'], neon: ['#080d22', '#111c42'], gold: ['#c98a1b', '#ffe486'] }[kind];
    let grad;
    if (Math.hypot(hx - tl.x, hy - tl.y) > 2) {
      grad = g.createLinearGradient(hx, hy, tl.x, tl.y);
      if (PAL) { grad.addColorStop(0, PAL[1]); grad.addColorStop(1, PAL[0]); }
      else if (kind === 'rainbow') { for (let k = 0; k <= 4; k++) grad.addColorStop(k / 4, `hsl(${(h + k * 55) % 360},85%,${58 - k * 3}%)`); }
      else { grad.addColorStop(0, `hsl(${h},85%,60%)`); grad.addColorStop(1, `hsl(${(h + 28) % 360},80%,38%)`); }
    } else grad = PAL ? PAL[1] : `hsl(${h},85%,55%)`;
    const tailCol = PAL ? PAL[0] : `hsl(${(h + 28) % 360},80%,40%)`;
    for (let i = body; i < n; i++) {
      const q = segs[i], t = 0.95 - 0.5 * (i - body) / Math.max(1, n - body);
      g.fillStyle = tailCol; circle(q.x, q.y, r * t);
    }
    g.lineWidth = r * 2; g.strokeStyle = grad; g.stroke(P2);
    // patterns: dashed strokes over the body that flow with the snake's travel
    const D = (per, on, w, col, cap, shift) => {
      const off = ((((-s.dist) % per) + per) % per) + (shift || 0);
      g.save(); g.lineCap = cap || 'butt'; g.setLineDash(on); g.lineDashOffset = off; g.lineWidth = w; g.strokeStyle = col; g.stroke(P2); g.restore();
    };
    const dot = (per, w, col, shift) => D(per, [0.1, per], w, col, 'round', shift);
    if (kind === 'stripe') D(r * 3.2, [r * 1.5, r * 1.7], r * 2, `hsla(${(h + 150) % 360},90%,64%,.85)`);
    else if (kind === 'spark') dot(r * 2.2, r * 0.95, `hsla(${(h + 40) % 360},95%,82%,.9)`);
    else if (kind === 'candy') { D(r * 2.8, [r * 1.4, r * 1.4], r * 2, 'rgba(255,255,255,.93)'); dot(r * 2.8, r * 0.5, `hsla(${h},90%,55%,.9)`, r * 2.1); }
    else if (kind === 'rainbow') dot(r * 3.1, r * 0.55, 'rgba(255,255,255,.75)');
    else if (kind === 'scales') { dot(r * 1.15, r * 1.75, `hsla(${(h + 25) % 360},85%,26%,.6)`); dot(r * 1.15, r * 1.15, `hsla(${h},95%,68%,.5)`, r * 0.55); }
    else if (kind === 'lava') { D(r * 3.8, [r * 2.4, r * 1.4], r * 1.2, 'hsla(30,100%,58%,.92)', 'round'); D(r * 3.8, [r * 1.2, r * 2.6], r * 0.55, 'hsla(52,100%,78%,.98)', 'round', r * 0.6); }
    else if (kind === 'galaxy') {
      g.save(); g.lineWidth = r * 1.0; g.strokeStyle = 'rgba(150,110,255,.22)'; g.stroke(P2); g.restore();
      dot(r * 1.7, r * 0.4, 'rgba(255,255,255,.95)'); dot(r * 2.9, r * 0.75, 'hsla(310,90%,72%,.85)', r * 0.9); dot(r * 4.1, r * 0.6, 'hsla(190,95%,72%,.9)', r * 2.1);
    } else if (kind === 'ice') { D(r * 2.2, [r * 1.1, r * 1.1], r * 2, 'rgba(255,255,255,.3)'); dot(r * 2.4, r * 0.5, 'rgba(255,255,255,.98)', r * 1.1); }
    else if (kind === 'neon') {
      g.save(); g.lineWidth = r * 1.7; g.strokeStyle = `hsla(${h},100%,60%,.2)`; g.stroke(P2); g.lineWidth = r * 0.55; g.strokeStyle = `hsl(${h},100%,68%)`; g.stroke(P2); g.restore();
      D(r * 2.2, [r * 0.9, r * 1.3], r * 0.28, 'rgba(255,255,255,.95)');
    } else if (kind === 'gold') {
      D(r * 2.55, [r * 0.55, r * 2.0], r * 2, 'rgba(255,255,255,.32)');
      g.save(); g.lineWidth = r * 0.45; g.strokeStyle = 'rgba(255,248,200,.55)'; g.stroke(P2); g.restore();
      dot(r * 3.4, r * 0.5, 'rgba(255,255,255,.95)', r * 1.2);
    }
    g.save(); g.translate(-r * 0.2, -r * 0.34);  g.lineWidth = r * 0.7; g.strokeStyle = 'rgba(255,255,255,.2)'; g.stroke(P2); g.restore();

    if (s.shield > 0) {
      g.strokeStyle = `rgba(126,232,255,${0.6 + 0.3 * Math.sin(time * 8)})`; g.lineWidth = 3.5;
      g.beginPath(); g.arc(hx, hy, r * 2.3, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(126,232,255,.15)'; g.fill();
    }
    if (s.magnet > 0) {
      g.strokeStyle = 'rgba(224,166,255,.45)'; g.lineWidth = 2; g.setLineDash([6, 8]); g.lineDashOffset = -time * 40;
      g.beginPath(); g.arc(hx, hy, 200, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    const ca = Math.cos(s.angle), sa = Math.sin(s.angle), look = angDiff(s.tgt, s.angle);
    if ((time * 2 + s.id) % 1 < 0.3) {
      g.strokeStyle = '#ff4d6d'; g.lineWidth = Math.max(2, r * 0.17);
      const tx = hx + ca * r * 2.2, ty = hy + sa * r * 2.2;
      g.beginPath(); g.moveTo(hx + ca * r, hy + sa * r); g.lineTo(tx, ty);
      g.moveTo(tx, ty); g.lineTo(tx + Math.cos(s.angle + 0.5) * r * 0.55, ty + Math.sin(s.angle + 0.5) * r * 0.55);
      g.moveTo(tx, ty); g.lineTo(tx + Math.cos(s.angle - 0.5) * r * 0.55, ty + Math.sin(s.angle - 0.5) * r * 0.55);
      g.stroke();
    }
    // head: oriented oval, glossy, with eyes that blink and frown while boosting
    const hr = r * 1.2 * (1 + 0.14 * (s.pulse || 0));
    g.save(); g.translate(hx, hy); g.rotate(s.angle);
    if (kind === 'lava' || kind === 'scales') {
      g.fillStyle = kind === 'lava' ? '#ffb347' : '#ffe9a8'; g.strokeStyle = outline; g.lineWidth = 1.6; g.lineJoin = 'round';
      for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(-hr * 0.05, sd * hr * 0.7); g.lineTo(-hr * 0.8, sd * hr * 1.3); g.lineTo(-hr * 0.4, sd * hr * 0.3); g.closePath(); g.fill(); g.stroke(); }
    }
    g.fillStyle = outline; g.beginPath(); g.ellipse(0, 0, hr * 1.15 + 2.5, hr + 2.5, 0, 0, TAU); g.fill();
    const hg = g.createRadialGradient(-hr * 0.25, -hr * 0.4, hr * 0.1, 0, 0, hr * 1.2);
    hg.addColorStop(0, `hsl(${h},90%,78%)`); hg.addColorStop(0.55, `hsl(${h},85%,58%)`); hg.addColorStop(1, `hsl(${h},80%,42%)`);
    g.fillStyle = hg; g.beginPath(); g.ellipse(0, 0, hr * 1.15, hr, 0, 0, TAU); g.fill();
    g.fillStyle = `hsla(${h},70%,22%,.8)`; circle(hr * 0.82, -hr * 0.22, hr * 0.07); circle(hr * 0.82, hr * 0.22, hr * 0.07);
    if (kind === 'galaxy') { g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); const sx = -hr * 0.4, k = hr * 0.3; g.moveTo(sx, -k); g.lineTo(sx + k * 0.25, -k * 0.25); g.lineTo(sx + k, 0); g.lineTo(sx + k * 0.25, k * 0.25); g.lineTo(sx, k); g.lineTo(sx - k * 0.25, k * 0.25); g.lineTo(sx - k, 0); g.lineTo(sx - k * 0.25, -k * 0.25); g.closePath(); g.fill(); }
    if (kind === 'gold' || kind === 'neon') { g.strokeStyle = kind === 'gold' ? 'rgba(255,244,180,.9)' : `hsl(${h},100%,72%)`; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, hr * 1.15, hr, 0, 0, TAU); g.stroke(); }
    g.restore();
    g.fillStyle = 'rgba(255,255,255,.22)'; circle(hx - hr * 0.3, hy - hr * 0.38, hr * 0.38);
    g.save(); g.translate(hx, hy); g.rotate(s.angle);
    const blink = ((time * 0.9 + s.id * 1.7) % 4) > 3.88;
    for (const side of [-1, 1]) {
      const ex = hr * 0.32, ey = side * hr * 0.52;
      g.fillStyle = '#fff'; circle(ex, ey, hr * 0.4);
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1.2; g.beginPath(); g.arc(ex, ey, hr * 0.4, 0, TAU); g.stroke();
      if (blink) { g.fillStyle = `hsl(${h},85%,52%)`; circle(ex, ey, hr * 0.41); g.strokeStyle = '#10142b'; g.lineWidth = 2; g.beginPath(); g.moveTo(ex - hr * 0.3, ey); g.lineTo(ex + hr * 0.3, ey); g.stroke(); }
      else {
        const px = ex + Math.cos(look * 0.6) * hr * 0.14, py = ey + Math.sin(look * 0.6) * hr * 0.14;
        g.fillStyle = '#0d1226'; circle(px, py, hr * 0.23);
        g.fillStyle = '#fff'; circle(px - hr * 0.07, py - hr * 0.09, hr * 0.085);
      }
      if (s.boost) { g.strokeStyle = '#10142b'; g.lineWidth = hr * 0.17; g.beginPath(); g.moveTo(hr * 0.0, side * hr * 0.98); g.lineTo(hr * 0.75, side * hr * 0.32); g.stroke(); }
    }
    g.restore();
    g.restore();
    const ny = hy - hr - 14 / sc;
    const hn = s.hunter && endless() && !demo;
    label(hn ? `\u2620 ${s.name}` : s.name, hx, ny, 13 / sc, pl ? '#9dffd2' : (hn ? '#ff9aa8' : '#fff'), 'center');
    if (s === lead) crown(hx, ny - 15 / sc, 8 / sc);
  }

  function drawSkinPreview(cvs, id) {
    if (!cvs) return;
    const w = cvs.width, h = cvs.height, ctx = cvs.getContext('2d'), sk = SKINS[id] || SKINS[0];
    const sn = { id: 7, name: '', hue: sk.h, skin: id, isPlayer: true, human: 0, len: 22, segs: [], x: 0, y: 0, angle: 0.15, tgt: 0.15, boost: false, protect: 0, shield: 0, magnet: 0, dist: 30, pulse: 0 };
    const sc = h / 62, n = 22, sp = 5;
    for (let i = 0; i < n; i++) { const t = i * sp; sn.segs.push({ x: w / sc - 28 - t, y: h / sc / 2 + Math.sin(t * 0.05 + 0.6) * 11 }); }
    sn.x = sn.segs[0].x; sn.y = sn.segs[0].y;
    const old = g, oldT = time; g = ctx;
    try { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h); ctx.scale(sc, sc); time = 3; drawSnake(sn, 1, { x0: -1e5, x1: 1e5, y0: -1e5, y1: 1e5 }); }
    finally { g = old; time = oldT; }
  }

  const blobSprites = {};
  function blobSprite(rgb) {
    if (blobSprites[rgb]) return blobSprites[rgb];
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const bg = x.createRadialGradient(64, 64, 0, 64, 64, 64); bg.addColorStop(0, `rgba(${rgb},.24)`); bg.addColorStop(0.5, `rgba(${rgb},.1)`); bg.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = bg; x.fillRect(0, 0, 128, 128); return (blobSprites[rgb] = c);
  }
  let nebC = null, nebG = null;
  function nebula(view, T, sc) {   // drawn once at quarter resolution, then blitted: one full-screen pass instead of several
    const k = 0.25 * sc, w = Math.ceil((view.x1 - view.x0) * k) + 2, h = Math.ceil((view.y1 - view.y0) * k) + 2;
    if (!nebC) { nebC = document.createElement('canvas'); nebG = nebC.getContext('2d'); }
    if (nebC.width !== w || nebC.height !== h) { nebC.width = w; nebC.height = h; } else { nebG.setTransform(1, 0, 0, 1, 0, 0); nebG.clearRect(0, 0, w, h); }
    nebG.setTransform(k, 0, 0, k, -view.x0 * k, -view.y0 * k); nebG.globalCompositeOperation = 'lighter';
    const CS = 1700;
    for (let ix = Math.floor(view.x0 / CS) - 1; ix <= Math.floor(view.x1 / CS) + 1; ix++) {
      for (let iy = Math.floor(view.y0 / CS) - 1; iy <= Math.floor(view.y1 / CS) + 1; iy++) {
        const hs = hash(ix, iy), bx = (ix + 0.2 + (hs % 100) / 140) * CS, by = (iy + 0.2 + ((hs >>> 8) % 100) / 140) * CS, br = 700 + (hs % 500);
        if (bx + br < view.x0 || bx - br > view.x1 || by + br < view.y0 || by - br > view.y1) continue;
        nebG.drawImage(blobSprite(T.blobs[(hs >>> 4) % T.blobs.length]), bx - br, by - br, br * 2, br * 2);
      }
    }
    g.drawImage(nebC, view.x0, view.y0, w / k, h / k);
  }

  function drawWorld(sc, view, now) {
    const T = THEMES[theme], hexPat = hexPats[theme], ed = endless();
    if (ed) {
      g.fillStyle = hexOpaque[theme] || T.f1; g.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
      nebula(view, T, sc);
    } else {
      for (let i = 0; i < stars.length; i++) {
        const st = stars[i];
        if (st.x < view.x0 || st.x > view.x1 || st.y < view.y0 || st.y > view.y1) continue;
        g.fillStyle = `rgba(200,220,255,${0.35 + 0.35 * Math.sin(time * 1.6 + st.p)})`; g.fillRect(st.x, st.y, st.s, st.s);
      }
      g.save();
      g.beginPath(); g.arc(0, 0, C.ARENA_R, 0, TAU);
      const fl = g.createRadialGradient(0, 0, 0, 0, 0, C.ARENA_R);
      fl.addColorStop(0, T.f0); fl.addColorStop(0.65, T.f1); fl.addColorStop(1, T.f2);
      g.fillStyle = fl; g.fill();
      if (hexPat) { g.fillStyle = hexPat; g.fill(); }
      g.clip();
      nebula(view, T, sc);
      g.strokeStyle = `rgba(${T.tint},.07)`; g.lineWidth = 5;
      for (const r0 of [600, 1200, 1800]) { g.beginPath(); g.arc(0, 0, r0, 0, TAU); g.stroke(); }
      g.restore();
    }

    // orbs: cut gems / pearls / stars (glow is baked into each sprite), then twinkles
    const tw = [];
    for (let i = 0; i < foods.length; i++) {
      const f = foods[i];
      if (f.x < view.x0 || f.x > view.x1 || f.y < view.y0 || f.y > view.y1) continue;
      const bob = Math.sin(time * 2 + f.ph) * 2, fy = f.y + bob;
      if (f.t === 0) {
        const kind = ((f.ph * 1000) | 0) % 3, big = f.v > 1.5, d = (5 + f.v * 1.9) * 2.5 * (1 + 0.06 * Math.sin(time * 4 + f.ph));
        if (big) { g.strokeStyle = `hsla(${f.h},100%,72%,${0.35 + 0.25 * Math.sin(time * 5 + f.ph)})`; g.lineWidth = 2; g.beginPath(); g.arc(f.x, fy, d * 0.62 + Math.sin(time * 5 + f.ph) * 1.5, 0, TAU); g.stroke(); }
        const dd = d * 1.5;
        g.drawImage(gemSprite(f.h, kind), f.x - dd / 2, fy - dd / 2, dd, dd);
        const ph = (time * 0.8 + f.ph * 0.9) % 3.4;
        if (ph < 0.4) tw.push(f.x - d * 0.2, fy - d * 0.22, d * 1.7 * Math.sin(ph / 0.4 * Math.PI));
      } else {
        const pulse = 1 + 0.1 * Math.sin(time * 5 + f.ph), col = f.t === 1 ? '126,232,255' : '224,166,255';
        g.fillStyle = `rgba(${col},.2)`; circle(f.x, fy, 32 * pulse);
        g.fillStyle = `rgba(${col},.32)`; circle(f.x, fy, 22 * pulse);
        g.strokeStyle = `rgba(${col},.85)`; g.lineWidth = 2.4; g.setLineDash([5, 6]); g.lineDashOffset = -time * 30; g.beginPath(); g.arc(f.x, fy, 24 * pulse, 0, TAU); g.stroke(); g.setLineDash([]);
        const cg = g.createRadialGradient(f.x - 4, fy - 5, 1, f.x, fy, 15); cg.addColorStop(0, '#fff'); cg.addColorStop(0.35, `rgb(${col})`); cg.addColorStop(1, `rgba(${col},.75)`);
        g.fillStyle = cg; circle(f.x, fy, 14);
        g.strokeStyle = '#10142b'; g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round';
        if (f.t === 1) { g.beginPath(); g.moveTo(f.x, fy - 7); g.lineTo(f.x + 6, fy - 4); g.lineTo(f.x + 5, fy + 3); g.lineTo(f.x, fy + 8); g.lineTo(f.x - 5, fy + 3); g.lineTo(f.x - 6, fy - 4); g.closePath(); g.stroke(); }
        else { g.beginPath(); g.arc(f.x, fy - 1, 6, Math.PI, 0); g.moveTo(f.x - 6, fy - 1); g.lineTo(f.x - 6, fy + 6); g.moveTo(f.x + 6, fy - 1); g.lineTo(f.x + 6, fy + 6); g.stroke(); }
      }
    }
    if (tw.length) { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < tw.length; i += 3) g.drawImage(flare, tw[i] - tw[i + 2] / 2, tw[i + 1] - tw[i + 2] / 2, tw[i + 2], tw[i + 2]); g.globalCompositeOperation = 'source-over'; }

    // soft light pools under every snake head
    g.globalAlpha = 0.22;
    for (const s of snakes) {
      if (!s.alive || s.x < view.x0 - 300 || s.x > view.x1 + 300 || s.y < view.y0 - 300 || s.y > view.y1 + 300) continue;
      const lr = 120 + Math.min(90, s.len * 0.5);
      g.drawImage(orbSprite(s.hue), s.x - lr, s.y - lr, lr * 2, lr * 2);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';

    if (!ed) {
      g.strokeStyle = 'rgba(120,160,255,.18)'; g.lineWidth = 26; g.beginPath(); g.arc(0, 0, C.ARENA_R, 0, TAU); g.stroke();
      g.strokeStyle = '#9fbaff'; g.lineWidth = 5; g.stroke();
    }

    for (const s of snakes) if (s.alive && !s.isPlayer) drawSnake(s, sc, view);
    const lp = me();
    if (lp && lp.alive && mode === 1 && !demo && !touchMode && ptr.active && !dbg.auto && !keys.KeyA && !keys.KeyD && !keys.ArrowLeft && !keys.ArrowRight) {
      const a = lp.tgt, r0 = rad(lp) * 1.5 + 14, ca = Math.cos(a), sa = Math.sin(a);
      g.save(); g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.32)'; g.lineWidth = 3 / sc; g.setLineDash([1, 11 / sc]);
      g.beginPath(); g.moveTo(lp.x + ca * r0, lp.y + sa * r0); g.lineTo(lp.x + ca * (r0 + 120 / sc), lp.y + sa * (r0 + 120 / sc)); g.stroke(); g.setLineDash([]);
      const tx = lp.x + ca * (r0 + 132 / sc), ty = lp.y + sa * (r0 + 132 / sc), k = 8 / sc;
      g.lineWidth = 3 / sc; g.strokeStyle = 'rgba(255,255,255,.5)'; g.beginPath();
      g.moveTo(tx + Math.cos(a + 2.5) * k, ty + Math.sin(a + 2.5) * k); g.lineTo(tx, ty); g.lineTo(tx + Math.cos(a - 2.5) * k, ty + Math.sin(a - 2.5) * k); g.stroke(); g.restore();
    }
    for (const h of humans) if (h.alive) drawSnake(h, sc, view);
    g.globalCompositeOperation = 'lighter';
    let hasTxt = false;
    for (const p of parts) {
      if (p.d > 0) continue;
      if (p.txt) { hasTxt = true; continue; }
      const k = clamp(p.l / p.m, 0, 1);
      g.globalAlpha = k;
      if (p.ring) { g.strokeStyle = p.c; g.lineWidth = 5 * k + 1; g.beginPath(); g.arc(p.x, p.y, p.r + (1 - k) * (p.g || 170), 0, TAU); g.stroke(); }
      else { g.fillStyle = p.c; circle(p.x, p.y, p.r); }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (hasTxt) for (const p of parts) if (p.txt && !(p.d > 0)) { const k = clamp(p.l / p.m, 0, 1); g.globalAlpha = Math.min(1, k * 2); label(p.txt, p.x, p.y, 20 / sc, p.c, 'center', 800); }
    g.globalAlpha = 1;
  }

  const strip = (horiz, flip) => {
    const c = document.createElement('canvas'); c.width = horiz ? 2 : 32; c.height = horiz ? 32 : 2; const x = c.getContext('2d');
    const gr = horiz ? x.createLinearGradient(0, 0, 0, 32) : x.createLinearGradient(0, 0, 32, 0);
    [[0, 0.5], [0.2, 0.3], [0.4, 0.15], [0.62, 0.06], [0.82, 0.015], [1, 0]].forEach(([t, al]) => gr.addColorStop(flip ? 1 - t : t, `rgba(0,0,10,${al})`)); x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height); return c;
  };
  const vigT = strip(true, false), vigB = strip(true, true), vigL = strip(false, false), vigR = strip(false, true);
  function renderView(v, now) {
    const p = v.p, cam = p.cam, T = THEMES[theme];
    const base = clamp(Math.min(v.w, v.h) / 700, 0.55, 1.25), sc = base * cam.z;
    const sx = (rnd() - 0.5) * shake, sy = (rnd() - 0.5) * shake;
    g.save();
    g.beginPath(); g.rect(v.x, v.y, v.w, v.h); g.clip();
    if (!endless()) { g.fillStyle = '#05070f'; g.fillRect(v.x, v.y, v.w, v.h); }
    g.save();
    g.translate(v.x + v.w / 2 + sx, v.y + v.h / 2 + sy); g.scale(sc, sc); g.translate(-cam.x, -cam.y);
    const vw = v.w / sc / 2 + 60, vh = v.h / sc / 2 + 60;
    drawWorld(sc, { x0: cam.x - vw, x1: cam.x + vw, y0: cam.y - vh, y1: cam.y + vh }, now);
    g.restore();
    // floating bokeh and dust in front of the world, drifting at their own speed for depth
    const bs = Math.min(v.w, v.h) / 700;
    for (let i = 0; i < bokeh.length; i++) {
      const b = bokeh[i], ox = (((b.x * v.w - cam.x * sc * b.par) % v.w) + v.w) % v.w, oy = (((b.y * v.h - cam.y * sc * b.par) % v.h) + v.h) % v.h, d = b.s * bs;
      g.globalAlpha = 0.07 + 0.03 * Math.sin(time * 0.8 + i);
      g.drawImage(orbSprite(T.hue + b.h), v.x + ox - d, v.y + oy - d, d * 2, d * 2);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    {
      const bw = Math.min(v.w, v.h) * 0.2;
      g.drawImage(vigT, v.x, v.y, v.w, bw); g.drawImage(vigB, v.x, v.y + v.h - bw, v.w, bw);
      g.drawImage(vigL, v.x, v.y, bw, v.h); g.drawImage(vigR, v.x + v.w - bw, v.y, bw, v.h);
    }
    if (!demo) drawViewHud(v, now);
    g.restore();
  }

  function layoutViews() {
    if (mode === 1) return [{ p: humans[0], x: 0, y: 0, w: W, h: H, i: 0 }];
    if (W >= H) return [{ p: humans[0], x: 0, y: 0, w: W / 2, h: H, i: 0 }, { p: humans[1], x: W / 2, y: 0, w: W / 2, h: H, i: 1 }];
    return [{ p: humans[0], x: 0, y: 0, w: W, h: H / 2, i: 0 }, { p: humans[1], x: 0, y: H / 2, w: W, h: H / 2, i: 1 }];
  }

  function render(now) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!humans.length) { label('Connecting...', W / 2, H / 2, 24, '#fff', 'center', 800); return; }
    lead = null; for (const s of snakes) if (s.alive && (!lead || s.len > lead.len)) lead = s;
    for (const v of layoutViews()) renderView(v, now);
    if (mode === 2 && !demo) {
      g.strokeStyle = '#05070f'; g.lineWidth = 6; g.beginPath();
      if (W >= H) { g.moveTo(W / 2, 0); g.lineTo(W / 2, H); } else { g.moveTo(0, H / 2); g.lineTo(W, H / 2); }
      g.stroke();
    }
    if (!demo) drawSharedHud(now);
  }

  // ---------- HUD ----------
  function drawViewHud(v, now) {
    const p = v.p, small = Math.min(v.w, v.h) < 560, fs = small ? 15 : 18, two = mode === 2, ed = endless();
    const x0 = v.x, y0 = v.y;
    const bd = board(p), alive = bd.alive, rk = bd.rk;
    const tag = two ? `${p.name}  ` : '';
    if (!ed && p.alive && zoneDist(p) > zone.r) {   // no arrow and no map: the redder the screen, the deeper in danger you are
      const depth = clamp((zoneDist(p) - zone.r) / 700, 0, 1), al = (0.28 + 0.5 * depth) + 0.12 * Math.sin(now / 110);
      const grad = g.createRadialGradient(x0 + v.w / 2, y0 + v.h / 2, Math.min(v.w, v.h) * (0.38 - 0.16 * depth), x0 + v.w / 2, y0 + v.h / 2, Math.max(v.w, v.h) * 0.7);
      grad.addColorStop(0, 'rgba(255,0,40,0)'); grad.addColorStop(1, `rgba(255,0,40,${al})`);
      g.fillStyle = grad; g.fillRect(x0, y0, v.w, v.h);
      fitLabel('DANGER! You are losing length. Find safety!', x0 + v.w / 2, y0 + v.h * 0.26, fs + 2, '#ff9aa8', 'center', 800, v.w - 24);
    }
    if (ed && !demo && p.alive && !two) {
      let near = false;
      for (const o of snakes) if (o.hunter && o.alive && Math.hypot(o.x - p.x, o.y - p.y) < 520) { near = true; break; }
      if (near) { g.globalAlpha = 0.65 + 0.35 * Math.sin(now / 130); label('HUNTER NEARBY!', x0 + v.w / 2, y0 + v.h * 0.2, fs + 3, '#ff7a8c', 'center', 800); g.globalAlpha = 1; }
    }
    let py;
    if (small) {
      const hc = p.human === 1 ? '#ffd29a' : '#fff', topRight = x0 + v.w >= W - 1 && y0 <= 1, mw = v.w - (topRight ? 128 : 20);
      if (!two && v.w < 440) {   // narrow phone: two short lines so nothing runs under the menu and sound buttons
        label(`${ed ? '' : `Alive ${alive}  `}${rk ? `Rank ${rk}` : ''}`, x0 + 12, y0 + 22, fs, hc, 'left', 800);
        label(`Len ${Math.floor(p.len)}  Kills ${p.kills}`, x0 + 12, y0 + 22 + fs * 1.35, fs, hc, 'left', 800);
        py = y0 + 22 + fs * 2.9;
      } else {
        fitLabel(`${tag}${ed ? '' : `Alive ${alive}  `}Len ${Math.floor(p.len)}  Kills ${p.kills}${rk ? `  Rank ${rk}` : ''}`, x0 + 12, y0 + 24, fs, hc, 'left', 800, mw);
        py = y0 + 24 + fs * 1.5;
      }
    } else {
      const oy = two ? 40 : 0, px = x0 + 8, pyy = y0 + 8 + oy, pw = 232, ph = 74, col3 = [pw * 0.17, pw * 0.5, pw * 0.83];
      panel(px, pyy, pw, ph, p.human === 1 ? '#ffb454' : '#3be8a0');
      if (two) label(p.name, px + 14, pyy - 12, fs - 2, p.human === 1 ? '#ffd29a' : '#9dffd2', 'left', 800);
      const stat = (i, name, val, c) => { label(name, px + col3[i] + 3, pyy + 17, 11, '#8fa0e0', 'center', 800); label(val, px + col3[i] + 3, pyy + 39, fs + 7, c, 'center', 800); };
      stat(0, 'RANK', `#${rk || '-'}`, '#ffd666'); stat(1, 'LENGTH', `${Math.floor(p.len)}`, '#9dffd2'); stat(2, 'KILLS', `${p.kills}`, '#ff9aa8');
      const pr = (p.len % 50) / 50;
      g.fillStyle = 'rgba(255,255,255,.12)'; rr(px + 14, pyy + ph - 14, pw - 26, 6, 3); g.fill();
      if (pr > 0.02) { const bg = g.createLinearGradient(px + 14, 0, px + pw - 12, 0); bg.addColorStop(0, '#3be8a0'); bg.addColorStop(1, '#4aa8ff'); g.fillStyle = bg; rr(px + 14, pyy + ph - 14, (pw - 26) * pr, 6, 3); g.fill(); }
      py = pyy + ph + 16;
    }
    if (p.shield > 0) { label(`SHIELD ${p.shield.toFixed(1)}s`, x0 + 14, py, fs - 2, '#7ee8ff', 'left', 800); py += fs * 1.3; }
    if (p.magnet > 0) label(`MAGNET ${p.magnet.toFixed(1)}s`, x0 + 14, py, fs - 2, '#e0a6ff', 'left', 800);
    if (!p.alive) {
      g.fillStyle = 'rgba(5,8,20,.45)'; g.fillRect(x0, y0, v.w, v.h);
      label(two ? `${p.name} is out (#${p.rank})` : `You placed #${p.rank}`, x0 + v.w / 2, y0 + v.h / 2 - 12, fs + 8, '#ff9aa8', 'center', 800);
      label('Watching the leader...', x0 + v.w / 2, y0 + v.h / 2 + 20, fs - 1, '#c9d3ff', 'center');
    }
    if (touchMode && two && p.alive) {
      for (const b of tpButtons(v)) {
        const on = tp[v.i][b.k], col = b.k === 'B' ? '255,214,102' : (v.i === 0 ? '59,232,160' : '255,180,84');
        g.fillStyle = `rgba(${col},${on ? 0.85 : 0.26})`; circle(b.x, b.y, b.r);
        g.strokeStyle = `rgba(${col},.95)`; g.lineWidth = 3; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.stroke();
        if (b.k === 'B') label('BOOST', b.x, b.y, Math.max(11, b.r * 0.36), on ? '#1b1500' : '#fff', 'center', 800);
        else {
          g.fillStyle = on ? '#06241a' : '#fff'; const d = b.k === 'L' ? -1 : 1, a = b.r * 0.34;
          g.beginPath(); g.moveTo(b.x + d * a, b.y - a * 1.1); g.lineTo(b.x - d * a, b.y); g.lineTo(b.x + d * a, b.y + a * 1.1); g.closePath(); g.fill();
        }
      }
    }
    if (touchMode && !two) {
      const bx = x0 + v.w - 70, by = y0 + v.h - 80, on = ptr.boostId !== null;
      g.fillStyle = on ? 'rgba(255,214,102,.9)' : 'rgba(255,214,102,.3)'; circle(bx, by, 50);
      g.strokeStyle = '#ffd666'; g.lineWidth = 3; g.beginPath(); g.arc(bx, by, 50, 0, TAU); g.stroke();
      label('BOOST', bx, by, 17, on ? '#1b1500' : '#fff', 'center', 800);
    }
    if (time < hintUntil && p.alive) {
      g.globalAlpha = clamp(hintUntil - time, 0, 1);
      let l1, l2 = ed ? 'Eat orbs and grow. Trap your rivals!' : (small ? 'Danger closes in. Find safety!' : 'Eat glowing orbs and trap rivals. Danger closes in from somewhere. Find safety!');
      if (two) { l1 = touchMode ? 'Arrows to turn, hold BOOST' : (p.human === 0 ? 'A / D to turn, W to boost' : 'Left / Right to turn, Up to boost'); if (!ed) l2 = 'Danger closes in. Find safety!'; }
      else l1 = touchMode ? 'Drag to steer. Hold BOOST to sprint.' : 'Move the mouse to steer. Hold click or Space to boost.';
      const hy = two ? y0 + v.h - (touchMode ? 190 : 130) : (small ? y0 + v.h - 170 : y0 + v.h - 70);
      fitLabel(l1, x0 + v.w / 2, hy, fs + 2, '#fff', 'center', 800, v.w - 24);
      fitLabel(l2, x0 + v.w / 2, hy + fs * 1.8, fs - 2, '#c9d3ff', 'center', 700, v.w - 24);
      g.globalAlpha = 1;
    }
  }

  function drawSharedHud(now) {
    if (kflash > 0) {
      const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      gr.addColorStop(0, 'rgba(255,214,90,0)'); gr.addColorStop(1, `rgba(255,214,90,${0.32 * kflash})`);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    const small = Math.min(W, H) < 560, fs = small ? 15 : 18, two = mode === 2, ed = endless();
    let banner = '';
    if (ed) banner = online ? 'INFINITE SPACE  -  ONLINE' : 'INFINITE SPACE';
    else if (online && roundT > 0) banner = 'NEXT ROUND SOON';
    else if (zone.mode === 'hold') banner = `Danger ${zone.n}: closing in ${Math.ceil(zone.rem)}s`;
    else if (zone.mode === 'shrink') banner = `DANGER CLOSING ${Math.ceil(zone.rem)}s`;
    else banner = 'FINAL DANGER';
    const danger = !ed && (zone.mode !== 'hold' || zone.rem < 5);
    const col = ed ? '#9fd0ff' : (danger ? '#ff8a9b' : '#fff');
    const extra = two && !ed ? `   Alive ${aliveCount()}` : '';
    if (two && small) pill(`${banner}${extra}`, W / 2, H >= W ? H / 2 : 52, fs - 2, col);
    else pill(banner, W / 2, small && !two ? (W < 440 ? 96 : 52) : 26, fs - 1 + (small ? 0 : 1), col);
    if (two && !small && !ed) label(`Alive ${aliveCount()}/${TOTAL}`, W / 2, 26 + fs * 2.2, fs - 1, '#c9d3ff', 'center', 700);

    const my0 = two ? H - 56 - (msgs.length - 1) * (fs + 6) : (small ? (W < 440 ? 126 : 80) : 56) + (online ? 34 : 0);
    msgs.forEach((m, i) => {
      g.globalAlpha = clamp(m.life - (time - m.t), 0, 1);
      label(m.text, W / 2, my0 + i * (fs + 6), fs - 1, m.color, 'center');
    });
    g.globalAlpha = 1;

    if (!two && !small) {
      const p = humans[0], bd = board(p), top = bd.top, lx = W - 14, rows = Math.min(5, top.length), rk = bd.rk;
      const lw = 214, lx0 = W - lw - 10, rh = fs + 4;
      panel(lx0, 66, lw, 30 + rows * rh + (rk > 5 ? rh + 6 : 0) + 8, '#ffd666');
      label('LEADERBOARD', lx0 + 16, 82, fs - 5, '#c9d3ff', 'left', 800);
      let ly = 106;
      top.slice(0, 5).forEach((s0, i) => {
        if (s0.isPlayer) { g.fillStyle = 'rgba(59,232,160,.18)'; rr(lx0 + 8, ly - rh / 2, lw - 16, rh, 7); g.fill(); }
        label(`${i + 1}`, lx0 + 20, ly, fs - 3, i === 0 ? '#ffd666' : '#8fa0e0', 'center', 800);
        g.fillStyle = `hsl(${s0.hue == null ? 200 : s0.hue},85%,60%)`; circle(lx0 + 36, ly, 4.5);
        label(s0.name, lx0 + 46, ly, fs - 3, s0.isPlayer ? '#9dffd2' : '#fff', 'left', s0.isPlayer ? 800 : 700);
        label(`${Math.floor(s0.len)}`, lx0 + lw - 14, ly, fs - 3, '#c9d3ff', 'right', 700);
        ly += rh;
      });
      if (rk > 5) { ly += 4; g.fillStyle = 'rgba(59,232,160,.18)'; rr(lx0 + 8, ly - rh / 2, lw - 16, rh, 7); g.fill(); label(`${rk}`, lx0 + 20, ly, fs - 3, '#8fa0e0', 'center', 800); label('You', lx0 + 46, ly, fs - 3, '#9dffd2', 'left', 800); label(`${Math.floor(p.len)}`, lx0 + lw - 14, ly, fs - 3, '#c9d3ff', 'right', 700); }
    }

    // minimap (in Infinite space it follows you and shows the area around you)
    const mr = (two && touchMode) ? 34 : (small ? 44 : 62);
    let cx0 = 0, cy0 = 0, range = C.ARENA_R;
    if (ed) {
      const al = humans.filter((h) => h.alive), ref = al.length ? al : humans;
      cx0 = ref.reduce((a, h) => a + h.x, 0) / ref.length; cy0 = ref.reduce((a, h) => a + h.y, 0) / ref.length; range = 1500;
    }
    const k = mr / range;
    let mx, my;
    if (!two) { mx = 14 + mr; my = H - 14 - mr; }
    else if (W >= H) { mx = W / 2; my = H / 2; }
    else { mx = W - 14 - mr; my = H / 2 + (touchMode ? mr + 8 : 0); }
    g.fillStyle = 'rgba(8,12,28,.78)'; g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(140,170,255,.4)'; g.lineWidth = 2.5; g.stroke(); g.strokeStyle = 'rgba(59,232,160,.25)'; g.lineWidth = 1; g.beginPath(); g.arc(mx, my, mr + 4, 0, TAU); g.stroke();
    for (const s of snakes) {
      if (!s.alive) continue;
      const dx = (s.x - cx0) * k, dy = (s.y - cy0) * k;
      if (dx * dx + dy * dy > (mr - 3) * (mr - 3)) continue;
      g.fillStyle = s.isPlayer ? (s.human === 1 ? '#ffb347' : '#fff') : `hsl(${s.hue},85%,60%)`;
      circle(mx + dx, my + dy, s.isPlayer ? 4 : 2.5);
    }
  }

  // ---------- online (host-authoritative; friends join with a room code) ----------
  let boardT = 0, boardTop = null;
  const board = (p) => {
    if (online === 'client') return { top: cliBoard.top.map((e) => ({ name: e[1], len: e[2], isPlayer: e[0] === myId, hue: (cliInfo[e[0]] || {}).hue })), rk: p && p.alive ? cliBoard.rk : 0, alive: cliBoard.alive };
    const nowT = performance.now();
    if (nowT - boardT > 100 || !boardTop) { boardT = nowT; boardTop = snakes.filter((s) => s.alive).sort((a, b) => b.len - a.len); }
    return { top: boardTop, rk: p && p.alive ? boardTop.indexOf(p) + 1 : 0, alive: boardTop.length };
  };
  const playerCount = () => (online === 'host' ? 1 + conns.filter((c) => c.open && c.snake).length : cliBoard.n);
  function updateRoom() {
    const r = $('room');
    if (!online || !roomCode) { r.hidden = true; if (!online) SDK.roomLeft(); return; }
    SDK.roomUpdate(roomCode, playerCount() < 5);
    r.hidden = false; r.style.top = (Math.min(W, H) < 560 && online ? 64 : 40) + 'px';
    r.textContent = `ROOM ${roomCode}  -  ${playerCount()} player${playerCount() > 1 ? 's' : ''}  -  tap to share`;
  }
  $('room').addEventListener('click', () => {
    const url = SDK.inviteLink(roomCode) || (location.href.split('?')[0] + '?room=' + roomCode), text = `Join my Snake Royale game! Room code: ${roomCode}`;
    if (navigator.share) navigator.share({ text, url }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(`${text} ${url}`).then(() => { $('room').textContent = 'Copied! Send it to your friends'; setTimeout(updateRoom, 1800); }).catch(() => {});
  });
  const setStatus = (t) => { $('m-status').textContent = t || ''; };

  function deathFx(x, y, hue) {
    for (let i = 0; i < 30; i++) { const a = rnd() * TAU, v = 60 + rnd() * 260; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0.7 + rnd() * 0.5, m: 1.2, c: `hsl(${hue},90%,62%)`, r: 3 + rnd() * 4 }); }
    parts.push({ ring: true, x, y, vx: 0, vy: 0, l: 0.6, m: 0.6, c: `hsl(${hue},95%,70%)`, r: 10 });
  }

  // ----- host -----
  const HUES = [145, 28, 200, 285, 55, 330];
  function respawnSnake(s, force) {
    if (!force && !endless() && zone.n > 2) { say('The zone is too small. Respawn next round!', '#ffe066', 3, s); return false; }
    if (endless()) revive(s, false);
    else { const a = rnd() * TAU, r = Math.sqrt(rnd()) * Math.min(zone.r * 0.7, 1500); resetBody(s, zone.cx + Math.cos(a) * r, zone.cy + Math.sin(a) * r, rnd() * TAU, 12); s.alive = true; }
    s.kills = 0; s.maxLen = 12; s.boost = false; s.shield = 0; s.magnet = 0; s.protect = 3.5;
    for (const c of conns) c.known.delete(s.id);
    return true;
  }
  function resetRound() {
    time = 0; zonePlan = makePlan(); zone = zoneAt(0); lastZoneKey = ''; roundT = 0; foods = [];
    const target = foodTarget(); while (foods.length < target) spawnFood(false);
    const off = rnd() * TAU;
    snakes.forEach((s, i) => {
      const a = off + i * TAU / snakes.length, r = 1300 + rnd() * 700;
      resetBody(s, Math.cos(a) * r, Math.sin(a) * r, a + Math.PI, 12); s.alive = true; s.boost = false; s.shield = 0; s.magnet = 0; s.protect = 3.5; s.kills = 0; s.maxLen = 12;
    });
    say('New round! Last snake alive wins.', '#9dffd2', 4);
  }
  function hostRound(dt) {
    if (endless()) return;
    if (roundT > 0) { roundT -= dt; if (roundT <= 0) resetRound(); return; }
    if ((aliveCount() <= 1 && time > 10) || time > totalPh + 14) {
      const w = snakes.filter((s) => s.alive).sort((a, b) => b.len - a.len)[0];
      say(w ? `Round over! ${w.name} wins!` : 'Round over!', '#ffe066', 5);
      if (w === me()) Snd.win();
      roundT = 6;
    }
  }
  const seated = () => conns.filter((c) => c.snake).length;
  function turnAway(conn) { conn.send({ t: 'full' }); setTimeout(() => { conn.close(); dropConn(conn); }, 300); }
  function onJoin(conn) {
    if (seated() >= 4) { turnAway(conn); return; }
    const waiting = conns.filter((c) => !c.snake);
    if (waiting.length >= 12) { waiting[0].close(); dropConn(waiting[0]); }
    conn.q = []; conn.known = new Set(); conn.inp = { a: 0, b: 0 }; conn.snake = null;
    conns.push(conn);
    setTimeout(() => { if (!conn.snake && conns.includes(conn)) { conn.close(); dropConn(conn); } }, 5000);   // free the slot of a silent connection
    conn.onMessage = (m) => hostMsg(conn, m);
    conn.onClose = () => dropConn(conn);
  }
  function hostMsg(conn, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && !conn.snake) {
      if (seated() >= 4) { turnAway(conn); return; }
      let s = snakes.find((q) => !q.isPlayer && !q.alive) || snakes.filter((q) => !q.isPlayer).sort((a, b) => a.len - b.len)[0];
      if (!s) { s = makeSnake('x', 0, -1, 0, 0, 0); snakes.push(s); }
      const n = seated() + 1;
      s.isPlayer = true; s.remote = conn; s.human = -1; s.name = cleanName(m.name) || `Friend ${n}`; s.hunter = false;
      s.hue = HUES[n % HUES.length]; s.skin = BOT_SKINS[n % BOT_SKINS.length]; s.think = 1e9;
      { const k = m.skin; if (Number.isInteger(k) && SKINS[k]) { s.skin = k; s.hue = SKINS[k].h; } }
      conn.snake = s;
      if (!endless()) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * Math.min(zone.r * 0.7, 1500); resetBody(s, zone.cx + Math.cos(a) * r, zone.cy + Math.sin(a) * r, rnd() * TAU, 12); s.alive = true; s.kills = 0; s.maxLen = 12; s.protect = 3.5; s.shield = 0; s.magnet = 0; }
      else respawnSnake(s, true);
      for (const c of conns) c.known.delete(s.id);
      conn.snake = s; conn.zid = zonePlan ? zonePlan.id : 0; conn.send({ t: 'welcome', id: s.id, arena, theme, tm: time, zp: zonePlan });
      say(`${s.name} joined the room!`, '#9dffd2', 4); updateRoom();
    } else if (m.t === 'in' && conn.snake) {
      const a = m.a; if (Number.isFinite(a)) conn.inp = { a, b: m.b ? 1 : 0 };
    } else if (m.t === 'respawn' && conn.snake && !conn.snake.alive) respawnSnake(conn.snake);
  }
  function dropConn(conn) {
    const i = conns.indexOf(conn); if (i >= 0) conns.splice(i, 1);
    const s = conn.snake;
    if (s) {
      s.remote = null; s.isPlayer = false; s.think = 0; s.name = NAMES[(rnd() * NAMES.length) | 0];
      for (const c of conns) c.known.delete(s.id);
      say('A player left the room', '#c9d3ff', 3);
      if (!s.alive && endless()) respawnQ.push({ s, t: time + 2.5 });
    }
    updateRoom();
  }
  function sendSnaps() {
    const open = conns.filter((c) => c.open && c.snake);
    if (!open.length) return;
    const alive = snakes.filter((s) => s.alive), r1 = (v) => Math.round(v * 10) / 10;
    const S = alive.map((s) => [s.id, r1(s.x), r1(s.y), Math.round(s.angle * 100) / 100, Math.round(s.len * 10), s.boost ? 1 : 0, Math.round(s.shield * 10), Math.round(s.magnet * 10), Math.round(s.protect * 10), s.kills]);
    const sorted = alive.slice().sort((a, b) => b.len - a.len), L = sorted.slice(0, 5).map((s) => [s.id, s.name, Math.round(s.len)]);
    const N = 1 + open.length;
    for (const c of open) {
      const p = c.snake, I = [];
      for (const s of alive) if (!c.known.has(s.id)) { c.known.add(s.id); I.push([s.id, s.name, s.hue, s.skin, s.isPlayer ? 1 : 0, s.hunter ? 1 : 0]); }
      const msg = { t: 'snap', tm: Math.round(time * 100) / 100, S, A: alive.length, L, N, I, E: c.q.splice(0),
        Y: [p.alive ? 1 : 0, p.alive ? sorted.indexOf(p) + 1 : p.rank, p.kills, Math.round(p.maxLen), Math.round(p.diedAt)] };
      if (snapN % 3 === 0) {
        const F = [], px = p.x, py = p.y;
        for (let i = 0; i < foods.length && F.length < 2400; i++) { const f = foods[i], dx = f.x - px, dy = f.y - py; if (dx * dx + dy * dy < 1500 * 1500) F.push(Math.round(f.x), Math.round(f.y), f.h, f.t, Math.round(f.v * 10)); }
        msg.F = F;
      }
      if (zonePlan && c.zid !== zonePlan.id) { msg.zp = zonePlan; c.zid = zonePlan.id; }
      c.send(msg);
    }
  }
  function startHosting() {
    online = 'host'; conns = []; roomCode = '';
    netH = window.Net.host({
      onCode(c) { roomCode = c; updateRoom(); say(`Room ${c} is ready. Share the code!`, '#9dffd2', 8); },
      onJoin,
      onError() { say('Could not create a room (no connection).', '#ff8a9b', 6); leaveOnline(true); }
    });
  }

  // ----- client -----
  function joinRoom(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) { setStatus('Type the room code first.'); return; }
    if (!C.ONLINE_ENABLED || !window.Net || !window.Net.available()) { setStatus('Online play is not available right now.'); return; }
    leaveOnline(true); setStatus('Connecting...');
    const js = joinState = { done: false, code };
    js.to = setTimeout(() => { if (!js.done) { js.done = true; try { netH.close(); } catch (e) { /* ignore */ } setStatus('Could not find that room. Check the code.'); } }, 15000);
    netH = window.Net.join(code, {
      onOpen(conn) { cconn = conn; conn.onMessage = cliMsg; conn.onClose = () => { if (online === 'client') hostLeft(); }; conn.send({ t: 'hello', name: playerName() === 'You' ? '' : playerName(), skin: mySkin() }); },
      onError() { if (!js.done) { js.done = true; clearTimeout(js.to); setStatus('Could not find that room. Check the code.'); } }
    });
  }
  function cliMsg(m) {
    try { readHost(m); } catch (e) { leaveOnline(false); setStatus('The room sent bad data. You left the room.'); }
  }
  const num = (v, max) => clamp(Number(v) || 0, -max, max);
  const list = (v) => { if (v === undefined || Array.isArray(v)) return v || []; throw new Error('bad list'); };
  const plan = (z) => {
    if (!z) return null;
    if (!Array.isArray(z.ph) || z.ph.length > 12 || !z.ph.every((p) => p && ['cx', 'cy', 'r', 'hold', 'shrink'].every((k) => Number.isFinite(p[k])))) throw new Error('bad zone');
    return z;
  };
  function readHost(m) {
    if (!m) return;
    if (m.t === 'welcome') {
      const js = joinState; if (js) { js.done = true; clearTimeout(js.to); }
      online = 'client'; roomCode = js ? js.code : ''; arena = m.arena === 'zone' ? 'zone' : 'endless'; theme = (m.theme >>> 0) % THEMES.length; mode = 1; demo = false; myId = m.id;
      snakes = []; humans = []; foods = []; parts = []; msgs = []; respawnQ = []; cliSnakes = new Map(); cliInfo = Object.create(null); zonePlan = plan(m.zp); time = num(m.tm, 1e7); zone = zoneAt(time); phase = 'play';
      menuOpen = false; $('menu').hidden = true; $('over').hidden = true; $('again').textContent = 'Respawn'; hintUntil = time + 8; deadSince = 0;
      SDK.gameplayStart(); updateRoom(); say(`You joined room ${roomCode}!`, '#9dffd2', 4);
    } else if (m.t === 'full') { const js = joinState; if (js) { js.done = true; clearTimeout(js.to); } setStatus('That room is full (5 players max).'); }
    else if (m.t === 'snap' && online === 'client') onSnap(m);
  }
  function hostLeft() { leaveOnline(false); setStatus('The host closed the room.'); }
  function onSnap(m) {
    const now = performance.now();
    if (!Array.isArray(m.S) || !Array.isArray(m.Y)) throw new Error('bad snapshot');
    if (m.zp) zonePlan = plan(m.zp);
    time = num(m.tm, 1e7); zone = zoneAt(time);
    for (const e of list(m.I).slice(0, 64)) { e[1] = cleanName(e[1]) || '?'; e[2] = num(e[2], 360); e[3] = num(e[3], 100) | 0; cliInfo[e[0]] = { name: e[1], hue: e[2], skin: e[3], pl: e[4], hn: e[5] }; const o = cliSnakes.get(e[0]); if (o) { o.name = e[1]; o.hue = e[2]; o.skin = e[3]; o.isPlayer = !!e[4]; o.hunter = !!e[5]; } }
    const seen = new Set();
    for (const raw of m.S.slice(0, 64)) {
      const e = [raw[0], num(raw[1], 1e6), num(raw[2], 1e6), num(raw[3], 1e4), num(raw[4], 50000), raw[5], num(raw[6], 100), num(raw[7], 100), num(raw[8], 100), num(raw[9], 1e6)];
      const id = e[0], inf = cliInfo[id] || { name: '?', hue: (id * 47) % 360, skin: id % BOT_SKINS.length, pl: 0 };
      let s = cliSnakes.get(id);
      if (!s) { s = makeSnake(inf.name, inf.hue, -1, e[1], e[2], e[3]); s.id = id; s.skin = inf.skin; s.isPlayer = !!inf.pl; s.hunter = !!inf.hn; s.protect = 0; s.alive = true; resetBody(s, e[1], e[2], e[3], e[4] / 10); cliSnakes.set(id, s); }
      else if (!s.alive) { resetBody(s, e[1], e[2], e[3], e[4] / 10); s.alive = true; }
      s.sx = e[1]; s.sy = e[2]; s.sang = e[3]; s.slen = e[4] / 10; s.shield = e[6] / 10; s.magnet = e[7] / 10; s.protect = e[8] / 10; s.kills = e[9]; s.snapAt = now;
      if (id !== myId) s.boost = !!e[5];
      seen.add(id);
    }
    for (const [id, s] of cliSnakes) if (!seen.has(id)) { s.alive = false; if (id !== myId) cliSnakes.delete(id); }
    const mine = cliSnakes.get(myId), Y = m.Y;
    if (mine) {
      if (!humans.length) humans = [mine];
      mine.alive = !!Y[0] && seen.has(myId); mine.rank = Y[1]; mine.maxLen = Y[3]; mine.diedAt = Y[4]; if (!mine.alive) mine.kills = Y[2];
    }
    snakes = [...cliSnakes.values()].filter((s) => s.alive);
    cliBoard = { top: list(m.L).slice(0, 5).map((e) => [e[0], cleanName(e[1]) || '?', num(e[2], 50000)]), rk: Y[1], alive: num(m.A, 99), n: num(m.N, 5) };
    if (m.N !== shownN) { shownN = m.N; updateRoom(); }
    if (m.F !== undefined && list(m.F)) { foods = []; for (let i = 0; i < Math.min(m.F.length, 12000); i += 5) foods.push({ x: num(m.F[i], 1e6), y: num(m.F[i + 1], 1e6), h: Math.abs(num(m.F[i + 2], 360)), t: num(m.F[i + 3], 2) | 0, v: num(m.F[i + 4], 100) / 10, ph: (i * 7) % 6 }); }
    if (parts.length > 1200) parts.splice(0, parts.length - 1200);   // nothing else trims while paused
    for (const e of list(m.E).slice(0, 60)) {
      if (e[0] === 'd') { deathFx(num(e[1], 1e6), num(e[2], 1e6), num(e[3], 360)); const p = me(); if (p && Math.hypot(e[1] - p.x, e[2] - p.y) < 700) { shake = Math.max(shake, 7); Snd.boom(); } }
      else if (e[0] === 'm') { msgs.push({ text: String(e[1]).slice(0, 80), color: String(e[2]), t: time, life: +e[3] || 4 }); if (msgs.length > 4) msgs.shift(); }
    }
  }
  function clientStep(dt) {
    time += dt; zone = zoneAt(time);
    const now = performance.now();
    for (const s of cliSnakes.values()) {
      if (!s.alive) continue;
      const mineS = s.id === myId;
      if (mineS && !dbg.auto) {
        controlHuman(s);
        const turn = turnRate(s) * dt;
        s.angle += clamp(angDiff(s.tgt, s.angle), -turn, turn);
      } else s.angle += angDiff(s.sang, s.angle) * Math.min(1, dt * 10);
      const sp = s.boost ? 310 : 170, age = Math.min(0.3, (now - s.snapAt) / 1000);
      s.x += Math.cos(s.angle) * sp * dt; s.y += Math.sin(s.angle) * sp * dt; s.dist += sp * dt;
      const px = s.sx + Math.cos(s.sang) * sp * age, py = s.sy + Math.sin(s.sang) * sp * age;
      if (Math.hypot(px - s.x, py - s.y) > 300) { resetBody(s, px, py, s.sang, s.slen); }
      else { const k = 1 - Math.exp(-dt * (mineS ? 6 : 10)); s.x += (px - s.x) * k; s.y += (py - s.y) * k; }
      const gain = s.slen - s.len;
      s.len += gain * Math.min(1, dt * 8);
      if (mineS && gain > 0.4 && time - sinceEat > 0.06) { sinceEat = time; Snd.eat(); }
      moveBody(s);
      if (s.boost && rnd() < 30 * dt) { const t = s.segs[s.segs.length - 1]; spark(t.x, t.y, s.hue, 1, 70); }
    }
    snakes = [...cliSnakes.values()].filter((s) => s.alive);
    // predicted eating: orbs near any head disappear right away (the host decides who really gets them)
    for (const s of snakes) {
      const er = rad(s) + 9, pr = er * 2.6;
      for (let i = foods.length - 1; i >= 0; i--) {
        const f = foods[i], dx = f.x - s.x, dy = f.y - s.y, d2 = dx * dx + dy * dy;
        if (d2 < pr * pr && d2 > 1) { const d = Math.sqrt(d2); f.x -= dx / d * 380 * dt; f.y -= dy / d * 380 * dt; }
        if (d2 < er * er) { if (s.id === myId && f.t === 0) spark(f.x, f.y, f.h, 3, 90); foods[i] = foods[foods.length - 1]; foods.pop(); }
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.x += q.vx * dt; q.y += q.vy * dt; { const dm = Math.pow(0.96, dt * 60); q.vx *= dm; q.vy *= dm; } q.l -= dt;
      if (q.l <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); }
    }
    if (parts.length > 1200) parts.splice(0, parts.length - 1200);
    shake = Math.max(0, shake - dt * 30); kflash = Math.max(0, kflash - dt * 2.2);
    if (msgs.length && time - msgs[0].t > msgs[0].life) msgs.shift();
    sendIn -= dt;
    const p = me();
    if (sendIn <= 0 && cconn && p) { sendIn = 0.04; cconn.send({ t: 'in', a: Math.round(p.tgt * 1000) / 1000, b: p.boost ? 1 : 0 }); }
  }
  function leaveOnline(silent) {
    const was = online;
    if (joinState) { clearTimeout(joinState.to); joinState.done = true; }
    if (netH) { try { netH.close(); } catch (e) { /* ignore */ } netH = null; }
    conns = []; cconn = null; online = null; roomCode = ''; cliSnakes = new Map(); updateRoom();
    if (was && !silent) { newGame(1, 'endless', true); openMenu(); }
  }
  function onlinePanelTick() {
    const p = me(), ov = $('over');
    if (!p) return;
    if (p.alive) { deadSince = 0; if (!ov.hidden) ov.hidden = true; return; }
    const t = performance.now();
    if (!deadSince) deadSince = t;
    if (ov.hidden && t - deadSince > 1000 && !menuOpen) {
      $('o-title').textContent = 'Eliminated';
      $('o-sub').textContent = `You placed #${p.rank || '?'}. Jump back in!`;
      $('o-l1').textContent = 'Length'; $('o-l2').textContent = 'Eliminations'; $('o-l3').textContent = 'Survived';
      $('o-len').textContent = Math.floor(p.maxLen); $('o-kills').textContent = p.kills;
      const ps = Math.floor(p.diedAt || 0); $('o-time').textContent = ps < 60 ? `${ps}s` : `${Math.floor(ps / 60)}:${String(ps % 60).padStart(2, '0')}`;
      $('best').textContent = `Room ${roomCode}  |  ${playerCount()} players`;
      $('again').textContent = 'Respawn'; ov.hidden = false;
      try { $('again').focus(); } catch (e) { /* ignore */ }
    }
  }

  // ---------- menu ----------
  let pick = 1, menuStep = 1, introHold = false, introTimer = 0, introTick = 0;
  function endIntro() {
    clearTimeout(introTimer); clearInterval(introTick); introHold = false;
    $('intro2p').hidden = true; $('intro-bar').classList.remove('run');
  }
  function showIntro2p() {   // controls card for 5 seconds, match frozen meanwhile, then it hides itself
    endIntro(); introHold = true;
    const bar = $('intro-bar'), t0 = performance.now();
    const T = touchMode || coarse;
    $('intro2p').querySelector('h2').textContent = T ? 'Touch controls' : 'Controls';
    const rows = $('intro2p').querySelectorAll('.p');
    if (rows.length === 2) {
      const mk = (name, c) => `<h3>${name}</h3><div class="r"><span>Turn</span><kbd>&#9664;</kbd><kbd>&#9654;</kbd></div><div class="r"><span>Boost</span><kbd>BOOST</kbd></div>`;
      if (T) { rows[0].innerHTML = mk('Player 1'); rows[1].innerHTML = mk('Player 2'); }
      else {
        rows[0].innerHTML = '<h3>Player 1</h3><div class="r"><span>Turn</span><kbd>A</kbd><kbd>D</kbd></div><div class="r"><span>Boost</span><kbd>W</kbd></div>';
        rows[1].innerHTML = '<h3>Player 2</h3><div class="r"><span>Turn</span><kbd>&larr;</kbd><kbd>&rarr;</kbd></div><div class="r"><span>Boost</span><kbd>&uarr;</kbd></div>';
      }
    }
    $('intro2p').hidden = false; void bar.offsetWidth; bar.classList.add('run');
    $('intro-go').textContent = 'Starting in 5...';
    introTick = setInterval(() => { $('intro-go').textContent = `Starting in ${Math.max(1, Math.ceil(5 - (performance.now() - t0) / 1000))}...`; }, 100);
    introTimer = setTimeout(endIntro, 5000);
  }
  $('intro2p').addEventListener('click', endIntro);
  const nameInput = $('m-name');
  function cleanName(v) { return (typeof v === 'string' ? v : '').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12); }
  function playerName() { return cleanName(profile.name) || 'You'; }
  function saveName() { profile.name = cleanName(nameInput.value); SDK.save(C.SAVE_KEY, profile); }
  nameInput.addEventListener('input', () => { const c = nameInput.value.replace(/[^\p{L}\p{N} _.\-]/gu, ''); if (c !== nameInput.value) nameInput.value = c; profile.name = cleanName(c); });
  nameInput.addEventListener('change', saveName);
  nameInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { saveName(); nameInput.blur(); } });
  nameInput.addEventListener('keyup', (e) => e.stopPropagation());
  // skin picker
  function renderSkinPreviews() { drawSkinPreview($('m-skin-cv'), mySkin()); }
  function openSkins() {
    const grid = $('sk-grid'); grid.innerHTML = '';
    SKINS.forEach((sk, i) => {
      const open = skinOpen(i), b = document.createElement('button');
      b.type = 'button'; b.className = 'sk' + (open ? '' : ' lock') + (mySkin() === i ? ' sel' : ''); b.dataset.i = i;
      b.innerHTML = `<canvas width="240" height="112"></canvas><b>${sk.n}</b><span>${open ? (mySkin() === i ? 'Selected' : 'Unlocked') : sk.t}</span>`;
      grid.appendChild(b); drawSkinPreview(b.querySelector('canvas'), i);
      b.addEventListener('click', () => { if (!open) { Snd.unlock(); Snd.ui(220); return; } profile.skin = i; SDK.save(C.SAVE_KEY, profile); renderSkinPreviews(); openSkins(); Snd.unlock(); Snd.ui(900); });
    });
    const n = SKINS.filter((_, i) => skinOpen(i)).length;
    $('sk-info').textContent = `${n} of ${SKINS.length} unlocked. Play to unlock more.`;
    $('skins').hidden = false;
    const sel = grid.querySelector('.sel'); if (sel) try { sel.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSkins() { $('skins').hidden = true; try { $('m-skin').focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  $('m-skin').addEventListener('click', () => { Snd.unlock(); openSkins(); });
  $('sk-back').addEventListener('click', () => { Snd.unlock(); closeSkins(); });
  $('skins').addEventListener('click', (e) => { if (e.target === $('skins')) closeSkins(); });
  $('skins').addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.code === 'Escape') { e.stopPropagation(); e.preventDefault(); closeSkins(); } });
  $('m-dice').addEventListener('click', () => { nameInput.value = cleanName(NAMES[(rnd() * NAMES.length) | 0]); saveName(); });

  function showStep(n) {
    menuStep = n;
    $('m-step1').hidden = n !== 1; $('m-stepO').hidden = n !== 'O'; $('m-step2').hidden = n !== 2;
    $('m-back').hidden = n === 1;
    $('m-sub').textContent = n === 1 ? 'Eat. Grow. Outlast everyone.' : n === 'O' ? 'Online with friends' : (pick === 3 ? 'Your online room' : pick === 2 ? '2 players, one screen' : 'Play with AI');
    $('m-step2h').textContent = 'Choose your arena';
    const K = (t) => `<kbd>${t}</kbd>`;
    const steer = coarse ? 'Drag to steer. Hold the <b>BOOST</b> button to sprint.' : `<span class="row">${K('Mouse')} steer &nbsp; ${K('Click')} ${K('Space')} boost</span><span class="row">or ${K('A')} ${K('D')} / ${K('&larr;')} ${K('&rarr;')} to turn</span>`;
    $('m-keys').className = 'keys' + (coarse ? '' : ' kb');
    $('m-keys').innerHTML = n === 1 ? (coarse ? 'Pick a mode to begin' : `${K('&uarr;')} ${K('&darr;')} move &nbsp; ${K('Enter')} select &nbsp; ${K('1')} ${K('2')} ${K('3')} quick pick`)
      : n === 'O' ? 'Anyone who enters your code joins your game right away. Up to 5 players; AI snakes fill the arena.'
        : (pick === 2 && coarse ? 'Each player gets half of the screen with their own arrow and BOOST buttons.' : pick === 2 ? `<span class="row"><b>Player 1</b> &nbsp; ${K('A')} ${K('D')} turn &nbsp; ${K('W')} boost</span><span class="row"><b>Player 2</b> &nbsp; ${K('&larr;')} ${K('&rarr;')} turn &nbsp; ${K('&uarr;')} boost</span>` : steer);
    const st = $('m-stats'); st.hidden = !(n === 1 && profile.games > 0);
    st.innerHTML = `<span>BEST <b>${profile.best}</b></span><span>WINS <b>${profile.wins}</b></span><span>GAMES <b>${profile.games}</b></span>`;
    $('m-online').hidden = !C.ONLINE_ENABLED || !window.Net;
    $('m-local').querySelector('.d').textContent = coarse ? 'Split screen with touch buttons for each player' : 'Split screen on a shared keyboard';
    if (n === 1) renderSkinPreviews();
    $('menu').querySelectorAll('.cards').forEach((box) => [...box.querySelectorAll('.card')].filter((el) => !el.hidden).forEach((el, i) => { const k = el.querySelector('kbd'); if (k) k.textContent = i + 1; }));
    if (n !== 'O') setStatus('');
    const first = n === 1 ? $('m-ai') : n === 'O' ? $('m-create') : $('m-zone');
    try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function openMenu() {            // the title screen
    if (menuOpen && !demo) return;
    menuOpen = true;
    if (phase === 'play' && !demo) SDK.gameplayStop();
    $('over').hidden = true; $('pause').hidden = true; $('menu').hidden = false;
    pick = 1; showStep(1);
  }
  function openPause() {
    if (demo || menuOpen) return;
    menuOpen = true; SDK.gameplayStop();
    const lab = online ? `Online room ${roomCode}` : mode === 2 ? '2 players, one screen' : 'Play with AI';
    $('p-info').textContent = `${lab}  -  ${endless() ? 'Infinite space' : 'Danger zone'}`;
    { const p = me(); if (online === 'client' && cconn && p) cconn.send({ t: 'in', a: p.angle, b: 0 }); for (const k in keys) keys[k] = false; ptr.down = false; ptr.boostId = null; ptr.steerId = null; }   // a paused guest stops turning and boosting
    $('p-note').textContent = online === 'client' ? 'The match keeps running for the others. Your snake keeps moving and can still be hit.' : online ? 'The match keeps running for your friends while you are in this menu.' : 'Exiting ends this game and takes you back to the title screen.';
    $('over').hidden = true; $('pause').hidden = false;
    try { $('p-resume').focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closePause() {
    if (!menuOpen || demo) return;
    menuOpen = false; $('pause').hidden = true;
    if (phase === 'play') SDK.gameplayStart(); else if (phase === 'over' && !online) $('over').hidden = false;
  }
  function exitGame() {
    clearTimeout(overTimer); endIntro();
    if (online) leaveOnline(true);
    $('over').hidden = true; $('pause').hidden = true; menuOpen = false;
    newGame(1, 'endless', true); openMenu();
  }
  function startMode(m, a) {
    Snd.unlock(); if (online) leaveOnline(true);
    saveName();
    menuOpen = false; $('menu').hidden = true; $('pause').hidden = true; newGame(m === 3 ? 1 : m, a, false);
    if (m === 3) startHosting();
    if (m === 2) showIntro2p();
  }
  $('menuBtn').addEventListener('click', () => { Snd.unlock(); if (demo) return; if (menuOpen) closePause(); else openPause(); });
  $('m-ai').addEventListener('click', () => { Snd.unlock(); pick = 1; showStep(2); });
  $('m-local').addEventListener('click', () => { Snd.unlock(); pick = 2; showStep(2); });
  $('m-online').addEventListener('click', () => { Snd.unlock(); showStep('O'); });
  $('m-create').addEventListener('click', () => { Snd.unlock(); if (!C.ONLINE_ENABLED || !window.Net || !window.Net.available()) { setStatus('Online play is not available right now.'); return; } pick = 3; showStep(2); });
  $('m-go').addEventListener('click', () => { Snd.unlock(); saveName(); joinRoom($('m-code').value); });
  $('m-code').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { Snd.unlock(); saveName(); joinRoom($('m-code').value); } });
  $('m-code').addEventListener('keyup', (e) => e.stopPropagation());
  $('m-back').addEventListener('click', () => showStep(menuStep === 2 && pick === 3 ? 'O' : 1));
  $('m-zone').addEventListener('click', () => startMode(pick, 'zone'));
  $('m-endless').addEventListener('click', () => startMode(pick, 'endless'));
  $('p-resume').addEventListener('click', closePause);
  $('p-exit').addEventListener('click', exitGame);
  $('exitBtn').addEventListener('click', exitGame);
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.card, .big2, .backlink, #m-go, #m-dice, #again, #exitBtn')) { Snd.unlock(); Snd.ui(780); } });

  // keyboard navigation for the title and pause menus (laptop friendly)
  function menuKeys(e) {
    const title = demo && menuOpen && !$('menu').hidden, pause = !$('pause').hidden;
    if (!title && !pause) return false;
    const act = document.activeElement, typing = act && act.tagName === 'INPUT';
    const list = [...(title ? $('menu') : $('pause')).querySelectorAll('.card, .big2')].filter((el) => el.offsetParent !== null);
    if (e.code === 'Escape' && title) { if (menuStep !== 1) { showStep(menuStep === 2 && pick === 3 ? 'O' : 1); Snd.ui(480); } return true; }
    if (typing) return false;
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'Tab') {
      e.preventDefault(); const i = list.indexOf(act), d = (e.code === 'ArrowUp' || (e.code === 'Tab' && e.shiftKey)) ? -1 : 1;
      list[(i + d + list.length) % list.length].focus(); Snd.ui(560); return true;
    }
    if (title && /^Digit[1-3]$/.test(e.code)) { const c = list.filter((el) => el.classList.contains('card'))[+e.code[5] - 1]; if (c) { e.preventDefault(); c.click(); } return true; }
    if (title && e.code === 'Backspace' && menuStep !== 1) { showStep(menuStep === 2 && pick === 3 ? 'O' : 1); return true; }
    return false;
  }

  // ---------- input events ----------
  function inBoost(e) { return Math.hypot(e.clientX - (W - 70), e.clientY - (H - 80)) < 62; }
  cv.addEventListener('pointerdown', (e) => {
    Snd.unlock();
    if (e.pointerType === 'touch') touchMode = true;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (e.pointerType === 'touch' && mode === 2 && !menuOpen && !demo) {
      const h = tpHit(e); if (h) { tpIds.set(e.pointerId, h); tp[h.i][h.k] = 1; }
      return;
    }
    if (e.pointerType === 'touch') {
      if (inBoost(e) && ptr.boostId === null) { ptr.boostId = e.pointerId; return; }
      if (ptr.steerId === null) ptr.steerId = e.pointerId;
    } else ptr.down = true;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.active = true;
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && e.pointerId !== ptr.steerId) return;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.active = true;
  });
  const up = (e) => {
    const th = tpIds.get(e.pointerId); if (th) { tp[th.i][th.k] = 0; tpIds.delete(e.pointerId); }
    if (e.pointerId === ptr.boostId) ptr.boostId = null;
    if (e.pointerId === ptr.steerId) ptr.steerId = null;
    if (e.pointerType !== 'touch') ptr.down = false;
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', () => { tpClear(); ptr.down = false; ptr.boostId = null; ptr.steerId = null; for (const k in keys) keys[k] = false; });

  const GAME_KEYS = ['KeyA', 'KeyD', 'KeyW', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'ShiftLeft', 'ShiftRight'];
  window.addEventListener('keydown', (e) => {
    Snd.unlock();
    if (!$('skins').hidden) { if (e.code === 'Escape') closeSkins(); return; }
    if (menuKeys(e)) return;
    if (e.code === 'Escape') { if (demo) return; if (menuOpen) closePause(); else openPause(); return; }
    if (menuOpen) return;
    if (GAME_KEYS.includes(e.code)) { keys[e.code] = true; if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); }
    if ((phase === 'over' || online) && !$('over').hidden && (e.code === 'Enter' || e.code === 'Space')) restart();
  });
  window.addEventListener('keyup', (e) => { if (GAME_KEYS.includes(e.code)) keys[e.code] = false; });

  $('again').addEventListener('click', () => { Snd.unlock(); restart(); });
  const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 010 7M18.500 5.500a9 9 0 010 13"/></svg>';
  const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4z" fill="currentColor"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';
  function soundButton() { $('sound').innerHTML = (profile.muted || SDK.sdkMute) ? ICON_OFF : ICON_ON; }
  $('sound').addEventListener('click', () => { Snd.unlock(); profile.muted = !profile.muted; soundButton(); SDK.save(C.SAVE_KEY, profile); });
  SDK.onMute = soundButton;

  document.addEventListener('visibilitychange', () => {
    paused = document.hidden;
    if (paused) SDK.gameplayStop(); else if (phase === 'play' && !menuOpen && !demo) SDK.gameplayStart();
  });

  function resize() {
    dpr = Math.min(dprCap, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    redraw = true;   // resizing clears the canvas
  }
  window.addEventListener('resize', resize);

  // ---------- main loop ----------
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!last) last = now;
    const d = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    if (paused || adPaused || (frozen() && !redraw)) return;
    redraw = false;
    // adaptive resolution: if the machine cannot keep up, render fewer pixels
    emaDt += (d - emaDt) * 0.05;
    if (now - lastAdapt > 2500 && emaDt > 0.024 && dprCap > 1) { dprCap = Math.max(1, Math.min(dprCap, dpr) - 0.25); lastAdapt = now; resize(); }
    if (online === 'client') clientStep(d);
    else if (!frozen() && !introHold) {
      const n = Math.max(1, Math.ceil(d / 0.02)), dt = d / n;   // sub-step only when a frame took long
      for (let i = 0; i < n; i++) step(dt);
    }
    const kc = 1 - Math.exp(-d * (demo ? 4 : 20)), kz = 1 - Math.exp(-d * 2);
    for (const h of humans) {
      const f = demo ? (lead || h) : (h.alive ? h : (anyHumanAlive() ? humans.find((o) => o.alive) : (lead || h)));
      const c = h.cam;
      c.x += (f.x - c.x) * kc; c.y += (f.y - c.y) * kc;
      c.z += (clamp(1 - (f.len - 12) * 0.0011, 0.5, 1) - c.z) * kz;
    }
    if (online) onlinePanelTick();
    render(now);
  }

  // ---------- start ----------
  async function start() {
    resize();
    await SDK.init();
    if (SDK.device) { coarse = SDK.device === 'mobile' || SDK.device === 'tablet'; touchMode = coarse; }   // CrazyGames asks games to use its device info
    SDK.loadingStart();
    const saved = SDK.load(C.SAVE_KEY);
    if (saved) {
      profile.best = Number(saved.best) || 0; profile.wins = Number(saved.wins) || 0;
      profile.games = Number(saved.games) || 0; profile.kills = Number(saved.kills) || 0; profile.skin = Number(saved.skin) || 0; profile.muted = !!saved.muted; profile.name = cleanName(saved.name);
    }
    soundButton(); nameInput.value = profile.name; if (!skinOpen(profile.skin)) profile.skin = 0;
    if (C.START_MENU) { newGame(1, 'endless', true); openMenu(); }
    else newGame(1, 'zone', false);
    SDK.loadingStop();
    requestAnimationFrame(frame);
    const rm = SDK.inviteParam('room') || (location.search.match(/[?&]room=([A-Za-z0-9]{4,6})/) || [])[1];
    if (rm && C.START_MENU && C.ONLINE_ENABLED) { showStep('O'); $('m-code').value = rm.toUpperCase(); joinRoom(rm); }
    else if (C.ONLINE_ENABLED && C.START_MENU && SDK.instant() && window.Net && window.Net.available()) { pick = 3; startMode(3, 'zone'); }   // CrazyGames "Instant Multiplayer": straight into a new private room
    SDK.onJoinRoom((q) => { const c = q && (q.room || q.roomName || q.roomId); if (c && C.ONLINE_ENABLED) { if (online) leaveOnline(true); menuOpen = true; $('menu').hidden = false; showStep('O'); $('m-code').value = String(c).toUpperCase(); joinRoom(c); } });
  }
  start();
})();
