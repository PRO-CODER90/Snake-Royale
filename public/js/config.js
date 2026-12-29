// Settings.
window.CONFIG = {
  ADS_ENABLED: false,
  ONLINE_ENABLED: true,  // false hides 'Play with friends'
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
