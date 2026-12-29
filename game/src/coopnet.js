'use strict';
// The wire for co-op: browsers talk to each other directly over WebRTC data channels. A public meeting server (the
// PeerJS cloud, or any server that speaks the same small protocol) is only used to introduce them to each other.
// The host is the middle of the star: guests are linked to the host and to nobody else.
//
//  Two channels per link:  'e' reliable and ordered (events), 's' unreliable (positions; a late one is worthless)

const NET = {
  SERVER: { host: '0.peerjs.com', port: 443, secure: true, path: '/' },
  ICE: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
  ],
  PREFIX: 'ravenhollow1-', ABC: 'ABCDEFGHJKLMNPRSTUVWXYZ', LEN: 5,
};
// another meeting server can be set by hand: localStorage rh_coop_server = {"host":"…","port":9000,"secure":false,"path":"/"}
try { const s = JSON.parse(localStorage.getItem('rh_coop_server') || 'null'); if (s && s.host) Object.assign(NET.SERVER, s); } catch (e) { }
NET.newCode = () => { const a = crypto.getRandomValues(new Uint32Array(NET.LEN)); return Array.from(a, v => NET.ABC[v % NET.ABC.length]).join(''); };
const netToken = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

// every string that comes in from another player loses the characters that could turn it into markup
const netParse = s => JSON.parse(s, (k, v) => typeof v === 'string' ? v.replace(/[<>&"`]/g, '').slice(0, 160) : v);

// ---------------------------------------------------------------- the meeting server
class NetSignal {
  // on: { open(), message(type, src, payload), taken(), lost() }
  constructor(id, on) { this.id = id; this.on = on; this.token = netToken(); this.closed = false; this.tries = 0; this.connect(); }
  connect() {
    if (this.closed) return;
    const S = NET.SERVER, url = `${S.secure ? 'wss' : 'ws'}://${S.host}:${S.port}${S.path || '/'}peerjs?key=${S.key || 'peerjs'}&id=${encodeURIComponent(this.id)}&token=${this.token}&version=1.5.5`;
    let ws; try { ws = new WebSocket(url); } catch (e) { this.fail(); return; }
    this.ws = ws;
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type === 'OPEN') { this.tries = 0; this.ok = true; this.beat = this.beat || setInterval(() => this.raw({ type: 'HEARTBEAT' }), 5000); this.on.open && this.on.open(); }
      else if (m.type === 'ID-TAKEN') { this.closed = true; ws.close(); this.on.taken && this.on.taken(); }
      else if (m.type === 'ERROR' || m.type === 'INVALID-KEY') this.fail();
      else if (m.src || m.type === 'EXPIRE') this.on.message(m.type, m.src, m.payload);
    };
    ws.onclose = () => { if (this.ws === ws && !this.closed) this.fail(); };
    ws.onerror = () => { };
  }
  // the room stays open while the server is away: the host knocks again until it answers
  fail() {
    if (this.closed) return;
    this.tries++;
    if (!this.ok) { if (this.tries >= 3) { this.close(); this.on.lost && this.on.lost(); return; } }
    this.retry = setTimeout(() => this.connect(), Math.min(15000, 1000 * this.tries));
  }
  raw(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  send(type, dst, payload) { this.raw({ type, dst, payload }); }
  close() { this.closed = true; clearInterval(this.beat); clearTimeout(this.retry); try { this.ws && this.ws.close(); } catch (e) { } }
}

// ---------------------------------------------------------------- one line to one other player
class NetLink {
  // on: { open(link), event(link, msg), state(link, msg), close(link) }
  constructor(sig, other, on, offer) {
    this.sig = sig; this.other = other; this.on = on; this.out = []; this.cand = []; this.last = performance.now(); this.closed = false; this.isOpen = false;
    const pc = this.pc = new RTCPeerConnection({ iceServers: NET.SERVER.ice || NET.ICE });
    pc.onicecandidate = e => { if (e.candidate) sig.send('CANDIDATE', other, { candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate, type: 'data', connectionId: 'rh' }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.close(); };
    if (offer) {
      pc.ondatachannel = e => this.wire(e.channel);
      this.ready = pc.setRemoteDescription(offer).then(() => pc.createAnswer()).then(a => pc.setLocalDescription(a)).then(() => { sig.send('ANSWER', other, { sdp: pc.localDescription.toJSON(), type: 'data', connectionId: 'rh' }); this.flushCand(); }).catch(e => { console.warn('co-op link', e); this.close(); });
    } else {
      this.wire(pc.createDataChannel('e', { ordered: true }));
      this.wire(pc.createDataChannel('s', { ordered: false, maxRetransmits: 0 }));
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => sig.send('OFFER', other, { sdp: pc.localDescription.toJSON(), type: 'data', connectionId: 'rh', label: 'rh', reliable: true, serialization: 'json' })).catch(e => { console.warn('co-op link', e); this.close(); });
    }
  }
  answer(sdp) { this.pc.setRemoteDescription(sdp).then(() => this.flushCand()).catch(e => { console.warn('co-op answer', e); this.close(); }); }
  candidate(c) { if (this.pc.remoteDescription) this.pc.addIceCandidate(c).catch(() => { }); else this.cand.push(c); }
  flushCand() { for (const c of this.cand.splice(0)) this.pc.addIceCandidate(c).catch(() => { }); }
  wire(ch) {
    if (ch.label === 'e') this.e = ch; else if (ch.label === 's') this.s = ch; else return;
    ch.onopen = () => { if (!this.isOpen && this.e && this.s && this.e.readyState === 'open' && this.s.readyState === 'open') { this.isOpen = true; this.last = performance.now(); this.on.open(this); } };
    ch.onclose = () => this.close();
    ch.onmessage = ev => {
      this.last = performance.now();
      let m; try { m = netParse(ev.data); } catch (e) { return; }
      if (!Array.isArray(m) && ch === this.e) return;
      if (ch === this.e) { for (const x of m) { if (!Array.isArray(x)) continue; try { this.on.event(this, x); } catch (e) { console.warn('co-op event', x && x[0], e); } } }
      else try { this.on.state(this, m); } catch (e) { console.warn('co-op state', e); }
    };
    if (ch.readyState === 'open') ch.onopen();
  }
  push(...m) { if (!this.closed) this.out.push(m); }        // goes out with the frame
  flush() { if (this.out.length && this.isOpen && this.e.readyState === 'open') { const o = this.out; this.out = []; this.e.send(JSON.stringify(o)); } }
  state(o) { if (this.isOpen && this.s.readyState === 'open' && this.s.bufferedAmount < 60000) this.s.send(JSON.stringify(o)); }
  close() {
    if (this.closed) return; this.closed = true;
    try { this.pc.close(); } catch (e) { }
    this.on.close(this);
  }
}

// ---------------------------------------------------------------- opening and joining a room
// both return an object with close(); 'on' as for NetLink, plus room(code) / fail(reason)
function netHost(on, code) {
  const R = { links: new Map(), code: code || NET.newCode(), closed: false };
  const open = () => {
    R.sig = new NetSignal(NET.PREFIX + R.code, {
      open: () => on.room(R.code),
      taken: () => { if (R.closed) return; R.code = NET.newCode(); open(); },
      lost: () => on.fail('server'),
      message: (type, src, p) => {
        if (R.closed || !p) return;
        const L = R.links.get(src);
        if (type === 'OFFER' && p.sdp) { if (L) L.close(); R.links.set(src, new NetLink(R.sig, src, Object.assign({}, on, { close: l => { if (R.links.get(src) === l) R.links.delete(src); on.close(l); } }), p.sdp)); }
        else if (type === 'CANDIDATE' && L && p.candidate) L.candidate(p.candidate);
      },
    });
  };
  open();
  R.close = () => { R.closed = true; R.sig.close(); for (const l of [...R.links.values()]) l.close(); };
  return R;
}
function netJoin(code, on) {
  const R = { closed: false }; let done = false;
  const fail = why => { if (done || R.closed) return; done = true; R.close(); on.fail(why); };
  const room = NET.PREFIX + code;
  R.sig = new NetSignal('rhg-' + netToken(), {
    open: () => { if (R.link) return; R.link = new NetLink(R.sig, room, Object.assign({}, on, { open: l => { done = true; clearTimeout(R.timer); on.open(l); }, close: l => { if (!done) fail('link'); else if (!R.closed) on.close(l); } })); },
    taken: () => fail('server'), lost: () => fail('server'),
    message: (type, src, p) => {
      if (type === 'EXPIRE' || type === 'LEAVE') { if (R.link && !R.link.pc.remoteDescription) fail('code'); return; }
      if (src !== room || !R.link || !p) return;
      if (type === 'ANSWER' && p.sdp) R.link.answer(p.sdp); else if (type === 'CANDIDATE' && p.candidate) R.link.candidate(p.candidate);
    },
  });
  R.timer = setTimeout(() => fail(R.link && R.link.pc.remoteDescription ? 'link' : R.sig.ok ? 'code' : 'server'), 25000);
  R.close = () => { R.closed = true; clearTimeout(R.timer); R.sig.close(); if (R.link) R.link.close(); };
  return R;
}
