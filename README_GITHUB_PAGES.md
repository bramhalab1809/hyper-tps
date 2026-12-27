# HYPER TPS — GitHub Pages Free Hosting Setup

## Files Included
- `index.html` — Main game page (with 8x Sniper Scope overlay & SVG icons)
- `css/style.css` — All tactical UI, HUD, 8x Scope, and mobile responsive styles
- `js/config.js` — Server WebSocket URL, 5 Weapons (including Sniper 8x), and Outfits
- `js/network.js` — Real-time WebSocket Multiplayer client (15 Hz low-lag sync)
- `js/game.js` — Three.js 3D Arena engine (Loot Crates, Sky Supply Birds, Minimap, 60 FPS Low-Lag)

## Deploy Free on GitHub Pages (2 Minutes)
1. Go to https://github.com/new and create a **Public** repo (e.g., `hyper-tps`).
2. Click **Add file -> Upload files** and upload ALL files & folders from this ZIP (`index.html`, `css/`, `js/`).
3. Commit changes to `main`.
4. Go to **Settings -> Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` -> `/ (root)` -> Click **Save**.
5. Wait ~60 seconds — your live HTTPS game link will appear:
   `https://<your-github-username>.github.io/hyper-tps/`

## Multiplayer Connection
- In `js/config.js`, `DEFAULT_WS_URL` is pre-set to:
  `wss://bramha1809-hyper-tps-server.hf.space/ws`
- Once your Hugging Face Space (`hyper-tps-server`) is running, both **Global FFA** and **Friends Room** codes will sync real players live!
- Even if the server is offline/sleeping, the game automatically runs in smooth **Solo Bots** mode.
