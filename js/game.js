(function () {
      'use strict';

      // ============================================================
      // 1. PERSISTENCE, OUTFITS & MODES
      // ============================================================
      const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;
      const loadS = (k, f) => { try { const v = localStorage.getItem(k); return v !== null ? v : f; } catch (e) { return f; } };
      const saveS = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) {} };

      const OUTFITS = window.HYPER_CONFIG.OUTFITS;

      let controlMode = loadS('htps_mode', isTouchDevice ? 'mobile' : 'pc');
      let qualityMode = loadS('htps_qual', isTouchDevice ? 'low' : 'low');
      let coins = Number(loadS('htps_coins', '150')) || 0;
      let bestKills = Number(loadS('htps_best', '0')) || 0;
      let playerName = loadS('htps_name', 'Agent-' + Math.floor(100 + Math.random() * 899));
      let ownedOutfits = JSON.parse(loadS('htps_owned', '["ranger"]'));
      let equippedOutfitId = loadS('htps_outfit', 'ranger');

      let mainMode = 'global'; // 'global' | 'friends'
      let roomSubMode = 'ffa'; // 'ffa' | 'duo' | 'squad' | 'duel'
      let roomCode = 'S3A7';
      let serverWsUrl = loadS('htps_ws_url', window.HYPER_CONFIG.DEFAULT_WS_URL || '');
      let gameState = 'menu';

      const WEAPONS = window.HYPER_CONFIG.WEAPONS;
      const ammoState = WEAPONS.map((w) => w.magSize);

      // ============================================================
      // 2. SYNTH AUDIO (ZERO EXTERNAL ASSETS)
      // ============================================================
      const Sound = {
        ctx: null, muted: false, noiseBuf: null,
        unlock() {
          if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            this.ctx = new AC();
            const sr = this.ctx.sampleRate;
            const buf = this.ctx.createBuffer(1, Math.floor(sr * 0.35), sr);
            const d = buf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            this.noiseBuf = buf;
          }
          if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        },
        tone(f1, f2, dur, g, type) {
          if (this.muted || !this.ctx) return;
          const now = this.ctx.currentTime;
          const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
          o.type = type || 'triangle';
          o.frequency.setValueAtTime(f1, now);
          o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
          gn.gain.setValueAtTime(g, now);
          gn.gain.exponentialRampToValueAtTime(0.001, now + dur);
          o.connect(gn); gn.connect(this.ctx.destination);
          o.start(now); o.stop(now + dur + 0.02);
        },
        noise(dur, freq, type, g) {
          if (this.muted || !this.ctx || !this.noiseBuf) return;
          const now = this.ctx.currentTime;
          const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
          const f = this.ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq, now);
          const gn = this.ctx.createGain(); gn.gain.setValueAtTime(g, now); gn.gain.exponentialRampToValueAtTime(0.001, now + dur);
          s.connect(f); f.connect(gn); gn.connect(this.ctx.destination);
          s.start(now); s.stop(now + dur + 0.02);
        },
        slash() { this.noise(0.13, 1500, 'bandpass', 0.18); this.tone(420, 140, 0.11, 0.07, 'sine'); },
        pistol() { this.noise(0.10, 1600, 'highpass', 0.20); this.tone(230, 55, 0.08, 0.15, 'sawtooth'); },
        rifle() { this.noise(0.07, 1900, 'bandpass', 0.18); this.tone(200, 60, 0.06, 0.12, 'square'); },
        shotgun() { this.noise(0.22, 700, 'lowpass', 0.30); this.tone(135, 36, 0.20, 0.22, 'sawtooth'); },
        sniper() { this.noise(0.26, 950, 'bandpass', 0.34); this.tone(180, 32, 0.24, 0.26, 'sawtooth'); setTimeout(() => this.tone(620, 420, 0.06, 0.06, 'square'), 260); },
        scopeIn() { this.tone(420, 760, 0.05, 0.05, 'sine'); },
        botShot() { this.noise(0.07, 1200, 'bandpass', 0.08); },
        hit() { this.tone(980, 1320, 0.04, 0.09, 'triangle'); },
        kill() { this.tone(540, 1080, 0.10, 0.12, 'triangle'); setTimeout(() => this.tone(880, 1320, 0.10, 0.10, 'sine'), 55); },
        hurt() { this.noise(0.11, 360, 'lowpass', 0.18); this.tone(120, 55, 0.11, 0.14, 'sawtooth'); },
        pickup() { this.tone(620, 1180, 0.10, 0.10, 'sine'); },
        heal() { this.tone(440, 880, 0.18, 0.10, 'sine'); },
        bird() { this.tone(1100, 740, 0.12, 0.06, 'sine'); setTimeout(() => this.tone(1260, 820, 0.10, 0.05, 'sine'), 130); },
        switchWep() { this.tone(520, 740, 0.05, 0.07, 'triangle'); },
        reload() { this.tone(380, 260, 0.06, 0.07, 'square'); },
        empty() { this.tone(220, 170, 0.04, 0.06, 'square'); },
        jump() { this.tone(160, 310, 0.09, 0.06, 'sine'); },
        step() { this.noise(0.035, 360, 'lowpass', 0.035); }
      };

      // ============================================================
      // 3. DOM REFERENCES
      // ============================================================
      const $ = (id) => document.getElementById(id);
      const canvas = $('game-canvas');
      const damageVignette = $('damage-vignette');
      const menuScreen = $('menu-screen');
      const roomScreen = $('room-screen');
      const outfitScreen = $('outfit-screen');
      const controlScreen = $('control-screen');
      const gameoverScreen = $('gameover-screen');
      const hud = $('hud');
      const mobileControls = $('mobile-controls');
      const toastEl = $('toast');
      const killFeedEl = $('kill-feed');
      const minimapCanvas = $('minimap');
      const mmCtx = minimapCanvas.getContext('2d');

      const playerNameInput = $('player-name-input');
      playerNameInput.value = playerName;

      let toastTimer = null;
      function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1450);
      }

      function addKillFeed(text, color) {
        const div = document.createElement('div');
        div.className = 'kf-item';
        if (color) div.style.borderLeftColor = color;
        div.textContent = text;
        killFeedEl.prepend(div);
        while (killFeedEl.children.length > 4) killFeedEl.lastChild.remove();
        setTimeout(() => { if (div.parentNode) div.remove(); }, 4500);
      }

      function addCoins(amount) {
        coins += amount;
        player.matchCoins += amount;
        saveS('htps_coins', coins);
        $('menu-coins').textContent = coins;
      if ($('hf-server-input')) $('hf-server-input').value = serverWsUrl;
        $('shop-coins').textContent = coins;
        $('hud-coins').textContent = coins;
      }

      // ============================================================
      // 4. THREE.JS ULTRA-LOW-LAG WORLD
      // ============================================================
      const WORLD_HALF = 62;
      const TERRAIN_SIZE = 160;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
      renderer.shadowMap.enabled = false;
      renderer.outputEncoding = THREE.sRGBEncoding;

      function applyQuality() {
        const maxDpr = qualityMode === 'low' ? (isTouchDevice ? 0.85 : 1.0) : (isTouchDevice ? 1.15 : 1.4);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      }
      applyQuality();

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x9bc4e8);
      scene.fog = new THREE.Fog(0xb5d3ec, 46, 122);
      const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.2, 155);

      scene.add(new THREE.HemisphereLight(0xdff0ff, 0x5c6e46, 0.96));
      const sun = new THREE.DirectionalLight(0xfff5e0, 0.84);
      sun.position.set(42, 68, 35);
      scene.add(sun);

      function getTerrainHeight(x, z) {
        const d = Math.hypot(x, z);
        const basin = Math.min(1, Math.max(0, (d - 26) / 30));
        const road = Math.min(1, Math.max(0, (Math.abs(z) - 5.5) / 7));
        const hills = Math.sin(x * 0.055) * Math.cos(z * 0.055) * 3.8 + Math.sin(x * 0.11 + 1.2) * Math.sin(z * 0.09) * 1.6;
        const rim = d > 56 ? Math.pow((d - 56) * 0.22, 1.8) * 3.2 : 0;
        return Math.max(-0.4, hills * basin * road + rim);
      }

      const segs = isTouchDevice ? 28 : 38;
      const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
      terrainGeo.rotateX(-Math.PI / 2);
      const posAttr = terrainGeo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const cTmp = new THREE.Color();
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i), vz = posAttr.getZ(i), vy = getTerrainHeight(vx, vz);
        posAttr.setY(i, vy);
        const mainRoad = Math.abs(vz) < 4.2 && Math.abs(vx) < 62;
        const crossRoad = Math.abs(vx) < 3.4 && Math.abs(vz) < 46;
        if (mainRoad || crossRoad) cTmp.setHex(0x474e56);
        else if (Math.abs(vz) < 6.4 && Math.abs(vx) < 62) cTmp.setHex(0x8c7b5c);
        else if (vy > 6.5) cTmp.setHex(0x7c7d78);
        else if (vy > 3.2) cTmp.setHex(0x5f7d42);
        else cTmp.setHex(Math.sin(vx * 0.14) * Math.cos(vz * 0.14) > 0.2 ? 0x6b8e4e : 0x56783d);
        colors[i * 3] = cTmp.r; colors[i * 3 + 1] = cTmp.g; colors[i * 3 + 2] = cTmp.b;
      }
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      terrainGeo.computeVertexNormals();
      const terrainMesh = new THREE.Mesh(terrainGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
      scene.add(terrainMesh);

      const solidBoxes = [];
      const shootables = [terrainMesh];
      const matConcrete = new THREE.MeshLambertMaterial({ color: 0xd4cfc5 });
      const matBrick = new THREE.MeshLambertMaterial({ color: 0x9e5f4d });
      const matPlaster = new THREE.MeshLambertMaterial({ color: 0xc2c8c9 });
      const matRoof = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const matWin = new THREE.MeshBasicMaterial({ color: 0x1e293b });
      const matCrate = new THREE.MeshLambertMaterial({ color: 0x8b6742 });
      const matBarrier = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const matTrunk = new THREE.MeshLambertMaterial({ color: 0x5b3f28 });
      const matPine = new THREE.MeshLambertMaterial({ color: 0x2f5a33 });
      const matLeaf = new THREE.MeshLambertMaterial({ color: 0x467c3b });

      function addCollider(x, z, w, d, topY, isBuilding) {
        solidBoxes.push({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5, maxY: topY, isBuilding: !!isBuilding });
      }

      function buildBuilding(x, z, w, d, h, wallMat) {
        const y0 = getTerrainHeight(x, z);
        const g = new THREE.Group(); g.position.set(x, y0, z);
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h + 1.5, d), wallMat);
        body.position.y = (h - 1.5) * 0.5; g.add(body); shootables.push(body);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.5, d + 0.5), matRoof);
        roof.position.y = h + 0.25; g.add(roof);
        const winGeo = new THREE.BoxGeometry(1.4, 1.3, 0.12);
        for (let c = -1; c <= 1; c += 2) {
          const wf = new THREE.Mesh(winGeo, matWin); wf.position.set(c * (w * 0.25), 2.8, d * 0.5 + 0.04); g.add(wf);
          const wb = new THREE.Mesh(winGeo, matWin); wb.position.set(c * (w * 0.25), 2.8, -d * 0.5 - 0.04); g.add(wb);
        }
        scene.add(g);
        addCollider(x, z, w, d, y0 + h + 0.6, true);
      }

      buildBuilding(-18, -16, 12, 9, 8.0, matConcrete);
      buildBuilding(19, -15, 11, 8.5, 5.4, matBrick);
      buildBuilding(-20, 17, 14, 10, 6.2, matPlaster);
      buildBuilding(17, 18, 9.5, 9.5, 8.2, matConcrete);
      buildBuilding(38, -2, 10, 8, 5.2, matPlaster);
      buildBuilding(-40, 14, 10, 8.5, 5.6, matBrick);

      [
        { x: -6, z: -7.5, w: 3.6, d: 0.9, h: 1.5, mat: matBarrier },
        { x: 7, z: 7.5, w: 3.6, d: 0.9, h: 1.5, mat: matBarrier },
        { x: -9, z: 8.5, w: 1.8, d: 1.8, h: 1.8, mat: matCrate },
        { x: 11, z: -7.8, w: 1.9, d: 1.9, h: 1.9, mat: matCrate },
        { x: -24, z: -6.8, w: 3.2, d: 0.9, h: 1.4, mat: matBarrier },
        { x: 25, z: 7.2, w: 3.2, d: 0.9, h: 1.4, mat: matBarrier },
        { x: 4, z: 22, w: 3.4, d: 0.9, h: 1.5, mat: matBarrier }
      ].forEach((c) => {
        const y0 = getTerrainHeight(c.x, c.z);
        const m = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h + 0.6, c.d), c.mat);
        m.position.set(c.x, y0 + (c.h - 0.6) * 0.5, c.z);
        scene.add(m); shootables.push(m); addCollider(c.x, c.z, c.w, c.d, y0 + c.h, false);
      });

      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.40, 3.0, 5);
      const pineGeo = new THREE.ConeGeometry(2.2, 4.2, 6);
      const leafGeo = new THREE.DodecahedronGeometry(2.2, 0);
      [[-10,-24],[-31,-18],[-28,-9],[12,-26],[30,-22],[35,-14],[45,10],[36,19],[11,30],[-14,29],[-34,22],[-46,22],[-48,-10],[6,-42],[20,-40],[-40,-35],[40,32],[-32,7],[31,6],[-8,-13],[8,13]].forEach(([tx, tz], idx) => {
        const y0 = getTerrainHeight(tx, tz);
        const g = new THREE.Group(); g.position.set(tx, y0, tz);
        const tr = new THREE.Mesh(trunkGeo, matTrunk); tr.position.y = 1.4; g.add(tr);
        const top = new THREE.Mesh(idx % 2 === 0 ? pineGeo : leafGeo, idx % 2 === 0 ? matPine : matLeaf);
        top.position.y = 4.0; g.add(top);
        scene.add(g); shootables.push(tr); addCollider(tx, tz, 0.85, 0.85, y0 + 4.2, false);
      });

      function resolveObstacles(pos, r) {
        for (let i = 0; i < solidBoxes.length; i++) {
          const b = solidBoxes[i];
          if (pos.y > b.maxY + 0.1) continue;
          const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
          const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
          const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            if (d2 > 0.00001) {
              const d = Math.sqrt(d2);
              pos.x += (dx / d) * (r - d); pos.z += (dz / d) * (r - d);
            } else pos.x = b.minX - r;
          }
        }
        pos.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, pos.x));
        pos.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, pos.z));
      }

      // ============================================================
      // 5. SOLDIER RIG, OUTFITS & WEAPON MESHES
      // ============================================================
      const shadowGeo = new THREE.CircleGeometry(0.54, 12);
      const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28, depthWrite: false });
      const matSkin = new THREE.MeshLambertMaterial({ color: 0xd9a074 });
      const matMetal = new THREE.MeshLambertMaterial({ color: 0x475569 });
      const matDarkMetal = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const matBlade = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
      const matWood = new THREE.MeshLambertMaterial({ color: 0x7c4a2d });

      function createSoldierRig(palette) {
        const root = new THREE.Group();
        const armorMat = new THREE.MeshLambertMaterial({ color: palette.armor });
        const vestMat = new THREE.MeshLambertMaterial({ color: palette.vest });
        const accentMat = new THREE.MeshLambertMaterial({ color: palette.accent });
        const visorMat = new THREE.MeshBasicMaterial({ color: palette.visor });

        const legL = new THREE.Group(); legL.position.set(-0.18, 0.85, 0);
        const legLM = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.26), armorMat); legLM.position.y = -0.425; legL.add(legLM); root.add(legL);
        const legR = new THREE.Group(); legR.position.set(0.18, 0.85, 0);
        const legRM = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.26), armorMat); legRM.position.y = -0.425; legR.add(legRM); root.add(legR);

        const torso = new THREE.Group(); torso.position.set(0, 1.18, 0); root.add(torso);
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.34), vestMat); torso.add(body);
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.16), armorMat); pack.position.set(0, 0.04, 0.22); torso.add(pack);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.11, 0.36), accentMat); stripe.position.set(0, 0.22, 0); torso.add(stripe);

        const head = new THREE.Group(); head.position.set(0, 0.56, 0);
        const headM = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), matSkin);
        const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.24, 0.40), armorMat); helmet.position.set(0, 0.10, 0);
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.08), visorMat); visor.position.set(0, 0.02, -0.18);
        head.add(headM, helmet, visor); torso.add(head);

        const armL = new THREE.Group(); armL.position.set(-0.42, 0.24, 0);
        const armLM = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.18), armorMat); armLM.position.set(0, -0.22, -0.08); armL.add(armLM); torso.add(armL);

        const armR = new THREE.Group(); armR.position.set(0.42, 0.22, 0);
        const armRM = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.18), armorMat); armRM.position.set(0, 0, -0.24); armRM.rotation.x = Math.PI * 0.48; armR.add(armRM); torso.add(armR);

        return { root, legL, legR, torso, head, armL, armR, body, headM, helmet, armorMat, vestMat, accentMat, visorMat };
      }

      const playerGroup = new THREE.Group(); scene.add(playerGroup);
      const blobShadow = new THREE.Mesh(shadowGeo, shadowMat); blobShadow.rotation.x = -Math.PI / 2; scene.add(blobShadow);
      const pRig = createSoldierRig(OUTFITS[0]);
      playerGroup.add(pRig.root);

      function applyOutfitToPlayer() {
        const o = OUTFITS.find((x) => x.id === equippedOutfitId) || OUTFITS[0];
        pRig.vestMat.color.setHex(o.vest);
        pRig.armorMat.color.setHex(o.armor);
        pRig.accentMat.color.setHex(o.accent);
        pRig.visorMat.color.setHex(o.visor);
      }
      applyOutfitToPlayer();

      const weaponMount = new THREE.Group(); weaponMount.position.set(0, 0.02, -0.52); pRig.armR.add(weaponMount);
      const muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
      muzzleFlash.visible = false; weaponMount.add(muzzleFlash);
      const slashArc = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 6, 16, Math.PI * 0.72), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, side: THREE.DoubleSide }));
      slashArc.position.set(0, 0.05, -0.65); slashArc.rotation.x = Math.PI * 0.5; slashArc.visible = false; pRig.torso.add(slashArc);

      function buildDagger() {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.20), matDarkMetal));
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.48), matBlade); b.position.set(0, 0.01, -0.36); g.add(b);
        g.userData.muzzleZ = -0.60; return g;
      }
      function buildPistol() {
        const g = new THREE.Group();
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.10, 0.36), matDarkMetal); s.position.set(0, 0.06, -0.10); g.add(s);
        const gr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.10), matMetal); gr.position.set(0, -0.05, 0.02); g.add(gr);
        g.userData.muzzleZ = -0.36; return g;
      }
      function buildRifle() {
        const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.13, 0.62), matDarkMetal); b.position.set(0, 0.05, -0.18); g.add(b);
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.44, 5), matMetal); br.rotation.x = Math.PI / 2; br.position.set(0, 0.06, -0.66); g.add(br);
        g.userData.muzzleZ = -0.90; return g;
      }
      function buildShotgun() {
        const g = new THREE.Group();
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.56), matDarkMetal); b.position.set(0, 0.05, -0.16); g.add(b);
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.24), matWood); p.position.set(0, 0.01, -0.44); g.add(p);
        g.userData.muzzleZ = -0.86; return g;
      }
      function buildSniper() {
        const g = new THREE.Group();
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.13, 0.78), matDarkMetal); chassis.position.set(0, 0.05, -0.22); g.add(chassis);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.72, 6), matMetal); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.06, -0.92); g.add(barrel);
        const brake = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.10), matDarkMetal); brake.position.set(0, 0.06, -1.28); g.add(brake);
        const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.030, 0.38, 8), matDarkMetal); scopeTube.rotation.x = Math.PI / 2; scopeTube.position.set(0, 0.16, -0.26); g.add(scopeTube);
        const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })); scopeLens.rotation.x = Math.PI / 2; scopeLens.position.set(0, 0.16, -0.45); g.add(scopeLens);
        g.userData.muzzleZ = -1.32; return g;
      }
      const weaponMeshes = [buildDagger(), buildPistol(), buildRifle(), buildShotgun(), buildSniper()];
      weaponMeshes.forEach((m, i) => { m.visible = i === 0; weaponMount.add(m); });

      // ============================================================
      // 6. LOOT CRATES (DEATH DROPS) + SKY SUPPLY BIRDS
      // ============================================================
      const lootItems = []; // { mesh, beam, pos, type: 'medkit'|'coins'|'supply', vy, falling, life }
      const lootBoxGeo = new THREE.BoxGeometry(0.72, 0.52, 0.72);
      const beamGeo = new THREE.CylinderGeometry(0.14, 0.28, 12, 6, 1, true);
      const matLootGold = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
      const matLootMed = new THREE.MeshLambertMaterial({ color: 0x22c55e });
      const matBeamGold = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
      const matBeamMed = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });

      function spawnLoot(x, z, type, fromSkyY) {
        if (lootItems.length > 14) {
          const old = lootItems.shift();
          scene.remove(old.mesh);
        }
        const g = new THREE.Group();
        const isMed = type === 'medkit' || type === 'supply';
        const box = new THREE.Mesh(lootBoxGeo, isMed ? matLootMed : matLootGold);
        g.add(box);
        const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.10, 0.76), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.36, 0.76), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        if (isMed) { g.add(cross1, cross2); }
        const beam = new THREE.Mesh(beamGeo, isMed ? matBeamMed : matBeamGold);
        beam.position.y = 6;
        g.add(beam);

        const gy = getTerrainHeight(x, z);
        const startY = fromSkyY !== undefined ? fromSkyY : gy + 0.45;
        g.position.set(x, startY, z);
        scene.add(g);
        lootItems.push({ mesh: g, pos: g.position, groundY: gy + 0.38, type, falling: fromSkyY !== undefined, life: 45 });
      }

      // 3D Animated Flying Supply Bird!
      const birdGroup = new THREE.Group();
      const birdMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
      const birdAccent = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
      const birdBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 2.2), birdMat);
      const birdBeak = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 4), birdAccent);
      birdBeak.rotation.x = Math.PI / 2; birdBeak.position.set(0, 0, 1.35);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.10, 0.9), birdMat); wingL.position.set(-1.3, 0.1, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.10, 0.9), birdMat); wingR.position.set(1.3, 0.1, 0);
      birdGroup.add(birdBody, birdBeak, wingL, wingR);
      birdGroup.visible = false;
      scene.add(birdGroup);

      const supplyBird = { active: false, timer: 12, pos: new THREE.Vector3(), dir: new THREE.Vector3(), dropDist: 0, dropped: false, flap: 0 };

      function launchSupplyBird() {
        const angle = Math.random() * Math.PI * 2;
        const startX = Math.cos(angle) * 70, startZ = Math.sin(angle) * 70;
        const targetX = (Math.random() - 0.5) * 44, targetZ = (Math.random() - 0.5) * 44;
        supplyBird.pos.set(startX, 24, startZ);
        supplyBird.dir.set(targetX - startX, 0, targetZ - startZ).normalize();
        supplyBird.dropDist = Math.hypot(targetX - startX, targetZ - startZ);
        supplyBird.traveled = 0;
        supplyBird.dropped = false;
        supplyBird.active = true;
        birdGroup.position.copy(supplyBird.pos);
        birdGroup.rotation.y = Math.atan2(supplyBird.dir.x, supplyBird.dir.z);
        birdGroup.visible = true;
        Sound.bird();
        addKillFeed('SKY BIRD INBOUND — Medkit & Supply Drop!', '#4ade80');
      }

      // ============================================================
      // 7. FIGHTERS (ENEMIES + ALLIED PARTNERS / SQUAD BOTS)
      // ============================================================
      const fighters = []; // { rig, hpGroup, hpFill, shadow, pos, yaw, hp, alive, team: 'blue'|'red'|'ffa', name, ... }
      const BOT_NAMES = window.HYPER_CONFIG.BOT_NAMES;
      const spawnPts = window.HYPER_CONFIG.SPAWN_POINTS;
      let spawnIdx = 0;
      const hpBgGeo = new THREE.PlaneGeometry(0.95, 0.12);
      const hpBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
      const hpFgGeo = new THREE.PlaneGeometry(0.89, 0.075);

      function clearFighters() {
        fighters.forEach((f) => { scene.remove(f.rig.root); scene.remove(f.shadow); });
        fighters.length = 0;
      }

      function spawnFighterAt(f) {
        const pt = spawnPts[spawnIdx % spawnPts.length]; spawnIdx++;
        const ex = pt[0] + (Math.random() - 0.5) * 5;
        const ez = pt[1] + (Math.random() - 0.5) * 5;
        f.pos.set(ex, getTerrainHeight(ex, ez), ez);
        f.hp = 100; f.alive = true; f.deathTimer = 0; f.fireCd = 0.9 + Math.random();
        f.strafeDir = Math.random() > 0.5 ? 1 : -1; f.strafeTimer = 1.6;
        f.rig.root.rotation.set(0, 0, 0); f.rig.root.visible = true; f.shadow.visible = true; f.hpGroup.visible = true;
        f.hpFill.scale.x = 1; f.hpFill.position.x = 0;
        f.hpFill.material.color.setHex(f.team === 'blue' ? 0x38bdf8 : 0x22c55e);
        f.patrol.set(ex + (Math.random() - 0.5) * 18, 0, ez + (Math.random() - 0.5) * 18);
      }

      function createFightersForMode() {
        clearFighters();
        const specs = [];
        if (mainMode === 'global' || roomSubMode === 'ffa') {
          for (let i = 0; i < 6; i++) specs.push({ team: 'ffa', name: BOT_NAMES[i] });
        } else if (roomSubMode === 'duo') {
          specs.push({ team: 'blue', name: 'Partner-' + BOT_NAMES[0] });
          specs.push({ team: 'red', name: BOT_NAMES[1] }, { team: 'red', name: BOT_NAMES[2] });
        } else if (roomSubMode === 'squad') {
          for (let i = 0; i < 3; i++) specs.push({ team: 'blue', name: 'Squad-' + BOT_NAMES[i] });
          for (let i = 3; i < 7; i++) specs.push({ team: 'red', name: 'Red-' + BOT_NAMES[i] });
        } else if (roomSubMode === 'duel') {
          specs.push({ team: 'red', name: 'Rival-Pro' });
        }

        specs.forEach((sp) => {
          const isBlue = sp.team === 'blue';
          const pal = isBlue
            ? { vest: 0x0c4a6e, armor: 0x1e293b, accent: 0x38bdf8, visor: 0x7dd3fc }
            : { vest: 0x2b2428, armor: 0x1e293b, accent: 0xef4444, visor: 0xf87171 };
          const rig = createSoldierRig(pal);
          const gun = buildRifle(); gun.position.set(0, 0.02, -0.52); rig.armR.add(gun);
          scene.add(rig.root);

          const hpGroup = new THREE.Group(); hpGroup.position.set(0, 2.35, 0);
          const bg = new THREE.Mesh(hpBgGeo, hpBgMat);
          const fill = new THREE.Mesh(hpFgGeo, new THREE.MeshBasicMaterial({ color: isBlue ? 0x38bdf8 : 0x22c55e, side: THREE.DoubleSide }));
          fill.position.z = 0.01; hpGroup.add(bg, fill); rig.root.add(hpGroup);
          const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; scene.add(sh);

          const f = {
            rig, hpGroup, hpFill: fill, shadow: sh, team: sp.team, name: sp.name, baseVest: pal.vest,
            pos: new THREE.Vector3(), yaw: 0, hp: 100, alive: true, deathTimer: 0,
            fireCd: 1, strafeDir: 1, strafeTimer: 2, hitFlash: 0, walkPhase: 0, patrol: new THREE.Vector3()
          };
          rig.body.userData.fighter = f; rig.body.userData.headshot = false;
          rig.headM.userData.fighter = f; rig.headM.userData.headshot = true;
          rig.helmet.userData.fighter = f; rig.helmet.userData.headshot = true;
          spawnFighterAt(f);
          fighters.push(f);
        });
      }

      
      // ============================================================
      // 7B. REMOTE MULTIPLAYER PLAYERS (WEBSOCKET SYNC)
      // ============================================================
      const remotePlayers = new Map();

      function clearRemotePlayers() {
        remotePlayers.forEach((rp) => { scene.remove(rp.rig.root); scene.remove(rp.shadow); });
        remotePlayers.clear();
      }

      function upsertRemotePlayer(data) {
        if (!data || !data.id || data.id === window.HyperNet.getId()) return;
        let rp = remotePlayers.get(data.id);
        if (!rp) {
          const o = OUTFITS.find((x) => x.id === data.outfit) || OUTFITS[0];
          const rig = createSoldierRig(o);
          const gun = buildRifle(); gun.position.set(0, 0.02, -0.52); rig.armR.add(gun);
          scene.add(rig.root);

          const hpGroup = new THREE.Group(); hpGroup.position.set(0, 2.38, 0);
          const bg = new THREE.Mesh(hpBgGeo, hpBgMat);
          const isAlly = (mainMode === 'friends' && (roomSubMode === 'duo' || roomSubMode === 'squad') && data.team === window.HyperNet.getTeam());
          const fill = new THREE.Mesh(hpFgGeo, new THREE.MeshBasicMaterial({ color: isAlly ? 0x38bdf8 : 0xf43f5e, side: THREE.DoubleSide }));
          fill.position.z = 0.01; hpGroup.add(bg, fill); rig.root.add(hpGroup);
          const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; scene.add(sh);

          rp = {
            id: data.id, name: data.name || 'Player', team: data.team || 'ffa', outfit: data.outfit || 'ranger',
            baseVest: o.vest, hitFlash: 0,
            rig, hpGroup, hpFill: fill, shadow: sh,
            pos: new THREE.Vector3(data.pos ? data.pos[0] : 0, data.pos ? data.pos[1] : 0, data.pos ? data.pos[2] : 0),
            targetPos: new THREE.Vector3(data.pos ? data.pos[0] : 0, data.pos ? data.pos[1] : 0, data.pos ? data.pos[2] : 0),
            yaw: data.yaw || 0, targetYaw: data.yaw || 0, hp: data.hp ?? 100, alive: data.alive !== false, walkPhase: 0
          };
          rig.body.userData.remoteId = data.id; rig.body.userData.headshot = false;
          rig.headM.userData.remoteId = data.id; rig.headM.userData.headshot = true;
          rig.helmet.userData.remoteId = data.id; rig.helmet.userData.headshot = true;
          remotePlayers.set(data.id, rp);
        }
        if (data.pos) rp.targetPos.set(data.pos[0], data.pos[1], data.pos[2]);
        if (typeof data.yaw === 'number') rp.targetYaw = data.yaw;
        if (typeof data.hp === 'number') {
          rp.hp = data.hp;
          const pct = Math.max(0.01, rp.hp / 100);
          rp.hpFill.scale.x = pct;
          rp.hpFill.position.x = -(1 - pct) * 0.445;
        }
        if (typeof data.alive === 'boolean') {
          rp.alive = data.alive;
          rp.rig.root.visible = rp.alive;
          rp.shadow.visible = rp.alive;
        }
      }

      function removeRemotePlayer(id) {
        const rp = remotePlayers.get(id);
        if (!rp) return;
        scene.remove(rp.rig.root);
        scene.remove(rp.shadow);
        remotePlayers.delete(id);
      }

      function updateRemoteHpVisual(rp) {
        const pct = Math.max(0.01, Math.min(1, rp.hp / 100));
        rp.hpFill.scale.x = pct;
        rp.hpFill.position.x = -(1 - pct) * 0.445;
        const isAlly = (mainMode === 'friends' && (roomSubMode === 'duo' || roomSubMode === 'squad') && rp.team === window.HyperNet.getTeam());
        if (!isAlly) {
          rp.hpFill.material.color.setHex(pct > 0.55 ? 0xf43f5e : (pct > 0.25 ? 0xf59e0b : 0xef4444));
        }
        rp.rig.root.visible = rp.alive;
        rp.hpGroup.visible = rp.alive;
        rp.shadow.visible = rp.alive;
      }

      function updateRemotePlayers(dt) {
        remotePlayers.forEach((rp) => {
          if (!rp.alive) return;
          if (rp.hitFlash > 0) { rp.hitFlash -= dt; rp.rig.vestMat.color.setHex(0xffffff); }
          else rp.rig.vestMat.color.setHex(rp.baseVest);
          const moved = rp.pos.distanceTo(rp.targetPos);
          rp.pos.lerp(rp.targetPos, Math.min(1, dt * 14));
          let dy = rp.targetYaw - rp.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          rp.yaw += dy * Math.min(1, dt * 14);
          rp.rig.root.position.copy(rp.pos);
          rp.rig.root.rotation.y = rp.yaw;
          rp.shadow.position.set(rp.pos.x, rp.pos.y + 0.03, rp.pos.z);
          rp.hpGroup.lookAt(camera.position);
          if (moved > 0.05) {
            rp.walkPhase += dt * 10;
            const sw = Math.sin(rp.walkPhase) * 0.48;
            rp.rig.legL.rotation.x = sw; rp.rig.legR.rotation.x = -sw;
          } else {
            rp.rig.legL.rotation.x *= 0.85; rp.rig.legR.rotation.x *= 0.85;
          }
        });
      }

      window.HyperNet.setCallbacks({
        onStatus(isOnline, count) {
          const pill = $('net-status-pill');
          if (!pill) return;
          pill.classList.toggle('online', isOnline);
          pill.textContent = isOnline ? `ONLINE · ${count} LIVE` : 'SOLO BOTS';
        },
        onWelcome(msg) {
          clearRemotePlayers();
          (msg.players || []).forEach(upsertRemotePlayer);
          if (typeof msg.blueScore === 'number') player.blueScore = msg.blueScore;
          if (typeof msg.redScore === 'number') player.redScore = msg.redScore;
          updateHUD();
          addKillFeed(`Connected to ${msg.room} (${(msg.players || []).length + 1} online)`, '#4ade80');
        },
        onPlayerJoined(p) {
          upsertRemotePlayer(p);
          addKillFeed(`${p.name} joined the arena`, '#38bdf8');
        },
        onPlayerLeft(id, name) {
          removeRemotePlayer(id);
          if (name) addKillFeed(`${name} left`, '#94a3b8');
        },
        onPlayerState(msg) {
          upsertRemotePlayer(msg);
        },
        onPlayerHp(msg) {
          if (msg.id === window.HyperNet.getId()) {
            player.hp = Math.max(0, msg.hp);
            updateHUD();
            return;
          }
          const rp = remotePlayers.get(msg.id);
          if (!rp) return;
          if (msg.hp < rp.hp) rp.hitFlash = 0.14;
          rp.hp = Math.max(0, msg.hp);
          if (typeof msg.alive === 'boolean') rp.alive = msg.alive;
          updateRemoteHpVisual(rp);
        },
        onRemoteShoot(msg) {
          if (msg.from && msg.to) {
            spawnTracer(
              new THREE.Vector3(msg.from[0], msg.from[1], msg.from[2]),
              new THREE.Vector3(msg.to[0], msg.to[1], msg.to[2]),
              msg.team === 'blue' ? 'blue' : 'red'
            );
            Sound.botShot();
          }
        },
        onTakeDamage(msg) {
          if (gameState !== 'playing') return;
          player.hp = Math.max(0, msg.hp);
          player.hurtFlash = 0.28;
          Sound.hurt();
          updateHUD();
          if (msg.killed || player.hp <= 0) {
            addKillFeed(`${msg.fromName} eliminated you${msg.headshot ? ' (HEADSHOT)' : ''}`, '#ef4444');
            triggerGameOver();
          }
        },
        onKillEvent(msg) {
          if (typeof msg.blueScore === 'number') player.blueScore = msg.blueScore;
          if (typeof msg.redScore === 'number') player.redScore = msg.redScore;
          // Immediately hide dead remote player & drop death loot crate on everyone's screen!
          const victimRp = remotePlayers.get(msg.victimId);
          if (victimRp) {
            victimRp.hp = 0;
            victimRp.alive = false;
            updateRemoteHpVisual(victimRp);
            const lx = msg.victimPos ? msg.victimPos[0] : victimRp.pos.x;
            const lz = msg.victimPos ? msg.victimPos[2] : victimRp.pos.z;
            spawnLoot(lx, lz, 'medkit');
          }
          if (msg.killerId === window.HyperNet.getId()) {
            player.kills += 1;
            const reward = msg.headshot ? 30 : 20;
            addCoins(reward);
            player.hitIsKill = true; player.hitFlashTimer = 0.28;
            Sound.kill();
            showToast(`ELIMINATED ${msg.victimName}! +${reward} Coins`);
          }
          addKillFeed(`${msg.killerName} eliminated ${msg.victimName}${msg.headshot ? ' [HS]' : ''}`, '#f59e0b');
          updateHUD();
        },
        onPlayerRespawn(id) {
          const rp = remotePlayers.get(id);
          if (rp) {
            rp.alive = true; rp.hp = 100;
            updateRemoteHpVisual(rp);
          }
        }
      });

      // ============================================================
      // 8. POOLED TRACERS & SPARKS
      // ============================================================
      const tracers = [], tracerGeo = new THREE.BoxGeometry(0.045, 0.045, 1);
      const tMatY = new THREE.MeshBasicMaterial({ color: 0xffe066 });
      const tMatR = new THREE.MeshBasicMaterial({ color: 0xf87171 });
      const tMatB = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tracerGeo, tMatY); m.visible = false; scene.add(m); tracers.push({ mesh: m, life: 0 }); }
      let tIdx = 0;
      const tmpV1 = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();

      function spawnTracer(s, e, colorType) {
        const t = tracers[tIdx]; tIdx = (tIdx + 1) % tracers.length;
        const dist = s.distanceTo(e);
        const dir = tmpV3.subVectors(e, s).normalize();
        t.mesh.material = colorType === 'red' ? tMatR : (colorType === 'blue' ? tMatB : tMatY);
        t.mesh.position.copy(s).addScaledVector(dir, dist * 0.5);
        t.mesh.scale.set(1, 1, Math.max(0.5, Math.min(dist, 12)));
        t.mesh.lookAt(e); t.mesh.visible = true; t.life = 0.06;
      }

      const sparks = [], spGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
      const spGold = new THREE.MeshBasicMaterial({ color: 0xfbbf24 }), spRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(spGeo, spGold); m.visible = false; scene.add(m); sparks.push({ mesh: m, vel: new THREE.Vector3(), life: 0 }); }
      let spIdx = 0;
      function spawnSparkBurst(pt, n, cnt, blood) {
        for (let i = 0; i < cnt; i++) {
          const s = sparks[spIdx]; spIdx = (spIdx + 1) % sparks.length;
          s.mesh.material = blood ? spRed : spGold; s.mesh.position.copy(pt);
          s.vel.set(n.x * 3 + (Math.random() - 0.5) * 4, n.y * 2.5 + Math.random() * 2.5, n.z * 3 + (Math.random() - 0.5) * 4);
          s.mesh.visible = true; s.life = 0.22;
        }
      }

      // ============================================================
      // 9. PLAYER STATE, COMBAT & MEDKITS
      // ============================================================
      const player = {
        pos: new THREE.Vector3(0, 0, 14), vel: new THREE.Vector3(), yaw: 0, pitch: -0.05,
        hp: 100, maxHp: 100, kills: 0, matchCoins: 0, medkits: 1,
        blueScore: 0, redScore: 0,
        onGround: true, coyoteTimer: 0, jumpBuffer: 0, walkPhase: 0, stepAccum: 0,
        currentSlot: 0, fireCooldown: 0, reloading: false, reloadTimer: 0,
        recoilKick: 0, slashTimer: 0, muzzleTimer: 0, hitFlashTimer: 0, hitIsKill: false, hurtFlash: 0
      };
      const camState = { currentPos: new THREE.Vector3(0, 4, 21), fov: 65, orbitAngle: 0.45 };
      const input = { keys: {}, moveX: 0, moveY: 0, firing: false, firePressedOnce: false, ads: false, mobileSprintToggle: false, draggingLook: false, lastMouseX: 0, lastMouseY: 0 };
      const raycaster = new THREE.Raycaster();
      const tmpF = new THREE.Vector3(), tmpR = new THREE.Vector3(), tmpM = new THREE.Vector3(), tmpCT = new THREE.Vector3(), tmpLA = new THREE.Vector3();

      function updateHUD() {
        const hp = Math.max(0, Math.round(player.hp));
        $('hp-text').textContent = `${hp} / ${player.maxHp}`;
        const pct = (hp / player.maxHp) * 100;
        $('hp-fill').style.width = `${pct}%`;
        $('hp-fill').style.background = pct > 55 ? 'linear-gradient(90deg,#22c55e,#4ade80)' : (pct > 25 ? 'linear-gradient(90deg,#f59e0b,#fbbf24)' : 'linear-gradient(90deg,#dc2626,#f87171)');
        $('kill-count').textContent = player.kills;
        $('hud-coins').textContent = coins;
        $('medkit-count').textContent = player.medkits;
        const isTeam = mainMode === 'friends' && (roomSubMode === 'duo' || roomSubMode === 'squad');
        $('team-score-pill').classList.toggle('show', isTeam);
        $('blue-score').textContent = player.blueScore;
        $('red-score').textContent = player.redScore;
      }

      function updateAmmoHUD() {
        const w = WEAPONS[player.currentSlot];
        $('weapon-name').textContent = w.name.toUpperCase();
        $('ammo-readout').innerHTML = w.magSize === Infinity ? 'INF' : `${ammoState[player.currentSlot]} <span>/ ${w.magSize}</span>`;
        $('reload-status').textContent = player.reloading ? 'RELOADING...' : (ammoState[player.currentSlot] === 0 && w.type === 'gun' ? 'EMPTY • R' : '');
        $('crosshair').classList.toggle('melee', w.type === 'melee');
      }

      function useMedkit() {
        if (gameState !== 'playing') return;
        if (player.medkits <= 0) { showToast('No Medkits! Grab Loot or Sky Bird Drops'); return; }
        if (player.hp >= player.maxHp) { showToast('HP already full'); return; }
        player.medkits -= 1;
        player.hp = Math.min(player.maxHp, player.hp + 45);
        if (window.HyperNet.isConnected()) window.HyperNet.sendHeal(45);
        Sound.heal();
        showToast('+45 HP Restored');
        updateHUD();
      }

      function selectWeapon(slot) {
        if (slot < 0 || slot >= WEAPONS.length) return;
        player.currentSlot = slot; player.reloading = false; player.reloadTimer = 0; player.fireCooldown = 0.12;
        if (input.ads && !WEAPONS[slot].has8xScope) { input.ads = false; }
        if ($('btn-ads')) $('btn-ads').textContent = WEAPONS[slot].has8xScope ? '8X' : 'ADS';
        weaponMeshes.forEach((m, i) => (m.visible = i === slot));
        document.querySelectorAll('.w-slot').forEach((b, i) => b.classList.toggle('active', i === slot));
        if (gameState === 'playing') { Sound.switchWep(); showToast(`Equipped ${WEAPONS[slot].name}`); }
        updateAmmoHUD();
      }

      function startReload() {
        const w = WEAPONS[player.currentSlot];
        if (w.type !== 'gun' || player.reloading || ammoState[player.currentSlot] >= w.magSize) return;
        player.reloading = true; player.reloadTimer = w.reloadTime; if (w.has8xScope) input.ads = false; Sound.reload(); updateAmmoHUD();
      }

      function damageFighter(f, amount, hitPt, hitN, byPlayer, isHeadshot) {
        if (!f || !f.alive) return;
        if (byPlayer && f.team === 'blue') return; // Friendly fire OFF!
        f.hp -= amount; f.hitFlash = 0.12;
        spawnSparkBurst(hitPt, hitN, 4, true);
        if (f.hp <= 0) {
          f.hp = 0; f.alive = false; f.deathTimer = 3.2;
          f.hpGroup.visible = false; f.shadow.visible = false;
          // Drop Death Loot Crate!
          spawnLoot(f.pos.x, f.pos.z, Math.random() < 0.55 ? 'medkit' : 'coins');
          if (byPlayer) {
            player.kills += 1;
            player.blueScore += 1;
            const reward = isHeadshot ? 25 : 15;
            addCoins(reward);
            player.hitIsKill = true; player.hitFlashTimer = 0.22;
            Sound.kill();
            addKillFeed(`${playerName} eliminated ${f.name} (+${reward}c)`, '#f59e0b');
          } else {
            if (f.team === 'red') player.blueScore += 1; else player.redScore += 1;
            addKillFeed(`${f.name} eliminated`, '#94a3b8');
          }
          updateHUD();
        } else if (byPlayer) {
          const pct = f.hp / 100;
          f.hpFill.scale.x = Math.max(0.01, pct);
          f.hpFill.position.x = -(1 - pct) * 0.445;
          f.hpFill.material.color.setHex(pct > 0.55 ? 0x22c55e : (pct > 0.25 ? 0xf59e0b : 0xef4444));
          player.hitIsKill = false; player.hitFlashTimer = 0.12; Sound.hit();
        }
      }

      function getShootTargets() {
        const list = shootables.slice();
        for (let i = 0; i < fighters.length; i++) {
          if (fighters[i].alive && fighters[i].team !== 'blue') {
            list.push(fighters[i].rig.body, fighters[i].rig.headM, fighters[i].rig.helmet);
          }
        }
        remotePlayers.forEach((rp) => {
          const isAlly = (mainMode === 'friends' && (roomSubMode === 'duo' || roomSubMode === 'squad') && rp.team === window.HyperNet.getTeam());
          if (rp.alive && !isAlly) {
            list.push(rp.rig.body, rp.rig.headM, rp.rig.helmet);
          }
        });
        return list;
      }

      function triggerAction() {
        const w = WEAPONS[player.currentSlot];
        if (player.reloading || player.fireCooldown > 0) return;

        if (w.type === 'melee') {
          player.fireCooldown = w.fireRate; player.slashTimer = 0.18;
          slashArc.visible = true; slashArc.rotation.z = -0.7; Sound.slash();
          tmpF.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
          for (let i = 0; i < fighters.length; i++) {
            const f = fighters[i]; if (!f.alive || f.team === 'blue') continue;
            tmpV1.subVectors(f.pos, player.pos);
            if (Math.hypot(tmpV1.x, tmpV1.z) <= w.range + 0.6) {
              tmpV1.y = 0; tmpV1.normalize();
              if (tmpV1.dot(tmpF) > 0.25) damageFighter(f, w.damage, f.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), tmpF.clone().negate(), true, false);
            }
          }
          remotePlayers.forEach((rp) => {
            const isAlly = (mainMode === 'friends' && (roomSubMode === 'duo' || roomSubMode === 'squad') && rp.team === window.HyperNet.getTeam());
            if (!rp.alive || isAlly) return;
            tmpV1.subVectors(rp.pos, player.pos);
            if (Math.hypot(tmpV1.x, tmpV1.z) <= w.range + 0.8) {
              tmpV1.y = 0; tmpV1.normalize();
              if (tmpV1.dot(tmpF) > 0.25) {
                spawnSparkBurst(rp.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), tmpF.clone().negate(), 4, true);
                player.hitIsKill = false; player.hitFlashTimer = 0.14; Sound.hit();
                window.HyperNet.sendHit(rp.id, w.damage, false, 'dagger');
              }
            }
          });
          return;
        }

        if (ammoState[player.currentSlot] <= 0) { player.fireCooldown = 0.25; Sound.empty(); startReload(); return; }
        ammoState[player.currentSlot] -= 1;
        player.fireCooldown = w.fireRate;
        player.recoilKick = Math.min(0.26, player.recoilKick + w.recoilPitch * 2.1);
        player.pitch = Math.min(1.05, player.pitch + w.recoilPitch * (input.ads ? 0.6 : 1.0));
        player.muzzleTimer = 0.055;
        muzzleFlash.position.set(0, 0.06, weaponMeshes[player.currentSlot].userData.muzzleZ);
        muzzleFlash.visible = true;
        if (w.id === 'pistol') Sound.pistol(); else if (w.id === 'rifle') Sound.rifle(); else if (w.id === 'sniper') Sound.sniper(); else Sound.shotgun();

        muzzleFlash.getWorldPosition(tmpV1);
        const targets = getShootTargets();
        const activeSpread = input.ads ? w.spread * (w.has8xScope ? 0.25 : 0.45) : (w.hipSpread || w.spread);
        for (let p = 0; p < w.pellets; p++) {
          raycaster.setFromCamera({ x: (Math.random() - 0.5) * activeSpread, y: (Math.random() - 0.5) * activeSpread }, camera);
          const hits = raycaster.intersectObjects(targets, false);
          if (hits.length > 0 && hits[0].distance <= w.range) {
            const h = hits[0], n = h.face ? h.face.normal.clone() : new THREE.Vector3(0, 1, 0);
            spawnTracer(tmpV1, h.point, 'yellow');
            if (p === 0 && window.HyperNet.isConnected()) {
              window.HyperNet.sendShoot([tmpV1.x, tmpV1.y, tmpV1.z], [h.point.x, h.point.y, h.point.z], w.id);
            }
            if (h.object.userData.fighter) {
              const hs = !!h.object.userData.headshot;
              damageFighter(h.object.userData.fighter, w.damage * (hs ? (w.headshotMult || 1.6) : 1.0), h.point, n, true, hs);
            } else if (h.object.userData.remoteId) {
              const hs = !!h.object.userData.headshot;
              const dmg = w.damage * (hs ? (w.headshotMult || 1.6) : 1.0);
              spawnSparkBurst(h.point, n, 4, true);
              player.hitIsKill = false; player.hitFlashTimer = 0.12; Sound.hit();
              window.HyperNet.sendHit(h.object.userData.remoteId, dmg, hs, w.id);
            } else if (p < 3) spawnSparkBurst(h.point, n, 2, false);
          } else {
            tmpV2.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, w.range);
            spawnTracer(tmpV1, tmpV2, 'yellow');
            if (p === 0 && window.HyperNet.isConnected()) {
              window.HyperNet.sendShoot([tmpV1.x, tmpV1.y, tmpV1.z], [tmpV2.x, tmpV2.y, tmpV2.z], w.id);
            }
          }
        }
        $('crosshair').classList.add('firing');
        setTimeout(() => $('crosshair').classList.remove('firing'), 70);
        updateAmmoHUD();
        if (ammoState[player.currentSlot] === 0) setTimeout(() => { if (ammoState[player.currentSlot] === 0 && !player.reloading && gameState === 'playing') startReload(); }, 120);
      }

      // ============================================================
      // 10. UI FLOWS (MODES, ROOMS, OUTFITS, CONTROLS)
      // ============================================================
      function resetMatch() {
        player.pos.set(0, getTerrainHeight(0, 14), 14);
        player.vel.set(0, 0, 0); player.yaw = 0; player.pitch = -0.05;
        player.hp = 100; player.kills = 0; player.matchCoins = 0; player.medkits = 1;
        player.blueScore = 0; player.redScore = 0; player.reloading = false; player.hurtFlash = 0;
        WEAPONS.forEach((w, i) => (ammoState[i] = w.magSize));
        lootItems.forEach((l) => scene.remove(l.mesh)); lootItems.length = 0;
        supplyBird.active = false; supplyBird.timer = 10; birdGroup.visible = false;
        killFeedEl.innerHTML = '';
        spawnIdx = 0;
        createFightersForMode();
        const modeText = mainMode === 'global' ? 'GLOBAL FFA' : `ROOM ${roomCode} · ${roomSubMode.toUpperCase()}`;
        $('mode-badge-hud').textContent = modeText;
        updateHUD(); updateAmmoHUD();
      }

      function renderOutfits() {
        $('shop-coins').textContent = coins;
        $('menu-coins').textContent = coins;
      if ($('hf-server-input')) $('hf-server-input').value = serverWsUrl;
        const grid = $('outfit-grid');
        grid.innerHTML = '';
        OUTFITS.forEach((o) => {
          const owned = ownedOutfits.includes(o.id);
          const eq = equippedOutfitId === o.id;
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'outfit-card' + (eq ? ' equipped' : '');
          card.innerHTML = `
            <div class="swatch-row">
              <div class="swatches">
                <span class="sw" style="background:#${o.vest.toString(16).padStart(6,'0')}"></span>
                <span class="sw" style="background:#${o.accent.toString(16).padStart(6,'0')}"></span>
                <span class="sw" style="background:#${o.visor.toString(16).padStart(6,'0')}"></span>
              </div>
              ${o.limited ? '<span class="tag-limited">LIMITED</span>' : ''}
            </div>
            <div class="outfit-name">${o.name}</div>
            <div class="outfit-price">${eq ? 'EQUIPPED' : (owned ? 'OWNED — TAP TO EQUIP' : `${o.price} COINS`)}</div>
          `;
          card.onclick = () => {
            Sound.unlock();
            if (owned) {
              equippedOutfitId = o.id; saveS('htps_outfit', o.id);
              applyOutfitToPlayer(); Sound.switchWep(); showToast(`Equipped ${o.name}`);
              renderOutfits();
            } else if (coins >= o.price) {
              coins -= o.price; ownedOutfits.push(o.id); equippedOutfitId = o.id;
              saveS('htps_coins', coins); saveS('htps_owned', JSON.stringify(ownedOutfits)); saveS('htps_outfit', o.id);
              applyOutfitToPlayer(); Sound.pickup(); showToast(`Unlocked ${o.name}!`);
              renderOutfits();
            } else {
              Sound.empty(); showToast(`Need ${o.price - coins} more coins`);
            }
          };
          grid.appendChild(card);
        });
      }

      function renderControlUI() {
        $('opt-pc').classList.toggle('active', controlMode === 'pc');
        $('opt-mobile').classList.toggle('active', controlMode === 'mobile');
        $('qual-low').classList.toggle('active', qualityMode === 'low');
        $('qual-med').classList.toggle('active', qualityMode === 'med');
        $('control-guide').innerHTML = controlMode === 'pc'
          ? `<div class="key-row"><span>Move / Sprint / Jump</span><span class="key-cap">WASD / Shift / Space</span></div>
             <div class="key-row"><span>Fire / ADS / Reload</span><span class="key-cap">LMB / RMB / R</span></div>
             <div class="key-row"><span>Weapons (5=Sniper 8x) / Medkit</span><span class="key-cap">1-5 / H</span></div>`
          : `<div class="key-row"><span>Move / Aim</span><span class="key-cap">Left Stick / Right Swipe</span></div>
             <div class="key-row"><span>Heal Medkit</span><span class="key-cap">Tap HEAL button under HP</span></div>`;
      }

      function showOverlay(which) {
        [menuScreen, roomScreen, outfitScreen, controlScreen, gameoverScreen].forEach((el) => el.classList.add('hidden'));
        if (which) which.classList.remove('hidden');
      }

      function openMenu() {
        gameState = 'menu'; input.firing = false; input.ads = false;
        if ($('sniper-scope')) $('sniper-scope').classList.remove('active');
        playerGroup.visible = true;
        window.HyperNet.disconnect(); clearRemotePlayers();
        if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
        hud.classList.add('hidden'); mobileControls.classList.add('hidden');
        $('menu-coins').textContent = coins;
      if ($('hf-server-input')) $('hf-server-input').value = serverWsUrl;
        showOverlay(menuScreen);
      }

      function triggerGameOver() {
        gameState = 'gameover'; input.firing = false; input.ads = false;
        if ($('sniper-scope')) $('sniper-scope').classList.remove('active');
        playerGroup.visible = true;
        if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
        if (player.kills > bestKills) { bestKills = player.kills; saveS('htps_best', bestKills); }
        $('go-kills').textContent = player.kills;
        $('go-coins').textContent = '+' + player.matchCoins;
        $('go-best').textContent = bestKills;
        hud.classList.add('hidden'); mobileControls.classList.add('hidden');
        showOverlay(gameoverScreen);
      }

      function startGame(fresh) {
        Sound.unlock();
        playerName = playerNameInput.value.trim() || playerName;
        saveS('htps_name', playerName);
        if (fresh) resetMatch();
        if ($('hf-server-input')) {
          const inpVal = $('hf-server-input').value.trim();
          if (inpVal) { serverWsUrl = inpVal; saveS('htps_ws_url', serverWsUrl); }
        }
        const netRoom = mainMode === 'global' ? 'GLOBAL' : ('ROOM-' + roomCode);
        const netMode = mainMode === 'global' ? 'ffa' : roomSubMode;
        if (fresh) window.HyperNet.connect(serverWsUrl, netRoom, netMode, playerName, equippedOutfitId);
        else window.HyperNet.sendRespawn();
        gameState = 'playing';
        showOverlay(null);
        hud.classList.remove('hidden');
        document.body.classList.toggle('mode-mobile', controlMode === 'mobile');
        mobileControls.classList.toggle('hidden', controlMode !== 'mobile');
        $('pc-tip').classList.toggle('hidden', controlMode !== 'pc');
        updateHUD(); updateAmmoHUD();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        canvas.focus();
        if (controlMode === 'pc') { try { if (canvas.requestPointerLock) canvas.requestPointerLock(); } catch (e) {} }
      }

      $('mode-global').onclick = () => {
        mainMode = 'global';
        $('mode-global').classList.add('active'); $('mode-friends').classList.remove('active');
        $('btn-play-label').textContent = 'PLAY GLOBAL FFA';
      };
      $('mode-friends').onclick = () => {
        mainMode = 'friends';
        $('mode-friends').classList.add('active'); $('mode-global').classList.remove('active');
        $('btn-play-label').textContent = 'OPEN FRIENDS ROOM';
        showOverlay(roomScreen);
      };
      $('btn-play').onclick = () => {
        if (mainMode === 'friends') showOverlay(roomScreen);
        else startGame(true);
      };
      $('btn-gen-code').onclick = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let s = ''; for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
        roomCode = s; $('room-code-input').value = s;
      };
      $('btn-copy-code').onclick = () => {
        roomCode = ($('room-code-input').value.trim() || 'S3A7').toUpperCase();
        if (navigator.clipboard) navigator.clipboard.writeText(roomCode).catch(() => {});
        showToast(`Copied Room Code: ${roomCode}`);
      };
      document.querySelectorAll('.sub-opt').forEach((btn) => {
        btn.onclick = () => {
          roomSubMode = btn.dataset.rmode;
          document.querySelectorAll('.sub-opt').forEach((b) => b.classList.toggle('active', b === btn));
        };
      });
      $('btn-room-back').onclick = openMenu;
      $('btn-room-start').onclick = () => {
        roomCode = ($('room-code-input').value.trim() || 'S3A7').toUpperCase();
        startGame(true);
      };
      $('btn-open-outfits').onclick = () => { Sound.unlock(); renderOutfits(); showOverlay(outfitScreen); };
      $('btn-outfit-back').onclick = openMenu;
      $('btn-open-control').onclick = () => { Sound.unlock(); renderControlUI(); showOverlay(controlScreen); };
      $('btn-control-back').onclick = openMenu;
      $('btn-control-play').onclick = () => startGame(true);
      $('opt-pc').onclick = () => { controlMode = 'pc'; saveS('htps_mode', 'pc'); renderControlUI(); };
      $('opt-mobile').onclick = () => { controlMode = 'mobile'; saveS('htps_mode', 'mobile'); renderControlUI(); };
      $('qual-low').onclick = () => { qualityMode = 'low'; saveS('htps_qual', 'low'); applyQuality(); renderControlUI(); };
      $('qual-med').onclick = () => { qualityMode = 'med'; saveS('htps_qual', 'med'); applyQuality(); renderControlUI(); };
      $('btn-restart').onclick = () => startGame(true);
      $('btn-go-menu').onclick = openMenu;
      $('btn-menu').onclick = (e) => { e.stopPropagation(); openMenu(); };
      $('btn-heal-hud').onclick = (e) => { e.stopPropagation(); useMedkit(); };
      $('btn-mute').onclick = (e) => {
        e.stopPropagation(); Sound.unlock(); Sound.muted = !Sound.muted;
        $('ic-sound').style.opacity = Sound.muted ? '0.35' : '1';
      };
      document.querySelectorAll('.w-slot').forEach((b) => {
        b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); Sound.unlock(); selectWeapon(Number(b.dataset.slot)); });
      });

      // ============================================================
      // 11. KEYBOARD, MOUSE & MOBILE TOUCH
      // ============================================================
      window.addEventListener('keydown', (e) => {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
        const k = e.key, c = e.code; input.keys[c] = true;
        if (k === '1' || c === 'Digit1') { e.preventDefault(); selectWeapon(0); return; }
        if (k === '2' || c === 'Digit2') { e.preventDefault(); selectWeapon(1); return; }
        if (k === '3' || c === 'Digit3') { e.preventDefault(); selectWeapon(2); return; }
        if (k === '4' || c === 'Digit4') { e.preventDefault(); selectWeapon(3); return; }
        if (k === '5' || c === 'Digit5') { e.preventDefault(); selectWeapon(4); return; }
        if (gameState !== 'playing') return;
        if (c === 'KeyR') startReload();
        else if (c === 'KeyH') useMedkit();
        else if (c === 'Space') { e.preventDefault(); player.jumpBuffer = 0.14; }
        else if (c === 'KeyQ') { input.ads = !input.ads; if (input.ads && WEAPONS[player.currentSlot].has8xScope) Sound.scopeIn(); }
        else if (c === 'KeyF') { input.firing = true; input.firePressedOnce = true; }
        else if (c === 'KeyP') openMenu();
      }, true);
      window.addEventListener('keyup', (e) => { input.keys[e.code] = false; if (e.code === 'KeyF') input.firing = false; }, true);
      window.addEventListener('wheel', (e) => { if (gameState === 'playing' && controlMode === 'pc') selectWeapon((player.currentSlot + (e.deltaY > 0 ? 1 : -1) + WEAPONS.length) % WEAPONS.length); }, { passive: true });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      canvas.addEventListener('mousedown', (e) => {
        if (gameState !== 'playing' || controlMode !== 'pc') return;
        Sound.unlock(); canvas.focus();
        if (e.button === 0) {
          input.firing = true; input.firePressedOnce = true; input.draggingLook = true;
          input.lastMouseX = e.clientX; input.lastMouseY = e.clientY;
          if (document.pointerLockElement !== canvas && canvas.requestPointerLock) try { canvas.requestPointerLock(); } catch (err) {}
        } else if (e.button === 2) { input.ads = true; if (WEAPONS[player.currentSlot].has8xScope) Sound.scopeIn(); }
      });
      window.addEventListener('mouseup', (e) => { if (e.button === 0) { input.firing = false; input.draggingLook = false; } else if (e.button === 2) input.ads = false; });
      window.addEventListener('mousemove', (e) => {
        if (gameState !== 'playing' || controlMode !== 'pc') return;
        const is8x = input.ads && WEAPONS[player.currentSlot].has8xScope;
        const sens = is8x ? 0.00045 : (input.ads ? 0.0014 : 0.0024);
        if (document.pointerLockElement === canvas) {
          player.yaw -= e.movementX * sens; player.pitch = Math.max(-0.9, Math.min(1.02, player.pitch - e.movementY * sens));
        } else if (input.draggingLook) {
          player.yaw -= (e.clientX - input.lastMouseX) * sens * 1.3;
          player.pitch = Math.max(-0.9, Math.min(1.02, player.pitch - (e.clientY - input.lastMouseY) * sens * 1.3));
          input.lastMouseX = e.clientX; input.lastMouseY = e.clientY;
        }
      });

      // Touch controls
      let joyId = null, jx0 = 0, jy0 = 0, lookId = null, lx0 = 0, ly0 = 0;
      $('joy-zone').addEventListener('touchstart', (e) => {
        if (gameState !== 'playing' || controlMode !== 'mobile' || joyId !== null) return;
        e.preventDefault(); Sound.unlock(); const t = e.changedTouches[0]; joyId = t.identifier;
        const r = $('joy-base').getBoundingClientRect(); jx0 = r.left + r.width / 2; jy0 = r.top + r.height / 2;
      }, { passive: false });
      $('joy-zone').addEventListener('touchmove', (e) => {
        if (joyId === null) return; e.preventDefault();
        for (const t of e.changedTouches) if (t.identifier === joyId) {
          let dx = t.clientX - jx0, dy = t.clientY - jy0, d = Math.hypot(dx, dy);
          if (d > 42) { dx = dx / d * 42; dy = dy / d * 42; }
          $('joy-knob').style.transform = `translate(${dx}px,${dy}px)`; input.moveX = dx / 42; input.moveY = dy / 42;
        }
      }, { passive: false });
      const endJoy = (e) => { for (const t of e.changedTouches) if (t.identifier === joyId) { joyId = null; input.moveX = 0; input.moveY = 0; $('joy-knob').style.transform = 'translate(0,0)'; } };
      $('joy-zone').addEventListener('touchend', endJoy); $('joy-zone').addEventListener('touchcancel', endJoy);

      $('look-zone').addEventListener('touchstart', (e) => {
        if (gameState !== 'playing' || controlMode !== 'mobile' || lookId !== null) return;
        e.preventDefault(); Sound.unlock(); const t = e.changedTouches[0]; lookId = t.identifier; lx0 = t.clientX; ly0 = t.clientY;
      }, { passive: false });
      $('look-zone').addEventListener('touchmove', (e) => {
        if (lookId === null) return; e.preventDefault(); const is8x = input.ads && WEAPONS[player.currentSlot].has8xScope;
        const sens = is8x ? 0.0011 : (input.ads ? 0.003 : 0.0046);
        for (const t of e.changedTouches) if (t.identifier === lookId) {
          player.yaw -= (t.clientX - lx0) * sens; player.pitch = Math.max(-0.9, Math.min(1.02, player.pitch - (t.clientY - ly0) * sens));
          lx0 = t.clientX; ly0 = t.clientY;
        }
      }, { passive: false });
      const endLook = (e) => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null; };
      $('look-zone').addEventListener('touchend', endLook); $('look-zone').addEventListener('touchcancel', endLook);

      $('btn-fire').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Sound.unlock(); input.firing = true; input.firePressedOnce = true; $('btn-fire').classList.add('active'); });
      const rFire = () => { input.firing = false; $('btn-fire').classList.remove('active'); };
      $('btn-fire').addEventListener('pointerup', rFire); $('btn-fire').addEventListener('pointercancel', rFire);
      $('btn-jump').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); Sound.unlock(); player.jumpBuffer = 0.14; });
      $('btn-ads').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.ads = !input.ads; $('btn-ads').classList.toggle('active', input.ads); if (input.ads && WEAPONS[player.currentSlot].has8xScope) Sound.scopeIn(); });
      $('btn-reload').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); startReload(); });
      $('btn-sprint').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.mobileSprintToggle = !input.mobileSprintToggle; $('btn-sprint').classList.toggle('active', input.mobileSprintToggle); });

      // ============================================================
      // 12. MINIMAP, AI FIGHTERS, LOOT & SKY BIRD LOOP
      // ============================================================
      function drawMinimap() {
        const w = 120, h = 120, s = 0.88;
        mmCtx.clearRect(0, 0, w, h);
        mmCtx.fillStyle = 'rgba(15, 23, 42, 0.85)'; mmCtx.fillRect(0, 0, w, h);
        const cx = w / 2, cy = h / 2;
        const toX = (wx) => cx + (wx - player.pos.x) * s;
        const toY = (wz) => cy + (wz - player.pos.z) * s;

        mmCtx.fillStyle = 'rgba(148,163,184,0.45)';
        for (let i = 0; i < solidBoxes.length; i++) {
          const b = solidBoxes[i]; if (!b.isBuilding) continue;
          mmCtx.fillRect(toX(b.minX), toY(b.minZ), (b.maxX - b.minX) * s, (b.maxZ - b.minZ) * s);
        }
        // Loot
        for (const l of lootItems) {
          mmCtx.fillStyle = l.type === 'coins' ? '#fbbf24' : '#4ade80';
          mmCtx.fillRect(toX(l.pos.x) - 2.5, toY(l.pos.z) - 2.5, 5, 5);
        }
        // Fighters
        for (const f of fighters) {
          if (!f.alive) continue;
          mmCtx.fillStyle = f.team === 'blue' ? '#38bdf8' : '#ef4444';
          mmCtx.beginPath(); mmCtx.arc(toX(f.pos.x), toY(f.pos.z), 3.2, 0, Math.PI * 2); mmCtx.fill();
        }
        // Remote Live Players
        remotePlayers.forEach((rp) => {
          if (!rp.alive) return;
          const isAlly = (mainMode === 'friends' && (roomSubMode === 'duo' || roomSubMode === 'squad') && rp.team === window.HyperNet.getTeam());
          mmCtx.fillStyle = isAlly ? '#22d3ee' : '#f43f5e';
          mmCtx.beginPath(); mmCtx.arc(toX(rp.pos.x), toY(rp.pos.z), 4.0, 0, Math.PI * 2); mmCtx.fill();
        });
        // Player arrow
        mmCtx.fillStyle = '#ffffff';
        mmCtx.beginPath(); mmCtx.arc(cx, cy, 4, 0, Math.PI * 2); mmCtx.fill();
      }

      function updateLootAndBird(dt) {
        // Supply Bird
        if (!supplyBird.active) {
          supplyBird.timer -= dt;
          if (supplyBird.timer <= 0) { launchSupplyBird(); supplyBird.timer = 18 + Math.random() * 8; }
        } else {
          const step = 16 * dt;
          supplyBird.pos.addScaledVector(supplyBird.dir, step);
          supplyBird.traveled += step;
          supplyBird.flap += dt * 11;
          wingL.rotation.z = Math.sin(supplyBird.flap) * 0.55;
          wingR.rotation.z = -Math.sin(supplyBird.flap) * 0.55;
          birdGroup.position.copy(supplyBird.pos);
          if (!supplyBird.dropped && supplyBird.traveled >= supplyBird.dropDist) {
            supplyBird.dropped = true;
            spawnLoot(supplyBird.pos.x, supplyBird.pos.z, 'supply', supplyBird.pos.y - 1);
            showToast('Bird dropped a Supply Crate! Check Green Minimap');
          }
          if (supplyBird.traveled > 165) { supplyBird.active = false; birdGroup.visible = false; }
        }

        // Loot Crates
        for (let i = lootItems.length - 1; i >= 0; i--) {
          const l = lootItems[i];
          l.life -= dt;
          if (l.falling) {
            l.pos.y -= 7.5 * dt;
            if (l.pos.y <= l.groundY) { l.pos.y = l.groundY; l.falling = false; }
          } else {
            l.mesh.rotation.y += dt * 1.8;
          }
          const d = Math.hypot(player.pos.x - l.pos.x, player.pos.z - l.pos.z);
          if (!l.falling && d < 2.2) {
            Sound.pickup();
            if (l.type === 'supply') {
              player.medkits += 1; addCoins(35);
              WEAPONS.forEach((w, idx) => { if (w.magSize !== Infinity) ammoState[idx] = w.magSize; });
              showToast('SUPPLY DROP! +1 Medkit, +35 Coins, Full Ammo');
            } else if (l.type === 'medkit') {
              player.medkits += 1; addCoins(15); showToast('LOOT! +1 Medkit, +15 Coins');
            } else {
              addCoins(25); showToast('LOOT! +25 Coins');
            }
            updateHUD(); updateAmmoHUD();
            scene.remove(l.mesh); lootItems.splice(i, 1);
            continue;
          }
          if (l.life <= 0) { scene.remove(l.mesh); lootItems.splice(i, 1); }
        }
      }

      function updateFighters(dt) {
        for (let i = 0; i < fighters.length; i++) {
          const f = fighters[i];
          if (!f.alive) {
            f.deathTimer -= dt;
            f.rig.root.rotation.x = Math.min(Math.PI * 0.48, f.rig.root.rotation.x + dt * 4.5);
            if (f.deathTimer <= 0) spawnFighterAt(f);
            continue;
          }
          if (f.hitFlash > 0) { f.hitFlash -= dt; f.rig.vestMat.color.setHex(0xffffff); }
          else f.rig.vestMat.color.setHex(f.baseVest);

          // Pick nearest valid opponent (supports FFA, Partner Duo, 4v4 Squad, 1v1!)
          let targetPos = null, targetFighter = null, targetIsPlayer = false, bestDist = 48;
          if (f.team !== 'blue') {
            const dp = Math.hypot(player.pos.x - f.pos.x, player.pos.z - f.pos.z);
            if (dp < bestDist) { bestDist = dp; targetPos = player.pos; targetIsPlayer = true; }
          }
          for (let j = 0; j < fighters.length; j++) {
            const o = fighters[j];
            if (i === j || !o.alive) continue;
            const hostile = (f.team === 'ffa') || (f.team !== o.team);
            if (!hostile) continue;
            const d = Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z);
            if (d < bestDist) { bestDist = d; targetPos = o.pos; targetFighter = o; targetIsPlayer = false; }
          }

          let speed = 0;
          if (targetPos) {
            const dx = targetPos.x - f.pos.x, dz = targetPos.z - f.pos.z;
            f.yaw = Math.atan2(-dx, -dz);
            f.strafeTimer -= dt;
            if (f.strafeTimer <= 0) { f.strafeDir = -f.strafeDir; f.strafeTimer = 1.6 + Math.random() * 1.5; }
            const nx = dx / Math.max(0.1, bestDist), nz = dz / Math.max(0.1, bestDist);
            let mx = -nz * f.strafeDir * 0.7, mz = nx * f.strafeDir * 0.7;
            if (bestDist > 16) { mx += nx * 0.85; mz += nz * 0.85; }
            else if (bestDist < 8) { mx -= nx * 0.5; mz -= nz * 0.5; }
            speed = 3.3; f.pos.x += mx * speed * dt; f.pos.z += mz * speed * dt;

            f.fireCd -= dt;
            if (f.fireCd <= 0 && bestDist < 36) {
              f.fireCd = 0.85 + Math.random() * 0.8;
              const start = tmpV1.set(f.pos.x, f.pos.y + 1.45, f.pos.z);
              const end = tmpV2.set(targetPos.x, targetPos.y + 1.25, targetPos.z);
              // Line-of-sight wall check (fixes shooting through buildings!)
              raycaster.set(start, tmpV3.subVectors(end, start).normalize());
              const wallHits = raycaster.intersectObjects(shootables, false);
              if (wallHits.length === 0 || wallHits[0].distance > bestDist - 0.6) {
                spawnTracer(start, end, f.team === 'blue' ? 'blue' : 'red');
                Sound.botShot();
                if (Math.random() < (bestDist < 16 ? 0.48 : 0.28)) {
                  if (targetIsPlayer) {
                    player.hp -= 6; player.hurtFlash = 0.25; Sound.hurt(); updateHUD();
                    if (player.hp <= 0) { triggerGameOver(); return; }
                  } else if (targetFighter) {
                    damageFighter(targetFighter, 18, end, new THREE.Vector3(0, 1, 0), false, false);
                  }
                }
              }
            }
          } else {
            // Follow player if Blue ally, else patrol
            const destX = f.team === 'blue' ? player.pos.x + 4 : f.patrol.x;
            const destZ = f.team === 'blue' ? player.pos.z + 4 : f.patrol.z;
            const pdx = destX - f.pos.x, pdz = destZ - f.pos.z, pd = Math.hypot(pdx, pdz);
            if (pd < 3) f.patrol.set((Math.random() - 0.5) * 68, 0, (Math.random() - 0.5) * 52);
            else { speed = 2.4; f.yaw = Math.atan2(-pdx, -pdz); f.pos.x += (pdx / pd) * speed * dt; f.pos.z += (pdz / pd) * speed * dt; }
          }

          resolveObstacles(f.pos, 0.54);
          f.pos.y = getTerrainHeight(f.pos.x, f.pos.z);
          f.rig.root.position.copy(f.pos); f.rig.root.rotation.y = f.yaw;
          f.shadow.position.set(f.pos.x, f.pos.y + 0.03, f.pos.z);
          f.hpGroup.lookAt(camera.position);
          f.walkPhase += dt * speed * 2.2;
          const sw = Math.sin(f.walkPhase) * 0.46;
          f.rig.legL.rotation.x = sw; f.rig.legR.rotation.x = -sw;
        }
      }

      // ============================================================
      // 13. MAIN LOOP
      // ============================================================
      function handleResize() {
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
      }
      window.addEventListener('resize', handleResize);
      handleResize();

      let lastTime = performance.now(), fpsF = 0, fpsT = 0, mmTick = 0;

      function update(dt) {
        if (gameState !== 'playing') {
          camState.orbitAngle += dt * 0.16;
          camera.position.set(player.pos.x + Math.sin(camState.orbitAngle) * 14, getTerrainHeight(player.pos.x, player.pos.z) + 5.6, player.pos.z + Math.cos(camState.orbitAngle) * 14);
          camera.lookAt(player.pos.x, player.pos.y + 1.8, player.pos.z);
          playerGroup.position.copy(player.pos); blobShadow.position.set(player.pos.x, player.pos.y + 0.03, player.pos.z);
          return;
        }

        if (player.reloading) { player.reloadTimer -= dt; if (player.reloadTimer <= 0) { player.reloading = false; ammoState[player.currentSlot] = WEAPONS[player.currentSlot].magSize; updateAmmoHUD(); } }
        if (player.fireCooldown > 0) player.fireCooldown -= dt;
        const w = WEAPONS[player.currentSlot];
        if (input.firePressedOnce) { input.firePressedOnce = false; triggerAction(); }
        else if (input.firing && w.auto) triggerAction();

        player.recoilKick = Math.max(0, player.recoilKick - dt * 1.4);
        if (player.muzzleTimer > 0) { player.muzzleTimer -= dt; if (player.muzzleTimer <= 0) muzzleFlash.visible = false; }
        if (player.slashTimer > 0) { player.slashTimer -= dt; slashArc.rotation.z += dt * 11; if (player.slashTimer <= 0) slashArc.visible = false; }
        if (player.hitFlashTimer > 0) {
          player.hitFlashTimer -= dt; $('hitmarker').classList.toggle('kill', player.hitIsKill);
          $('hitmarker').style.opacity = '1'; $('hitmarker').style.transform = 'translate(-50%,-50%) scale(1.05)';
        } else { $('hitmarker').style.opacity = '0'; }
        damageVignette.style.opacity = player.hurtFlash > 0 ? String(Math.min(1, (player.hurtFlash -= dt) * 3.2)) : '0';

        let ix = 0, iz = 0;
        if (controlMode === 'pc') {
          if (input.keys['KeyW'] || input.keys['ArrowUp']) iz -= 1;
          if (input.keys['KeyS'] || input.keys['ArrowDown']) iz += 1;
          if (input.keys['KeyA'] || input.keys['ArrowLeft']) ix -= 1;
          if (input.keys['KeyD'] || input.keys['ArrowRight']) ix += 1;
        } else { ix = input.moveX; iz = input.moveY; }
        const mag = Math.hypot(ix, iz); if (mag > 1) { ix /= mag; iz /= mag; }
        const sprint = controlMode === 'pc' ? !!(input.keys['ShiftLeft'] || input.keys['ShiftRight']) : input.mobileSprintToggle;
        const spd = input.ads ? 4.4 : (sprint && mag > 0.15 ? 11.2 : 7.5);

        tmpF.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        tmpR.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
        tmpM.set(0, 0, 0).addScaledVector(tmpR, ix).addScaledVector(tmpF, -iz);
        const accel = player.onGround ? 14 : 5.5;
        player.vel.x += (tmpM.x * spd - player.vel.x) * Math.min(1, accel * dt);
        player.vel.z += (tmpM.z * spd - player.vel.z) * Math.min(1, accel * dt);

        if (player.onGround) player.coyoteTimer = 0.11; else player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
        if (player.jumpBuffer > 0) {
          player.jumpBuffer -= dt;
          if (player.coyoteTimer > 0) { player.vel.y = 8.8; player.onGround = false; player.coyoteTimer = 0; player.jumpBuffer = 0; Sound.jump(); }
        }
        player.vel.y -= 22 * dt;
        player.pos.x += player.vel.x * dt; player.pos.z += player.vel.z * dt; player.pos.y += player.vel.y * dt;
        resolveObstacles(player.pos, 0.52);
        const gy = getTerrainHeight(player.pos.x, player.pos.z);
        if (player.pos.y <= gy) { player.pos.y = gy; player.vel.y = 0; player.onGround = true; }

        playerGroup.position.copy(player.pos); playerGroup.rotation.y = player.yaw;
        blobShadow.position.set(player.pos.x, gy + 0.03, player.pos.z);

        const hs = Math.hypot(player.vel.x, player.vel.z);
        if (player.onGround && hs > 0.35) {
          player.walkPhase += dt * hs * 1.45; player.stepAccum += dt * hs * 1.45;
          if (player.stepAccum > Math.PI) { player.stepAccum = 0; Sound.step(); }
          const sw = Math.sin(player.walkPhase) * Math.min(0.65, hs * 0.075);
          pRig.legL.rotation.x = sw; pRig.legR.rotation.x = -sw;
        } else { pRig.legL.rotation.x *= 0.85; pRig.legR.rotation.x *= 0.85; }
        pRig.armR.rotation.x = player.pitch * 0.65 + player.recoilKick * 0.9;
        pRig.head.rotation.x = player.pitch * 0.35;

        const is8xScope = input.ads && w.has8xScope && !player.reloading;
        if ($('sniper-scope')) $('sniper-scope').classList.toggle('active', is8xScope);
        $('crosshair').style.opacity = is8xScope ? '0' : '1';
        playerGroup.visible = !is8xScope;

        const cb = is8xScope ? -0.35 : (input.ads ? 2.55 : 4.65);
        const cr = is8xScope ? 0.0 : (input.ads ? 0.92 : 1.08);
        const ch = is8xScope ? 1.68 : (input.ads ? 1.82 : 2.08);
        const tfov = is8xScope ? 12 : (input.ads ? 44 : (sprint && hs > 7.5 ? 72 : 65));
        camState.fov += (tfov - camState.fov) * Math.min(1, dt * (is8xScope ? 18 : 10));
        if (Math.abs(camera.fov - camState.fov) > 0.05) { camera.fov = camState.fov; camera.updateProjectionMatrix(); }
        const sY = Math.sin(player.yaw), cY = Math.cos(player.yaw), cP = Math.cos(player.pitch), sP = Math.sin(player.pitch);
        if (is8xScope) {
          tmpCT.set(player.pos.x - sY * 0.35, player.pos.y + ch, player.pos.z - cY * 0.35);
          camState.currentPos.copy(tmpCT);
          camera.position.copy(tmpCT);
          tmpLA.set(tmpCT.x - sY * cP * 60, tmpCT.y + sP * 60, tmpCT.z - cY * cP * 60);
          camera.lookAt(tmpLA);
        } else {
          tmpCT.set(player.pos.x + cY * cr + sY * cP * cb, player.pos.y + ch - sP * cb * 0.65, player.pos.z - sY * cr + cY * cP * cb);
          const cg = getTerrainHeight(tmpCT.x, tmpCT.z); if (tmpCT.y < cg + 0.6) tmpCT.y = cg + 0.6;
          resolveObstacles(tmpCT, 0.38);
          camState.currentPos.lerp(tmpCT, Math.min(1, dt * 18)); camera.position.copy(camState.currentPos);
          tmpLA.set(player.pos.x + cY * cr * 0.55 - sY * cP * 28, player.pos.y + 1.65 + sP * 28, player.pos.z - sY * cr * 0.55 - cY * cP * 28);
          camera.lookAt(tmpLA);
        }

        const g = Math.max(4, w.crosshairGap + hs * 0.7 + player.recoilKick * 34 - (input.ads ? 4 : 0));
        $('crosshair').querySelector('.ch-top').style.transform = `translateY(${-g - 8}px)`;
        $('crosshair').querySelector('.ch-bot').style.transform = `translateY(${g}px)`;
        $('crosshair').querySelector('.ch-left').style.transform = `translateX(${-g - 8}px)`;
        $('crosshair').querySelector('.ch-right').style.transform = `translateX(${g}px)`;

        updateFighters(dt);
        updateRemotePlayers(dt);
        updateLootAndBird(dt);
        if (window.HyperNet.isConnected()) {
          window.HyperNet.sendState({
            pos: [Number(player.pos.x.toFixed(2)), Number(player.pos.y.toFixed(2)), Number(player.pos.z.toFixed(2))],
            yaw: Number(player.yaw.toFixed(3)),
            pitch: Number(player.pitch.toFixed(3)),
            slot: player.currentSlot,
            hp: Math.round(player.hp),
            alive: player.hp > 0,
            ads: input.ads,
            outfit: equippedOutfitId
          });
        }

        for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.mesh.visible = false; }
        for (const s of sparks) if (s.life > 0) { s.life -= dt; s.vel.y -= 14 * dt; s.mesh.position.addScaledVector(s.vel, dt); if (s.life <= 0) s.mesh.visible = false; }

        mmTick += dt; if (mmTick >= 0.10) { mmTick = 0; drawMinimap(); }
      }

      function loop(now) {
        requestAnimationFrame(loop);
        const dt = Math.min(0.05, (now - lastTime) * 0.001); lastTime = now;
        update(dt); renderer.render(scene, camera);
        fpsF++; fpsT += dt;
        if (fpsT >= 0.5) { $('fps-counter').textContent = `${Math.round(fpsF / fpsT)} FPS`; fpsF = 0; fpsT = 0; }
      }

      $('menu-coins').textContent = coins;
      if ($('hf-server-input')) $('hf-server-input').value = serverWsUrl;
      renderControlUI();
      resetMatch();
      requestAnimationFrame(loop);
    })();
