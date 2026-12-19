(() => {
  'use strict';

  // Fine, lush ASCII grid closely matching the video's crisp resolution
  const COLS = 132;
  const ROWS = 74;
  const LENGTH = 20.0;

  // Cell kinds
  const TRUNK = 1;
  const PINE = 2;
  const GLASS = 3;
  const BULB = 4;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }

  function noise2(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  // =========================================================
  // 1. BUILD TREE GEOMETRY (Layered Base + Separate Decor Layer)
  //    Keeping decor separate ensures ZERO dark holes while pine grows!
  // =========================================================
  function buildTree() {
    const rng = mulberry32(20251225);
    const cx = COLS * 0.5;
    const trunkBottom = 67;
    const trunkTop = 57;
    const canopyBottom = 58;
    const canopyTop = 13;
    const canopyHeight = canopyBottom - canopyTop;
    const maxRadius = 40.0;

    const baseCells = [];
    const pineMap = new Map();

    // --- A. Tree Trunk (warm 3D-shaded cylinder) ---
    const trunkGlyphs = ['|', 'I', '#', 'H', ':', '=', ']', '['];
    for (let r = trunkTop; r <= trunkBottom; r++) {
      const halfW = r >= trunkBottom - 1 ? 4.1 : 3.5;
      for (let c = Math.floor(cx - halfW); c <= Math.ceil(cx + halfW); c++) {
        const dx = (c - cx) / halfW;
        if (Math.abs(dx) > 1.0) continue;
        const nz = Math.sqrt(Math.max(0.08, 1 - dx * dx));
        const barkVar = 0.88 + rng() * 0.28;
        const glyph =
          Math.abs(dx) > 0.72
            ? rng() < 0.5
              ? '|'
              : ':'
            : trunkGlyphs[Math.floor(rng() * trunkGlyphs.length)];

        // Top 2 rows of trunk have fresh white frost right at t=0 (like frame 00:00)
        const born = r <= trunkTop + 1 ? -0.14 : -3.0;
        baseCells.push({
          r,
          c,
          kind: TRUNK,
          glyph,
          ink: [164 * barkVar, 102 * barkVar, 56 * barkVar],
          nx: dx * 0.88,
          ny: 0.04,
          nz,
          born,
          phase: rng() * Math.PI * 2,
          tipFrost: 0,
        });
      }
    }

    // --- B. Lush 3D Pine Canopy (100% solid, zero gaps) ---
    const pineInterior = ['*', '^', '+', 'x', '~', '=', ';', ':', 'm', 'w', 'v', 'Y', '#', '%', 'o'];
    const pineEdges = ['/', '\\', '*', '^', '+', ',', '.', ';', '~', '`', "'"];

    for (let r = canopyTop; r <= canopyBottom + 2; r++) {
      const uRaw = (canopyBottom - r) / canopyHeight;
      if (uRaw < -0.07 || uRaw > 1.02) continue;
      const u = clamp(uRaw, 0, 1);

      // 5.6 organic evergreen tiers with natural flared boughs
      const tiers = 5.6;
      const tierPos = (u * tiers) % 1.0;
      const tierFlare = 1.0 + 0.14 * Math.pow(1.0 - tierPos, 1.5) * (1.0 - 0.5 * u);

      // Gently convex-conical evergreen profile (matches video's fuller lower silhouette)
      const coneProfile = Math.pow(1.0 - u, 0.88);
      const rowNoise = (noise2(r * 0.52, 3.7) - 0.5) * 2.6 * (1.0 - u * 0.65);
      const radius = Math.max(1.0, maxRadius * coneProfile * tierFlare + rowNoise);

      for (let c = Math.floor(cx - radius - 3); c <= Math.ceil(cx + radius + 3); c++) {
        if (c < 2 || c >= COLS - 2) continue;
        const dx = c - cx;
        const absDx = Math.abs(dx);

        const edgeJitter = (noise2(c * 0.38, r * 0.62) - 0.5) * 2.6;
        const localRadius = radius + edgeJitter * (1.0 - u * 0.52);
        if (absDx > localRadius) continue;

        // Curved 3D bottom skirt
        const nxNorm = clamp(dx / Math.max(localRadius, 1), -1, 1);
        const skirtDroop = (1.0 - nxNorm * nxNorm) * 2.4;
        if (r > canopyBottom + skirtDroop) continue;

        const radialFrac = absDx / Math.max(localRadius, 1);
        const nz = Math.sqrt(Math.max(0.06, 1.0 - nxNorm * nxNorm));

        const boughWave = Math.cos(tierPos * Math.PI * 2) * 0.3;
        const bumpX = (noise2(c * 0.32, r * 0.32) - 0.5) * 0.36;
        const bumpY = (noise2(c * 0.32 + 19.3, r * 0.32 + 7.1) - 0.5) * 0.36;
        let nx = nxNorm * 0.85 + bumpX;
        let ny = -0.34 + boughWave + bumpY;
        let nzVal = nz;
        const nLen = Math.hypot(nx, ny, nzVal) || 1;
        nx /= nLen;
        ny /= nLen;
        nzVal /= nLen;

        // Rich forest-green ink variation
        const greenShift = rng();
        const tierShade = 0.82 + 0.28 * (1.0 - tierPos);
        const rCol = (18 + greenShift * 36) * tierShade;
        const gCol = (122 + greenShift * 82) * tierShade;
        const bCol = (46 + greenShift * 38) * tierShade;

        let glyph;
        if (radialFrac > 0.83) {
          if (dx < 0 && rng() < 0.38) glyph = '/';
          else if (dx > 0 && rng() < 0.38) glyph = '\\';
          else glyph = pineEdges[Math.floor(rng() * pineEdges.length)];
        } else {
          glyph = pineInterior[Math.floor(rng() * pineInterior.length)];
        }

        // Bottom-to-top growth wave (0.06s -> 4.1s) with gentle organic contour
        const frontLead = (1.0 - nz) * 0.16;
        const wave = (noise2(c * 0.16, r * 0.16) - 0.5) * 0.26;
        const born = 0.06 + u * 3.95 + frontLead + wave;

        const tipFrost = radialFrac > 0.86 && rng() < 0.3 ? 0.16 + rng() * 0.18 : 0;

        const cell = {
          r,
          c,
          kind: PINE,
          glyph,
          ink: [rCol, gCol, bCol],
          nx,
          ny,
          nz: nzVal,
          born,
          phase: rng() * Math.PI * 2,
          tipFrost,
        };
        baseCells.push(cell);
        pineMap.set(r * COLS + c, cell);
      }
    }

    const pineCells = Array.from(pineMap.values());
    const decorCells = [];
    const usedDecor = new Set();

    // --- C. Glossy 3D Glass Ornaments / Baubles (GLASS) ---
    const ornamentPalette = [
      [245, 44, 62],   // Ruby Red
      [252, 192, 46],  // Classic Gold
      [48, 150, 255],  // Sapphire Blue
      [238, 52, 78],   // Crimson Red
      [212, 236, 255], // Silver / Ice Pearl
      [242, 74, 152],  // Rose Magenta
      [255, 174, 42],  // Warm Amber
    ];

    const ornamentCenters = [];
    const targetOrnaments = 32;
    let attempts = 0;

    while (ornamentCenters.length < targetOrnaments && attempts < 2400) {
      attempts++;
      const pick = pineCells[Math.floor(rng() * pineCells.length)];
      if (!pick) continue;

      const u = clamp((canopyBottom - pick.r) / canopyHeight, 0, 1);
      if (u < 0.07 || u > 0.86) continue;
      if (pick.nz < 0.44) continue;

      let ok = true;
      for (const o of ornamentCenters) {
        const dr = (pick.r - o.r) * 1.75;
        const dc = pick.c - o.c;
        if (dr * dr + dc * dc < 72) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      const baseColor = ornamentPalette[ornamentCenters.length % ornamentPalette.length];
      const ornamentBorn = 5.0 + u * 5.2 + rng() * 0.65;
      const ornamentRadius = u > 0.66 ? 1.45 : 1.85;

      ornamentCenters.push({ r: pick.r, c: pick.c, u });

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.hypot(dc * 0.72, dr * 1.25);
          if (dist > ornamentRadius) continue;

          const rr = pick.r + dr;
          const cc = pick.c + dc;
          const key = rr * COLS + cc;
          if (!pineMap.has(key)) continue;

          const sx = clamp((dc * 0.72) / ornamentRadius, -0.95, 0.95);
          const sy = clamp((dr * 1.25) / ornamentRadius, -0.95, 0.95);
          const sz = Math.sqrt(Math.max(0.08, 1 - sx * sx - sy * sy));

          const centerGlyphs = ['@', 'O', '0', 'Q', '8'];
          const rimGlyphs = ['o', '*', 'c', 'e', '(', ')'];
          const g =
            dist < ornamentRadius * 0.58
              ? centerGlyphs[Math.floor(rng() * centerGlyphs.length)]
              : rimGlyphs[Math.floor(rng() * rimGlyphs.length)];

          usedDecor.add(key);
          decorCells.push({
            r: rr,
            c: cc,
            kind: GLASS,
            glyph: g,
            ink: [baseColor[0], baseColor[1], baseColor[2]],
            nx: sx,
            ny: sy,
            nz: sz,
            born: ornamentBorn + dist * 0.05,
            phase: rng() * Math.PI * 2,
            tipFrost: 0,
          });
        }
      }
    }

    // --- D. Warm Draped Fairy Lights (BULB) ---
    // Generous glowing strands sweeping gracefully across the tree from bottom to apex
    const bulbCandidates = [];
    const numStrands = 7;
    for (let s = 0; s < numStrands; s++) {
      const uStart = 0.04 + (s / numStrands) * 0.85;
      const uEnd = Math.min(0.96, uStart + 0.16);
      const steps = Math.max(9, Math.round(28 * (1.0 - uStart * 0.68)));

      for (let i = 0; i <= steps; i++) {
        const frac = i / steps;
        const sag = Math.sin(frac * Math.PI) * 0.042;
        const u = clamp(uStart + (uEnd - uStart) * frac - sag, 0.03, 0.95);
        const r = Math.round(canopyBottom - u * canopyHeight + (rng() - 0.5) * 1.2);

        const tierPos = (u * 5.6) % 1.0;
        const tierFlare = 1.0 + 0.13 * Math.pow(1.0 - tierPos, 1.5) * (1.0 - 0.5 * u);
        const rad = maxRadius * Math.pow(1.0 - u, 0.88) * tierFlare * 0.88;
        const xDir = s % 2 === 0 ? -1 + 2 * frac : 1 - 2 * frac;
        const c = Math.round(cx + xDir * rad + (rng() - 0.5) * 2.2);

        const key = r * COLS + c;
        if (pineMap.has(key) && !usedDecor.has(key)) {
          bulbCandidates.push({ r, c, u });
        }
      }
    }

    // Extra twinkling lights scattered throughout the canopy
    for (let k = 0; k < 55; k++) {
      const pick = pineCells[Math.floor(rng() * pineCells.length)];
      if (!pick) continue;
      const u = clamp((canopyBottom - pick.r) / canopyHeight, 0, 1);
      const key = pick.r * COLS + pick.c;
      if (u > 0.03 && u < 0.96 && pick.nz > 0.3 && !usedDecor.has(key)) {
        bulbCandidates.push({ r: pick.r, c: pick.c, u });
      }
    }

    const placedBulbs = [];
    for (const cand of bulbCandidates) {
      let tooClose = false;
      for (const b of placedBulbs) {
        const dr = (cand.r - b.r) * 1.6;
        const dc = cand.c - b.c;
        if (dr * dr + dc * dc < 14.0) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const key = cand.r * COLS + cand.c;
      if (!pineMap.has(key) || usedDecor.has(key)) continue;

      usedDecor.add(key);
      placedBulbs.push(cand);
      const warmTint = rng();
      decorCells.push({
        r: cand.r,
        c: cand.c,
        kind: BULB,
        glyph: '*',
        ink: [255, 200 + warmTint * 36, 108 + warmTint * 52],
        nx: 0,
        ny: 0,
        nz: 1,
        born: 3.6 + cand.u * 4.8 + rng() * 0.65,
        phase: rng() * Math.PI * 2,
        speed: 2.3 + rng() * 2.5,
        tipFrost: 0,
      });
    }

    // Base cells rendered first, then decor cells overwrite cleanly once born
    return baseCells.concat(decorCells);
  }

  // =========================================================
  // 2. WINTER SNOWFALL SYSTEM
  // =========================================================
  function createWinter() {
    const rng = mulberry32(12252026);
    const flakes = [];
    const totalFlakes = 240;

    for (let i = 0; i < totalFlakes; i++) {
      const layer = rng();
      let glyph = '.';
      if (layer > 0.84) glyph = rng() < 0.65 ? '*' : '+';
      else if (layer > 0.54) glyph = rng() < 0.5 ? '+' : rng() < 0.5 ? '·' : ',';
      else glyph = rng() < 0.7 ? '.' : "'";

      flakes.push({
        x0: rng() * COLS,
        y0: rng() * ROWS,
        vy: 1.6 + layer * 4.8,
        vx: (rng() - 0.5) * 0.65,
        swayAmp: 0.45 + layer * 1.7,
        swayFreq: 0.4 + rng() * 0.9,
        phase: rng() * Math.PI * 2,
        layer,
        glyph,
        bright: 0.26 + layer * 0.7,
      });
    }

    const stars = [];
    for (let i = 0; i < 75; i++) {
      stars.push({
        c: Math.floor(rng() * COLS),
        r: Math.floor(rng() * ROWS),
        phase: rng() * Math.PI * 2,
        speed: 0.8 + rng() * 1.8,
        base: 0.14 + rng() * 0.22,
      });
    }

    return { flakes, stars };
  }

  // =========================================================
  // 3. SHADING, TWINKLE, SHIMMER, FROST, GLOW & CROWN
  // =========================================================
  function sunlight(nx, ny, nz, t) {
    const angle = -0.62 + Math.sin(t * 0.38) * 0.58;
    const lx = Math.sin(angle) * 0.82;
    const ly = -0.38 + Math.cos(t * 0.25) * 0.12;
    const lz = Math.cos(angle) * 0.82;
    const inv = 1 / Math.hypot(lx, ly, lz);
    return nx * lx * inv + ny * ly * inv + nz * lz * inv;
  }

  function shade(kind, light) {
    const l = clamp(light, -1, 1);
    if (kind === TRUNK) {
      return 0.38 + 0.72 * Math.max(0, l * 0.65 + 0.35);
    }
    if (kind === GLASS) {
      return 0.46 + 0.76 * Math.max(0, l * 0.58 + 0.46);
    }
    return 0.26 + 0.92 * Math.pow(Math.max(0, l * 0.58 + 0.44), 1.12);
  }

  function twinkle(t, born, phase, speed) {
    const age = Math.max(0, t - born);
    const fadeIn = smoothstep(0, 0.6, age);
    const w1 = 0.5 + 0.5 * Math.sin(t * speed + phase);
    const w2 = 0.5 + 0.5 * Math.sin(t * (speed * 1.73) + phase * 1.9);
    const raw = Math.pow(w1 * 0.66 + w2 * 0.34, 1.2);
    return (0.18 + 0.82 * raw) * fadeIn;
  }

  const BULB_GLYPHS = ['.', ':', '+', '*', 'o', '@', 'O'];
  function bulbGlyph(pulse) {
    const idx = clamp(Math.floor(pulse * BULB_GLYPHS.length), 0, BULB_GLYPHS.length - 1);
    return BULB_GLYPHS[idx];
  }

  function shimmer(light) {
    const spec = Math.pow(Math.max(0, light), 4.8);
    return spec * 225;
  }

  function frost(kind, age, t, tipFrost) {
    if (age < 0) return 0;
    let fresh = 0;
    if (kind === PINE) {
      fresh = Math.exp(-age * 2.2);
      if (tipFrost > 0) {
        const glint = 0.75 + 0.25 * Math.sin(t * 1.6 + tipFrost * 40);
        fresh = Math.max(fresh, tipFrost * glint);
      }
    } else if (kind === TRUNK) {
      fresh = age < 1.2 ? Math.exp(-age * 2.4) * 0.85 : 0;
    } else if (kind === GLASS) {
      fresh = Math.exp(-age * 4.5) * 0.72;
    } else if (kind === BULB) {
      fresh = Math.exp(-age * 5.2) * 0.45;
    }
    return clamp(fresh, 0, 1);
  }

  function computeHalo(kind, pulse) {
    if (kind === BULB) return 0.34 + 0.66 * pulse;
    if (kind === GLASS) return 0.42;
    return 0.0;
  }

  // --- Crisp Radiant 5-Pointed Golden ASCII Star (ignites t = 9.9s -> 11.6s) ---
  function renderCrown(frame, t) {
    const starStart = 9.9;
    if (t < starStart) return null;

    const appear = smoothstep(starStart, starStart + 1.6, t);
    const pulse = 0.86 + 0.14 * Math.sin(t * 4.2) + 0.06 * Math.sin(t * 9.3);
    const scale = 0.28 + 0.72 * smoothstep(starStart, starStart + 1.3, t);

    const starRow = 9.8;
    const starCol = COLS * 0.5;
    const outerR = 4.9 * scale;
    const innerR = 1.95 * scale;

    for (let r = Math.floor(starRow - 6); r <= Math.ceil(starRow + 6); r++) {
      if (r < 0 || r >= ROWS) continue;
      for (let c = Math.floor(starCol - 10); c <= Math.ceil(starCol + 10); c++) {
        if (c < 0 || c >= COLS) continue;

        const dx = (c - starCol) * 0.58;
        const dy = r - starRow;
        const dist = Math.hypot(dx, dy);
        if (dist > outerR + 1.6) continue;

        // Sharp 5-pointed star pointing straight up
        const theta = Math.atan2(dy, dx) + Math.PI / 2;
        const sector = ((theta % ((2 * Math.PI) / 5)) + (2 * Math.PI) / 5) % ((2 * Math.PI) / 5);
        const halfSector = Math.PI / 5;
        const sym = Math.abs(sector - halfSector) / halfSector;
        const starR = innerR + (outerR - innerR) * Math.pow(sym, 1.75);

        if (dist <= starR) {
          const coreFrac = clamp(1.0 - dist / Math.max(starR, 0.1), 0, 1);
          const idx = r * COLS + c;

          let glyph;
          if (coreFrac > 0.65) glyph = '#';
          else if (coreFrac > 0.38) glyph = '@';
          else if (coreFrac > 0.16) glyph = '*';
          else glyph = '+';

          const bright = appear * pulse;
          const R = clamp(255 * bright, 0, 255);
          const G = clamp((195 + 58 * coreFrac) * bright, 0, 255);
          const B = clamp((62 + 155 * Math.pow(coreFrac, 1.4)) * bright, 0, 255);

          frame.chars[idx] = glyph;
          frame.r[idx] = R;
          frame.g[idx] = G;
          frame.b[idx] = B;
          // Controlled per-cell glow so crisp ASCII star glyphs stay readable!
          frame.glow[idx] = Math.max(frame.glow[idx], (0.32 + 0.35 * coreFrac) * appear);
        } else if (dist < outerR + 1.35 && appear > 0.5) {
          const sparkle = Math.sin(t * 6.5 + c * 3.1 + r * 5.7);
          if (sparkle > 0.87) {
            const idx = r * COLS + c;
            frame.chars[idx] = sparkle > 0.95 ? '*' : '.';
            frame.r[idx] = 255 * appear;
            frame.g[idx] = 232 * appear;
            frame.b[idx] = 148 * appear;
            frame.glow[idx] = Math.max(frame.glow[idx], 0.38 * appear);
          }
        }
      }
    }

    return { starCol, starRow, appear, pulse };
  }

  // =========================================================
  // 4. FRAME COMPUTATION
  // =========================================================
  const treeCells = buildTree();
  const winter = createWinter();

  const frameSize = COLS * ROWS;
  const frame = {
    chars: new Array(frameSize),
    r: new Float32Array(frameSize),
    g: new Float32Array(frameSize),
    b: new Float32Array(frameSize),
    glow: new Float32Array(frameSize),
    lamps: new Float32Array(frameSize),
  };

  function computeFrame(t, snowTime = t) {
    frame.chars.fill('');
    frame.r.fill(0);
    frame.g.fill(0);
    frame.b.fill(0);
    frame.glow.fill(0);
    frame.lamps.fill(0);

    // 1. Deep sky stars
    for (let i = 0; i < winter.stars.length; i++) {
      const s = winter.stars[i];
      const tw = s.base * (0.6 + 0.4 * Math.sin(snowTime * s.speed + s.phase));
      const idx = s.r * COLS + s.c;
      frame.chars[idx] = '.';
      frame.r[idx] = 145 * tw;
      frame.g[idx] = 170 * tw;
      frame.b[idx] = 215 * tw;
    }

    // 2. Falling parallax snow
    for (let i = 0; i < winter.flakes.length; i++) {
      const f = winter.flakes[i];
      const y = (((f.y0 + snowTime * f.vy) % ROWS) + ROWS) % ROWS;
      const sway = Math.sin(snowTime * f.swayFreq + f.phase) * f.swayAmp;
      const x = (((f.x0 + snowTime * f.vx + sway) % COLS) + COLS) % COLS;
      const r = Math.floor(y);
      const c = Math.floor(x);
      const idx = r * COLS + c;

      const lum = f.bright;
      frame.chars[idx] = f.glyph;
      frame.r[idx] = 205 * lum + 40 * f.layer;
      frame.g[idx] = 220 * lum + 32 * f.layer;
      frame.b[idx] = 245 * lum + 10 * f.layer;
      if (f.layer > 0.78) {
        frame.glow[idx] = 0.24 * f.layer;
      }
    }

    // 3. Visible tree cells (base pine/trunk first, then bulbs/ornaments cleanly on top)
    for (let i = 0; i < treeCells.length; i++) {
      const cell = treeCells[i];
      if (t < cell.born) continue;

      const age = t - cell.born;
      const kind = cell.kind;
      let glyph = cell.glyph;

      const light = sunlight(cell.nx, cell.ny, cell.nz, t);
      let level = shade(kind, light);

      let pulse = 0;
      if (kind === BULB) {
        pulse = twinkle(t, cell.born, cell.phase, cell.speed);
        glyph = bulbGlyph(pulse);
        level = 0.79 + 0.71 * pulse;
      }

      let R = cell.ink[0] * level;
      let G = cell.ink[1] * level;
      let B = cell.ink[2] * level;

      if (kind === GLASS) {
        const shim = shimmer(light);
        R += shim;
        G += shim * 0.96;
        B += shim * 0.92;
      }

      if (kind === BULB) {
        R += pulse * 0;
        G += pulse * 16;
        B += pulse * 54;
      }

      const fresh = frost(kind, age, t, cell.tipFrost);
      if (fresh > 0.34) {
        glyph = '#';
      }
      if (fresh > 0) {
        R += (255 - R) * fresh;
        G += (255 - G) * fresh;
        B += (255 - B) * fresh;
      }

      const idx = cell.r * COLS + cell.c;
      frame.chars[idx] = glyph;
      frame.r[idx] = clamp(R, 0, 255);
      frame.g[idx] = clamp(G, 0, 255);
      frame.b[idx] = clamp(B, 0, 255);

      if (kind === BULB) {
        frame.lamps[idx] = 0.14 + 0.86 * pulse;
      } else {
        frame.lamps[idx] = 0;
      }
      const halo = computeHalo(kind, pulse);
      frame.glow[idx] = Math.max(halo, 0.98 * fresh);
    }

    // 4. Golden Star Crown
    const starInfo = renderCrown(frame, t);

    return { frame, starInfo };
  }

  // =========================================================
  // 5. HIGH-FIDELITY CANVAS + MULTI-PASS BLOOM RENDERER
  // =========================================================
  const canvas = document.getElementById('treeCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });

  const glowCanvas = document.createElement('canvas');
  const glowCtx = glowCanvas.getContext('2d');

  let viewW = 0;
  let viewH = 0;
  let cellW = 9;
  let cellH = 14;
  let originX = 0;
  let originY = 0;
  let fontSize = 13;
  const GLOW_SCALE = 0.38;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    viewH = window.visualViewport ? window.visualViewport.height : window.innerHeight;

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + 'px';
    canvas.style.height = viewH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padX = viewW * 0.025;
    const padTop = viewH * 0.025;
    const bottomReserve = viewW <= 480 ? 108 : 116; // Reserve clean space below trunk for 3-line code box
    const availW = viewW - padX * 2;
    const availH = Math.max(160, viewH - padTop - bottomReserve);

    const aspect = 0.58;
    const isPortrait = viewH > viewW * 1.1;
    // On portrait phones, frame tightly around the tree canopy (~86 cols) so it fills the phone width!
    const targetCols = isPortrait ? 86 : COLS;
    const hByHeight = availH / ROWS;
    const hByWidth = availW / (targetCols * aspect);
    cellH = Math.max(5.0, Math.min(hByHeight, hByWidth));
    cellW = cellH * aspect;
    fontSize = Math.max(6.0, cellH * 1.0);

    const gridW = COLS * cellW;
    const gridH = ROWS * cellH;
    originX = (viewW - gridW) * 0.5;
    originY = padTop + (availH - gridH) * 0.5;

    glowCanvas.width = Math.max(1, Math.round(viewW * GLOW_SCALE));
    glowCanvas.height = Math.max(1, Math.round(viewH * GLOW_SCALE));
  }

  window.addEventListener('resize', resize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resize);
  }
  resize();

  function drawFrame(t, snowTime = t) {
    const { frame: f, starInfo } = computeFrame(t, snowTime);

    // --- Pass 1: Deep Winter Night Sky ---
    const bgGrad = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.48,
      cellH * 4,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.72
    );
    bgGrad.addColorStop(0, '#09101d');
    bgGrad.addColorStop(0.55, '#050811');
    bgGrad.addColorStop(1, '#020307');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle warm forest ambience behind tree
    const warmAmbience = smoothstep(3.6, 11.5, t);
    if (warmAmbience > 0.01) {
      const treeCenterX = originX + COLS * 0.5 * cellW;
      const treeCenterY = originY + 39 * cellH;
      const ambGrad = ctx.createRadialGradient(
        treeCenterX,
        treeCenterY,
        cellH * 2,
        treeCenterX,
        treeCenterY,
        cellH * 34
      );
      ambGrad.addColorStop(0, `rgba(26, 92, 50, ${0.15 * warmAmbience})`);
      ambGrad.addColorStop(0.45, `rgba(48, 36, 14, ${0.08 * warmAmbience})`);
      ambGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = ambGrad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // --- Pass 2: Glow Buffer ---
    glowCtx.setTransform(1, 0, 0, 1, 0, 0);
    glowCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height);
    glowCtx.scale(GLOW_SCALE, GLOW_SCALE);
    glowCtx.globalCompositeOperation = 'lighter';

    for (let r = 0; r < ROWS; r++) {
      const py = originY + (r + 0.5) * cellH;
      const rowOffset = r * COLS;
      for (let c = 0; c < COLS; c++) {
        const idx = rowOffset + c;
        const gVal = f.glow[idx];
        const lVal = f.lamps[idx];
        if (gVal <= 0.04 && lVal <= 0.04) continue;

        const px = originX + (c + 0.5) * cellW;
        const R = Math.round(f.r[idx]);
        const G = Math.round(f.g[idx]);
        const B = Math.round(f.b[idx]);

        if (lVal > 0.04) {
          const rad = cellH * (1.5 + lVal * 2.2);
          const grad = glowCtx.createRadialGradient(px, py, 0, px, py, rad);
          grad.addColorStop(0, `rgba(${R}, ${G}, ${B}, ${Math.min(0.88, lVal * 0.78)})`);
          grad.addColorStop(0.42, `rgba(${R}, ${Math.round(G * 0.85)}, ${Math.round(B * 0.52)}, ${lVal * 0.3})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          glowCtx.fillStyle = grad;
          glowCtx.beginPath();
          glowCtx.arc(px, py, rad, 0, Math.PI * 2);
          glowCtx.fill();
        } else if (gVal > 0.05) {
          const rad = cellH * (0.9 + gVal * 0.95);
          const grad = glowCtx.createRadialGradient(px, py, 0, px, py, rad);
          grad.addColorStop(0, `rgba(${R}, ${G}, ${B}, ${gVal * 0.36})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          glowCtx.fillStyle = grad;
          glowCtx.beginPath();
          glowCtx.arc(px, py, rad, 0, Math.PI * 2);
          glowCtx.fill();
        }
      }
    }

    // Soft golden halo around the Star Crown (balanced so ASCII star stays razor sharp!)
    if (starInfo && starInfo.appear > 0.02) {
      const sx = originX + (starInfo.starCol + 0.5) * cellW;
      const sy = originY + (starInfo.starRow + 0.5) * cellH;
      const sRad = cellH * (9.5 * starInfo.appear * (0.92 + 0.1 * starInfo.pulse));
      const sGrad = glowCtx.createRadialGradient(sx, sy, 0, sx, sy, sRad);
      sGrad.addColorStop(0, `rgba(255, 240, 155, ${0.42 * starInfo.appear})`);
      sGrad.addColorStop(0.32, `rgba(255, 195, 65, ${0.2 * starInfo.appear})`);
      sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      glowCtx.fillStyle = sGrad;
      glowCtx.beginPath();
      glowCtx.arc(sx, sy, sRad, 0, Math.PI * 2);
      glowCtx.fill();
    }

    // --- Pass 3: Soft Bloom Behind Glyphs ---
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.72;
    ctx.drawImage(glowCanvas, 0, 0, viewW, viewH);
    ctx.restore();

    // --- Pass 4: Crisp Monospace ASCII Characters ---
    ctx.font = `600 ${fontSize.toFixed(1)}px "JetBrains Mono", "Cascadia Mono", "Fira Code", Consolas, "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let r = 0; r < ROWS; r++) {
      const py = originY + (r + 0.5) * cellH;
      const rowOffset = r * COLS;
      for (let c = 0; c < COLS; c++) {
        const idx = rowOffset + c;
        const ch = f.chars[idx];
        if (!ch) continue;

        const px = originX + (c + 0.5) * cellW;
        const R = Math.round(f.r[idx]);
        const G = Math.round(f.g[idx]);
        const B = Math.round(f.b[idx]);
        ctx.fillStyle = `rgb(${R},${G},${B})`;
        ctx.fillText(ch, px, py);
      }
    }

    // --- Pass 5: Delicate Foreground Glow Lift ---
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.drawImage(glowCanvas, 0, 0, viewW, viewH);
    ctx.restore();
  }

  // =========================================================
  // 5B. COMPACT 3-LINE SMOOTH-SCROLLING LIVE CODE RENDERER (christmas.py)
  // =========================================================
  const codeBox = document.getElementById('codeBox');
  const codeTrack = document.getElementById('codeTrack');

  const CODE_LINES = [
    'from winter import Grid, Winter, build, visible',
    'from winter import sunlight, shade, frost, glow',
    'from winter import twinkle, bulbs, shimmer',
    'from winter import crown, export',
    'from winter import BULB, GLASS, PINE, WHITE',
    'FPS, LENGTH = 60, 20',
    'tree = build()',
    'snow = Winter()',
    'def christmas_tree(t):',
    '    frame = Grid()',
    '    snow.fill(frame, t)',
    '    cells, ids = visible(tree, t)',
    '    born = tree.born[ids]',
    '    age = t - born',
    '    kind = tree.kind[ids]',
    '    glyph = tree.glyph[ids]',
    '    ink = tree.ink[ids]',
    '    leaves = kind == PINE',
    '    glass = kind == GLASS',
    '    lights = kind == BULB',
    '    light = sunlight(tree.normal[ids], t)',
    '    level = shade(kind, light)',
    '    pulse = twinkle(t, born[lights])',
    '    glyph[lights] = bulbs(pulse)',
    '    level[lights] = .79 + .71 * pulse',
    '    color = ink * level[:, None]',
    '    color[glass] += shimmer(light[glass])',
    '    color[lights] += pulse[:, None] * [0, 16, 54]',
    '    fresh = frost(kind, age, t)',
    '    glyph[fresh > .34] = ord("#")',
    '    color += (WHITE - color) * fresh[:, None]',
    '    row, col = np.unravel_index(cells, shape)',
    '    frame.chars[row, col] = glyph',
    '    frame.rgb[row, col] = color',
    '    lamps = row[lights], col[lights]',
    '    frame.lamps[lamps] = .09 + .91 * pulse',
    '    halo = glow(leaves, kind, pulse)',
    '    frame.glow[row, col] = np.maximum(halo, .98 * fresh)',
    '    crown(frame, t)',
    '    return frame',
  ];

  // Precompute cumulative character offsets so typing syncs smoothly to simTime (0s -> 18.2s)
  const LINE_OFFSETS = [];
  let TOTAL_CODE_CHARS = 0;
  for (let i = 0; i < CODE_LINES.length; i++) {
    LINE_OFFSETS.push(TOTAL_CODE_CHARS);
    TOTAL_CODE_CHARS += CODE_LINES[i].length + 4;
  }

  const KW_SET = new Set(['from', 'import', 'def', 'return', 'None']);
  const CONST_SET = new Set(['BULB', 'GLASS', 'PINE', 'WHITE', 'FPS', 'LENGTH']);
  const FN_SET = new Set([
    'Grid', 'Winter', 'build', 'visible', 'sunlight', 'shade', 'frost',
    'glow', 'twinkle', 'bulbs', 'shimmer', 'crown', 'export', 'christmas_tree',
    'fill', 'ord', 'unravel_index', 'maximum',
  ]);

  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function highlightPython(text) {
    const tokenRe = /("[^"]*"|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d*\.?\d+\b|[=+\-*/<>:]+)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > last) out += escapeHtml(text.slice(last, m.index));
      const tok = m[0];
      if (tok[0] === '"') {
        out += `<span class="tok-str">${escapeHtml(tok)}</span>`;
      } else if (/^\d|^\.\d/.test(tok)) {
        out += `<span class="tok-num">${escapeHtml(tok)}</span>`;
      } else if (/^[=+\-*/<>:]+$/.test(tok)) {
        out += `<span class="tok-op">${escapeHtml(tok)}</span>`;
      } else if (KW_SET.has(tok)) {
        out += `<span class="tok-kw">${escapeHtml(tok)}</span>`;
      } else if (CONST_SET.has(tok)) {
        out += `<span class="tok-const">${escapeHtml(tok)}</span>`;
      } else if (FN_SET.has(tok)) {
        out += `<span class="tok-fn">${escapeHtml(tok)}</span>`;
      } else {
        out += escapeHtml(tok);
      }
      last = tokenRe.lastIndex;
    }
    if (last < text.length) out += escapeHtml(text.slice(last));
    return out;
  }

  // Pre-build persistent line DOM nodes so CSS translateY smoothly glides lines upward!
  const FULL_HIGHLIGHTED = CODE_LINES.map((line) => highlightPython(line));
  const lineNodes = [];
  const textNodes = [];
  const renderedState = new Array(CODE_LINES.length).fill(-2); // -2: empty, -1: full, >=0: slice len

  for (let i = 0; i < CODE_LINES.length; i++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'code-line';

    const numEl = document.createElement('span');
    numEl.className = 'line-num';
    numEl.textContent = String(i + 1);

    const textEl = document.createElement('span');
    textEl.className = 'line-text';

    rowEl.appendChild(numEl);
    rowEl.appendChild(textEl);
    codeTrack.appendChild(rowEl);

    lineNodes.push(rowEl);
    textNodes.push(textEl);
  }

  let lastCodeKey = '';
  let lastScrollPx = -1;

  function updateCodeBox(t) {
    if (!started) {
      codeBox.classList.add('hidden');
      return;
    }
    codeBox.classList.remove('hidden');

    const progress = clamp(t / 18.2, 0, 1);
    const charPos = Math.floor(progress * TOTAL_CODE_CHARS);

    let activeIdx = 0;
    for (let i = 0; i < LINE_OFFSETS.length; i++) {
      if (charPos >= LINE_OFFSETS[i]) activeIdx = i;
      else break;
    }

    const activeSliceLen = clamp(charPos - LINE_OFFSETS[activeIdx], 0, CODE_LINES[activeIdx].length);
    const lineHeightPx = window.innerWidth <= 480 ? 18 : 20;
    const scrollLines = Math.max(0, activeIdx - 2);
    const scrollPx = scrollLines * lineHeightPx;

    if (scrollPx !== lastScrollPx) {
      lastScrollPx = scrollPx;
      codeTrack.style.transform = `translateY(-${scrollPx}px)`;
    }

    const key = `${activeIdx}:${activeSliceLen}`;
    if (key === lastCodeKey) return;
    lastCodeKey = key;

    // Update each line's visibility and typed slice without rebuilding DOM
    for (let i = 0; i < CODE_LINES.length; i++) {
      if (i < activeIdx) {
        if (renderedState[i] !== -1) {
          renderedState[i] = -1;
          textNodes[i].innerHTML = FULL_HIGHLIGHTED[i];
          lineNodes[i].classList.add('shown');
        }
      } else if (i === activeIdx) {
        if (renderedState[i] !== activeSliceLen) {
          renderedState[i] = activeSliceLen;
          const partial = CODE_LINES[i].slice(0, activeSliceLen);
          textNodes[i].innerHTML = `${highlightPython(partial)}<span class="code-cursor"></span>`;
          lineNodes[i].classList.add('shown');
        }
      } else {
        if (renderedState[i] !== -2) {
          renderedState[i] = -2;
          textNodes[i].innerHTML = '';
          lineNodes[i].classList.remove('shown');
        }
      }
    }
  }

  // =========================================================
  // 6. SANTA INTRO + AUDIO-SYNCED PLAYBACK CONTROLLER
  // =========================================================
  const audio = document.getElementById('songAudio');
  const santaOverlay = document.getElementById('santaOverlay');
  const startBtn = document.getElementById('startBtn');
  const controlsBar = document.getElementById('controlsBar');
  const playPauseBtn = document.getElementById('playPauseBtn');
  const replayBtn = document.getElementById('replayBtn');
  const muteBtn = document.getElementById('muteBtn');

  let started = false;
  let isPlaying = false;
  let simTime = 0;
  let lastNow = performance.now();
  let audioAvailable = true;
  let hideTimer = null;

  audio.addEventListener('error', () => {
    audioAvailable = false;
  });

  function updateUI(t) {
    playPauseBtn.textContent = isPlaying ? '⏸' : '▶';
    playPauseBtn.title = isPlaying ? 'Pause' : 'Play';
    muteBtn.textContent = audio.muted ? '🔇' : '🔊';
    updateCodeBox(t);
  }

  function showControlsTemporarily() {
    if (!started) return;
    controlsBar.classList.add('visible');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (isPlaying) controlsBar.classList.remove('visible');
    }, 2400);
  }

  function startShow() {
    if (started) return;
    started = true;
    santaOverlay.classList.add('hidden');
    simTime = 0;
    isPlaying = true;
    lastNow = performance.now();
    if (audioAvailable) {
      audio.muted = false;
      try {
        audio.currentTime = 0;
      } catch (_) {}
      // Called synchronously inside click/tap handler so mobile Safari/Chrome ALWAYS plays sound!
      audio.play().catch(() => {});
    }
    showControlsTemporarily();
    updateUI(simTime);
  }

  function togglePlayPause() {
    if (!started) {
      startShow();
      return;
    }
    if (isPlaying) {
      isPlaying = false;
      if (audioAvailable) audio.pause();
      controlsBar.classList.add('visible');
    } else {
      isPlaying = true;
      lastNow = performance.now();
      if (audioAvailable) audio.play().catch(() => {});
      showControlsTemporarily();
    }
    updateUI(simTime);
  }

  function replay() {
    started = true;
    santaOverlay.classList.add('hidden');
    simTime = 0;
    isPlaying = true;
    lastNow = performance.now();
    if (audioAvailable) {
      try {
        audio.currentTime = 0;
      } catch (_) {}
      audio.play().catch(() => {});
    }
    showControlsTemporarily();
    updateUI(simTime);
  }

  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    startShow();
  });

  playPauseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePlayPause();
  });

  replayBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    replay();
  });

  muteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.muted = !audio.muted;
    updateUI(simTime);
  });

  canvas.addEventListener('click', () => {
    if (!started) return;
    if (!controlsBar.classList.contains('visible')) {
      showControlsTemporarily();
    } else {
      togglePlayPause();
    }
  });

  window.addEventListener('mousemove', showControlsTemporarily);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === 'r' || e.key === 'R') {
      replay();
    } else if (e.key === 'm' || e.key === 'M') {
      audio.muted = !audio.muted;
      updateUI(simTime);
    }
  });

  audio.addEventListener('ended', () => {
    simTime = 0;
    audio.currentTime = 0;
    if (isPlaying) {
      audio.play().catch(() => {});
    }
  });

  // Optional URL timestamp (?t=15.0) for instant frame inspection
  const urlParams = new URLSearchParams(window.location.search);
  const initialT = parseFloat(urlParams.get('t'));
  if (Number.isFinite(initialT) && initialT >= 0) {
    started = true;
    santaOverlay.style.display = 'none';
    isPlaying = false;
    simTime = initialT;
    drawFrame(simTime);
    updateUI(simTime);
  }

  // --- Main 60 FPS Loop ---
  let introSnowTime = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - lastNow) / 1000);
    lastNow = now;

    if (!started) {
      // Gentle falling snowfall behind Santa Claus while waiting for Start
      introSnowTime += dt;
      drawFrame(-5.0, introSnowTime);
    } else if (isPlaying) {
      if (audioAvailable && !audio.paused && Number.isFinite(audio.currentTime)) {
        simTime = audio.currentTime;
      } else {
        simTime += dt;
        if (simTime >= LENGTH) simTime = simTime % LENGTH;
      }
      drawFrame(simTime);
      updateUI(simTime);
    } else {
      drawFrame(simTime);
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
