// ============================================================
// HYPER TPS — GLOBAL CONFIG (EDIT SERVER URL HERE IF NEEDED)
// ============================================================
window.HYPER_CONFIG = {
  // Replace with your Hugging Face Space WebSocket URL if you chose a different Space name:
  DEFAULT_WS_URL: 'wss://bramha1809-hyper-tps-server.hf.space/ws',

  OUTFITS: [
    { id: 'ranger', name: 'Tactical Ranger', price: 0, limited: false, vest: 0x334155, armor: 0x1e293b, accent: 0xf59e0b, visor: 0x38bdf8 },
    { id: 'shadow', name: 'Shadow Ops', price: 120, limited: false, vest: 0x111827, armor: 0x090d16, accent: 0x06b6d4, visor: 0x22d3ee },
    { id: 'viper', name: 'Crimson Viper', price: 250, limited: true, vest: 0x450a0a, armor: 0x1f1114, accent: 0xfbbf24, visor: 0xf87171 },
    { id: 'arctic', name: 'Arctic Ghost', price: 400, limited: true, vest: 0xdbeafe, armor: 0x64748b, accent: 0x0284c7, visor: 0x38bdf8 },
    { id: 'cyber', name: 'Royal Cyber', price: 600, limited: true, vest: 0x2e1065, armor: 0x1e1b4b, accent: 0xfacc15, visor: 0xe879f9 }
  ],

  WEAPONS: [
    { id: 'dagger',  name: 'Dagger',    type: 'melee', damage: 68, headshotMult: 1.4, fireRate: 0.32, magSize: Infinity, reloadTime: 0,    spread: 0,     hipSpread: 0,     pellets: 1, range: 4.2, recoilPitch: 0.012, auto: false, crosshairGap: 0,  has8xScope: false },
    { id: 'pistol',  name: 'Pistol',    type: 'gun',   damage: 30, headshotMult: 1.6, fireRate: 0.20, magSize: 12,       reloadTime: 0.95, spread: 0.010, hipSpread: 0.014, pellets: 1, range: 115, recoilPitch: 0.018, auto: false, crosshairGap: 8,  has8xScope: false },
    { id: 'rifle',   name: 'Rifle',     type: 'gun',   damage: 23, headshotMult: 1.6, fireRate: 0.10, magSize: 30,       reloadTime: 1.35, spread: 0.016, hipSpread: 0.022, pellets: 1, range: 135, recoilPitch: 0.012, auto: true,  crosshairGap: 11, has8xScope: false },
    { id: 'shotgun', name: 'Shotgun',   type: 'gun',   damage: 19, headshotMult: 1.5, fireRate: 0.68, magSize: 8,        reloadTime: 1.55, spread: 0.068, hipSpread: 0.075, pellets: 6, range: 60,  recoilPitch: 0.052, auto: false, crosshairGap: 19, has8xScope: false },
    { id: 'sniper',  name: 'Sniper 8x', type: 'gun',   damage: 95, headshotMult: 2.0, fireRate: 1.15, magSize: 5,        reloadTime: 2.00, spread: 0.001, hipSpread: 0.048, pellets: 1, range: 260, recoilPitch: 0.065, auto: false, crosshairGap: 15, has8xScope: true }
  ],

  BOT_NAMES: ['Viper', 'Karan', 'Nova', 'Ghost', 'Rex', 'Arjun', 'Blaze', 'Zara'],
  SPAWN_POINTS: [
    [24, 2], [-26, 2], [2, -22], [12, 12], [-12, -8],
    [32, -8], [-32, 10], [22, -26], [-24, 27], [4, 28]
  ]
};
