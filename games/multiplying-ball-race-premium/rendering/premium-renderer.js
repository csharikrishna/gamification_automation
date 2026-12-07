// Multiplying Ball Race PREMIUM — physically based 3D renderer (three.js r147, WebGL).
//
// The board is a real object under studio light: glossy glass marbles that spin as they roll, chrome
// pins, acrylic gate plates with a funnel-shaped top, brushed rails, a wooden finish tray, soft shadows
// on the back board and environment reflections. Each video frame is the average of several sub-frame
// renders (true motion blur). The broadcast HUD (header, team names, intro/end cards, celebration) is
// v1's, drawn on top unchanged, so information and safe areas match the locked game exactly.
//
// The camera is orthographic and maps world pixels exactly as v1 does (clean header, uniform world scale,
// director zoom/pan/shake), so HUD overlays line up with the 3D board.

(function (root) {
  if (typeof THREE === 'undefined') return;           // Node / headless planning: no renderer needed
  THREE.ColorManagement.legacyMode = false;          // hex colours are sRGB, lighting is linear

  const W = 1080, H = 1920;
  const BOARD_Z = 0;

  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }

  // Marble surface: white base with a soft swirl band (tinted by the team colour per instance)
  function marbleTexture() {
    return canvasTexture(512, 256, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      // A soft cat's-eye swirl: a slightly deeper tone of the team colour, no hard seams
      g.filter = 'blur(6px)';
      for (let band = 0; band < 3; band++) {
        g.beginPath();
        for (let x = -8; x <= w + 8; x += 4) {
          const y = h * (0.5 + (band - 1) * 0.14) + Math.sin(x / w * Math.PI * 2 + band * 2.1) * h * 0.16;
          x === -8 ? g.moveTo(x, y) : g.lineTo(x, y);
        }
        g.lineWidth = band === 1 ? 30 : 14;
        g.strokeStyle = band === 1 ? 'rgba(120,120,135,0.45)' : 'rgba(160,160,175,0.35)';
        g.stroke();
      }
      g.filter = 'none';
    });
  }

  function noiseTexture(base, amount, seed) {
    return canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      const img = g.getImageData(0, 0, w, h);
      let s = seed >>> 0;
      for (let i = 0; i < img.data.length; i += 4) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const n = ((s >>> 24) / 255 - 0.5) * amount;
        img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
      }
      g.putImageData(img, 0, 0);
    });
  }

  function woodTexture(dark) {
    return canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = dark ? '#3b2616' : '#b8875a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const y = (i * 37) % h, a = 0.05 + ((i * 13) % 10) / 100;
        g.strokeStyle = `rgba(${dark ? '20,10,4' : '90,55,25'},${a})`;
        g.lineWidth = 1 + (i % 3);
        g.beginPath();
        for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / 60 + i) * 3);
        g.stroke();
      }
    });
  }

  function glowSprite() {
    return canvasTexture(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.35, 'rgba(255,255,255,0.55)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
  }

  // Gate plate: extruded profile whose top follows the physics funnel exactly
  function plateGeometry(tile, dip) {
    const w = tile.width, h = tile.height, half = w / 2;
    const s = new THREE.Shape();
    s.moveTo(-half, -h / 2);
    s.lineTo(half, -h / 2);
    for (let i = 0; i <= 48; i++) {
      const x = half - (i / 48) * w;
      const u = Math.abs(x / half);
      s.lineTo(x, h / 2 - dip * (1 - u * Math.sqrt(u)));
    }
    s.lineTo(-half, -h / 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: 24, bevelEnabled: true, bevelThickness: 3, bevelSize: 2.5, bevelSegments: 4, curveSegments: 4 });
    g.translate(0, 0, 3);
    return g;
  }

  // Minimal non-indexed merge (r147's BufferGeometryUtils is an ES module only)
  function mergeGeometries(list) {
    const parts = list.map(g => (g.index ? g.toNonIndexed() : g));
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const total = parts.reduce((n, g) => n + g.attributes[name].array.length, 0);
      const arr = new Float32Array(total);
      let o = 0;
      for (const g of parts) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, parts[0].attributes[name].itemSize));
    }
    return out;
  }

  // Point sprites with per-point size and alpha (sparks, embers, bursts)
  function pointsMaterial(map) {
    return new THREE.ShaderMaterial({
      uniforms: { map: { value: map } },
      vertexShader: 'attribute float size; attribute float alpha; attribute vec3 tint; varying float vA; varying vec3 vC;' +
        'void main(){ vA = alpha; vC = tint; gl_PointSize = size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D map; varying float vA; varying vec3 vC;' +
        'void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
  }

  class PremiumRenderer {
    constructor(canvas2d, options = {}) {
      this.canvas = canvas2d;
      this.ctx = canvas2d.getContext('2d');
      this.width = W; this.height = H;
      this.samples = options.motionBlurSamples || 4;
      this.shutter = options.shutter ?? 0.5;             // fraction of the frame interval the shutter is open
      this.gl = document.createElement('canvas');
      this.gl.width = W; this.gl.height = H;
      this.three = new THREE.WebGLRenderer({ canvas: this.gl, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      this.three.setPixelRatio(1);
      this.three.setSize(W, H, false);
      this.three.outputEncoding = THREE.sRGBEncoding;
      this.three.toneMapping = THREE.ACESFilmicToneMapping;
      this.three.physicallyCorrectLights = true;
      this.three.shadowMap.enabled = true;
      this.three.shadowMap.type = THREE.PCFSoftShadowMap;
      // v1 HUD on the same 2D canvas (header, names, cards, celebration, watermark)
      this.hud = new CanvasRenderer(canvas2d);
      this.theme = null;
      this.built = null;
    }

    setTheme(theme) {
      if (theme) this.hud.setTheme(theme);
      if (this.theme !== this.hud.theme) { this.theme = this.hud.theme; this.built = null; }
    }

    get isDark() { return this.hud.isDark; }

    // ---- scene ---------------------------------------------------------------------------------
    build(engine) {
      if (this.scene) this.dispose();
      const dark = this.isDark;
      const tokens = this.hud.getThemeTokens();
      const boardColor = (tokens.bg && tokens.bg.gradStops && tokens.bg.gradStops[1]) || (dark ? '#0a0e1a' : '#e8edf5');
      this.three.toneMappingExposure = dark ? 1.05 : 0.95;

      const scene = this.scene = new THREE.Scene();
      scene.background = new THREE.Color(boardColor);
      const pmrem = new THREE.PMREMGenerator(this.three);
      scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
      pmrem.dispose();

      this.frameCamera(engine);

      // Lights: a soft key from upper left/front casts the shadows that give the board depth
      scene.add(new THREE.HemisphereLight(dark ? 0x9fb4ff : 0xffffff, dark ? 0x0b0d14 : 0x6f7480, dark ? 0.35 : 0.55));
      const key = this.key = new THREE.DirectionalLight(0xffffff, dark ? 3.0 : 2.6);
      key.position.set(540 - 380, -960 + 520, 1500);      // high and frontal: short, soft contact shadows
      key.target.position.set(540, -960, 0);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 4096);
      Object.assign(key.shadow.camera, { left: -900, right: 900, top: 1400, bottom: -1400, near: 10, far: 3000 });
      key.shadow.radius = 5;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.6;
      scene.add(key, key.target);
      const rim = new THREE.DirectionalLight(dark ? 0x88aaff : 0xfff4e0, dark ? 0.8 : 0.5);
      rim.position.set(1200, 200, 600);
      scene.add(rim);

      // Back board: matte, slightly textured
      const boardTex = noiseTexture(boardColor, dark ? 10 : 6, 7);
      boardTex.wrapS = boardTex.wrapT = THREE.RepeatWrapping;
      boardTex.repeat.set(6, 10);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.6, H * 1.6),
        new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.92, metalness: 0 }));
      board.position.set(540, -960, BOARD_Z);
      board.receiveShadow = true;
      scene.add(board);

      this.marbleTex = marbleTexture();
      this.sprite = glowSprite();
      const sphere = new THREE.SphereGeometry(1, 40, 28);
      // Pins: a short chrome post with a domed head (catches the light from every angle)
      const post = new THREE.CylinderGeometry(0.62, 0.7, 1, 24, 1, true);
      post.rotateX(Math.PI / 2); post.translate(0, 0, 0.5);
      const dome = new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.rotateX(Math.PI / 2); dome.scale(1, 1, 0.55); dome.translate(0, 0, 1);
      const pegGeo = mergeGeometries([post, dome]);
      const metal = (c, r) => new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: r, envMapIntensity: 1.2 });

      this.lanesGfx = {};
      for (const side of ['left', 'right']) {
        const lane = engine.lanes[side];
        const color = new THREE.Color(lane.color);
        const g = { tiles: [], pegs: null, balls: null, labels: [] };
        const minX = lane.minX + 16, maxX = lane.maxX - 16;
        const top = engine.topY, bottom = engine.bottomY;

        // Lane panel: a recessed, faintly tinted channel
        const panelColor = new THREE.Color(boardColor).lerp(color, dark ? 0.035 : 0.06);
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, bottom - top + 40),
          new THREE.MeshStandardMaterial({ color: panelColor, roughness: 0.85, metalness: 0 }));
        panel.position.set((minX + maxX) / 2, -(top + bottom) / 2 + 10, 0.5);
        panel.receiveShadow = true;
        scene.add(panel);

        // Brushed rails (the physics side walls)
        for (const x of [minX - 5, maxX + 5]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(10, bottom - top + 60, 36), metal(dark ? 0x9aa3b5 : 0xb9c0cc, 0.32));
          rail.position.set(x, -(top + bottom) / 2 + 10, 18);
          rail.castShadow = rail.receiveShadow = true;
          scene.add(rail);
        }

        // Wooden finish tray
        const tray = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, 70, 34),
          new THREE.MeshStandardMaterial({ map: woodTexture(dark), roughness: 0.55, metalness: 0 }));
        tray.position.set((minX + maxX) / 2, -(bottom - 14 + 35), 17);
        tray.receiveShadow = tray.castShadow = true;
        scene.add(tray);
        // Loser lane dims after the result (a translucent veil in front of the lane)
        g.dim = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX + 24, bottom - top + 100),
          new THREE.MeshBasicMaterial({ color: dark ? 0x000000 : 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        g.dim.position.set((minX + maxX) / 2, -(top + bottom) / 2 + 10, 50);
        g.dim.renderOrder = 10;
        scene.add(g.dim);
        g.trayGlow = new THREE.PointLight(color, 0, 420, 2);
        g.trayGlow.position.set((minX + maxX) / 2, -(bottom - 80), 120);
        scene.add(g.trayGlow);

        // Gate plates: tinted acrylic with a glossy clear coat, label on the front face
        for (const tile of lane.tiles) {
          const mat = new THREE.MeshPhysicalMaterial({
            color: color.clone().lerp(new THREE.Color(0x000000), dark ? 0.2 : 0.12),
            roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06,
            emissive: color, emissiveIntensity: 0.08, envMapIntensity: 1.0
          });
          const mesh = new THREE.Mesh(plateGeometry(tile, 16), mat);
          mesh.position.set((tile.minX + tile.maxX) / 2, -tile.y, 0);
          mesh.castShadow = mesh.receiveShadow = true;
          scene.add(mesh);
          const label = this.makeLabel(tile, lane);
          label.mesh.position.set((tile.minX + tile.maxX) / 2, -tile.y - 2, 31);
          scene.add(label.mesh);
          g.tiles.push({ tile, mesh, mat, label, hits: tile.hits, pulse: 0 });
        }

        // Chrome pins
        g.pegs = new THREE.InstancedMesh(pegGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.22, envMapIntensity: 1.8 }), lane.pegs.length);
        g.pegs.castShadow = true;
        const m4 = new THREE.Matrix4();
        lane.pegs.forEach((p, i) => {
          m4.compose(new THREE.Vector3(p.x, -p.y, 0), new THREE.Quaternion(), new THREE.Vector3(p.radius * 1.05, p.radius * 1.05, 22));
          g.pegs.setMatrixAt(i, m4);
          g.pegs.setColorAt(i, new THREE.Color(dark ? 0xc8cfdb : 0xdfe4ec));
        });
        scene.add(g.pegs);

        // Marbles: glossy glass with a swirl, instanced
        const ballMat = new THREE.MeshPhysicalMaterial({
          map: this.marbleTex, roughness: 0.07, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03,
          sheen: 0, envMapIntensity: 1.35
        });
        g.balls = new THREE.InstancedMesh(sphere, ballMat, 200);
        g.balls.castShadow = true;
        g.balls.receiveShadow = true;
        g.balls.count = 0;
        g.balls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        g.ballColor = color;
        scene.add(g.balls);
        this.lanesGfx[side] = g;
      }

      // Shards (instanced acrylic flakes) and glowing sparks
      const flake = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1);
      flake.rotateX(Math.PI / 2);
      this.shards = new THREE.InstancedMesh(flake, new THREE.MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.9 }), 400);
      this.shards.castShadow = true;
      this.shards.count = 0;
      scene.add(this.shards);
      const pg = new THREE.BufferGeometry();
      const N = 1500;
      pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      pg.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
      pg.setAttribute('size', new THREE.BufferAttribute(new Float32Array(N), 1));
      pg.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(N), 1));
      pg.setDrawRange(0, 0);
      this.sparks = new THREE.Points(pg, pointsMaterial(this.sprite));
      this.sparks.frustumCulled = false;
      scene.add(this.sparks);

      this.built = this.theme;
      this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
      this._tilt = new THREE.Quaternion(); this._spin = new THREE.Quaternion(); this._z = new THREE.Vector3(0, 0, 1); this._e = new THREE.Euler();
    }

    makeLabel(tile, lane) {
      const cw = Math.round(tile.width * 2), ch = 72;
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 8;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(tile.width, 36), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
      const label = { c, tex, mesh, crack: -1 };
      this.paintLabel(label, tile, 0);
      return label;
    }

    // Label + crack overlay; repainted only when the crack level changes
    paintLabel(label, tile, level) {
      if (label.crack === level) return;
      label.crack = level;
      const g = label.c.getContext('2d'), w = label.c.width, h = label.c.height;
      g.clearRect(0, 0, w, h);
      if (level > 0) {
        g.strokeStyle = `rgba(255,255,255,${0.25 + level * 0.08})`;
        g.lineWidth = 2;
        let s = (tile.index + 1) * 7919;
        const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
        for (let k = 0; k < level * 3; k++) {
          let x = rnd() * w, y = rnd() * h;
          g.beginPath(); g.moveTo(x, y);
          for (let j = 0; j < 4; j++) { x += (rnd() - 0.5) * 70; y += (rnd() - 0.5) * 40; g.lineTo(x, y); }
          g.stroke();
        }
      }
      g.font = '900 50px Inter, Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.strokeText(tile.label, w / 2, h / 2 + 2);
      g.fillStyle = '#ffffff';
      g.fillText(tile.label, w / 2, h / 2 + 2);
      label.tex.needsUpdate = true;
    }

    dispose() {
      this.scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      });
      if (this.scene.environment) this.scene.environment.dispose();
      this.scene = null;
    }

    // ---- per frame --------------------------------------------------------------------------------
    // Perspective camera slightly above the board, looking down a few degrees: the tops of the gate
    // plates, the rail depth and the pin domes read as real objects. Framed automatically so the whole
    // board (rails, tray) fills the area under the header with a small margin.
    frameCamera(engine) {
      const clean = !(engine.config && engine.config.presentation && engine.config.presentation.header === 'legacy');
      this.headerH = clean ? 250 : 180;
      const cam = this.camera = new THREE.PerspectiveCamera(20, W / H, 50, 30000);
      const pitch = 9 * Math.PI / 180;
      const minX = engine.lanes.left.minX, maxX = engine.lanes.right.maxX;
      const pts = [];
      for (const x of [minX, maxX]) for (const y of [engine.topY - 30, engine.bottomY + 60]) for (const z of [0, 40]) pts.push(new THREE.Vector3(x, -y, z));
      const want = { x0: 26, x1: W - 26, y0: this.headerH + 64, y1: H - 22 };   // 64: room for the team names
      let D = 5200, ty = -(engine.topY + engine.bottomY) / 2;
      for (let i = 0; i < 8; i++) {
        cam.position.set(540, ty + D * Math.sin(pitch), D * Math.cos(pitch));
        cam.lookAt(540, ty, 0);
        cam.updateMatrixWorld(); cam.updateProjectionMatrix();
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (const p of pts) {
          const v = p.clone().project(cam);
          const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
        }
        const k = Math.max((x1 - x0) / (want.x1 - want.x0), (y1 - y0) / (want.y1 - want.y0));
        D *= k;
        const worldPerPx = (2 * D * Math.tan(10 * Math.PI / 180)) / H;
        ty -= (((y0 + y1) / 2) - ((want.y0 + want.y1) / 2)) * worldPerPx;   // board too high on screen → aim higher
      }
      this.camBase = { pos: cam.position.clone(), target: new THREE.Vector3(540, ty, 0), D };
      // v1 HUD values (team names sit under the header, centred on each lane)
      const s = (H - this.headerH) / (H - 180);
      Object.assign(this.hud, { headerHeight: this.headerH, worldScale: s, worldTx: (W - W * s) / 2, worldTy: this.headerH - 180 * s });
    }

    // Director zoom / pan / shake on the 3D camera (pixels → world at the board plane)
    updateCamera() {
      const d = this.hud.director, c = this.camera, b = this.camBase;
      const worldPerPx = (2 * b.D * Math.tan(10 * Math.PI / 180)) / H;
      const ox = (d.shake.x + d.camera.panX) * worldPerPx, oy = (d.shake.y + d.camera.panY) * worldPerPx;
      c.position.set(b.pos.x - ox, b.pos.y + oy, b.pos.z);
      c.lookAt(b.target.x - ox, b.target.y + oy, 0);
      c.zoom = d.camera.zoom;
      c.updateProjectionMatrix();
    }

    // World (screen-down px) → canvas px, and pixels per world unit at that point
    project(x, y, z = 30) {
      const v = this._v.set(x, -y, z).project(this.camera);
      const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
      const v2 = this._s.set(x + 10, -y, z).project(this.camera);
      return { x: sx, y: sy, scale: Math.abs((v2.x + 1) / 2 * W - sx) / 10 };
    }

    updateStatic(engine, dt) {
      for (const side of ['left', 'right']) {
        const lane = engine.lanes[side], g = this.lanesGfx[side];
        for (const t of g.tiles) {
          const tile = t.tile;
          t.mesh.visible = t.label.mesh.visible = tile.intact;
          if (!tile.intact) continue;
          if (tile.hits !== t.hits) { t.hits = tile.hits; t.pulse = 1; }
          t.pulse *= 0.82;
          const glow = Math.max(tile.glowIntensity || 0, t.pulse);
          t.mat.emissiveIntensity = 0.08 + 0.55 * glow + 0.25 * (tile.crackAmount || 0);
          t.mesh.position.y = -tile.y - 2.2 * t.pulse;               // the plate gives under each hit
          t.label.mesh.position.y = t.mesh.position.y - 2;
          this.paintLabel(t.label, tile, Math.min(6, Math.floor((tile.crackAmount || 0) * 7)));
        }
        // Pins flash the team colour when struck
        const base = new THREE.Color(this.isDark ? 0xc8cfdb : 0xdfe4ec);
        let dirty = false;
        lane.pegs.forEach((p, i) => {
          if (p.glow > 0.02 || p._lit) {
            g.pegs.setColorAt(i, base.clone().lerp(g.ballColor, Math.min(1, p.glow) * 0.9));
            p._lit = p.glow > 0.02;
            dirty = true;
          }
        });
        if (dirty) g.pegs.instanceColor.needsUpdate = true;
        const won = engine.winner && engine.winner.side === side;
        const lost = engine.winner && !engine.winner.isDraw && !won;
        g.dim.material.opacity = lost ? (dark => (dark ? 0.42 : 0.5))(this.isDark) * (engine.winnerBannerAlpha || 0) : 0;
        g.trayGlow.intensity += ((won ? 60000 : 0) - g.trayGlow.intensity) * 0.08;
      }
      this.updateParticles(engine);
    }

    // Marbles at fraction f of the way from last frame's pose to this frame's
    updateBalls(engine, f) {
      const m4 = this._m4, q = this._q, v = this._v, s = this._s;
      for (const side of ['left', 'right']) {
        const lane = engine.lanes[side], g = this.lanesGfx[side];
        let n = 0;
        for (const b of lane.balls) {
          if (b._dead || n >= 200) continue;
          const born = engine.simTime - (b.spawnTime || 0);
          const grow = born < 0.12 ? 0.35 + 0.65 * born / 0.12 : 1;
          const px = b.px ?? b.x, py = b.py ?? b.y, pa = b.pang ?? b.ang ?? 0;
          const x = px + (b.x - px) * f, y = py + (b.y - py) * f, a = pa + ((b.ang ?? 0) - pa) * f;
          // Fixed per-marble tilt (so swirls differ), then the rolling spin about the view axis
          this._e.set((b.id * 0.7) % 3.14, (b.id * 1.3) % 3.14, 0);
          this._tilt.setFromEuler(this._e);
          this._spin.setFromAxisAngle(this._z, -a);
          q.multiplyQuaternions(this._spin, this._tilt);
          const r = b.radius * grow;
          v.set(x, -y, r + 1);
          s.set(r, r, r);
          m4.compose(v, q, s);
          g.balls.setMatrixAt(n, m4);
          g.balls.setColorAt(n, g.ballColor);
          n++;
        }
        g.balls.count = n;
        g.balls.instanceMatrix.needsUpdate = true;
        if (g.balls.instanceColor) g.balls.instanceColor.needsUpdate = true;
      }
    }

    updateParticles(engine) {
      let ns = 0, np = 0;
      const m4 = this._m4, q = this._q, v = this._v, s = this._s;
      const pos = this.sparks.geometry.attributes.position.array;
      const tint = this.sparks.geometry.attributes.tint.array;
      const size = this.sparks.geometry.attributes.size.array;
      const alpha = this.sparks.geometry.attributes.alpha.array;
      const col = new THREE.Color();
      for (const p of engine.particles) {
        const life = Math.max(0, p.life / (p.maxLife || 1));
        if (p.type === 'shard' && ns < 400) {
          this._e.set(p.angle * 1.7, p.angle * 0.9, p.angle);
          q.setFromEuler(this._e);
          v.set(p.x, -p.y, 20);
          s.set(p.w, p.h, 6);
          m4.compose(v, q, s);
          this.shards.setMatrixAt(ns, m4);
          this.shards.setColorAt(ns, col.set(p.color || '#ffffff'));
          ns++;
        } else if (np < 1500 && p.type !== 'shard') {
          pos[np * 3] = p.x; pos[np * 3 + 1] = -p.y; pos[np * 3 + 2] = 40;
          col.set(p.color && p.color.startsWith('#') ? p.color : '#ffd27a');
          tint[np * 3] = col.r; tint[np * 3 + 1] = col.g; tint[np * 3 + 2] = col.b;
          size[np] = (p.radius || 3) * (p.type === 'ember' ? 7 : 5) * this.hud.worldScale * this.hud.director.camera.zoom;
          alpha[np] = p.type === 'ember' ? Math.min(1, life * 1.6) * 0.8 : life;
          np++;
        }
      }
      this.shards.count = ns;
      this.shards.instanceMatrix.needsUpdate = true;
      if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
      const geo = this.sparks.geometry;
      geo.setDrawRange(0, np);
      for (const k of ['position', 'tint', 'size', 'alpha']) geo.attributes[k].needsUpdate = true;
    }

    // Overlays projected through the 3D camera: gate value pop-ups and the WINNER call-out
    drawWorldOverlays(engine) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, this.headerH, W, H - this.headerH); ctx.clip();
      for (const ft of engine.floatingTexts) {
        const a = Math.max(0, ft.life / ft.maxLife);
        const p = this.project(ft.x, ft.y, 60);
        ctx.save();
        ctx.globalAlpha = Math.min(1, a * 1.5);
        ctx.translate(p.x, p.y);
        ctx.scale(ft.scale * p.scale, ft.scale * p.scale);
        ctx.font = '900 46px Inter, Arial, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
        ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();
      }
      const w = engine.winner;
      if (w && !w.isDraw && engine.winnerBannerAlpha > 0.01) {
        const lane = engine.lanes[w.side];
        // Above the winner's settled pile (the pile height depends on the final count)
        let pileTop = engine.bottomY - 30;
        for (const b of lane.balls) if (b.y > engine.bottomY - 700 && b.y - b.radius < pileTop && b.vx * b.vx + b.vy * b.vy < 3600) pileTop = b.y - b.radius;
        const p = this.project((lane.minX + lane.maxX) / 2, Math.min(engine.bottomY - 210, pileTop - 80), 60);
        const pop = Math.min(1, engine.winnerBannerAlpha * 1.4);
        ctx.save();
        ctx.globalAlpha = engine.winnerBannerAlpha;
        ctx.translate(p.x, p.y);
        const k = p.scale * (0.85 + 0.15 * pop);
        ctx.scale(k, k);
        ctx.font = '900 104px Inter, Arial, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 8;
        const grad = ctx.createLinearGradient(0, -50, 0, 50);
        grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.5, '#ffd700'); grad.addColorStop(1, '#e0a100');
        ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(60,35,0,0.55)';
        ctx.strokeText('WINNER', 0, 0);
        ctx.fillStyle = grad;
        ctx.fillText('WINNER', 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    render(engine) {
      if (this.theme === null) this.setTheme((engine.config && engine.config.theme) || 'dark_arcade');
      if (!this.built || !this.scene) this.build(engine);
      const ctx = this.ctx;
      this.hud.director.update(engine);
      this.updateCamera(engine);
      this.updateStatic(engine);

      // Motion blur: average sub-frame renders across the open shutter
      const k = this.samples;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < k; i++) {
        const f = k === 1 ? 1 : 1 - this.shutter + this.shutter * (i + 1) / k;
        this.updateBalls(engine, f);
        this.three.render(this.scene, this.camera);
        ctx.globalAlpha = 1 / (i + 1);
        ctx.drawImage(this.gl, 0, 0);
      }
      ctx.restore();

      this.drawWorldOverlays(engine);
      // Broadcast HUD (v1, unchanged)
      if (typeof drawLaneNames === 'function') drawLaneNames(this.hud, engine);
      this.hud.drawHeader(engine);
      if (typeof drawIntroCard === 'function') drawIntroCard(this.hud, engine);
      if (engine.winnerBannerAlpha > 0.01) this.hud.drawCelebration(engine);
      if (typeof drawEndCard === 'function') drawEndCard(this.hud, engine);
      this.hud.drawWatermark();
      const remaining = (engine.durationSeconds || 12.5) - (engine.videoTime ?? engine.simTime);
      if (remaining < 0.15 && remaining >= 0) {
        ctx.save();
        ctx.fillStyle = this.isDark ? `rgba(5,8,16,${(1 - remaining / 0.15) * 0.25})` : `rgba(226,232,240,${(1 - remaining / 0.15) * 0.25})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
  }

  root.PremiumRenderer = PremiumRenderer;
})(typeof self !== 'undefined' ? self : this);
