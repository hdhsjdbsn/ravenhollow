'use strict';
// =====================================================================================================================
// Co-op (2026-12-29): two to four Penitents, each on their own screen, in one dungeon.
//
//  Every player runs the whole game around their own hero: camera, HUD, skills, pack and loot stay as they are alone.
//  * The HOST moves the monsters. Guests show "puppets" that follow the host's snapshots and events (Monster.net).
//  * A blow against a hero is settled on that hero's own machine, so dodging feels the same for everyone.
//  * A blow against a monster is worked out by whoever strikes it; the guest's result is sent to the host, who applies it.
//  * A death is announced by the host; each machine then gives its own player experience and its own loot.
//  * Other heroes are RemoteHero objects: drawn, targeted by monsters, never simulated. Their skills are cast again here
//    as pure theatre (ghost()): all of the light, none of the damage.
//  * The party travels together. Who falls can be raised by a companion standing over them.
// The wire itself is in coopnet.js.
// =====================================================================================================================
const COOP = {
  PROTO: 1, MAX: 4, on: false, host: false, id: 0, me: null, code: '', room: null, up: null,
  remotes: new Map(), links: new Map(), byNid: new Map(), nid: 1, sid: 1, shared: new Map(),
  epoch: 0, lvOK: false, here: false, moving: false, queue: Promise.resolve(), mySeeds: null, trav: null,
  inMon: 0, mute: 0, replay: 0, auth: 0, isGhost: false, sendT: 0, pend: null, wipeT: 0, rev: null, down: null,
  get guest() { return this.on && !this.host; },
  get party() { return this.on && this.remotes.size > 0; },
};
const COOP_COL = ['#f0c060', '#7ab8ff', '#8fd070', '#d08cf0'];
const COOP_RGB = [[1.0, 0.72, 0.28], [0.35, 0.62, 1.0], [0.45, 0.85, 0.35], [0.8, 0.45, 1.0]];
const cNum = (v, d = 0) => typeof v === 'number' && isFinite(v) ? v : d;
const cR = (v, k = 100) => Math.round(v * k) / k;
const cName = n => String(n || 'Penitent').replace(/[^\p{L}\p{N} '\-]/gu, '').slice(0, 18) || 'Penitent';
const cNow = () => performance.now();

// run something with the local hero as THE hero (the host lends that place to whoever a monster is after)
function asMe(fn) { const h = WORLD.hero; if (h === COOP.me || !COOP.me) return fn(); WORLD.hero = COOP.me; try { return fn(); } finally { WORLD.hero = h; } }
// run something for show only: no damage, no shoving, no shaking of this player's screen
function ghost(fn) {
  if (COOP.isGhost) return fn();
  const fz = FX.freeze, sh = R3.camShake || 0, n = FIRE.stars.length, keep = [];
  for (const m of WORLD.monsters) if (m.alive) keep.push([m, m.x, m.z, m.stun, m.slow, m.freeze, m.hp]);
  COOP.isGhost = true;
  try { return fn(); } finally {
    COOP.isGhost = false; FX.freeze = fz; R3.camShake = Math.max(sh, Math.min(R3.camShake || 0, 0.15));
    for (const [m, x, z, st, sl, fr, hp] of keep) { m.x = x; m.z = z; m.stun = st; m.slow = sl; m.freeze = fr; m.hp = hp; }
    for (let i = n; i < FIRE.stars.length; i++) { const s = FIRE.stars[i], land = s.land; s.land = () => ghost(land); }
  }
}

// ---------------------------------------------------------------- the other heroes
class RemoteHero extends Hero {
  constructor(info) {
    super('penitent', cName(info.n));
    this.remote = true; this.pid = info.p; this.col = COOP_COL[info.p % 4]; this.rgb = COOP_RGB[info.p % 4];
    this.lvl = cNum(info.l, 1); this.maxHp = 50; this.hp = 50; this.fire = 1; this.ep = -1; this.seq = -1; this.vs = 0;
    this.setGear(info.g);
  }
  setGear(g) {
    this.gear = (Array.isArray(g) ? g : []).slice(0, 6).filter(l => l && typeof l.s === 'string' && (!window.SET_LIST || SET_LIST.includes(HSET + '_' + l.s)) && /^[a-z0-9_]+$/.test(l.s))
      .map(l => ({ set: HSET + '_' + l.s, tint: Array.isArray(l.t) ? l.t.slice(0, 3).map(v => cNum(v, 1)) : null }));
    if (this.vis) this.refreshGear();
  }
  gearLayers() { return this.gear || []; }
  gainXp() { } die() { } addBuff() { } applyDot() { }
  // a hero state from the wire
  take(a, ep) {
    const [, x, z, rot, vs, hp, mh, lvl, fl, seq, anim, dur, fire] = a;
    const first = this.ep !== ep; this.ep = ep;
    this.tx = cNum(x); this.tz = cNum(z); this.trot = cNum(rot); this.vs = cNum(vs);
    if (cNum(hp) < this.hp - 1 && !first && this.vis && COOP.here) { this.vis.flash = 0.8; fxBlood(this.x, 1.0, this.z, 5); }
    this.hp = cNum(hp); this.maxHp = Math.max(1, cNum(mh, 1)); this.lvl = cNum(lvl, 1); this.fire = cNum(fire, 1);
    const alive = !!(fl & 1), was = this.alive; this.alive = alive;
    if (was && !alive && !first) { this.action = null; this.whirl = null; if (this.vis) this.vis.play('death', 1, true); SFX.play('heroDie', { x: this.x, z: this.z }); }
    if (!was && alive && this.vis) this.vis.play('idle', 1, true);
    if (first) { this.x = this.tx; this.z = this.tz; this.rot = this.trot; if (this.vis) this.vis.cur = this.rot; if (!alive && this.vis) { this.vis.play('death', 0.1, true); } }
    if (seq !== this.seq) {
      this.seq = seq;
      if (alive && !this.action && this.vis && typeof anim === 'string' && anim !== 'walk' && anim !== 'idle' && this.vis.has(anim)) {
        this.act = { t: 0, dur: clamp(cNum(dur, 0.5), 0.05, 3) };
        this.vis.anim = this.vis.req = anim; this.vis.t = 0; this.vis.dur = this.act.dur; this.vis.trailF = -1;
        if (/^attack/.test(anim)) SFX.play('swing', { x: this.x, z: this.z, vol: 0.45, delay: this.act.dur * 0.35 });
      }
    }
  }
  update(dt) {
    if (this.tx === undefined) return;
    const k = 1 - Math.exp(-dt * 14), dx = this.tx - this.x, dz = this.tz - this.z;
    if (dx * dx + dz * dz > 16) { this.x = this.tx; this.z = this.tz; } else { this.x += dx * k; this.z += dz * k; }
    if (!this.whirl) this.rot += angDiff(this.rot, this.trot) * k;
    if (this.action) {   // one of their skills, replayed here
      this.actT += dt;
      if (!this.actFired && this.actT >= this.actDur * (this.actFireAt ?? 0.45)) { this.actFired = true; const f = this.action.fire; if (f) ghost(f); }
      if (this.actT >= this.actDur) this.action = null;
    }
    if (this.act) { this.act.t += dt; if (this.act.t >= this.act.dur) this.act = null; }
    if (this.vis) {
      const walk = this.vs > 0.35;
      if (this.alive && !this.action && !this.act) this.vis.play(walk ? 'walk' : 'idle');
      this.vis.update(dt, this.alive && walk ? this.vs : 0);
      this.vis.obj.visible = this.ep === COOP.epoch;
    }
    this.syncVisual();
  }
  // hangs in the scene while the party is on one floor
  show() {
    if (!WORLD.root) return;
    if (!this.vis) this.rebuildVisual();
    for (const l of this.gear) if (!SETS[l.set]) loadSet(l.set).catch(() => { });
    if (this.vis.obj.parent !== WORLD.root) WORLD.root.add(this.vis.obj);
    if (!this.lamp) this.lamp = { x: 0, y: 1.5, z: 0, color: [1, 0.7, 0.4], intensity: 0, radius: 6, flicker: 0.12, priority: 6, transient: true, noShadow: true };
    if (!R3.lightSources.has(this.lamp)) addLight(this.lamp);
    const la = (LOOK[WORLD.depth === 0 ? 'town' : WORLD.level.zoneName] || LOOK.abbey).lantern;
    this.lamp.color = [la[0], la[1], la[2]]; this.lamp._c = null; this.lamp.x = this.x + 0.3; this.lamp.z = this.z + 0.3;
    this.lamp.intensity = this.ep === COOP.epoch ? la[3] * 0.55 * this.fire * (this.alive ? 1 : 0.3) : 0; this.lamp.radius = la[4] * 0.9;
  }
  gone() { this.removeVisual(); if (this.lamp) removeLight(this.lamp); if (this.plate) this.plate.remove(); if (this.whirl && this.whirl.fx) removeLight(this.whirl.fx.light); }
}
const coopHere = () => { const l = []; if (COOP.me) l.push(COOP.me); for (const R of COOP.remotes.values()) if (R.ep === COOP.epoch) l.push(R); return l; };
const myGear = () => COOP.me.gearLayers().map(l => ({ s: l.set.slice(HSET.length + 1), t: l.tint || null }));
const myInfo = () => ({ p: COOP.id, n: COOP.me.name, l: COOP.me.lvl, g: myGear() });

// ---------------------------------------------------------------- sending
const toHost = (...m) => { if (COOP.up) COOP.up.push(...m); };
// host: to every guest standing on this floor / to every guest, but not to `not`
const toHere = (...m) => { for (const [, L] of COOP.links) if (L.ep === COOP.epoch) L.push(...m); };
const toAll = (not, ...m) => { for (const [pid, L] of COOP.links) if (pid !== not) L.push(...m); };
// something this player did that the others should see too
function tellAll(...m) { if (!COOP.party) return; if (COOP.host) toAll(-1, 'by', 0, ...m); else toHost('by', COOP.id, ...m); }

// ---------------------------------------------------------------- host: monsters on the wire
function coopScale() { return 1 + 0.6 * COOP.remotes.size; }
function coopRescale() {
  const mul = COOP.on ? coopScale() : 1;
  for (const m of WORLD.monsters) if (!m.net && (m.cm || 1) !== mul) { const k = mul / (m.cm || 1); m.maxHp = Math.round(m.maxHp * k); if (m.alive) m.hp = Math.max(1, m.hp * k); m.cm = mul; }
}
function monOut(m) {
  return { n: m.nid, i: m.id, x: cR(m.x), z: cR(m.z), r: cR(m.rot), h: Math.ceil(m.hp), mh: m.maxHp, d: m.dmg, a: m.armor, t: m.tohit, xp: m.xpVal, l: m.mlvl, s: m.speed, e: m.elem, rs: m.res,
    c: m.champion ? { name: m.champion.name, mods: m.champion.mods, glow: m.champion.glow } : 0, mn: m.minion ? 1 : 0, q: m.aseq || 0, ag: m.aggro ? 1 : 0 };
}
function monIn(d) {
  if (!d || !MONSTERS[d.i]) return null;
  const ch = d.c && Array.isArray(d.c.mods) ? { name: String(d.c.name), mods: d.c.mods.filter(k => CHAMPION_MODS[k]), glow: Array.isArray(d.c.glow) ? d.c.glow.map(v => cNum(v)) : null } : null;
  const m = new Monster(d.i, WORLD.depth, { champion: ch, minion: !!d.mn });
  Object.assign(m, { net: true, nid: d.n, x: cNum(d.x), z: cNum(d.z), rot: cNum(d.r), hp: cNum(d.h, 1), maxHp: Math.max(1, cNum(d.mh, 1)), armor: cNum(d.a), tohit: cNum(d.t), xpVal: cNum(d.xp), mlvl: cNum(d.l, 1), speed: cNum(d.s, 1), aseq: d.q, aggro: !!d.ag });
  if (Array.isArray(d.d)) m.dmg = [cNum(d.d[0]), cNum(d.d[1])];
  if (d.e && typeof d.e === 'object') m.elem = d.e;
  if (d.rs && typeof d.rs === 'object') m.res = Object.assign(m.res, d.rs);
  m.tx = m.x; m.tz = m.z; m.trot = m.rot; coopBase(m);
  m.syncVisual(); m.vis.cur = m.rot;
  WORLD.monsters.push(m); COOP.byNid.set(m.nid, m);
  return m;
}
// what the guest last knew of a puppet; whatever the player's blows change after this is sent to the host
function coopBase(m) { m._h0 = m.hp; m._x0 = m.x; m._z0 = m.z; m._s0 = [m.stun, m.slow, m.freeze, m.burn, m.poison, m.vigStag || 0]; }

function hitShow(m, big) {
  if (!m.vis) return; m.vis.flash = Math.max(m.vis.flash, big ? 1 : 0.6);
  if (m.T.undead && m.T.model === 'skeleton') { fxBoneChips(m.x, 1.0, m.z, 4); SFX.play('hitBone', { x: m.x, z: m.z, vol: 0.5 }); }
  else if (m.T.model === 'golem') { fxSparks(m.x, 1, m.z, 5, [0.8, 0.7, 0.6]); SFX.play('hitStone', { x: m.x, z: m.z, vol: 0.5 }); }
  else if (m.T.model === 'wraith') fxBurst(m.x, 1, m.z, [0.4, 0.6, 1], 6, 1.5, 0.1, 0.5);
  else { fxBlood(m.x, 1.0, m.z, big ? 12 : 6); SFX.play('hitFlesh', { x: m.x, z: m.z, vol: 0.5 }); }
}
// host: a guest's blow arrives
function remoteHit(R, a) {
  const [, nid, d, dx, dz, st, sl, fr, bu, bd, po, pd, sg] = a, m = COOP.byNid.get(nid);
  if (!m || !m.alive || !R) return;
  const dm = cNum(d);
  m.hp = Math.min(m.maxHp, m.hp - dm);
  if (dm > 0) hitShow(m, dm > m.maxHp * 0.15);
  if (cNum(st) > m.stun) { m.stun = Math.min(6, st); m.action = null; if (m.vis && m.hp > 0) m.vis.play('hit', 0.28, true); }
  if (cNum(sl) > m.slow) m.slow = Math.min(10, sl);
  if (cNum(fr) > m.freeze) m.freeze = Math.min(10, fr);
  if (cNum(bu) > m.burn) { m.burn = Math.min(10, bu); m.burnDps = cNum(bd); }
  if (cNum(po) > m.poison) { m.poison = Math.min(10, po); m.poisonDps = cNum(pd); }
  if (cNum(sg) > (m.vigStag || 0)) m.vigStag = Math.min(2, sg);
  const kx = clamp(cNum(dx), -3, 3), kz = clamp(cNum(dz), -3, 3);
  if (Math.hypot(kx, kz) > 0.05 && !m.boss) for (let i = 0; i < 6; i++) moveWithCollision(m, kx / 6, kz / 6);
  if (!m.aggro) { m.aggro = true; alertPack(m); }
  if (!m.action && m.dist(R) < 9) { m.tgt = R; m.tgtT = 2; }
  if (m.hp <= 0) m.die(R);
}
// host: who is this monster after? whoever is nearest, but it does not change its mind halfway through a blow
function pickTarget(m, dt) {
  const all = coopHere(); let t = m.tgt;
  const ok = t && t.alive && all.includes(t);
  if (ok && (m.action || m.charge)) return t;
  m.tgtT = (m.tgtT || 0) - dt;
  if (!ok || m.tgtT <= 0) {
    m.tgtT = 0.4; let best = null, bd = 1e9;
    for (const h of all) if (h.alive) { const d = m.dist(h); if (d < bd) { bd = d; best = h; } }
    if (!best) best = COOP.me;
    if (!ok || m.dist(t) > bd * 1.35 + 0.3) t = best;
  }
  return (m.tgt = t);
}

// ---------------------------------------------------------------- guest: a puppet lives from what the host tells
function puppetUpdate(m, dt) {
  const near = m.dist(WORLD.hero) < 24;
  m.vis && (m.vis.obj.visible = near);
  m.tickStatus(dt);
  if (m.tx !== undefined) {
    const dx = m.tx - m.x, dz = m.tz - m.z, ox = m.x, oz = m.z, k = 1 - Math.exp(-dt * 11);
    if (dx * dx + dz * dz > 9) { m.x = m.tx; m.z = m.tz; } else { m.x += dx * k; m.z += dz * k; }
    m._x0 += m.x - ox; m._z0 += m.z - oz;
    const v = dt > 0 ? Math.hypot(m.x - ox, m.z - oz) / dt : 0; m.pv = (m.pv || 0) + (Math.min(v, 8) - (m.pv || 0)) * Math.min(1, dt * 9);
    m.rot += angDiff(m.rot, m.trot) * k;
  }
  if (!m.vis) return;
  if (m.stun > 0 || m.freeze > 2) { m.vis.update(dt, 0); m.syncVisual(); return; }
  if (m.action) { m.actT += dt * (m.freeze > 0 ? 0.3 : 1); if (m.actT >= m.actDur) m.action = null; }
  if (!m.action) m.vis.play(m.pv > 0.3 ? 'walk' : 'idle');
  m.vis.update(dt * (m.freeze > 0 ? 0.35 : 1), m.pv || 0);
  m.syncVisual();
}
// guest: a snapshot of the monsters near the party
function monSnap(list) {
  const now = cNow();
  for (const a of list) {
    const m = COOP.byNid.get(a[0]); if (!m || !m.alive) continue;
    const g = i => cNum(a[i]) / 100;
    m.tx = g(1); m.tz = g(2); m.trot = g(3);
    const hold = now - (m._hitT || -1e9) < 350, hp = cNum(a[4]), fl = a[5] | 0;
    if (hp < m.hp - 0.6 && !hold) hitShow(m, m.hp - hp > m.maxHp * 0.15);
    if (hold) m.hp = Math.min(m.hp, hp);
    else {
      m.hp = hp; const st = g(7);
      if (st > m.stun + 0.05 && m.stun <= 0 && m.vis) m.vis.play('hit', 0.28, true);
      m.stun = st; m.slow = g(8); m.freeze = g(9); m.burn = g(10); m.poison = g(11); m.vigStag = g(12);
    }
    m.aggro = !!(fl & 1);
    if (m.action && a[6] === m.aseq && !(fl & 2) && m.actT > 0.3) m.action = null;   // broken off
    const x = m.x, z = m.z; coopBase(m); m._x0 = x; m._z0 = z;
  }
}
// guest, end of frame: send what this player's blows did
function guestHits() {
  for (const m of WORLD.monsters) {
    if (!m.net) { // something this machine made up by itself (an ambush, a thing in a coffin): ask the host for a real one
      if (m.alive && !m.ask) { m.ask = 1; if (COOP.here) toHost('want', m.id, cR(m.x), cR(m.z)); }
      m.removeVisual(); continue;
    }
    if (!m.alive) continue;
    const d = m._h0 - m.hp, s = m._s0, vs = m.vigStag || 0, more = (v, i) => v > s[i] + 0.05 ? cR(v) : 0;
    const st = more(m.stun, 0), sl = more(m.slow, 1), fr = more(m.freeze, 2), bu = more(m.burn, 3), po = more(m.poison, 4), sg = more(vs, 5);
    if (Math.abs(d) > 0.01 || st || sl || fr || bu || po || sg) {
      m._hitT = cNow();
      toHost('hit', m.nid, cR(d), cR(m.x - m._x0), cR(m.z - m._z0), st, sl, fr, bu, bu ? cR(m.burnDps) : 0, po, po ? cR(m.poisonDps) : 0, sg);
    }
    if (m.hp < 1) m.hp = 1;      // it falls when the host says so
    coopBase(m);
  }
  // the blows announced on the floor: each lands on this player's own terms
  for (const T of VIG.tele) if (T.net && !T.done && T.t >= T.dur) vResolveBlow(T.owner, T, COOP.me);
  if (WORLD.monsters.some(m => !m.net)) WORLD.monsters = WORLD.monsters.filter(m => m.net);
}

// ---------------------------------------------------------------- the game, wrapped
{
  // --- monsters
  const _mu = Monster.prototype.update;
  Monster.prototype.update = function (dt) {
    if (!COOP.on || !this.alive) return _mu.call(this, dt);
    if (this.net) return puppetUpdate(this, dt);
    if (!COOP.party) return _mu.call(this, dt);
    const h = WORLD.hero, f = WORLD.flow, t = pickTarget(this, dt);
    WORLD.hero = t; if (t.remote) WORLD.flow = t.flow || f;
    COOP.inMon++;
    try { _mu.call(this, dt); } finally { COOP.inMon--; WORLD.hero = h; WORLD.flow = f; }
  };
  const _sa = Monster.prototype.startAction;
  Monster.prototype.startAction = function (anim, dur) {
    _sa.apply(this, arguments);
    if (COOP.party && COOP.host && this.nid) { this.aseq = (this.aseq || 0) + 1; toHere('act', this.nid, this.aseq, anim, cR(dur), cR(this.rot)); }
  };
  const _am = Monster.prototype.attackMelee;
  Monster.prototype.attackMelee = function (H) {
    const n = VIG.tele.length; _am.call(this, H);
    if (COOP.party && COOP.host && this.nid && VIG.tele.length > n) { const T = VIG.tele[VIG.tele.length - 1]; toHere('tele', this.nid, cR(T.r), cR(T.half), cR(T.dur), cR(T.track)); }
  };
  const _gr = Monster.prototype.growl;
  Monster.prototype.growl = function () { _gr.call(this); if (COOP.party && COOP.host && this.nid) toHere('gr', this.nid); };
  const _dot = Actor.prototype.applyDot;
  Actor.prototype.applyDot = function (n, kind) { if (this.net && COOP.guest) return; _dot.call(this, n, kind); };
  const _die = Monster.prototype.die;
  Monster.prototype.die = function (src, kind) {
    if (!COOP.on) return _die.call(this, src, kind);
    if (!this.alive || (this.net && !COOP.auth)) return;
    COOP.mute++; const b = this.burn > 0 ? 1 : 0;
    try { asMe(() => _die.call(this, src, kind)); } finally { COOP.mute--; }
    if (COOP.host && this.nid) toHere('die', this.nid, src === COOP.me ? 0 : src && src.remote ? src.pid : -1, cR(this.x), cR(this.z), b);
  };
  // every blow settles at home: the target of a monster may be somebody else's hero
  const vrb = vResolveBlow;
  vResolveBlow = function (m, T, H) { return COOP.on ? asMe(() => vrb(m, T, COOP.me)) : vrb(m, T, H); };

  // --- damage
  const _ad = applyDamage;
  applyDamage = function (t, dmg, src, opts = {}) {
    if (!COOP.on) return _ad(t, dmg, src, opts);
    if (COOP.isGhost || (src && src.remote)) return 0;
    if (t.remote) { if (COOP.host && src instanceof Monster && src.nid) { const L = COOP.links.get(t.pid); if (L) L.push('ad', src.nid, dmg, { knock: opts.knock, stun: opts.stun }); } return 0; }
    if (COOP.replay && t instanceof Monster) return 0;
    return asMe(() => _ad(t, dmg, src, opts));
  };
  const _mh = monsterHits;
  monsterHits = function (m, H) {
    if (H.remote) { const L = COOP.links.get(H.pid); if (COOP.host && L && m.nid) L.push('mh', m.nid); return; }
    return COOP.on ? asMe(() => _mh(m, H)) : _mh(m, H);
  };
  const _hh = heroHits;
  heroHits = function (H, m, opts) { if (H.remote || COOP.isGhost) return !!m.alive; return _hh(H, m, opts); };
  const _ph = projHit;
  projHit = function (p, t) { if (p.owner && p.owner.remote) return; return _ph(p, t); };
  const _pi = projImpact;
  projImpact = function (p, t) { if (p.owner && p.owner.remote) return ghost(() => _pi(p, t)); return _pi(p, t); };
  const _sp = spawnProjectile;
  spawnProjectile = function (kind, owner, x, z, angle, dmg, opts = {}) {
    if (COOP.party && COOP.host && COOP.inMon && owner.nid) toHere('proj', kind, owner.nid, cR(x), cR(z), cR(angle, 1000), dmg, { y: opts.y });
    return _sp(kind, owner, x, z, angle, dmg, opts);
  };
  const _se = spawnEffect;
  spawnEffect = function (kind, x, z, o = {}) {
    if (!COOP.on) return _se(kind, x, z, o);
    if ((COOP.isGhost || COOP.replay) && kind === 'firewall') return { kind, x, z, t: 0, o };
    if (COOP.party && COOP.host && COOP.inMon && !COOP.mute && o.owner && o.owner.nid) toHere('eff', kind, cR(x), cR(z), o.owner.nid, { r: o.r, col: o.col, dmg: o.dmg, sound: o.sound, burn: o.burn, delay: o.delay });
    COOP.mute++; try { return asMe(() => _se(kind, x, z, o)); } finally { COOP.mute--; }
  };
  // a monster's bolt also stops at the other heroes (they settle the hit themselves)
  const _upj = updateProjectiles;
  updateProjectiles = function (dt) {
    if (COOP.party) for (const p of WORLD.projectiles) if (p.team === 'monster') for (const R of COOP.remotes.values()) if (R.alive && R.ep === COOP.epoch && Math.hypot(R.x - p.x, R.z - p.z) < R.radius + p.radius * 0.8) p.life = 0;
    _upj(dt);
  };
  // --- screen, sound and speech belong to this player
  const _pl = SFX.play; SFX.play = function (n, o) { return COOP.on ? asMe(() => _pl.call(SFX, n, o)) : _pl.call(SFX, n, o); };
  const _fs = fxScreen; fxScreen = function () { if (!COOP.isGhost) _fs.apply(null, arguments); };
  const _vb = vibrate; vibrate = function () { if (!COOP.isGhost) _vb.apply(null, arguments); };
  const _rb = rumble; rumble = function () { if (!COOP.isGhost) _rb.apply(null, arguments); };
  const _msg = UI.msg; UI.msg = function (text, color, big, item) { _msg(text, color, big, item); if (COOP.party && COOP.host && COOP.inMon && !COOP.mute) toHere('msg', text, color || '', big ? 1 : 0); };
  const _pv = playVoice; playVoice = function (id, o = {}) { if (COOP.party && COOP.host && COOP.inMon && !COOP.mute) toHere('voc', id, { duck: o.duck, verb: o.verb }); return _pv(id, o); };
  // --- skills: tell the others, who play them again for show
  for (const id in SKILLS) {
    const c = SKILLS[id].cast;
    SKILLS[id].cast = function (H, aim, r) {
      if (COOP.party && H === COOP.me) tellAll('cast', id, r, cR(aim.angle, 1000), cR(H.x), cR(H.z), aim.target ? cR(aim.target.x) : null, aim.target ? cR(aim.target.z) : null, cR(H.atkSpeed), cR(H.castSpeed));
      return c.call(this, H, aim, r);
    };
  }
  const _ha = Hero.prototype.startAction;
  Hero.prototype.startAction = function () { _ha.apply(this, arguments); this.nseq = (this.nseq || 0) + 1; };
  const _rg = Hero.prototype.refreshGear;
  Hero.prototype.refreshGear = function () { _rg.apply(this, arguments); if (COOP.party && this === COOP.me) tellAll('gear', myGear()); };

  // --- chests, barrels, shrines: opened for everybody, everybody finds their own
  const _uo = useObject;
  useObject = function (o) {
    if (!COOP.on || o.used) return _uo(o);
    COOP.mute++; try { _uo(o); } finally { COOP.mute--; }
    if (COOP.party && o.used) tellAll('use', WORLD.objects.indexOf(o), COOP.epoch);
  };
  COOP.replayUse = function (o) {
    if (!o || o.used) return;
    if (o.type === 'shrine' && o.kind === 'altar') { o.used = true; SFX.play('shrine', { x: o.x, z: o.z }); fxBurst(o.x, 1, o.z, [0.8, 0.05, 0.05], 40, 2, 0.12, 1); return; }
    const n = WORLD.monsters.length; COOP.mute++; COOP.replay++;
    try { _uo(o); } finally { COOP.mute--; COOP.replay--; }
    for (const m of WORLD.monsters.splice(n)) m.removeVisual();      // the one who opened it already woke what was inside
  };

  // --- a thing laid down is there for all; the host decides who picked it up first
  coopShareDrop = function (d) {
    if (!COOP.party || !d) return;
    d.share = COOP.id + ':' + (COOP.sid++); if (COOP.host) COOP.shared.set(d.share, 1);
    tellAll('drop', d.share, d.it, cR(d.x), cR(d.z), COOP.epoch);
  };
  const _pd = pickupDrop;
  pickupDrop = function (d) {
    if (!COOP.on || !d.share) return _pd(d);
    const H = COOP.me;
    if (!H.inv.includes(null) && d.it.kind !== 'gold') return _pd(d);      // full: the usual complaint, and it stays where it is
    if (COOP.host) { if (!COOP.shared.delete(d.share)) { removeDrop(d); return false; } toAll(-1, 'took', d.share); d.share = null; return _pd(d); }
    if (!d.claim || cNow() - d.claim > 2000) { d.claim = cNow(); toHost('claim', d.share); }
    return true;
  };

  // --- levels
  const _el = enterLevel;
  enterLevel = async function (depth, arrival) { COOP.lvOK = false; COOP.here = false; try { return await _el(depth, arrival); } finally { COOP.lvOK = true; if (COOP.host) hostHere(); } };
  const _rb2 = restoreOrBuild;
  restoreOrBuild = function (depth) {
    _rb2(depth);
    if (!COOP.guest) return;
    for (const m of WORLD.monsters) m.removeVisual();
    WORLD.monsters = []; COOP.byNid.clear();
  };
  const _cl = changeLevel;
  COOP.changeLevel = _cl;
  changeLevel = async function (depth, arrival) {
    if (!COOP.on || COOP.moving) return _cl(depth, arrival);
    const P = arrival === 'portalBack' ? Game.portalReturn : null;
    if (P) { WORLD.portalObj = P; Game.portalReturn = null; }
    if (COOP.host) hostTravel(depth, arrival, P ? [P.x, P.z] : null, 0); else { toHost('go', depth, arrival, P ? [P.x, P.z] : null); }
  };
  const _tp = castTownPortal;
  castTownPortal = function () { const ok = _tp(); if (ok && COOP.party) { const P = WORLD.portalObj; tellAll('port', P.depth, cR(P.x), cR(P.z)); } return ok; };

  // --- quests: an old victory is not paid out twice
  const _bk = Game.onBossKilled;
  Game.onBossKilled = function (m) { const H = WORLD.hero, q = m.T.quest, was = H.quests[q]; _bk(m); if (COOP.on && was >= 3) H.quests[q] = was; };

  // --- saving: a guest keeps the map of their own world
  const _sv = saveGame;
  saveGame = function () {
    if (!COOP.guest) return _sv();
    const s = Game.seeds, h = WORLD.hero; Game.seeds = COOP.mySeeds || {}; WORLD.hero = COOP.me; try { _sv(); } finally { Game.seeds = s; WORLD.hero = h; }
  };

  // --- falling
  const _hd = Game.onHeroDeath; COOP.realDeath = _hd;
  Game.onHeroDeath = function () { if (COOP.party) coopFall(); else _hd(); };

  // --- leaving by the usual doors
  const _st = showTitle; showTitle = async function () { if (COOP.on) coopLeave('', true); return _st.apply(this, arguments); };
  const _tst = startSkillTest; startSkillTest = function () { COOP.pend = null; return _tst(); };
  const _sg = startGame;
  startGame = function (save, hero) {
    const P = COOP.pend; COOP.pend = null;
    if (P && P.mode === 'join') { const h = hero || Hero.load(save.hero); Game.seeds = save ? save.seeds || {} : {}; if (hero) firstSave(h); return coopJoin(P.code, h); }
    _sg(save, hero);
    if (P && P.mode === 'host') coopHost();
  };
  function firstSave(h) { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, hero: h.serialize(), seeds: {}, time: Date.now() })); } catch (e) { } }

  // --- menus: one more line on the title and in the pause menu
  const _om = openMenu;
  openMenu = function (title, entries, opts) {
    if (title === 'Paused' && !Game.skillTest && !Game.showcase) entries.splice(3, 0, { label: COOP.on ? 'Co-op: the party' : 'Play together (co-op)', fn: () => coopMenu() });
    else if (opts && opts.cls === 'titlemenu') { const i = entries.findIndex(e => e.label === 'New Game'); entries.splice(i + 1, 0, { label: 'Play together (co-op)', fn: () => coopMenu() }); }
    return _om(title, entries, opts);
  };

  // --- the frame
  const _up = update;
  update = function (dt) {
    if (!COOP.on) return _up(dt);
    if (WORLD.hero && !WORLD.hero.remote) COOP.me = WORLD.hero;
    const p = topPanel(); if (p && p.pauses && COOP.party) p.pauses = false;       // the dark does not wait for one of us
    _up(dt);
    coopTick(dt);
  };
  const _pre = FX.preRender;
  FX.preRender = function () {
    _pre(); if (!COOP.party) return;
    const S = GFX.S;
    for (const R of COOP.remotes.values()) {
      if (R.ep !== COOP.epoch || !R.vis) continue;
      S.glows.push({ x: R.x, y: 0.04, z: R.z, w: 74, h: 36, g: R.alive ? 0.32 : 0.6 + 0.3 * Math.sin(G.time * 4), c: R.alive ? R.rgb : [1, 0.15, 0.08] });
      if (R.alive && S.chars.length < 8) S.chars.push([R.x, R.z, 0.27, 1.7]);
      if (R.fire > 0.05 && R.alive) { const q = R.vis.lanternAt(); if (q) S.glows.push({ x: q[0], y: q[1], z: q[2], w: 44, h: 44, g: 0.5 * R.fire, c: [1, 0.6, 0.25] }); }
    }
  };
}
var coopMapDots = function (dot) { if (COOP.party) for (const R of COOP.remotes.values()) if (R.ep === COOP.epoch) dot(R.x, R.z, R.alive ? R.col : '#ff3020', 3.5); };
var coopShareDrop;

// ---------------------------------------------------------------- every frame
function coopTick(dt) {
  const me = COOP.me, now = cNow(); if (!me) return;
  if (Game.state === 'play' && COOP.lvOK) {
    for (const R of COOP.remotes.values()) {
      if (R.ep !== COOP.epoch) { if (R.vis) R.vis.obj.visible = false; if (R.lamp) R.lamp.intensity = 0; continue; }
      R.show(); R.update(dt);
      if (R.whirl) { const ax = IN.axes, x = R.x, z = R.z; IN.axes = { lx: 0, ly: 0, rx: 0, ry: 0 }; try { ghost(() => updateHeroSkills(R, dt)); } finally { IN.axes = ax; R.x = x; R.z = z; } }
    }
    if (COOP.host) hostTick(dt); else if (COOP.here) guestHits(); else for (const m of WORLD.monsters.splice(0)) m.removeVisual();
    reviveTick(dt);
  }
  // travel together
  if (COOP.host && COOP.trav) { COOP.trav.t -= dt; if (COOP.trav.t <= 0) { const T = COOP.trav; COOP.trav = null; hostGo(T); } }
  COOP.sendT -= dt;
  if (COOP.sendT <= 0) { COOP.sendT = 1 / 15; coopSend(); }
  for (const L of COOP.links.values()) { L.flush(); if (now - L.last > 25000) L.close(); }
  if (COOP.up) { COOP.up.flush(); if (now - COOP.up.last > 25000) COOP.up.close(); }
  coopHud(dt);
}
function heroOut() {
  const H = COOP.me, v = H.vis;
  const vs = H.moveSpeedNow > 0 ? H._vs || 0 : 0, f = vLantern() && WORLD.depth > 0 ? (VIG.shut ? 0 : clamp(H.mana / Math.max(1, H.maxMana), 0, 1) * 0.7 + 0.3) : 1;
  return [COOP.id, cR(H.x), cR(H.z), cR(H.rot % (Math.PI * 2)), cR(vs), Math.ceil(H.hp), H.maxHp, H.lvl, H.alive ? 1 : 0, H.nseq || 0, v ? v.anim : 'idle', v ? cR(v.dur) : 1, cR(f)];
}
function coopSend() {
  if (!COOP.lvOK || (COOP.host && !COOP.here)) { if (COOP.up) COOP.up.state({ e: -1 }); else for (const L of COOP.links.values()) L.state({ e: -1 }); return; }
  if (COOP.up) { COOP.up.state({ e: COOP.here ? COOP.epoch : -1, h: [heroOut()] }); return; }
  if (!COOP.links.size) return;
  const hs = [heroOut()]; for (const R of COOP.remotes.values()) if (R.raw && R.ep === COOP.epoch) hs.push(R.raw);
  const heroes = coopHere(), ms = [], c = v => Math.round((v > 0 ? v : 0) * 100);
  for (const m of WORLD.monsters) {
    if (!m.alive || !m.nid || (!m.aggro && !heroes.some(h => m.dist(h) < 25))) continue;
    const a = [m.nid, Math.round(m.x * 100), Math.round(m.z * 100), Math.round(m.rot * 100), Math.ceil(m.hp), (m.aggro ? 1 : 0) | (m.action ? 2 : 0), m.aseq || 0, c(m.stun), c(m.slow), c(m.freeze), c(m.burn), c(m.poison), c(m.vigStag)];
    while (a.length > 7 && !a[a.length - 1]) a.pop();
    ms.push(a);
  }
  const s = { e: COOP.epoch, h: hs, m: ms };
  for (const L of COOP.links.values()) L.state(L.ep === COOP.epoch ? s : { e: COOP.epoch, h: hs });
}
function hostTick(dt) {
  if (!COOP.here) return;
  const L = WORLD.level;
  // newcomers among the monsters get a number and are announced
  if (COOP.party) for (const m of WORLD.monsters) {
    if (m.alive && !m.nid) { m.nid = COOP.nid++; COOP.byNid.set(m.nid, m); if ((m.cm || 1) !== coopScale()) { const k = coopScale() / (m.cm || 1); m.maxHp = Math.round(m.maxHp * k); m.hp *= k; m.cm = coopScale(); } toHere('sp', monOut(m)); }
    if (m.resurrected && !m._rz && m.alive) { m._rz = 1; toHere('rez', monOut(m)); }
  }
  for (const K of COOP.links.values()) if (K.want === COOP.epoch) giveLevel(K);
  let anyUp = COOP.me.alive;
  for (const R of COOP.remotes.values()) {
    if (R.ep !== COOP.epoch) { anyUp = true; continue; }     // still on the way
    if (R.alive) anyUp = true;
    const cell = Math.floor(R.z) * L.w + Math.floor(R.x); R.flowT = (R.flowT || 0) - dt;
    if (R.alive && WORLD.depth > 0 && (cell !== R.flowCell || R.flowT <= 0)) { R.flowCell = cell; R.flowT = 0.5; R.flow = L.bfs(Math.floor(R.x), Math.floor(R.z), 30); }
    if (R.alive) for (const m of WORLD.monsters) if (m.alive) { const dx = m.x - R.x, dz = m.z - R.z, d = Math.hypot(dx, dz), r = m.radius + R.radius; if (d < r && d > 1e-4) moveWithCollision(m, dx / d * (r - d) * 0.3, dz / d * (r - d) * 0.3); }
  }
  // the whole party is down
  if (COOP.party && !anyUp && !COOP.trav && !COOP.moving) { COOP.wipeT += dt; if (COOP.wipeT > 2.5) { COOP.wipeT = 0; toAll(-1, 'wipe'); coopWipe(); hostGo({ d: 0, a: 'portal', p: null }); } } else COOP.wipeT = 0;
}

// ---------------------------------------------------------------- travelling together
function hostTravel(depth, arrival, p, pid) {
  if (COOP.trav || COOP.moving || Game.transitioning || !(depth >= 0 && depth <= 12)) return;
  const who = pid ? COOP.remotes.get(pid) : COOP.me; if (!who) return;
  if (p) p = [cNum(p[0]), cNum(p[1])];
  if (!COOP.party) return hostGo({ d: depth, a: arrival, p });
  const far = coopHere().some(h => h.dist(who) > 7), t = far ? 3 : 0.8;
  COOP.trav = { t, d: depth, a: arrival, p };
  coopNotice(who.name, depth, far); toAll(-1, 'note', who.name, depth, far ? 1 : 0);
}
function coopNotice(name, depth, far) { UI.msg(`${name} ${depth === 0 ? 'turns back to Ravenhollow' : `leads the way to level ${depth}`}.${far ? ' The party follows…' : ''}`, '#c8d8f0', true); }
function hostGo(T) {
  COOP.epoch++; COOP.here = false;      // the old floor is no longer the party's
  const s = T.d > 0 ? levelSeed(T.d) : 0;
  for (const L of COOP.links.values()) L.ep = -1;
  toAll(-1, 'trv', { e: COOP.epoch, d: T.d, a: T.a, p: T.p, s, q: hostQuest(T.d) });
  coopTravel({ e: COOP.epoch, d: T.d, a: T.a, p: T.p });
}
const hostQuest = d => { const b = BOSS_FOR_DEPTH[d]; return b ? (COOP.me.quests[b[1]] || 0) >= 2 ? 1 : 0 : 0; };
function coopTravel(T) {
  COOP.queue = COOP.queue.then(async () => {
    while (COOP.on && Game.transitioning) await new Promise(r => setTimeout(r, 50));
    if (!COOP.on) return;
    if (COOP.guest) { COOP.epoch = T.e; COOP.here = false; if (T.d > 0) Game.seeds[T.d] = T.s; }
    if (T.p) { Game.portalReturn = { depth: T.d, x: T.p[0], z: T.p[1] }; WORLD.portalObj = null; }
    if (!COOP.me.alive) coopRise(0.3);
    COOP.moving = true;
    try { await withQuest(T, () => COOP.changeLevel(T.d, T.a)); } finally { COOP.moving = false; }
    if (!COOP.on) return;
    coopSpread();
    if (COOP.guest) toHost('rdy', COOP.epoch);
  }).catch(e => console.error(e));
  return COOP.queue;
}
// a boss hall is dressed by spawnBoss, which looks at the quests of whoever builds it: that must be the host's
async function withQuest(T, fn) {
  const b = BOSS_FOR_DEPTH[T.d]; if (!COOP.guest || !b) return fn();
  const _sb = spawnBoss; spawnBoss = function (d) { const Q = COOP.me.quests, k = b[1], had = Q[k]; Q[k] = T.q ? 2 : 1; try { _sb(d); } finally { if (had === undefined) delete Q[k]; else Q[k] = had; } };
  try { return await fn(); } finally { spawnBoss = _sb; }
}
// nobody arrives inside somebody else
function coopSpread() {
  const H = COOP.me; if (!COOP.id) return;
  for (let k = 0; k < 8; k++) { const a = COOP.id * TAU / 3 + k * 0.7, x = H.x + Math.sin(a) * 0.95, z = H.z + Math.cos(a) * 0.95; if (canStand(x, z, H.radius) && hasLOS(WORLD.level, H.x, H.z, x, z)) { H.x = x; H.z = z; H.syncVisual(); return; } }
}
// host: this floor stands; give it to everyone who is waiting for it
function hostHere() {
  COOP.byNid = new Map(); for (const m of WORLD.monsters) if (m.nid) COOP.byNid.set(m.nid, m);
  coopRescale(); COOP.here = true;
}
function giveLevel(L) {
  L.want = -1; L.ep = COOP.epoch;
  const ob = WORLD.objects.map(o => o.type === 'votive' ? { v: [cR(o.x), cR(o.z)], u: o.used ? 1 : 0 } : { u: o.used ? 1 : 0, f: o.effect ? SHRINE_EFFECTS.indexOf(o.effect) : undefined, b: o.explosive ? 1 : undefined });
  L.push('lvl', COOP.epoch, WORLD.monsters.filter(m => m.alive && m.nid).map(monOut), ob);
}
function takeLevel(e, ms, ob) {
  if (e !== COOP.epoch || !COOP.lvOK) return;
  for (const m of WORLD.monsters) m.removeVisual();
  WORLD.monsters = []; COOP.byNid.clear();
  for (const d of ms) monIn(d);
  // the furniture: same floor, same order; candles are placed by hand
  for (const o of WORLD.objects.filter(o => o.type === 'votive')) { if (o.mesh && o.mesh.parent) o.mesh.parent.remove(o.mesh); if (o.light) removeLight(o.light); }
  WORLD.objects = WORLD.objects.filter(o => o.type !== 'votive');
  const L = WORLD.level;
  ob.forEach((s, i) => {
    if (s.v) { const o = vMakeVotive(cNum(s.v[0]), cNum(s.v[1])); if (s.u) { o.used = true; o.light.intensity = 0; } return; }
    const o = WORLD.objects[i]; if (!o || o.type === 'votive') return;
    if (s.f !== undefined && SHRINE_EFFECTS[s.f]) { o.effect = SHRINE_EFFECTS[s.f]; o.name = o.effect.name + ' Shrine'; }
    o.explosive = !!s.b;
    const u = !!s.u, crate = o.type === 'barrel' || o.type === 'crate';
    if (u !== o.used) { o.used = u; if (crate) { o.broken = u; L.block[L.idx(Math.floor(o.x), Math.floor(o.z))] = u ? 0 : 1; } if (o.light && o.type === 'shrine') o.light.intensity = u ? 0.5 : 3; }
  });
  COOP.here = true;
}

// ---------------------------------------------------------------- falling and being raised
function coopFall() {
  const H = COOP.me; COOP.sat0 = GFX.S.sat; GFX.S.sat = 0.2; H.whirl = null; H.leap = null; Game.walkTo = null;
  if (COOP.down) COOP.down.remove();
  COOP.down = $('div', 'cdown', UI.root, '<div class="t">You have fallen</div><div class="s">A companion can raise you by standing over you.</div>');
}
function coopRise(f) {
  const H = COOP.me; if (COOP.down) { COOP.down.remove(); COOP.down = null; }
  if (H.alive) return;
  H.alive = true; H.hp = Math.max(1, Math.round(H.maxHp * f)); H.poison = H.burn = H.slow = H.stun = H.freeze = 0; H.action = null;
  if (H.vis) H.vis.play('idle', 1, true);
  VIG.iframes = 2; if (COOP.sat0 !== undefined) GFX.S.sat = COOP.sat0;
  fxSwirl(H, [1, 0.8, 0.4], 0xffd070, 44, 1.0); fxScreen([0.7, 0.55, 0.2], 0.3, 0.9); SFX.play('shrine');
}
function coopWipe() {
  const H = COOP.me, lost = Math.floor(H.gold * 0.2); H.gold -= lost; coopRise(1); H.mana = H.maxMana;
  setTimeout(() => UI.msg(lost ? `The party has fallen. You awaken in Ravenhollow, ${fmtNum(lost)} gold poorer.` : 'The party has fallen. You awaken in Ravenhollow.', '#c06040', true), 1500);
}
const RAISE = 2.5;
function reviveTick(dt) {
  const me = COOP.me; let R = null;
  if (me.alive && !me.busy()) for (const q of COOP.remotes.values()) if (!q.alive && q.ep === COOP.epoch && me.dist(q) < 1.5) { R = q; break; }
  if (!R) { COOP.rev = null; return; }
  if (!COOP.rev || COOP.rev.pid !== R.pid) COOP.rev = { pid: R.pid, t: 0 };
  COOP.rev.t += dt;
  if (Math.random() < dt * 14) FX.add.emit({ x: R.x + (Math.random() - 0.5) * 0.8, y: 0.1, z: R.z + (Math.random() - 0.5) * 0.8, vx: 0, vy: 1.2, vz: 0, c: [1.4, 0.9, 0.35], life: 0.8, s: 0.05, s2: 0.01, drag: 0.6 });
  if (COOP.rev.t >= RAISE) { COOP.rev.t = -3; tellAll('rev', R.pid); UI.msg(`You raise ${R.name}.`, '#f0d290', true); SFX.play('shrine', { x: R.x, z: R.z }); }
}

// ---------------------------------------------------------------- what others tell us
// events that any player may send about themselves: [type, …]; the host passes them on to the rest
const COOP_BY = {
  cast(R, id, r, ang, x, z, tx, tz, as, cs) {
    if (!R || R.ep !== COOP.epoch || !R.vis || !SKILLS[id] || !COOP.here) return;
    R.x = R.tx = cNum(x); R.z = R.tz = cNum(z); R.rot = R.trot = cNum(ang); R.atkSpeed = clamp(cNum(as, 1), 0.2, 5); R.castSpeed = clamp(cNum(cs, 1), 0.2, 5); R.act = null; R.action = null;
    const t = typeof tx === 'number' ? { x: tx, z: cNum(tz), alive: true, radius: 0.4, dist: h => Math.hypot(h.x - tx, h.z - cNum(tz)) } : null;
    ghost(() => SKILLS[id].cast(R, { angle: R.rot, target: t, x: t ? t.x : R.x, z: t ? t.z : R.z }, clamp(cNum(r, 1), 1, 40)));
  },
  gear(R, g) { if (R) { R.setGear(g); for (const l of R.gear) loadSet(l.set).catch(() => { }); } },
  use(R, i, e) { if (e === COOP.epoch && COOP.lvOK && COOP.here) COOP.replayUse(WORLD.objects[i]); },
  port(R, d, x, z) { WORLD.portalObj = { depth: cNum(d), x: cNum(x), z: cNum(z) }; rebuildPortalVisual(); UI.msg(`${R ? R.name : 'A companion'} opens a portal to Ravenhollow.`, '#80a0ff'); SFX.play('portal', { x: cNum(x), z: cNum(z) }); },
  drop(R, sh, it, x, z, e) {
    const c = cleanItem(it); if (!c || e !== COOP.epoch || !COOP.lvOK) return;
    if (COOP.host) COOP.shared.set(sh, 1);
    const d = spawnDrop(c, cNum(x), cNum(z), false); d.share = sh;
  },
  rev(R, pid) { if (pid === COOP.id && !COOP.me.alive) { coopRise(0.35); UI.msg(`${R ? R.name : 'A companion'} raises you.`, '#f0d290', true); } },
};
function coopBy(from, a) { const [, pid, type, ...rest] = a; if (COOP_BY[type]) COOP_BY[type](COOP.remotes.get(from !== undefined ? from : pid), ...rest); }
// an item from another player is rebuilt field by field
function cleanItem(o) {
  if (!o || !BASES[o.base]) return null;
  const it = makeItem(o.base, {}); it.qty = clamp(Math.round(cNum(o.qty, 1)), 1, 1e6); it.rarity = clamp(cNum(o.rarity) | 0, 0, 3); it.ilvl = cNum(o.ilvl, 1); it.identified = !!o.identified;
  if (Array.isArray(o.dmg)) it.dmg = [cNum(o.dmg[0]), cNum(o.dmg[1])]; if (typeof o.armor === 'number') it.armor = o.armor;
  if (it.kind === 'tome') it.skill = SKILLS[o.skill] ? o.skill : Object.keys(SKILLS)[0];
  it.stats = {}; if (o.stats && typeof o.stats === 'object') for (const k in o.stats) if (/^\w+$/.test(k) && k !== '__proto__') it.stats[k] = cNum(o.stats[k]);
  for (const k in o) if (!(k in it) && /^[a-z]\w*$/i.test(k) && k !== '__proto__' && k !== 'constructor') { const v = o[k]; if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') it[k] = v; else if (Array.isArray(v) && v.every(q => typeof q === 'string' || typeof q === 'number')) it[k] = v.slice(0, 8); }
  return it;
}

// ---------- the host listens
const HOST_ON = {
  hi(L, d) {
    if (L.pid || !d) return;
    if (d.v !== COOP.PROTO) { L.push('no', 'version'); L.flush(); return; }
    if (COOP.remotes.size >= COOP.MAX - 1) { L.push('no', 'full'); L.flush(); return; }
    let pid = 1; while (COOP.remotes.has(pid)) pid++;
    L.pid = pid; L.ep = -1; COOP.links.set(pid, L);
    const info = { p: pid, n: d.n, l: d.l, g: d.g };
    const others = [myInfo(), ...[...COOP.remotes.values()].map(R => ({ p: R.pid, n: R.name, l: R.lvl, g: R.gear.map(l => ({ s: l.set.slice(HSET.length + 1), t: l.tint })) }))];
    const R = new RemoteHero(info); COOP.remotes.set(pid, R);
    toAll(pid, 'join', info);
    const P = WORLD.portalObj;
    L.push('wel', { p: pid, e: COOP.epoch, d: WORLD.depth, s: WORLD.depth > 0 ? levelSeed(WORLD.depth) : 0, x: cR(COOP.me.x), z: cR(COOP.me.z), who: others, po: P ? { depth: P.depth, x: P.x, z: P.z } : null, q: hostQuest(WORLD.depth) });
    coopRescale(); toHereMul();
    UI.msg(`${R.name} joins you.`, R.col, true); SFX.play('questDone', { vol: 0.5 });
  },
  rdy(L, e) { if (e !== COOP.epoch) return; L.want = e; },
  hit(L, ...a) { if (L.ep === COOP.epoch && COOP.lvOK) remoteHit(COOP.remotes.get(L.pid), [0, ...a]); },
  want(L, id, x, z) {
    if (L.ep !== COOP.epoch || !COOP.lvOK || !MONSTERS[id] || MONSTERS[id].boss || WORLD.depth < 1 || !canStand(cNum(x), cNum(z), 0.3)) return;
    const m = new Monster(id, WORLD.depth); m.x = x; m.z = z; m.aggro = true; m.syncVisual(); WORLD.monsters.push(m); fxSmoke(x, 0.3, z, 5, [0.05, 0.05, 0.06]);
  },
  go(L, d, a, p) { if (L.ep === COOP.epoch && ['up', 'down', 'portal', 'portalBack', 'abbey', 'start'].includes(a)) hostTravel(cNum(d, -1), a, Array.isArray(p) ? p : null, L.pid); },
  claim(L, sh) { if (COOP.shared.delete(sh)) { L.push('give', sh); toAll(L.pid, 'took', sh); dropGone(sh); } else L.push('took', sh); },
  by(L, pid, ...a) { if (!L.pid) return; toAll(L.pid, 'by', L.pid, ...a); coopBy(L.pid, [0, L.pid, ...a]); },
  bye(L) { L.close(); },
};
// ---------- a guest listens
const GUEST_ON = {
  no(L, why) { COOP.onNo && COOP.onNo(why); },
  wel(L, w) { COOP.onWel && COOP.onWel(w); },
  join(L, i) { if (!i || i.p === COOP.id) return; const R = new RemoteHero(i); COOP.remotes.set(i.p, R); UI.msg(`${R.name} joins you.`, R.col, true); },
  left(L, pid) { coopGone(pid); },
  lvl(L, e, ms, ob) { takeLevel(e, ms, ob); },
  trv(L, T) { T.e = cNum(T.e); COOP.epochNext = T.e; COOP.here = false; coopTravel(T); },
  note(L, n, d, far) { coopNotice(cName(n), cNum(d), far); },
  wipe() { coopWipe(); },
  mul(L, k) { for (const m of WORLD.monsters) if (m.net && m.alive) { m.maxHp = Math.round(m.maxHp * k); m.hp *= k; coopBase(m); } },
  sp(L, d) { if (COOP.here && !COOP.byNid.has(d.n)) { const m = monIn(d); if (m) fxBurst(m.x, 0.5, m.z, [0.5, 0.3, 1], 14, 2, 0.12, 0.6); } },
  rez(L, d) {
    if (!COOP.here) return; let m = COOP.byNid.get(d.n);
    if (!m) { monIn(d); return; }
    m.alive = true; m.hp = cNum(d.h, 1); m.deadT = 0; m.action = null; m.x = m.tx = cNum(d.x); m.z = m.tz = cNum(d.z); coopBase(m);
    if (!m.vis) { WORLD.monsters = WORLD.monsters.filter(o => o !== m); COOP.byNid.delete(d.n); monIn(d); return; }
    m.vis.alpha = 1; m.vis.play('idle', 1, true); fxBurst(m.x, 0.6, m.z, [1, 0.4, 0.1], 30, 2, 0.14, 0.8); SFX.play('resurrect', { x: m.x, z: m.z });
  },
  act(L, nid, seq, anim, dur, rot) {
    const m = COOP.byNid.get(nid); if (!m || !m.alive || !COOP.here) return;
    m.aseq = seq; m.trot = cNum(rot); m.rot = m.trot; m.action = { anim, net: true }; m.actT = 0; m.actDur = clamp(cNum(dur, 1), 0.05, 5);
    if (m.vis) m.vis.play(String(anim), m.actDur, true);
    if (anim === 'attack') SFX.play(m.T.sound + 'Attack', { x: m.x, z: m.z, vol: 0.5 });
  },
  tele(L, nid, r, half, dur, track) { const m = COOP.byNid.get(nid); if (m && m.alive && COOP.here) VIG.tele.push({ owner: m, x: m.x, z: m.z, rot: m.rot, r: cNum(r, 1), half: cNum(half, 1), t: 0, dur: Math.max(0.1, cNum(dur, 0.6)), track: cNum(track), action: m.action, net: true }); },
  gr(L, nid) { const m = COOP.byNid.get(nid); if (m && m.alive) { m.aggro = true; m.growl(); } },
  die(L, nid, by, x, z, burn) {
    const m = COOP.byNid.get(nid); if (!m || !m.alive || !COOP.here) return;
    m.x = m.tx = cNum(x, m.x); m.z = m.tz = cNum(z, m.z); if (burn) m.burn = Math.max(m.burn, 0.1); m.syncVisual();
    COOP.auth++; try { m.die(by === COOP.id ? COOP.me : COOP.remotes.get(by) || null); } finally { COOP.auth--; }
  },
  mh(L, nid) { const m = COOP.byNid.get(nid); if (m && COOP.me.alive && VIG.iframes <= 0) monsterHits(m, COOP.me); },
  ad(L, nid, dmg, o) { const m = COOP.byNid.get(nid); if (m && COOP.me.alive && dmg) applyDamage(COOP.me, dmg, m, { knock: cNum(o && o.knock) || undefined, stun: cNum(o && o.stun) || undefined }); },
  proj(L, kind, nid, x, z, a, dmg, o) { const m = COOP.byNid.get(nid); if (m && PROJ_DEF[kind] && COOP.here) spawnProjectile(kind, m, cNum(x), cNum(z), cNum(a), dmg || {}, { y: o && o.y ? cNum(o.y) : undefined }); },
  eff(L, kind, x, z, nid, o) { const m = COOP.byNid.get(nid); if (m && COOP.here && ['nova', 'meteor', 'explode', 'poisonCloud'].includes(kind)) spawnEffect(kind, cNum(x), cNum(z), Object.assign({}, o, { team: 'monster', owner: m })); },
  msg(L, t, c, big) { UI.msg(String(t), /^#[0-9a-f]{3,8}$/i.test(c) ? c : undefined, !!big); },
  voc(L, id, o) { playVoice(String(id), o || {}); },
  give(L, sh) { const d = WORLD.drops.find(q => q.share === sh); if (d) { d.share = null; pickupDrop(d); } },
  took(L, sh) { dropGone(sh); },
  by(L, pid, ...a) { if (pid !== COOP.id) coopBy(undefined, [0, pid, ...a]); },
  bye() { COOP.up && COOP.up.close(); },
};
function dropGone(sh) { const d = WORLD.drops.find(q => q.share === sh); if (d) removeDrop(d); for (const k in Game.cache) { const c = Game.cache[k]; c.drops = c.drops.filter(q => { if (q.share !== sh) return true; if (q.mesh.parent) q.mesh.parent.remove(q.mesh); return false; }); } }
// the party grew or shrank: the living monsters of guests follow the host's new measure
function toHereMul() { const n = coopScale(), k = n / (COOP.lastMul || n); COOP.lastMul = n; if (k !== 1) toHere('mul', k); }
function coopGone(pid) {
  const R = COOP.remotes.get(pid); if (!R) return;
  COOP.remotes.delete(pid); R.gone(); for (const m of WORLD.monsters) if (m.tgt === R) m.tgt = null;
  UI.msg(`${R.name} has left the party.`, '#a09080', true);
  if (COOP.host) { toAll(pid, 'left', pid); coopRescale(); toHereMul(); }
  if (!COOP.party && COOP.me && !COOP.me.alive && Game.state === 'play') { if (COOP.down) { COOP.down.remove(); COOP.down = null; } COOP.realDeath(); }
}

// ---------------------------------------------------------------- opening, joining, leaving
function coopHost() {
  if (COOP.on || COOP.room) return;
  Object.assign(COOP, { on: true, host: true, id: 0, me: WORLD.hero, up: null, epoch: 1, trav: null, lastMul: 1, here: COOP.lvOK, moving: false }); COOP.remotes.clear(); COOP.links.clear(); COOP.shared.clear();
  COOP.code = '';
  COOP.room = netHost({
    room: code => { if (COOP.code === code) return; COOP.code = code; UI.msg(`Your room is open. Code: ${code}`, '#f0d290', true); coopRefresh(); },
    fail: () => { coopLeave('The meeting place could not be reached. Check the internet connection and try again.'); },
    open: () => { },
    event: (L, m) => { const f = HOST_ON[m[0]]; if (f && (L.pid || m[0] === 'hi')) f(L, ...m.slice(1)); },
    state: (L, s) => {
      const R = COOP.remotes.get(L.pid); if (!R || !s || !Array.isArray(s.h) || !Array.isArray(s.h[0]) || s.e !== COOP.epoch || L.ep !== COOP.epoch) return;
      const a = s.h[0]; a[0] = L.pid; R.raw = a; R.take(a, s.e);
    },
    close: L => { if (COOP.on && COOP.host && L.pid && COOP.links.get(L.pid) === L) { COOP.links.delete(L.pid); coopGone(L.pid); } },
  });
  if (COOP.lvOK) hostHere();
  coopBackground();
}
function coopJoin(code, hero) {
  const wasTitle = Game.state === 'title';
  closeAllPanels();
  let over = false; const seeds = Game.seeds || {};
  const back = text => { if (over) return; over = true; COOP.onWel = COOP.onNo = null; if (COOP.room) { const r = COOP.room; COOP.room = null; r.close(); } closeAllPanels(); if (wasTitle) { Game.camGoal = null; if (Game.titleEl) Game.titleEl.style.display = ''; titleMenu(); } if (text) openMenu('No meeting', [{ label: 'Try again', fn: () => { popPanel(); codePanel(code); } }, { label: 'Back', fn: () => popPanel() }], { subtitle: text }); };
  const why = { code: `No open room with the code ${code}.`, server: 'The meeting place could not be reached. Check the internet connection and try again.', link: 'The room was found, but the two machines cannot reach each other. Another network (a phone hotspot, for example) may work.', version: 'You and the host have different versions of the game. Restart the game on both sides to update.', full: 'That party already has four Penitents.' };
  openMenu('Seeking your companions…', [{ label: 'Cancel', fn: () => back('') }], { subtitle: `Room ${code}`, onB: () => back(''), menuCloses: false });
  COOP.onNo = w => back(why[w] || 'The host turned you away.');
  COOP.onWel = w => { if (over) return; over = true; COOP.onWel = COOP.onNo = null; coopEnter(hero, seeds, w, code); };
  COOP.id = -1; COOP.me = hero;
  COOP.room = netJoin(code, {
    open: L => { COOP.up = L; L.push('hi', { v: COOP.PROTO, n: hero.name, l: hero.lvl, g: myGear() }); L.flush(); },
    fail: w => back(why[w] || why.link),
    event: (L, m) => { const f = GUEST_ON[m[0]]; if (f && (COOP.on || m[0] === 'wel' || m[0] === 'no')) f(L, ...m.slice(1)); },
    state: (L, s) => {
      if (!COOP.on || !COOP.here || !s || s.e !== COOP.epoch) return;
      if (Array.isArray(s.h)) for (const a of s.h) { const R = Array.isArray(a) && COOP.remotes.get(a[0]); if (R) R.take(a, s.e); }
      if (Array.isArray(s.m)) monSnap(s.m);
    },
    close: () => { if (COOP.on) coopLeave('The host has gone. You return to your own Ravenhollow.'); else back(why.link); },
  });
}
function coopEnter(H, seeds, w, code) {
  closeAllPanels(); stopVoice();
  if (Game.titleEl) { Game.titleEl.remove(); Game.titleEl = null; }
  Object.assign(COOP, { on: true, host: false, id: cNum(w.p, 1), epoch: cNum(w.e), here: false, me: H, code, mySeeds: seeds, trav: null, moving: false });
  COOP.remotes.clear(); for (const i of (w.who || []).slice(0, 4)) if (i && i.p !== COOP.id) COOP.remotes.set(i.p, new RemoteHero(i));
  const old = WORLD.hero; if (old && old !== H && old.vis) old.removeVisual();
  const d = clamp(cNum(w.d) | 0, 0, 12);
  Game.camGoal = null; Game.seeds = d > 0 ? { [d]: w.s } : {}; WORLD.hero = H; H.recalc();
  WORLD.portalObj = w.po && typeof w.po === 'object' ? { depth: cNum(w.po.depth), x: cNum(w.po.x), z: cNum(w.po.z) } : null;
  UI.hud.style.display = ''; Game.state = 'play'; COOP.lvOK = false;
  coopBackground();
  COOP.queue = COOP.queue.then(async () => {
    Game.transitioning = true;
    try {
      await UI.fadeTo(1, 10); stashLevel(); for (const k in Game.cache) delete Game.cache[k];
      H.vis = null; H.rebuildVisual();
      await withQuest({ d, q: w.q }, () => enterLevel(d, 'up'));
      const x = cNum(w.x), z = cNum(w.z); if (canStand(x, z, H.radius)) { H.x = x; H.z = z; }
      coopSpread(); H.syncVisual(); setCameraTarget(H.x, 0, H.z); WORLD.flowCell = -1;
    } finally { Game.transitioning = false; }
    UI.fadeTo(0, 1000); toHost('rdy', COOP.epoch);
    UI.msg(`You have joined ${[...COOP.remotes.values()].map(R => R.name).join(', ')}.`, '#f0d290', true);
  }).catch(e => console.error(e));
}
// text: why; quiet: the caller already goes elsewhere (the title)
function coopLeave(text, quiet) {
  if (!COOP.on) return;
  const guest = COOP.guest, room = COOP.room, me = COOP.me;
  if (COOP.up) { COOP.up.push('bye'); COOP.up.flush(); } for (const L of COOP.links.values()) { L.push('bye'); L.flush(); }
  COOP.on = false; COOP.host = false; COOP.room = null; COOP.up = null; COOP.code = ''; COOP.trav = null; COOP.moving = false; COOP.here = false; COOP.rev = null;
  setTimeout(() => room && room.close(), 200);
  for (const R of COOP.remotes.values()) R.gone(); COOP.remotes.clear(); COOP.links.clear();
  for (const m of WORLD.monsters) m.tgt = null;
  coopRescale(); coopHud(0); COOP.bg && COOP.bg.terminate(); COOP.bg = null;
  if (text) setTimeout(() => UI.msg(text, '#d0a080', true), quiet ? 0 : 900);
  if (me && !me.alive && Game.state === 'play') { WORLD.hero = me; if (guest || quiet) coopRise(1); else { if (COOP.down) { COOP.down.remove(); COOP.down = null; } COOP.realDeath(); } }
  if (guest) {
    Game.seeds = COOP.mySeeds || {}; COOP.mySeeds = null; WORLD.portalObj = null; Game.portalReturn = null;
    if (!quiet) COOP.queue = COOP.queue.then(async () => {
      while (Game.transitioning) await new Promise(r => setTimeout(r, 50));
      if (Game.state !== 'play' || COOP.on) return;
      closeAllPanels(); const _s = stashLevel; await COOP.changeLevel(0, 'portal');
      for (const k in Game.cache) delete Game.cache[k];
    }).catch(e => console.error(e));
  }
}
window.addEventListener('pagehide', () => { if (!COOP.on) return; const ls = COOP.up ? [COOP.up] : [...COOP.links.values()]; for (const L of ls) { L.push('bye'); L.flush(); } });
// a browser stops drawing a window nobody sees; the world of the others must go on, so a worker keeps the beat meanwhile
function coopBackground() {
  if (COOP.bg) return;
  try {
    COOP.bg = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' })));
    COOP.bg.onmessage = () => {
      if (!document.hidden || !COOP.on || !COOP.party) return;
      const now = performance.now(), dt = clamp((now - Game.lastT) / 1000, 0, 0.05); if (dt < 0.02) return; Game.lastT = now;
      G.dt = dt; G.time += dt; G.frame++; IN.prev = IN.cur; IN.cur = {}; IN.axes.lx = IN.axes.ly = 0;
      try { update(dt); } catch (e) { console.error(e); }
    };
  } catch (e) { COOP.bg = null; }
}

// ---------------------------------------------------------------- menus
function coopMenu() {
  coopStyle();
  if (COOP.on) return partyMenu();
  if (!window.RTCPeerConnection || /claude/i.test(location.hostname)) return void openMenu('Play together', [{ label: 'Back', fn: () => popPanel() }], { subtitle: 'This page may not reach other computers. Co-op works in the installed game and on its own web page.' });
  const title = Game.state === 'title', save = loadSave();
  const E = [
    { label: 'Host a game', fn: () => { if (title) { COOP.pend = { mode: 'host' }; popPanel(); if (save) startGame(save); else { popPanel(); newHero(); } } else { closeAllPanels(); coopHost(); } } },
    { label: 'Join with a code', fn: () => { popPanel(); codePanel(''); } },
    { label: 'Back', fn: () => popPanel() },
  ];
  openMenu('Play together', E, { subtitle: 'Two to four Penitents, each on their own screen, over the internet. One hosts and passes on the room code; the others join with it. Everyone keeps their own hero, pack and loot.', onB: () => { COOP.pend = null; popPanel(); } });
}
function partyMenu() {
  const E = [];
  E.push({ label: COOP.guest ? 'Leave the party' : 'Close the room', fn: () => { closeAllPanels(); coopLeave(COOP.guest ? 'You leave the party.' : 'You close the room.'); } });
  E.push({ label: 'Back', fn: () => popPanel() });
  const names = [`${esc(COOP.me.name)} (you)`, ...[...COOP.remotes.values()].map(R => `<span style="color:${R.col}">${esc(R.name)}</span>, level ${R.lvl | 0}`)].join('<br>');
  const p = openMenu('The party', E, { subtitle: `<div class="ccode">${COOP.code || '· · · · ·'}</div>${COOP.host ? 'Give this code to your companions.' : 'The code of this room.'}<br><br>${names}` });
  p.coop = true;
}
function coopRefresh() { const p = topPanel(); if (p && p.coop) { popPanel(); partyMenu(); } }
// five letters: with the stick or the arrows and A, by touch, or simply typed
function codePanel(start) {
  const title = Game.state === 'title'; let code = (start || '').slice(0, NET.LEN), go;
  const close = () => { popPanel(); coopMenu(); };
  const key = e => {
    const k = (e.key || '').toUpperCase();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k.length === 1 && NET.ABC.includes(k)) add(k); else if (k === 'BACKSPACE') { code = code.slice(0, -1); draw(); } else if (k === 'ENTER' && code.length === NET.LEN) join(); else return;
    e.stopImmediatePropagation(); e.preventDefault();
  };
  const paste = e => { const t = ((e.clipboardData && e.clipboardData.getData('text')) || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, NET.LEN); if (t) { code = t; draw(); } };
  window.addEventListener('keydown', key, true); window.addEventListener('paste', paste);
  const p = new Panel('menu ccpanel', { onB: () => { if (code) { code = code.slice(0, -1); draw(); } else close(); }, onClose: () => { if (title && Game.titleEl) Game.titleEl.style.display = ''; window.removeEventListener('keydown', key, true); window.removeEventListener('paste', paste); } });
  if (title && Game.titleEl) Game.titleEl.style.display = 'none';      // the lettering would lie over the letters
  $('div', 'ptitle', p.el, 'Enter the room code');
  const box = $('div', 'ccode', p.el), grid = $('div', 'cgrid', p.el);
  const draw = () => { box.innerHTML = Array.from({ length: NET.LEN }, (_, i) => `<span class="${i === code.length ? 'cur' : ''}">${esc(code[i] || '·')}</span>`).join(''); go.classList.toggle('disabled', code.length !== NET.LEN); };
  const add = c => { if (code.length < NET.LEN) { code += c; draw(); SFX.play('menuMove'); if (code.length === NET.LEN) p.setFocus(p.items.findIndex(i => i.el === go)); } };
  const join = () => {
    if (code.length !== NET.LEN) return;
    const c = code, save = loadSave(); popPanel();
    if (title) { COOP.pend = { mode: 'join', code: c }; if (save) startGame(save); else { popPanel(); newHero(); } }
    else { saveGame(); const s = loadSave(); if (!s) return; coopJoin(c, Hero.load(s.hero)); }
  };
  for (const c of NET.ABC) p.add($('div', 'mopt', grid, c), { a: () => add(c), x: () => { code = code.slice(0, -1); draw(); } });
  go = $('div', 'mopt', p.el, 'Join'); p.add(go, { a: join });
  p.add($('div', 'mopt', p.el, 'Back'), { a: close });
  $('div', 'phelp', p.el, `${glyph('a')} Choose &nbsp; ${glyph('b')} Erase &nbsp; or type the letters`);
  draw(); pushPanel(p);
}

// ---------------------------------------------------------------- the party on screen
function coopStyle() {
  if (COOP.css) return;
    COOP.css = document.createElement('style');
    COOP.css.textContent = `.party{position:absolute;left:22px;top:64px;width:190px;pointer-events:none;font-family:var(--serif)}
.party .pm{margin-bottom:9px;text-shadow:0 0 4px #000,0 1px 2px #000}
.party .pn{font:600 14px var(--display);letter-spacing:.04em;display:flex;justify-content:space-between}
.party .pn small{color:#b8a888;font-weight:400;font-size:12px}
.party .pb,.cplate .pb{height:6px;background:#160404;box-shadow:0 0 0 1px #2a1c10,0 0 6px #000;margin-top:2px}
.party .pb i,.cplate .pb i{display:block;height:100%;background:linear-gradient(#e0402a,#7a0c05)}
.party .rc{color:#a89878;font-size:13px;letter-spacing:.06em;text-shadow:0 0 4px #000}.party .rc b{color:#f0d290;letter-spacing:.2em}
.cplate{position:absolute;left:0;top:0;width:110px;text-align:center;font:600 13px var(--display);text-shadow:0 0 4px #000,0 0 2px #000;pointer-events:none}
.cplate .pb{height:4px;width:64px;margin:2px auto 0}.cplate.dn .pb i{background:#f0c060}
.cdown{position:fixed;left:0;right:0;top:24%;text-align:center;pointer-events:none;text-shadow:0 0 10px #000,0 0 3px #000}
.cdown .t{font:600 40px var(--display);color:#c03020;letter-spacing:.06em}.cdown .s{font:italic 19px var(--serif);color:#d8c8a8;margin-top:6px}
.ccode{font:700 34px var(--display);letter-spacing:.28em;color:#f0d290;text-align:center;padding:6px 0 8px .28em;font-style:normal}
.ccode .cur{color:#ff9050}.cgrid{display:grid;grid-template-columns:repeat(8,1fr);gap:5px;margin-bottom:6px}.cgrid .mopt{padding:9px 0;text-align:center}
.menu.ccpanel{width:min(480px,94vw)}`;
    document.head.appendChild(COOP.css);
}
function coopHud() {
  coopStyle();
  if (!COOP.box) COOP.box = $('div', 'party', UI.root);
  const show = COOP.on && Game.state !== 'title' && !UI.stack.length;
  COOP.box.style.display = show ? '' : 'none';
  const rs = [...COOP.remotes.values()];
  if (show) {
    const sig = COOP.code + '|' + rs.map(R => `${R.pid},${R.name},${R.lvl},${R.alive},${R.ep === COOP.epoch},${Math.round(R.hp / R.maxHp * 60)}`).join('|');
    if (COOP.box._s !== sig) {
      COOP.box._s = sig;
      COOP.box.innerHTML = rs.map(R => `<div class="pm"><div class="pn" style="color:${R.col}"><span>${esc(R.name)}</span><small>${R.ep !== COOP.epoch ? 'on the way' : R.alive ? 'level ' + (R.lvl | 0) : '<span style="color:#ff5030">fallen</span>'}</small></div><div class="pb"><i style="width:${clamp(R.hp / R.maxHp * 100, 0, 100) | 0}%"></i></div></div>`).join('')
        + (COOP.host && rs.length < COOP.MAX - 1 ? `<div class="rc">${COOP.code ? `Room <b>${COOP.code}</b>` : 'Opening the room…'}</div>` : '');
    }
  }
  const sp = {};
  for (const R of rs) {
    if (!R.plate) { R.plate = $('div', 'cplate', UI.floatLayer, `<div style="color:${R.col}">${esc(R.name)}</div><div class="pb"><i></i></div>`); R.plate.children[0]; }
    const vis = COOP.on && COOP.lvOK && R.ep === COOP.epoch && Game.state !== 'title';
    if (vis) worldToScreen(R.x, 2.15, R.z, sp);
    R.plate.style.display = vis && sp.vis ? '' : 'none'; if (!vis) continue;
    R.plate.style.transform = `translate(${sp.x / UI.zs}px, ${sp.y / UI.zs}px) translate(-50%, -100%)`;
    const rev = COOP.rev && COOP.rev.pid === R.pid && COOP.rev.t > 0 ? COOP.rev.t / RAISE : 0, sg = `${R.alive}|${rev > 0}`;
    if (R.plate._s !== sg) { R.plate._s = sg; R.plate.classList.toggle('dn', !R.alive); R.plate.children[0].textContent = R.alive ? R.name : rev > 0 ? 'Raising…' : `${R.name} has fallen`; }
    R.plate.children[1].firstChild.style.width = (R.alive ? clamp(R.hp / R.maxHp, 0, 1) : Math.min(1, rev)) * 100 + '%';
  }
}
