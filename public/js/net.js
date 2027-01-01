// Room-code networking. Real transport: PeerJS (WebRTC peer-to-peer, free public broker).
(function () {
  'use strict';
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', PREFIX = 'snkroyale-';
  const newCode = () => { let c = ''; for (const b of crypto.getRandomValues(new Uint8Array(5))) c += ALPHA[b % ALPHA.length]; return c; };
  const wrap = (c) => {
    const w = { id: Math.random().toString(36).slice(2), open: true, onMessage: null, onClose: null, send(o) { if (w.open) try { c.send(o); } catch (e) { /* ignore */ } }, close() { w.open = false; try { c.close(); } catch (e) { /* ignore */ } } };
    c.on('data', (d) => { if (w.onMessage) w.onMessage(d); });
    c.on('close', () => { w.open = false; if (w.onClose) w.onClose(); });
    c.on('error', () => { w.open = false; if (w.onClose) w.onClose(); });
    return w;
  };
  const peerHost = (h) => {
    let peer = null, tries = 0, closed = false, ready = false;
    const make = () => {
      const code = newCode();
      peer = new window.Peer(PREFIX + code, { debug: 0 });
      peer.on('open', () => { ready = true; h.onCode(code); });
      // losing the broker must not end a running room: players stay connected, so just reconnect
      peer.on('disconnected', () => { if (ready && !closed) setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 3000); });
      peer.on('connection', (c) => {
        if (c.serialization !== 'json') { c.close(); return; }   // the game only speaks JSON
        c.on('open', () => h.onJoin(wrap(c)));
      });
      peer.on('error', (e) => {
        if (e && e.type === 'unavailable-id' && tries++ < 5 && !closed) { try { peer.destroy(); } catch (x) { /* ignore */ } make(); } else if (!closed && !ready) h.onError(e);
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

  window.Net = {
    available() { return typeof window.Peer === 'function'; },
    host(h) { return peerHost(h); },
    join(code, h) { return peerJoin(code, h); }
  };
})();
