// All CrazyGames SDK calls live here. The game works if the SDK is missing, blocked or disabled.
(function () {
  const S = { ready: false, sdkMute: false, onMute: null, device: null };
  const api = () => window.CrazyGames && window.CrazyGames.SDK;
  const call = (f) => { try { if (S.ready) f(api()); } catch (e) { /* ignore */ } };

  S.available = () => S.ready;

  S.init = function () {
    return new Promise((resolve) => {
      const a = api();
      if (!a) return resolve(false);
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => fin(false), 4000);
      try {
        Promise.resolve(a.init()).then(() => {
          S.ready = true;
          try {
            try { S.device = a.user.systemInfo.device.type; } catch (e) { /* ignore */ }
            const st = a.game.settings;
            if (st) S.sdkMute = !!st.muteAudio;
            if (a.game.addSettingsChangeListener) {
              a.game.addSettingsChangeListener((s) => { S.sdkMute = !!(s && s.muteAudio); if (S.onMute) S.onMute(); });
            }
          } catch (e) { /* ignore */ }
          fin(true);
        }).catch(() => fin(false));
      } catch (e) { fin(false); }
    });
  };

  S.loadingStart = () => call((a) => a.game.loadingStart());
  S.loadingStop = () => call((a) => a.game.loadingStop());
  S.gameplayStart = () => call((a) => a.game.gameplayStart());
  S.gameplayStop = () => call((a) => a.game.gameplayStop());
  S.happytime = () => call((a) => a.game.happytime());

  S.save = function (key, obj) {
    const s = JSON.stringify(obj);
    try { localStorage.setItem(key, s); } catch (e) { /* ignore */ }
    call((a) => a.data.setItem(key, s));
  };
  S.load = function (key) {
    let raw = null;
    try { if (S.ready) raw = api().data.getItem(key); } catch (e) { /* ignore */ }
    if (!raw) { try { raw = localStorage.getItem(key); } catch (e) { /* ignore */ } }
    try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  };

  // ---- multiplayer room sharing (CrazyGames Join/Invite buttons). Every call is optional and guarded. ----
  let lastRoom = '';
  S.roomUpdate = (code, joinable) => {
    const key = code + (joinable ? '1' : '0'); if (key === lastRoom) return; lastRoom = key;
    call((a) => { if (a.game.updateRoom) a.game.updateRoom({ roomId: code, isJoinable: !!joinable, inviteParams: { room: code } }); });
  };
  S.roomLeft = () => { if (!lastRoom) return; lastRoom = ''; call((a) => { if (a.game.leftRoom) a.game.leftRoom(); }); };
  S.inviteLink = (code) => { let l = null; try { if (S.ready && api().game.inviteLink) l = api().game.inviteLink({ room: code }); } catch (e) { /* ignore */ } return typeof l === 'string' ? l : null; };
  S.inviteParam = (k) => { try { if (S.ready && api().game.getInviteParam) { const v = api().game.getInviteParam(k); return v ? String(v) : ''; } } catch (e) { /* ignore */ } return ''; };
  S.instant = () => { try { if (!S.ready) return false; const g = api().game, v = g.isInstantMultiplayer; return typeof v === 'function' ? !!v.call(g) : !!v; } catch (e) { return false; } };
  S.onJoinRoom = (cb) => call((a) => { if (a.game.addJoinRoomListener) a.game.addJoinRoomListener((p) => { try { cb(p || {}); } catch (e) { /* ignore */ } }); });
  S.disableChat = () => { try { return !!(S.ready && api().game.settings && api().game.settings.disableChat); } catch (e) { return false; } };

  /** Between-games ad. Always calls done() exactly once, even if the ad fails. */
  S.midgame = function (done, hooks) {
    hooks = hooks || {};
    let finished = false;
    const end = () => { if (finished) return; finished = true; if (hooks.end) hooks.end(); done(); };
    if (!S.ready) return end();
    try {
      api().ad.requestAd('midgame', {
        adStarted: () => { if (hooks.start) hooks.start(); },
        adFinished: end,
        adError: end
      });
      setTimeout(end, 90000);
    } catch (e) { end(); }
  };

  window.GameSDK = S;
})();
