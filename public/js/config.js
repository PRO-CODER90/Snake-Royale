// Settings. Set ADS_ENABLED to true only after CrazyGames selects the game for Full Launch.
window.CONFIG = {
  ADS_ENABLED: false,
  ONLINE_ENABLED: true,  // false hides 'Play with friends' (the CrazyGames build turns it off, see notes)
  START_MENU: true,      // true: show the mode menu first. false: jump straight into a 1-player Danger zone game.
  SAVE_KEY: 'snakeroyale.v1',
  ARENA_R: 2400,        // arena radius in world units
  HUNTERS: 5,           // Infinite space: how many AI snakes actively hunt the player
  BOTS: 15,             // AI opponents
  // Safe zone: hold, then shrink to radius r. Times in seconds.
  PHASES: [
    { r: 1800, hold: 16, shrink: 14 },
    { r: 1200, hold: 14, shrink: 12 },
    { r: 750,  hold: 12, shrink: 11 },
    { r: 420,  hold: 10, shrink: 10 },
    { r: 200,  hold: 9,  shrink: 9 },
    { r: 70,   hold: 8,  shrink: 8 }
  ]
};
(function () {
  // Test switches, honoured only on your own computer.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
  const q = new URLSearchParams(location.search);
  if (local && q.get('ads') === '1') window.CONFIG.ADS_ENABLED = true;
  window.CONFIG.DEBUG = false;
})();
