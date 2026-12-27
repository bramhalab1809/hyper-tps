// ============================================================
// HYPER TPS — WEBSOCKET MULTIPLAYER CLIENT (HF SPACE COMPATIBLE)
// ============================================================
window.HyperNet = (function () {
  'use strict';

  let ws = null;
  let connected = false;
  let myId = null;
  let myTeam = 'ffa';
  let pingTimer = null;
  let lastSendTime = 0;
  let callbacks = {};

  function setCallbacks(cb) {
    callbacks = cb || {};
  }

  function disconnect() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    if (ws) {
      try { ws.onclose = null; ws.onerror = null; ws.onmessage = null; ws.close(); } catch (e) {}
      ws = null;
    }
    connected = false;
    myId = null;
    if (callbacks.onStatus) callbacks.onStatus(false, 0);
  }

  function connect(wsBaseUrl, room, mode, name, outfit) {
    disconnect();
    const cleanUrl = (wsBaseUrl || '').trim();
    if (!cleanUrl || !cleanUrl.startsWith('ws')) {
      if (callbacks.onStatus) callbacks.onStatus(false, 0);
      return;
    }

    const sep = cleanUrl.includes('?') ? '&' : '?';
    const fullUrl =
      `${cleanUrl}${sep}room=${encodeURIComponent(room)}` +
      `&mode=${encodeURIComponent(mode)}` +
      `&name=${encodeURIComponent(name)}` +
      `&outfit=${encodeURIComponent(outfit)}`;

    try {
      ws = new WebSocket(fullUrl);
    } catch (e) {
      if (callbacks.onStatus) callbacks.onStatus(false, 0);
      return;
    }

    ws.onopen = () => {
      connected = true;
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send('{"type":"ping"}');
        }
      }, 20000);
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.type === 'welcome') {
        myId = msg.id;
        myTeam = msg.team || 'ffa';
        if (callbacks.onWelcome) callbacks.onWelcome(msg);
        if (callbacks.onStatus) callbacks.onStatus(true, (msg.players ? msg.players.length : 0) + 1);
      } else if (msg.type === 'player_joined') {
        if (callbacks.onPlayerJoined) callbacks.onPlayerJoined(msg.player);
        if (callbacks.onStatus) callbacks.onStatus(true, msg.count || 1);
      } else if (msg.type === 'player_left') {
        if (callbacks.onPlayerLeft) callbacks.onPlayerLeft(msg.id, msg.name);
        if (callbacks.onStatus) callbacks.onStatus(true, msg.count || 1);
      } else if (msg.type === 'player_state') {
        if (callbacks.onPlayerState) callbacks.onPlayerState(msg);
      } else if (msg.type === 'player_hp') {
        if (callbacks.onPlayerHp) callbacks.onPlayerHp(msg);
      } else if (msg.type === 'remote_shoot') {
        if (callbacks.onRemoteShoot) callbacks.onRemoteShoot(msg);
      } else if (msg.type === 'take_damage') {
        if (callbacks.onTakeDamage) callbacks.onTakeDamage(msg);
      } else if (msg.type === 'kill_event') {
        if (callbacks.onKillEvent) callbacks.onKillEvent(msg);
      } else if (msg.type === 'player_respawn') {
        if (callbacks.onPlayerRespawn) callbacks.onPlayerRespawn(msg.id);
      }
    };

    ws.onerror = () => {
      if (callbacks.onStatus) callbacks.onStatus(false, 0);
    };

    ws.onclose = () => {
      const wasConnected = connected;
      connected = false;
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      if (callbacks.onStatus) callbacks.onStatus(false, 0);
      if (wasConnected && callbacks.onDisconnect) callbacks.onDisconnect();
    };
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function sendState(stateObj) {
    if (!connected || !ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - lastSendTime < 66) return;
    lastSendTime = now;
    ws.send(JSON.stringify({ type: 'state', ...stateObj }));
  }

  function sendShoot(fromArr, toArr, weaponId) {
    send({ type: 'shoot', from: fromArr, to: toArr, weapon: weaponId });
  }

  function sendHit(targetId, damage, headshot, weaponId) {
    send({ type: 'hit', targetId, damage: Math.round(damage), headshot: !!headshot, weapon: weaponId });
  }

  function sendHeal(amount) {
    send({ type: 'heal', amount: Math.round(amount || 45) });
  }

  function sendRespawn() {
    send({ type: 'respawn' });
  }

  return {
    setCallbacks,
    connect,
    disconnect,
    sendState,
    sendShoot,
    sendHit,
    sendHeal,
    sendRespawn,
    isConnected: () => connected,
    getId: () => myId,
    getTeam: () => myTeam
  };
})();
