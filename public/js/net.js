// Room-code networking. Real transport: PeerJS (WebRTC peer-to-peer, free public broker).
// ?mocknet=1 swaps in a same-browser BroadcastChannel transport used only for testing.
(function () {
  'use strict';
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', PREFIX = 'snkroyale-';
  const mock = /[?&]mocknet=1/.test(location.search);
  const newCode = () => { let c = ''; for (let i = 0; i < 5; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return c; };
  const wrap = (c) => {
    const w = { id: Math.random().toString(36).slice(2), open: true, onMessage: null, onClose: null, send(o) { if (w.open) try { c.send(o); } catch (e) { /* ignore */ } }, close() { w.open = false; try { c.close(); } catch (e) { /* ignore */ } } };
    c.on('data', (d) => { if (w.onMessage) w.onMessage(d); });
    c.on('close', () => { w.open = false; if (w.onClose) w.onClose(); });
    c.on('error', () => { w.open = false; if (w.onClose) w.onClose(); });
    return w;
  };
  const peerHost = (h) => {
    let peer = null, tries = 0, closed = false;
    const make = () => {
      const code = newCode();
      peer = new window.Peer(PREFIX + code, { debug: 0 });
      peer.on('open', () => h.onCode(code));
      peer.on('connection', (c) => { c.on('open', () => h.onJoin(wrap(c))); });
      peer.on('error', (e) => {
        if (e && e.type === 'unavailable-id' && tries++ < 5 && !closed) { try { peer.destroy(); } catch (x) { /* ignore */ } make(); } else if (!closed) h.onError(e);
      });
    };
    make();
    return { close() { closed = true; try { peer.destroy(); } catch (e) { /* ignore */ } } };
  };
  const peerJoin = (code, h) => {
    let peer = new window.Peer({ debug: 0 }), closed = false;
    peer.on('open', () => {
      const c = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
      c.on('open', () => h.onOpen(wrap(c)));
      c.on('error', (e) => { if (!closed) h.onError(e); });
    });
    peer.on('error', (e) => { if (!closed) h.onError(e); });
    return { close() { closed = true; try { peer.destroy(); } catch (e) { /* ignore */ } } };
  };

  // ---- mock (testing) ----
  const mockHost = (h) => {
    const code = newCode(), ch = new BroadcastChannel('snk-' + code), conns = {};
    ch.onmessage = (ev) => {
      const { from, to, m } = ev.data;
      if (to !== 'host') return;
      if (m.__open) {
        const w = { id: from, open: true, onMessage: null, onClose: null, send(o) { if (w.open) ch.postMessage({ from: 'host', to: from, m: JSON.parse(JSON.stringify(o)) }); }, close() { w.open = false; ch.postMessage({ from: 'host', to: from, m: { __close: 1 } }); } };
        conns[from] = w; h.onJoin(w);
      } else if (m.__close) { const w = conns[from]; if (w) { w.open = false; if (w.onClose) w.onClose(); } }
      else if (conns[from] && conns[from].onMessage) conns[from].onMessage(m);
    };
    setTimeout(() => h.onCode(code), 50);
    return { close() { Object.values(conns).forEach((w) => w.close()); ch.close(); } };
  };
  const mockJoin = (code, h) => {
    const ch = new BroadcastChannel('snk-' + code), me = Math.random().toString(36).slice(2);
    const w = { id: me, open: true, onMessage: null, onClose: null, send(o) { if (w.open) ch.postMessage({ from: me, to: 'host', m: JSON.parse(JSON.stringify(o)) }); }, close() { w.open = false; ch.postMessage({ from: me, to: 'host', m: { __close: 1 } }); } };
    ch.onmessage = (ev) => {
      const { from, to, m } = ev.data;
      if (to !== me) return;
      if (m.__close) { w.open = false; if (w.onClose) w.onClose(); } else if (w.onMessage) w.onMessage(m);
    };
    ch.postMessage({ from: me, to: 'host', m: { __open: 1 } });
    setTimeout(() => h.onOpen(w), 30);
    return { close() { w.close(); ch.close(); } };
  };

  window.Net = {
    available() { return mock || typeof window.Peer === 'function'; },
    host(h) { return mock ? mockHost(h) : peerHost(h); },
    join(code, h) { return mock ? mockJoin(code, h) : peerJoin(code, h); }
  };
})();
