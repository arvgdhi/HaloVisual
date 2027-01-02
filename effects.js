/* Halo Effects Engine
   1. Edge light: one colour field (a slow conic gradient) cut by a different mask for every shape
   2. Companions: stage lasers, blob pet, particle core, radial spectrum, cassette
   3. Weather overlay */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const WHITE = [255, 255, 255];
  const frac = (v) => v - Math.floor(v);
  const hash1 = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
  // smooth value noise, -1..1
  function noise(x) {
    const i = Math.floor(x), f = x - i;
    return lerp(hash1(i), hash1(i + 1), f * f * (3 - 2 * f)) * 2 - 1;
  }

  const ALL_EDGES = ['top', 'right', 'bottom', 'left'];
  const edgesOf = (S) => (Array.isArray(S.glowEdges) ? S.glowEdges : ALL_EDGES);
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(2, w | 0);
    c.height = Math.max(2, h | 0);
    return c;
  }

  // ======================================================================
  // 1. EDGE LIGHT
  // ======================================================================
  const glow = {
    spin: 0, field: null, masks: new Map(), prevBass: 0, cooldown: 0, rings: [], comets: [], motes: [], beat: false,
  };

  // The colour field every shape is cut from: primary and secondary chasing each other round the screen.
  function conic(ctx, w, h, st, alpha = 1) {
    const g = ctx.createConicGradient(glow.spin, w / 2, h / 2);
    const mid = mixRgb(st.curP, st.curS, 0.5);
    g.addColorStop(0, rgb(st.curP, alpha));
    g.addColorStop(0.22, rgb(mid, alpha));
    g.addColorStop(0.36, rgb(st.curS, alpha));
    g.addColorStop(0.52, rgb(st.curP, alpha));
    g.addColorStop(0.72, rgb(st.curS, alpha));
    g.addColorStop(0.86, rgb(mid, alpha));
    g.addColorStop(1, rgb(st.curP, alpha));
    return g;
  }

  // Soft falloff mask, painted small and scaled up (cheap, and the upscale is extra blur).
  function spillMask(w, h, depth, radius, edges) {
    const key = `${w | 0}|${h | 0}|${Math.round(depth / 4)}|${radius}|${edges.join('')}`;
    let m = glow.masks.get(key);
    if (m) return m;
    const k = 0.2, mw = Math.ceil(w * k), mh = Math.ceil(h * k), d = Math.max(2, depth * k);
    m = makeCanvas(mw, mh);
    const c = m.getContext('2d');
    // each edge gets an exponential-looking ramp; overlapping corners simply add up
    const ramp = (x0, y0, x1, y1) => {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      [[0, 1], [0.08, 0.72], [0.2, 0.42], [0.4, 0.17], [0.66, 0.05], [1, 0]].forEach(([p, a]) => g.addColorStop(p, `rgba(255,255,255,${a})`));
      return g;
    };
    c.globalCompositeOperation = 'lighter';
    if (edges.includes('top')) { c.fillStyle = ramp(0, 0, 0, d); c.fillRect(0, 0, mw, d); }
    if (edges.includes('bottom')) { c.fillStyle = ramp(0, mh, 0, mh - d); c.fillRect(0, mh - d, mw, d); }
    if (edges.includes('left')) { c.fillStyle = ramp(0, 0, d, 0); c.fillRect(0, 0, d, mh); }
    if (edges.includes('right')) { c.fillStyle = ramp(mw, 0, mw - d, 0); c.fillRect(mw - d, 0, d, mh); }
    if (glow.masks.size > 24) glow.masks.clear();
    glow.masks.set(key, m);
    return m;
  }

  // Colour field -> offscreen layer -> mask -> screen.
  function paintField(ctx, w, h, st, alpha, paintMask) {
    const k = 0.25, fw = Math.ceil(w * k), fh = Math.ceil(h * k);
    if (!glow.field || glow.field.width !== fw || glow.field.height !== fh) glow.field = makeCanvas(fw, fh);
    const f = glow.field.getContext('2d');
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, fw, fh);
    f.setTransform(k, 0, 0, k, 0, 0);
    paintMask(f);
    f.globalCompositeOperation = 'source-in';
    f.fillStyle = conic(f, w, h, st);
    f.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.drawImage(glow.field, 0, 0, w, h);
    ctx.restore();
  }
  function spill(ctx, w, h, st, depth, alpha) {
    const mask = spillMask(w, h, depth, 0, edgesOf(st.S));
    paintField(ctx, w, h, st, alpha, (f) => f.drawImage(mask, 0, 0, w, h));
  }

  // The outline of the screen as separate edge segments, inset by `p`.
  function edgePath(ctx, w, h, edges, p = 0) {
    ctx.beginPath();
    if (edges.includes('top')) { ctx.moveTo(p, p); ctx.lineTo(w - p, p); }
    if (edges.includes('right')) { ctx.moveTo(w - p, p); ctx.lineTo(w - p, h - p); }
    if (edges.includes('bottom')) { ctx.moveTo(w - p, h - p); ctx.lineTo(p, h - p); }
    if (edges.includes('left')) { ctx.moveTo(p, h - p); ctx.lineTo(p, p); }
  }
  // A lit line: wide faint halo, tighter halo, solid colour, hot white centre.
  function neon(ctx, style, width, alpha, soft, core = 0.55) {
    ctx.strokeStyle = style;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [mul, a] of [[soft, 0.07], [soft * 0.55, 0.12], [soft * 0.26, 0.22], [1, 1]]) {
      ctx.lineWidth = width * Math.max(1, mul);
      ctx.globalAlpha = clamp01(alpha * a);
      ctx.stroke();
    }
    if (core) {
      ctx.strokeStyle = 'rgb(255,255,255)';
      ctx.lineWidth = Math.max(0.6, width * 0.28);
      ctx.globalAlpha = clamp01(alpha * core);
      ctx.stroke();
    }
  }

  function depthOf(st, base, react) {
    const { S, level, bass, fxScale } = st;
    return (base + (level * react + bass * react * 0.6) * fxScale) * S.glowSize + S.thickness * 3;
  }

  // ---- Edge light: the flagship. Even spill plus a crisp line.
  function drawEdgeLight(ctx, w, h, st) {
    const { level, bass, vis, S } = st;
    spill(ctx, w, h, st, depthOf(st, 120, 70), (0.62 + level * 0.38) * vis);
    ctx.globalCompositeOperation = 'lighter';
    edgePath(ctx, w, h, edgesOf(S), S.thickness * 0.3);
    neon(ctx, conic(ctx, w, h, st), S.thickness * (0.7 + bass * 0.5), (0.7 + level * 0.3) * vis, 4, 0.5);
  }

  // ---- Floating frame: a rounded line that hovers inside the screen.
  function drawFrame(ctx, w, h, st) {
    const { level, bass, vis, S, lowFx } = st;
    const inset = 18 + S.thickness;
    const r = Math.min(34, h * 0.05);
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, r);
    neon(ctx, conic(ctx, w, h, st), Math.max(1.5, S.thickness * 0.55 * (1 + bass * 0.7)), (0.75 + level * 0.25) * vis, (lowFx ? 6 : 12) * S.glowSize * (1 + level * 0.8), 0.7);
  }

  // ---- Corner light: a circle of colour breathing in each corner.
  function drawCorners(ctx, w, h, st) {
    const { S, now, level, curP, curS, vis } = st;
    const R = (220 + level * 420) * S.glowSize + S.thickness * 6;
    const anchors = {
      tl: [0, 0, curP], tr: [w, 0, curS], br: [w, h, curP], bl: [0, h, curS],
      t: [w / 2, 0, curP], r: [w, h / 2, curS], b: [w / 2, h, curP], l: [0, h / 2, curS],
    };
    const zones = Array.isArray(S.cornerZones) ? S.cornerZones : ['tl', 'tr', 'br', 'bl'];
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (0.5 + level * 0.5) * vis;
    zones.forEach((z, i) => {
      if (!anchors[z]) return;
      const [x, y, col] = anchors[z];
      const rad = R * (0.75 + 0.25 * Math.sin(now / 700 + i * 1.6));
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, rgb(col, 0.85)); g.addColorStop(0.45, rgb(col, 0.3)); g.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = g;
      const rx = Math.max(0, x - rad), ry = Math.max(0, y - rad);
      const rw = Math.min(w, x + rad) - rx, rh = Math.min(h, y + rad) - ry;
      if (rw > 0 && rh > 0) ctx.fillRect(rx, ry, rw, rh);
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- Liquid silk: three fine strands per edge that drift over each other.
  function drawSilk(ctx, w, h, st) {
    const { now, level, bass, vis, S, lowFx, bands, NB, fxScale } = st;
    spill(ctx, w, h, st, depthOf(st, 80, 50), (0.3 + level * 0.25) * vis);
    const t = now / 1000;
    const E = [['top', 0, 0, 0, w], ['right', w, 0, Math.PI / 2, h], ['bottom', w, h, Math.PI, w], ['left', 0, h, -Math.PI / 2, h]];
    const paint = conic(ctx, w, h, st);
    const on = edgesOf(S);
    const strands = lowFx ? 2 : 3;
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < strands; s++) {
      ctx.beginPath();
      E.forEach(([name, x, y, r, len], e) => {
        if (!on.includes(name)) return;
        const c = Math.cos(r), sn = Math.sin(r);
        const n = Math.max(24, Math.round(len / 18));
        for (let i = 0; i <= n; i++) {
          const u = i / n;
          const pin = Math.pow(Math.sin(Math.PI * u), 0.55); // strands meet in the corners
          const band = bands[Math.floor(Math.abs(2 * u - 1) * (NB * 0.6))] || 0;
          const swell = (14 + s * 13 + (band * 62 + bass * 30) * fxScale) * S.glowSize;
          const d = 3 + pin * (swell * (0.62 + 0.38 * noise(u * 5 + t * (0.35 + s * 0.17) + e * 9 + s * 31))
            + 9 * Math.sin(u * len / (70 + s * 23) - t * (1.4 + s * 0.5)));
          const px = x + u * len * c - d * sn, py = y + u * len * sn + d * c;
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
      });
      neon(ctx, paint, Math.max(0.8, S.thickness * (0.34 - s * 0.07)), (0.9 - s * 0.22) * vis, 9, s ? 0 : 0.45);
    }
  }

  // ---- Northern curtains: tall, soft rays hanging from the edges.
  function drawCurtains(ctx, w, h, st) {
    const { now, level, vis, S, bands, NB, fxScale } = st;
    const t = now / 1000;
    const on = edgesOf(S);
    const reach = (170 + level * 190 * fxScale) * S.glowSize + S.thickness * 3;
    paintField(ctx, w, h, st, (0.72 + level * 0.28) * vis, (f) => {
      f.globalCompositeOperation = 'lighter';
      const sides = [['top', 0, 0, 0, w, 1], ['bottom', w, h, Math.PI, w, 1], ['left', 0, h, -Math.PI / 2, h, 0.6], ['right', w, 0, Math.PI / 2, h, 0.6]];
      sides.forEach(([name, x, y, r, len, scale], e) => {
        if (!on.includes(name)) return;
        f.save();
        f.translate(x, y);
        f.rotate(r);
        f.filter = 'blur(2.5px)'; // field pixels: melts the rays into one curtain
        const ramp = f.createLinearGradient(0, 0, 0, 1);
        ramp.addColorStop(0, 'rgba(255,255,255,0.9)');
        ramp.addColorStop(0.12, 'rgba(255,255,255,0.5)');
        ramp.addColorStop(0.45, 'rgba(255,255,255,0.18)');
        ramp.addColorStop(1, 'rgba(255,255,255,0)');
        const step = 14;
        for (let px = 0; px < len; px += step) {
          const u = px / len;
          const fold = 0.5 + 0.5 * noise(px / 150 - t * 0.22 + e * 17);
          const ray = 0.5 + 0.5 * noise(px / 31 + t * 0.55 + e * 41);
          const band = bands[Math.floor(Math.abs(2 * u - 1) * (NB * 0.7))] || 0;
          const len2 = reach * scale * (0.18 + 0.82 * fold * fold) * (0.55 + 0.45 * ray + band * 0.55);
          f.save();
          f.translate(px, 0);
          f.scale(1, Math.max(8, len2));
          f.globalAlpha = 0.2 + 0.5 * ray;
          f.fillStyle = ramp;
          f.fillRect(-step * 0.4, 0, step * 1.8, 1);
          f.restore();
        }
        f.restore();
      });
    });
    ctx.globalCompositeOperation = 'lighter';
    edgePath(ctx, w, h, on, 1);
    neon(ctx, conic(ctx, w, h, st), Math.max(1, S.thickness * 0.35), 0.5 * vis, 7, 0.35);
  }

  const onBeat = () => glow.beat;

  // ---- Music ripple: every beat sends a thin frame travelling inwards.
  function drawRipple(ctx, w, h, st) {
    const { dt, level, bass, vis, S, lowFx } = st;
    spill(ctx, w, h, st, depthOf(st, 80, 60), (0.45 + level * 0.3) * vis);
    if (onBeat()) glow.rings.push({ a: 1, d: 0, k: clamp01(0.5 + bass) });
    if (glow.rings.length > (lowFx ? 4 : 8)) glow.rings.shift();
    const reach = Math.min(w, h) * 0.2 * S.glowSize;
    ctx.globalCompositeOperation = 'lighter';
    const paint = conic(ctx, w, h, st);
    for (const ring of glow.rings) {
      ring.d += dt * 0.95;
      ring.a = 1 - ring.d;
      if (ring.a <= 0) continue;
      const d = 6 + reach * (1 - Math.pow(1 - ring.d, 2.4));
      ctx.beginPath();
      ctx.roundRect(d, d, w - d * 2, h - d * 2, Math.max(6, d * 0.9));
      neon(ctx, paint, Math.max(0.7, S.thickness * 0.34 * ring.a), ring.a * ring.k * vis, 8, 0.3);
    }
    glow.rings = glow.rings.filter((r) => r.a > 0);
    edgePath(ctx, w, h, edgesOf(S), 1);
    neon(ctx, paint, Math.max(1, S.thickness * 0.5), (0.6 + bass * 0.4) * vis, 5, 0.45);
  }

  // ---- Beat shockwave: a pair of comets launched from the bottom centre that race round to the top.
  function drawShockwave(ctx, w, h, st) {
    const { dt, level, bass, vis, S } = st;
    spill(ctx, w, h, st, depthOf(st, 60, 90), (0.34 + bass * 0.5) * vis);
    if (onBeat()) glow.comets.push({ u: 0, k: clamp01(0.55 + bass) });
    if (glow.comets.length > 6) glow.comets.shift();
    const half = w + h; // bottom centre -> top centre along either side
    const point = (d, dir) => {
      const m = 2;
      if (d < w / 2) return [w / 2 + dir * d, h - m];
      if (d < w / 2 + h) return [dir > 0 ? w - m : m, h - (d - w / 2)];
      return [(dir > 0 ? w : 0) - dir * (d - w / 2 - h), m];
    };
    ctx.globalCompositeOperation = 'lighter';
    const paint = conic(ctx, w, h, st);
    edgePath(ctx, w, h, edgesOf(S), 1);
    neon(ctx, paint, Math.max(1, S.thickness * 0.3), (0.3 + level * 0.3) * vis, 4, 0);
    for (const c of glow.comets) {
      c.u += dt * 0.85;
      const head = Math.min(1, c.u) * half;
      const tail = half * 0.2 * S.glowSize;
      const fade = c.u < 0.8 ? 1 : clamp01((1.15 - c.u) / 0.35);
      for (const dir of [1, -1]) {
        for (let j = 0; j < 10; j++) {
          const d0 = head - (tail * j) / 10, d1 = head - (tail * (j + 1)) / 10;
          if (d0 <= 0) break;
          ctx.beginPath();
          const [x0, y0] = point(d0, dir);
          ctx.moveTo(x0, y0);
          for (let q = 1; q <= 4; q++) {
            const [x, y] = point(Math.max(0, lerp(d0, d1, q / 4)), dir);
            ctx.lineTo(x, y);
          }
          const f = 1 - j / 10;
          neon(ctx, paint, S.thickness * (0.3 + 1.1 * f), f * f * c.k * fade * vis, 6, j < 2 ? 0.9 : 0);
        }
      }
    }
    glow.comets = glow.comets.filter((c) => c.u < 1.15);
  }

  // ---- Prism equaliser: a fine dot matrix that climbs in from the edges.
  function drawDots(ctx, w, h, st) {
    const { now, level, vis, S, bands, NB, lowFx, fxScale } = st;
    const on = edgesOf(S);
    const pitch = Math.max(9, S.thickness * 1.5 + 3);
    const r = pitch * 0.3;
    const rows = Math.max(4, Math.round((lowFx ? 7 : 11) * S.glowSize));
    const E = [['top', 0, 0, 0, w, 0.6], ['right', w, 0, Math.PI / 2, h, 0.6], ['bottom', w, h, Math.PI, w, 1], ['left', 0, h, -Math.PI / 2, h, 0.6]];
    const paint = conic(ctx, w, h, st);
    const lit = Array.from({ length: rows }, () => new Path2D());
    E.forEach(([name, x, y, rot, len, scale]) => {
      if (!on.includes(name)) return;
      const c = Math.cos(rot), s = Math.sin(rot);
      const n = Math.floor(len / pitch);
      const pad = (len - (n - 1) * pitch) / 2;
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 0.5;
        const v = bands[Math.floor(Math.abs(2 * u - 1) * (NB * 0.75))] || 0;
        const idle = 0.6 + 0.5 * noise(i * 0.21 + now / 900);
        const height = clamp((v * 1.15 * fxScale + level * 0.12) * scale * rows + idle, 1, rows);
        const along = pad + i * pitch;
        for (let row = 0; row < height; row++) {
          const d = pitch * 0.55 + row * pitch;
          const px = x + along * c - d * s, py = y + along * s + d * c;
          const path = lit[row];
          path.moveTo(px + r, py);
          path.arc(px, py, r * (1 - row / (rows * 2.2)), 0, TAU);
        }
      }
    });
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = paint;
    lit.forEach((path, row) => {
      ctx.globalAlpha = clamp01(Math.pow(1 - row / rows, 1.3) * (0.85 + level * 0.15) * vis);
      ctx.fill(path);
    });
  }

  // ---- Stardust: fine motes rising off a low haze.
  function drawStardust(ctx, w, h, st) {
    const { dt, level, bass, vis, S, lowFx, curP, curS, fxScale } = st;
    spill(ctx, w, h, st, depthOf(st, 110, 60), (0.36 + level * 0.25) * vis);
    const want = lowFx ? 90 : 220;
    const on = edgesOf(S);
    if (!on.length) return;
    while (glow.motes.length < want) {
      glow.motes.push({ e: (Math.random() * 4) | 0, u: Math.random(), d: Math.random(), v: 0.35 + Math.random(), p: Math.random() * TAU, m: Math.random() });
    }
    ctx.globalCompositeOperation = 'lighter';
    const reach = 190 * S.glowSize;
    for (const m of glow.motes) {
      const name = ALL_EDGES[m.e];
      if (!on.includes(name)) continue;
      m.d += dt * 0.055 * m.v * (1 + (level * 2.6 + bass * 3) * fxScale);
      m.p += dt * (1 + m.v * 2);
      if (m.d > 1) { m.d = 0; m.u = Math.random(); }
      const d = m.d * m.d * reach + 3;
      const along = m.u + Math.sin(m.p * 0.4) * 0.008;
      const x = name === 'left' ? d : name === 'right' ? w - d : along * w;
      const y = name === 'top' ? d : name === 'bottom' ? h - d : along * h;
      const a = clamp01((1 - m.d) * (0.55 + 0.45 * Math.sin(m.p * 2.3)) * vis);
      const size = (0.6 + m.v * 1.1) * (1 + bass * 0.6);
      const col = mixRgb(mixRgb(curP, curS, m.m), WHITE, 0.3);
      ctx.fillStyle = rgb(col, a);
      ctx.beginPath();
      ctx.arc(x, y, size, 0, TAU);
      ctx.fill();
      if (m.v > 1.05) { ctx.fillStyle = rgb(col, a * 0.16); ctx.beginPath(); ctx.arc(x, y, size * 5, 0, TAU); ctx.fill(); }
    }
  }

  const SHAPE_PAINTERS = {
    classic: drawEdgeLight, rounded: drawFrame, corners: drawCorners, liquid: drawSilk, aurora: drawCurtains,
    ripple: drawRipple, pulse: drawShockwave, bars: drawDots, nebula: drawStardust,
  };
  function drawGlowShape(ctx, w, h, st) {
    glow.spin = (glow.spin + st.dt * (0.22 + st.level * 0.55)) % TAU;
    glow.cooldown = Math.max(0, glow.cooldown - st.dt);
    glow.beat = glow.cooldown <= 0 && st.bass > 0.3 && st.bass - glow.prevBass > 0.045;
    // without a usable bass signal keep the beat shapes alive at a gentle tempo
    if (!glow.beat && glow.cooldown <= 0 && st.level > 0.1 && st.bass <= 0.3) { glow.beat = true; glow.cooldown = 0.7; }
    if (glow.beat) glow.cooldown = Math.max(glow.cooldown, 0.24);
    (SHAPE_PAINTERS[st.S.shape] || drawEdgeLight)(ctx, w, h, st);
    ctx.globalCompositeOperation = 'source-over';
    glow.prevBass = st.bass;
  }

  // ======================================================================
  // 2. COMPANIONS
  // ======================================================================
  const comp = {
    laser: 0, pattern: 0, beats: 0, strobe: 0, prevBass: 0, cool: 0,
    orb: 0, orbPoints: null, pet: 0, blink: 0, nextBlink: 2.5, squash: 0, squashV: 0, reel: 0,
  };
  function beatEdge(st, gap = 0.28) {
    comp.cool = Math.max(0, comp.cool - st.dt);
    const hit = comp.cool <= 0 && st.bass > 0.3 && st.bass - comp.prevBass > 0.05;
    comp.prevBass = st.bass;
    if (hit) comp.cool = gap;
    return hit;
  }

  // ---------- stage lasers: a full-screen rig, not a toy in a box ----------
  // Every pattern returns, for beam i of n on the rig at side s (-1 left, 0 centre, 1 right),
  // the angle from straight up (radians) and a brightness.
  const LASER_PATTERNS = [
    // fan that opens and closes
    (s, i, n, t) => { const u = i / (n - 1) - 0.5; return [u * (0.9 + 0.55 * Math.sin(t * 0.7)) - s * 0.42 + 0.16 * Math.sin(t * 0.45 + s), 1]; },
    // the side rigs cross through each other
    (s, i, n, t) => { const u = i / (n - 1) - 0.5; return [u * 0.22 - s * (0.62 + 0.4 * Math.sin(t * 0.85)) + (s ? 0 : u * 1.6), s ? 1 : 0.55]; },
    // a chase: one bright beam runs along a wide sheet
    (s, i, n, t) => { const u = i / (n - 1) - 0.5; const head = frac(t * 0.55 + s * 0.33); return [u * 1.5 - s * 0.3, 0.22 + 0.78 * Math.exp(-Math.pow((i / (n - 1) - head) * 5, 2))]; },
    // cone that rotates, seen from the front
    (s, i, n, t) => { const a = (i / n) * TAU + t * 1.4 + s; return [Math.sin(a) * 0.5 - s * 0.3, 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(a))]; },
  ];

  function drawLaserStage(canvas, st, x, y) {
    const { S, level, bass, curP, curS, fxScale, dt, vis, lowFx, playing, demo } = st;
    const w = innerWidth, h = innerHeight;
    const k = lowFx ? 0.6 : Math.min(window.devicePixelRatio || 1, 1.25);
    const cw = Math.round(w * k), ch = Math.round(h * k);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (vis <= 0) return;

    const active = playing || demo;
    comp.laser += dt * (active ? 0.55 + level * 1.5 : 0.12);
    if (beatEdge(st)) {
      comp.beats++;
      if (comp.beats % 12 === 0) comp.pattern = (comp.pattern + 1) % LASER_PATTERNS.length;
      if (comp.beats % 4 === 0 && bass > 0.55) comp.strobe = 1;
    }
    comp.strobe = Math.max(0, comp.strobe - dt * 5);
    const t = comp.laser;
    const span = S.discSize * 1.6;
    const up = y > h * 0.35 ? 1 : -1; // rigs placed near the top fire downwards
    const length = Math.hypot(w, h) * 1.05;
    const beams = lowFx ? 5 : 7;
    const pattern = LASER_PATTERNS[comp.pattern];
    const rigs = [[-1, x - span, curP], [0, x, mixRgb(curP, curS, 0.5)], [1, x + span, curS]];
    const power = (0.55 + level * 0.45 + comp.strobe * 0.4) * vis * (active ? 1 : 0.45) * clamp(0.7 + fxScale * 0.3, 0.7, 1.4);

    ctx.globalCompositeOperation = 'lighter';
    // low stage haze that the beams pass through
    const hz = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    hz.addColorStop(0, rgb(mixRgb(curP, curS, 0.5), 0.2 * power));
    hz.addColorStop(1, rgb(curP, 0));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(span * 2.6, S.discSize * 1.3);
    ctx.fillStyle = hz;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    for (const [s, rx, col] of rigs) {
      const n = s === 0 ? beams - 2 : beams;
      for (let i = 0; i < n; i++) {
        const [angle, b] = pattern(s, i, n, t);
        const flicker = 0.86 + 0.14 * noise(t * 9 + i * 7 + s * 29); // haze drifting through the beam
        const a = clamp01(b * power * flicker);
        if (a < 0.02) continue;
        const dx = Math.sin(angle), dy = -Math.cos(angle) * up;
        const ex = rx + dx * length, ey = y + dy * length;
        const nx = -dy, ny = dx;
        // volume: a long thin wedge of lit haze
        const wedge = (spread, alpha) => {
          const g = ctx.createLinearGradient(rx, y, ex, ey);
          g.addColorStop(0, rgb(col, alpha));
          g.addColorStop(0.45, rgb(col, alpha * 0.42));
          g.addColorStop(1, rgb(col, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(rx - nx * 1.2, y - ny * 1.2);
          ctx.lineTo(ex - nx * spread, ey - ny * spread);
          ctx.lineTo(ex + nx * spread, ey + ny * spread);
          ctx.lineTo(rx + nx * 1.2, y + ny * 1.2);
          ctx.fill();
        };
        wedge(length * 0.055, a * 0.11);
        wedge(length * 0.019, a * 0.3);
        wedge(length * 0.004, a * 0.95);
        const core = ctx.createLinearGradient(rx, y, ex, ey);
        core.addColorStop(0, rgb(mixRgb(col, WHITE, 0.85), a));
        core.addColorStop(0.35, rgb(mixRgb(col, WHITE, 0.35), a * 0.6));
        core.addColorStop(0.85, rgb(col, 0));
        ctx.strokeStyle = core;
        ctx.lineWidth = 1.1 + bass * 1.3;
        ctx.beginPath();
        ctx.moveTo(rx, y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
      // lens flare at the projector
      const rad = S.discSize * (0.16 + bass * 0.12);
      const g = ctx.createRadialGradient(rx, y, 0, rx, y, rad);
      g.addColorStop(0, rgb(WHITE, 0.95 * power));
      g.addColorStop(0.18, rgb(mixRgb(col, WHITE, 0.4), 0.7 * power));
      g.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(rx - rad, y - rad, rad * 2, rad * 2);
      const flare = ctx.createLinearGradient(rx - rad * 2.4, y, rx + rad * 2.4, y);
      flare.addColorStop(0, rgb(col, 0));
      flare.addColorStop(0.5, rgb(mixRgb(col, WHITE, 0.5), 0.6 * power));
      flare.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = flare;
      ctx.fillRect(rx - rad * 2.4, y - 0.8, rad * 4.8, 1.6);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- stick figure ----------
  const PET_INKS = { white: [245, 246, 250], black: [24, 25, 32], pink: [255, 130, 190], blue: [92, 170, 255], yellow: [255, 212, 70], green: [110, 226, 150] };
  // joints in a 100x100 box: neck, hip, head, two arms (elbow, hand) and two legs (knee, foot)
  function petPose(name, t, playing, bop) {
    const sway = playing ? Math.sin(t * Math.PI) : 0;
    if (name === 'sleep') {
      const breathe = Math.sin(t * 1.1) * 0.8;
      return { head: [24, 75], tilt: -1.25, neck: [34, 77], hip: [56, 78 - breathe], floor: 85,
        arms: [[[38, 84], [24, 84]], [[48, 82 - breathe], [56, 84]]], legs: [[[70, 72], [76, 84]], [[72, 80], [88, 83]]] };
    }
    if (name === 'kick') {
      const k = playing ? Math.sin(t * Math.PI) : Math.sin(t * 1.4) * 0.5;
      return { head: [48, 28], neck: [49, 39], hip: [50, 61], ledge: 62,
        arms: [[[38, 50], [33, 61]], [[61, 50], [66, 61]]], legs: [[[42, 66], [38 + k * 8, 84 - Math.max(0, k) * 6]], [[58, 66], [62 - k * 8, 84 - Math.max(0, -k) * 6]]] };
    }
    if (name === 'sit') {
      return { head: [50 + sway, 40], neck: [50, 51], hip: [50, 74], floor: 85,
        arms: [[[37, 63], [36, 76]], [[63, 63], [64, 76]]], legs: [[[28, 80], [56, 84]], [[72, 80], [44, 84]]] };
    }
    if (name === 'lean') {
      const tap = playing ? bop * 3 : 0;
      return { head: [62, 27], neck: [63, 38], hip: [60, 60], wall: 73, floor: 88,
        arms: [[[52, 50], [62, 55]], [[71, 49], [58, 54]]], legs: [[[52, 73], [48, 87 - tap]], [[64, 74], [40, 87]]] };
    }
    const step = sway * 1.6;
    return { head: [50 + sway, 25], neck: [50 + step * 0.4, 36], hip: [50 + step, 60], floor: 88,
      arms: [[[39 + step, 47], [34, 57 - sway * 3]], [[61 + step, 47], [66, 57 + sway * 3]]], legs: [[[43, 74], [39, 87]], [[57, 74], [61, 87]]] };
  }

  function drawStickFigure(ctx, s, st) {
    const { S, level, bass, curP, curS, dt, playing, demo } = st;
    const active = playing || demo;
    const who = S.petCharacter || 'headphones';
    const ink = S.petColor === 'album' ? mixRgb(curP, WHITE, 0.3) : PET_INKS[S.petColor] || PET_INKS.white;
    const edge = S.petColor === 'black' ? 'rgba(255,255,255,0.85)' : 'rgba(8,9,14,0.7)';
    const accent = mixRgb(curS, WHITE, 0.15);

    // head bop: a steady nod, kicked harder by each beat
    comp.pet += dt * (active ? 1.9 : 0.6);
    if (beatEdge(st, 0.2)) comp.squashV += 7 * clamp(bass, 0.3, 1);
    comp.squashV += (-comp.squash * 160 - comp.squashV * 13) * dt;
    comp.squash += comp.squashV * dt;
    const t = comp.pet;
    const bop = active ? clamp(comp.squash * 1.6 + Math.max(0, Math.sin(t * TAU)) * (0.2 + level * 0.5), -0.6, 1.2) : 0;

    let pose = S.petPose || 'auto';
    if (!active) pose = 'sleep';
    else if (pose === 'auto') pose = ['stand', 'kick', 'lean', 'sit'][Math.floor(t / 36) % 4];
    const p = petPose(pose, t, active, bop);
    const head = [p.head[0] + bop * 0.8, p.head[1] + bop * 3.2];
    const neck = [p.neck[0], p.neck[1] + bop * 0.9];
    const tilt = (p.tilt || 0) + (active ? Math.sin(t * Math.PI) * 0.09 + bop * 0.06 : 0);

    ctx.scale(s / 100, s / 100);
    ctx.lineCap = ctx.lineJoin = 'round';
    // every shape gets a contrasting edge so it reads on any wallpaper
    const line = (path, width = 3.4, col = ink) => {
      ctx.strokeStyle = edge; ctx.lineWidth = width + 1.6; ctx.stroke(path);
      ctx.strokeStyle = rgb(col); ctx.lineWidth = width; ctx.stroke(path);
    };
    const solid = (path, col) => {
      ctx.strokeStyle = edge; ctx.lineWidth = 1.6; ctx.stroke(path);
      ctx.fillStyle = rgb(col); ctx.fill(path);
    };
    const poly = (...pts) => { const q = new Path2D(); pts.forEach(([x, y], i) => (i ? q.lineTo(x, y) : q.moveTo(x, y))); return q; };
    const box = (x, y, w, h, r) => { const q = new Path2D(); q.roundRect(x, y, w, h, r); return q; };
    const dot = (x, y, r) => { const q = new Path2D(); q.arc(x, y, r, 0, TAU); return q; };

    // scenery
    if (p.floor) line(poly([10, p.floor + 2.5], [90, p.floor + 2.5]), 1.2, mixRgb(curP, WHITE, 0.25));
    if (p.ledge) line(poly([18, p.ledge + 2], [82, p.ledge + 2]), 3, mixRgb(curP, WHITE, 0.25));
    if (p.wall) line(poly([p.wall, 12], [p.wall, p.floor + 2.5]), 2.4, mixRgb(curP, WHITE, 0.25));

    const boombox = (x, y, angle = 0) => {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(angle);
      line(poly([-7, -7], [-7, -11], [7, -11], [7, -7]), 1.6, accent);
      solid(box(-12, -7, 24, 14, 3), accent);
      for (const side of [-1, 1]) {
        solid(dot(side * 6.2, 0.5, 4 * (1 + bass * 0.18)), [28, 29, 38]);
        ctx.fillStyle = rgb(ink); ctx.beginPath(); ctx.arc(side * 6.2, 0.5, 1.4 * (1 + bass * 0.5), 0, TAU); ctx.fill();
      }
      ctx.restore();
    };
    const onShoulder = who === 'speaker' && (pose === 'stand' || pose === 'lean');
    if (who === 'speaker' && !onShoulder) {
      if (pose === 'sleep') boombox(62, p.floor - 5);
      else boombox(pose === 'kick' ? 77 : 82, (pose === 'kick' ? p.ledge : p.floor) - 6);
    }

    // legs, spine, arms
    for (const [knee, foot] of p.legs) line(poly(p.hip, knee, foot));
    const spine = new Path2D();
    spine.moveTo(...p.hip); spine.quadraticCurveTo((p.hip[0] + neck[0]) / 2 - (pose === 'sit' ? 1.5 : 0), (p.hip[1] + neck[1]) / 2, ...neck);
    line(spine);
    const shoulder = [neck[0] + (p.hip[0] - neck[0]) * 0.14, neck[1] + (p.hip[1] - neck[1]) * 0.14];
    const arms = p.arms.map((a) => a.slice());
    if (onShoulder) {
      arms[0] = [[neck[0] - 15, neck[1] + 8], [neck[0] - 17, neck[1] - 1]];
      boombox(neck[0] - 17, neck[1] - 7 - bop, -0.14);
    }
    for (const [elbow, hand] of arms) line(poly(shoulder, elbow, hand));

    // what is in the hand
    const hand = arms[1][1];
    if (who === 'beanie' && pose !== 'sleep') { // a warm mug
      solid(box(hand[0] - 3.5, hand[1] - 6, 7.5, 8, 1.6), accent);
      line((() => { const q = new Path2D(); q.arc(hand[0] + 4.6, hand[1] - 2.4, 2.2, -1.4, 1.4); return q; })(), 1.2, accent);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.8;
      for (let i = 0; i < 2; i++) {
        const y = hand[1] - 8, x = hand[0] - 1.5 + i * 3.4, w = Math.sin(t * 2.4 + i * 2) * 2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + w, y - 2.5, x - w, y - 5, x, y - 7.5); ctx.stroke();
      }
    }
    if (who === 'earbuds') { // wires down to a phone
      const chin = [neck[0], neck[1] + 5];
      const wire = new Path2D();
      for (const side of [-1, 1]) {
        wire.moveTo(head[0] + Math.cos(tilt) * side * 10, head[1] + Math.sin(tilt) * side * 10);
        wire.quadraticCurveTo(head[0] + side * 9, chin[1] - 2, ...chin);
      }
      wire.quadraticCurveTo(chin[0] + 3, hand[1] + 6, ...hand);
      line(wire, 0.9, accent);
      if (pose !== 'sleep') solid(box(hand[0] - 2.8, hand[1] - 5, 5.6, 10, 1.4), accent);
    }

    // head and whatever is on it (no faces, just gear)
    ctx.save();
    ctx.translate(...head); ctx.rotate(tilt);
    const R = 10;
    ctx.fillStyle = 'rgba(0,0,0,0)';
    line(dot(0, 0, R));
    const band = () => { const q = new Path2D(); q.arc(0, 0, R + 2.6, Math.PI * 1.05, Math.PI * 1.95); return q; };
    const cups = (w, h) => { for (const side of [-1, 1]) solid(box(side * (R + 1.2) - w / 2, -h / 2, w, h, w / 2.2), accent); };
    const dome = (r, drop) => { const q = new Path2D(); q.arc(0, drop, r, Math.PI, TAU); q.closePath(); return q; };
    if (who === 'headphones' || who === 'speaker') {
      if (who === 'headphones') { line(band(), 2.2, accent); cups(6, 11); }
      else { // backwards cap for the speaker carrier
        solid(dome(R + 1.4, -2.5), accent);
        solid(box(-R - 7, -4.5, 9, 3, 1.5), accent);
      }
    } else if (who === 'cat') {
      for (const side of [-1, 1]) solid(poly([side * 11.5, -8], [side * 9, -20], [side * 2.5, -12.5], [side * 11.5, -8]), accent);
      line(band(), 2.2, accent); cups(6, 11);
    } else if (who === 'earbuds') {
      for (const side of [-1, 1]) solid(dot(side * R, 0.5, 2.3), accent);
    } else if (who === 'beanie') {
      solid(dome(R + 1.8, -3), accent);
      solid(box(-R - 2.4, -5.4, (R + 2.4) * 2, 4.6, 2), mixRgb(accent, WHITE, 0.35));
      solid(dot(0, -R - 7, 3.2), mixRgb(accent, WHITE, 0.35));
    } else if (who === 'cap') {
      solid(dome(R + 1.2, -3), accent);
      solid(box(2, -5, R + 9, 3.2, 1.6), accent);
      solid(dot(0, -R - 4.4, 1.5), accent);
    } else if (who === 'bucket') {
      solid(poly([-R + 0.5, -14], [R - 0.5, -14], [R + 1.5, -6], [-R - 1.5, -6], [-R + 0.5, -14]), accent);
      solid(poly([-R - 1.5, -6.6], [R + 1.5, -6.6], [R + 7, -1.8], [-R - 7, -1.8], [-R - 1.5, -6.6]), accent);
    }
    ctx.restore();

    // notes while the music plays, z's when it stops
    ctx.textAlign = 'center';
    ctx.font = '700 8px sans-serif';
    for (let i = 0; i < 3; i++) {
      const q = frac(t * (active ? 0.24 : 0.2) + i / 3);
      ctx.globalAlpha = Math.sin(q * Math.PI) * (active ? 0.35 + level * 0.6 : 0.75);
      const x = head[0] + (i % 2 ? -1 : 1) * (15 + q * 8) + (active ? Math.sin(q * 7) * 2 : q * 8);
      const y = head[1] - 4 - q * 18;
      ctx.lineWidth = 1.6; ctx.strokeStyle = edge; ctx.fillStyle = rgb(ink);
      const glyph = active ? (i % 2 ? '\u266b' : '\u266a') : 'z';
      ctx.strokeText(glyph, x, y); ctx.fillText(glyph, x, y);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- particle core: a sphere of points pushed outwards by the spectrum ----------
  function drawCore(ctx, s, st) {
    const { level, bass, curP, curS, dt, bands, NB, lowFx, fxScale } = st;
    const n = lowFx ? 420 : 900;
    if (!comp.orbPoints || comp.orbPoints.length !== n) {
      comp.orbPoints = Array.from({ length: n }, (_, i) => {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996323;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      });
    }
    comp.orb += dt * (0.3 + level * 0.9);
    const t = comp.orb, c = s / 2, R = s * 0.27 * (1 + bass * 0.12);
    const ca = Math.cos(t), sa = Math.sin(t), tilt = 0.35, ct = Math.cos(tilt), stl = Math.sin(tilt);
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(c, c, 0, c, c, R * 1.7);
    halo.addColorStop(0, rgb(mixRgb(curP, curS, 0.5), 0.3 + level * 0.3));
    halo.addColorStop(1, rgb(curP, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, s, s);
    for (const [px, py, pz] of comp.orbPoints) {
      const x = px * ca - pz * sa, z0 = px * sa + pz * ca;
      const y = py * ct - z0 * stl, z = py * stl + z0 * ct;
      const band = bands[Math.min(NB - 1, Math.floor(Math.abs(py) * NB * 0.6))] || 0;
      const push = 1 + (noise(px * 2.2 + t * 2) * noise(py * 2.2 - t * 1.6 + 9) * 0.55 + band * 0.3) * (0.35 + level) * clamp(fxScale, 0.4, 2);
      const persp = 1 / (1.9 - z * 0.55);
      const sx = c + x * R * push * persp * 1.75, sy = c + y * R * push * persp * 1.75;
      const front = (z + 1) / 2;
      ctx.fillStyle = rgb(mixRgb(mixRgb(curS, curP, (py + 1) / 2), WHITE, front * front * 0.55), 0.18 + front * 0.82);
      const size = s * 0.0042 * (0.5 + front) * (1 + band * 0.8);
      ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- radial spectrum: cover, thin mirrored bars, progress ring ----------
  function drawSpectrum(ctx, s, st) {
    const { level, bass, curP, curS, bands, NB, artImg, trackProgress, fxScale } = st;
    const c = s / 2, r = s * 0.22 * (1 + bass * 0.04), n = 96;
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, r, 0, TAU); ctx.clip();
    if (artImg) ctx.drawImage(artImg, c - r, c - r, r * 2, r * 2);
    else {
      const g = ctx.createLinearGradient(c - r, c - r, c + r, c + r);
      g.addColorStop(0, rgb(curP)); g.addColorStop(1, rgb(curS));
      ctx.fillStyle = g; ctx.fillRect(c - r, c - r, r * 2, r * 2);
    }
    ctx.restore();
    const ring = r + s * 0.028;
    ctx.lineWidth = s * 0.008; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.arc(c, c, ring, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(c, c, ring, -Math.PI / 2, -Math.PI / 2 + TAU * trackProgress); ctx.stroke();
    ctx.lineWidth = Math.max(1, (TAU * (ring + s * 0.03)) / n * 0.42);
    for (let i = 0; i < n; i++) {
      const u = i < n / 2 ? i / (n / 2) : (n - i) / (n / 2); // mirrored left/right, bass at the bottom
      const v = bands[Math.min(NB - 1, Math.floor(u * NB * 0.72))] || 0;
      const a = Math.PI / 2 + (i / n) * TAU;
      const r0 = ring + s * 0.026, r1 = r0 + s * (0.006 + Math.pow(v, 1.4) * 0.17 * clamp(fxScale, 0.5, 1.4) + level * 0.01);
      ctx.strokeStyle = rgb(mixRgb(mixRgb(curP, curS, u), WHITE, v * 0.4), 0.55 + v * 0.45);
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      ctx.stroke();
    }
  }

  // ---------- cassette ----------
  function drawCassette(ctx, s, st) {
    const { level, bass, curP, curS, dt, artImg, trackProgress, playing, demo, title, artist } = st;
    if (playing || demo) comp.reel += dt * 2.6;
    const w = s * 0.86, h = w * 0.63, x = (s - w) / 2, y = (s - h) / 2 - bass * s * 0.008;
    const u = w / 100;
    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 5 * u; ctx.shadowOffsetY = 2.4 * u;
    const shell = ctx.createLinearGradient(0, 0, 0, h);
    shell.addColorStop(0, '#34343c'); shell.addColorStop(1, '#17171c');
    ctx.fillStyle = shell;
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 4.5 * u); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 0.4 * u; ctx.stroke();

    // paper label with a strip of the cover
    const lx = 6 * u, ly = 4.5 * u, lw = w - 12 * u, lh = h * 0.67;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(lx, ly, lw, lh, 2.4 * u); ctx.clip();
    ctx.fillStyle = '#f1ead9'; ctx.fillRect(lx, ly, lw, lh);
    const band = ly + lh * 0.34;
    if (artImg) ctx.drawImage(artImg, 0, artImg.height * 0.3, artImg.width, artImg.height * 0.4, lx, band, lw, lh * 0.66);
    else {
      const g = ctx.createLinearGradient(lx, 0, lx + lw, 0);
      g.addColorStop(0, rgb(curP)); g.addColorStop(1, rgb(curS));
      ctx.fillStyle = g; ctx.fillRect(lx, band, lw, lh * 0.66);
    }
    ctx.restore();
    ctx.fillStyle = '#1d1a24'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const clip = (text, max) => { let v = text; while (v.length > 1 && ctx.measureText(v).width > max) v = v.slice(0, -1); return v === text ? v : `${v.trim()}…`; };
    ctx.font = `700 ${5.2 * u}px "Google Sans", "Segoe UI", sans-serif`;
    ctx.fillText(clip(title || 'Side A', lw - 16 * u), lx + 3 * u, ly + lh * 0.13);
    ctx.font = `500 ${3.4 * u}px "Google Sans", "Segoe UI", sans-serif`;
    ctx.fillText(clip(artist || 'Halo C-60', lw - 16 * u), lx + 3 * u, ly + lh * 0.26);
    ctx.font = `700 ${7 * u}px "Google Sans", "Segoe UI", sans-serif`;
    ctx.textAlign = 'right'; ctx.fillText('A', lx + lw - 3 * u, ly + lh * 0.17);

    // window with the two reels
    const wy = ly + lh * 0.45, wh = lh * 0.4, wx = w * 0.22, ww = w * 0.56;
    ctx.fillStyle = 'rgba(12,12,16,0.92)';
    ctx.beginPath(); ctx.roundRect(wx, wy, ww, wh, wh / 2); ctx.fill();
    const cyr = wy + wh / 2;
    [[wx + wh / 2, 1 - trackProgress], [wx + ww - wh / 2, trackProgress]].forEach(([rx, amount]) => {
      const tape = wh * (0.24 + 0.22 * amount);
      ctx.fillStyle = '#5a3f33'; ctx.beginPath(); ctx.arc(rx, cyr, tape, 0, TAU); ctx.fill();
      ctx.fillStyle = '#eceaf2'; ctx.beginPath(); ctx.arc(rx, cyr, wh * 0.25, 0, TAU); ctx.fill();
      ctx.fillStyle = '#15151a';
      for (let i = 0; i < 6; i++) {
        const a = comp.reel + (i / 6) * TAU;
        ctx.beginPath(); ctx.arc(rx + Math.cos(a) * wh * 0.15, cyr + Math.sin(a) * wh * 0.15, wh * 0.045, 0, TAU); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(rx, cyr, wh * 0.075, 0, TAU); ctx.fill();
    });
    // level lamps in the window
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = level * 8 > i ? rgb(mixRgb(curP, curS, i / 6)) : 'rgba(255,255,255,0.13)';
      ctx.fillRect(w / 2 - 6.6 * u + i * 2 * u, cyr - 1.6 * u, 1.2 * u, 3.2 * u);
    }
    // bottom lip and screws
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.moveTo(w * 0.2, h); ctx.lineTo(w * 0.24, h * 0.79); ctx.lineTo(w * 0.76, h * 0.79); ctx.lineTo(w * 0.8, h); ctx.fill();
    ctx.fillStyle = '#0b0b0f';
    for (const hx of [0.32, 0.43, 0.57, 0.68]) { ctx.beginPath(); ctx.arc(w * hx, h * 0.89, 1.5 * u, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#6d6d78';
    for (const [sx, sy] of [[3, 3], [97, 3], [3, 60], [97, 60], [50, 59]]) { ctx.beginPath(); ctx.arc(sx * u, sy * u, 1.1 * u, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  const COMPANION_PAINTERS = { pet: drawStickFigure, orb: drawCore, waveform: drawSpectrum, cassette: drawCassette };
  // canvas: the square canvas inside the record player; stage: the full-screen canvas used by the lasers
  function updateCompanion(canvas, stage, st) {
    const { S } = st;
    if (S.discStyle === 'laser') {
      if (canvas.width !== 1) { canvas.width = 1; canvas.height = 1; }
      drawLaserStage(stage, st, st.x, st.y);
      return;
    }
    clearStage(stage);
    const paint = COMPANION_PAINTERS[S.discStyle];
    if (!paint) return;
    const dpr = Math.min(window.devicePixelRatio || 1, st.lowFx ? 1 : 1.75);
    const size = Math.max(64, Math.min(1600, Math.round(S.discSize * 1.36 * dpr)));
    if (canvas.width !== size || canvas.height !== size) { canvas.width = size; canvas.height = size; }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    paint(ctx, size, st);
    ctx.restore();
  }
  function clearStage(stage) {
    if (stage && stage.width !== 1) { stage.width = 1; stage.height = 1; }
  }

  // ======================================================================
  // 3. WEATHER & ATMOSPHERE ENGINE
  // Three depths per scene, drawn from cached sprites, with one piece of
  // scenery that stays put (mist, cloud, drift, blossom branch, heat, stars).
  // ======================================================================
  const weatherState = {
    mode: 'off', size: '', pool: [], splashes: [], bolts: [], meteors: [],
    flash: 0, prevBass: 0, boltCooldown: 1.5, starCooldown: 0.6, t: 0,
  };
  const spriteCache = new Map();
  function sprite(key, w, h, paint) {
    let c = spriteCache.get(key);
    if (c) return c;
    if (spriteCache.size > 60) spriteCache.clear();
    c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    spriteCache.set(key, c);
    return c;
  }
  // tint colours are quantised so the sprite cache stays small
  const snap = (col) => col.map((v) => Math.min(255, Math.round(v / 24) * 24));

  const softDot = (col) => sprite(`dot|${col}`, 64, 64, (g) => {
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, rgb(col, 1)); f.addColorStop(0.35, rgb(col, 0.55)); f.addColorStop(1, rgb(col, 0));
    g.fillStyle = f; g.fillRect(0, 0, 64, 64);
  });
  const streak = (col) => sprite(`streak|${col}`, 6, 128, (g) => {
    const f = g.createLinearGradient(0, 0, 0, 128);
    f.addColorStop(0, rgb(col, 0)); f.addColorStop(0.75, rgb(col, 0.55)); f.addColorStop(1, rgb(col, 1));
    g.fillStyle = f;
    g.beginPath(); g.moveTo(3, 0); g.lineTo(5.5, 125); g.quadraticCurveTo(3, 129, 0.5, 125); g.fill();
  });
  const crystal = (col) => sprite(`crystal|${col}`, 64, 64, (g) => {
    g.translate(32, 32);
    g.strokeStyle = rgb(col, 1); g.lineWidth = 3; g.lineCap = 'round';
    g.shadowColor = rgb(col, 0.9); g.shadowBlur = 6;
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -26);
      g.moveTo(0, -15); g.lineTo(-7, -22); g.moveTo(0, -15); g.lineTo(7, -22);
      g.stroke();
    }
  });
  const petal = (col) => sprite(`petal|${col}`, 64, 72, (g) => {
    const f = g.createLinearGradient(32, 70, 32, 6);
    f.addColorStop(0, rgb(mixRgb(col, [214, 62, 130], 0.55), 1));
    f.addColorStop(0.45, rgb(col, 1));
    f.addColorStop(1, rgb(mixRgb(col, [255, 255, 255], 0.55), 1));
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(32, 70);
    g.bezierCurveTo(-4, 50, 2, 8, 22, 4);
    g.lineTo(32, 15);
    g.lineTo(42, 4);
    g.bezierCurveTo(62, 8, 68, 50, 32, 70);
    g.fill();
    g.strokeStyle = rgb([190, 70, 120], 0.25); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(32, 66); g.quadraticCurveTo(29, 44, 32, 26); g.stroke();
  });
  const glint = (col) => sprite(`glint|${col}`, 64, 64, (g) => {
    g.drawImage(softDot(col), 16, 16, 32, 32);
    for (const [w, h] of [[64, 2], [2, 64]]) {
      const f = w > h ? g.createLinearGradient(0, 0, 64, 0) : g.createLinearGradient(0, 0, 0, 64);
      f.addColorStop(0, rgb(col, 0)); f.addColorStop(0.5, rgb(col, 1)); f.addColorStop(1, rgb(col, 0));
      g.fillStyle = f; g.fillRect((64 - w) / 2, (64 - h) / 2, w, h);
    }
  });
  const stamp = (ctx, img, x, y, w, h, alpha, vis) => {
    ctx.globalAlpha = clamp01(alpha * vis);
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  };

  function makeWeatherParticle(w, h, scatter) {
    // most things are far away; a few pass close to the glass
    const r = Math.random();
    const z = r < 0.58 ? 0.3 + Math.random() * 0.3 : r < 0.92 ? 0.65 + Math.random() * 0.4 : 1.25 + Math.random() * 0.55;
    return {
      x: Math.random() * w * 1.2 - w * 0.1,
      y: scatter ? Math.random() * h : -40 - Math.random() * 140,
      z, phase: Math.random() * TAU, spin: Math.random() * TAU,
      spinSpd: (Math.random() - 0.5) * 3.2, mix: Math.random(), speed: 0.75 + Math.random() * 0.5,
    };
  }

  // jagged by repeated midpoint displacement, with a few forks
  function lightningPath(x0, y0, x1, y1, jag) {
    let pts = [[x0, y0], [x1, y1]];
    for (let pass = 0; pass < 6; pass++) {
      const next = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        next.push([(ax + bx) / 2 + (Math.random() - 0.5) * jag, (ay + by) / 2 + (Math.random() - 0.5) * jag * 0.3], pts[i]);
      }
      pts = next;
      jag *= 0.55;
    }
    return pts;
  }
  function spawnLightningBolt(w, h, col) {
    const x = w * (0.12 + Math.random() * 0.76);
    const main = lightningPath(x, -10, x + (Math.random() - 0.5) * w * 0.22, h * (0.55 + Math.random() * 0.35), h * 0.14);
    const paths = [[main, 1]];
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = main[8 + Math.floor(Math.random() * (main.length - 20))];
      paths.push([lightningPath(ax, ay, ax + (Math.random() - 0.5) * w * 0.2, ay + h * (0.08 + Math.random() * 0.18), h * 0.06), 0.42]);
    }
    weatherState.bolts.push({ paths, x, life: 0, maxLife: 0.55, col });
  }

  function band(ctx, x, y, w, h, stops) {
    const f = ctx.createLinearGradient(0, y, 0, y + h);
    for (const [at, col] of stops) f.addColorStop(at, col);
    ctx.fillStyle = f;
    ctx.fillRect(x, y, w, h);
  }
  function clouds(ctx, cw, ch, t, col, alpha, vis) {
    for (let i = 0; i < 9; i++) {
      const w = cw * (0.3 + (i % 3) * 0.08);
      const x = ((i * cw * 0.19 + t * (8 + (i % 4) * 5)) % (cw + w)) - w / 2;
      stamp(ctx, softDot(col), x, -ch * 0.01 + (i % 2) * ch * 0.035, w, ch * (0.2 + (i % 3) * 0.04), alpha, vis);
    }
  }

  function blossomBranch(ctx, ch, t, col, vis) {
    const u = ch * 0.46;
    ctx.save();
    ctx.globalAlpha = clamp01(vis);
    ctx.translate(-u * 0.04, u * 0.04);
    ctx.rotate(Math.sin(t * 0.6) * 0.012);
    ctx.strokeStyle = 'rgb(112,74,72)';
    ctx.lineCap = 'round';
    const limbs = [
      [0, 0.02, 0.3, 0.02, 0.56, 0.2, 0.036], [0.56, 0.2, 0.72, 0.32, 0.92, 0.28, 0.02],
      [0.3, 0.05, 0.36, 0.22, 0.34, 0.42, 0.016], [0.6, 0.23, 0.66, 0.4, 0.8, 0.5, 0.012], [0.16, 0.03, 0.26, -0.06, 0.44, -0.03, 0.014],
    ];
    for (const [x0, y0, cx, cy, x1, y1, lw] of limbs) {
      ctx.lineWidth = lw * u;
      ctx.beginPath(); ctx.moveTo(x0 * u, y0 * u); ctx.quadraticCurveTo(cx * u, cy * u, x1 * u, y1 * u); ctx.stroke();
    }
    const blooms = [[0.34, 0.42, 1], [0.4, 0.17, 0.75], [0.56, 0.2, 1.15], [0.74, 0.3, 0.8], [0.92, 0.28, 0.95], [0.8, 0.5, 0.85], [0.44, -0.02, 0.8], [0.24, 0.05, 0.6], [0.65, 0.39, 0.55], [0.12, 0.09, 0.9]];
    const img = petal(col);
    blooms.forEach(([bx, by, s], i) => {
      ctx.save();
      ctx.translate(bx * u, by * u);
      ctx.rotate(i * 1.7 + Math.sin(t * 1.3 + i) * 0.06);
      const r = u * 0.064 * s;
      for (let k = 0; k < 5; k++) {
        ctx.rotate(TAU / 5);
        ctx.drawImage(img, -r * 0.55, -r * 1.12, r * 1.1, r * 1.12);
      }
      ctx.fillStyle = '#ffd46b';
      ctx.beginPath(); ctx.arc(0, 0, r * 0.17, 0, TAU); ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  function updateWeather(canvas, st) {
    const { S, vis, level, bass, curP, curS, dt, lowFx } = st;
    const mode = S.weather || 'off';
    if (mode === 'off' || !S.here.glow || vis === 0) {
      if (canvas.width !== 1 || canvas.height !== 1) {
        canvas.width = 1;
        canvas.height = 1;
        canvas.style.display = 'none';
      }
      weatherState.mode = 'off';
      weatherState.pool.length = weatherState.bolts.length = weatherState.splashes.length = weatherState.meteors.length = 0;
      weatherState.flash = 0;
      return;
    }
    if (canvas.style.display === 'none') canvas.style.display = '';
    const wScale = lowFx ? 0.65 : Math.min(window.devicePixelRatio || 1, 1.25);
    const cw = Math.max(64, Math.round(innerWidth * wScale));
    const ch = Math.max(64, Math.round(innerHeight * wScale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const intensity = clamp(S.weatherIntensity || 1, 0.1, 4);
    const react = !!S.weatherAudio;
    const beat = react ? bass : 0;
    const audioMul = react ? 0.85 + level * 0.85 + bass * 0.65 : 1;
    const wind = (S.weatherWind || 0) * 180 * (react ? 0.8 + level * 1.1 : 1);
    const tinted = (base, mix, amount) => (S.weatherTint ? snap(mixRgb(base, mixRgb(curP, curS, mix > 0.5 ? 1 : 0), amount)) : base);
    const scale = clamp(ch / 1080, 0.9, 1.8);

    const baseCounts = { rain: 300, storm: 420, snow: 260, sakura: 90, embers: 170, starfall: 170 };
    const area = clamp((innerWidth * innerHeight) / (1920 * 1080), 0.55, 1.6);
    const target = Math.min(lowFx ? 130 : 520, Math.round((baseCounts[mode] || 60) * intensity * area));
    const size = `${cw}x${ch}`;
    if (weatherState.mode !== mode || weatherState.size !== size) {
      weatherState.mode = mode;
      weatherState.size = size;
      weatherState.pool.length = weatherState.bolts.length = weatherState.splashes.length = weatherState.meteors.length = 0;
      weatherState.flash = 0;
    }
    while (weatherState.pool.length < target) weatherState.pool.push(makeWeatherParticle(cw, ch, true));
    weatherState.pool.length = target;
    weatherState.t += dt;
    const t = weatherState.t;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    const respawn = (p, margin) => {
      if (p.y > ch + margin) Object.assign(p, makeWeatherParticle(cw, ch, false));
      if (p.y < -margin - 200) { p.y = ch + margin; p.x = Math.random() * cw; }
      if (p.x > cw * 1.12) p.x -= cw * 1.24;
      if (p.x < -cw * 0.12) p.x += cw * 1.24;
    };

    if (mode === 'rain' || mode === 'storm') {
      const storm = mode === 'storm';
      if (storm) {
        clouds(ctx, cw, ch, t, [26, 30, 48], 0.8, vis);
        weatherState.boltCooldown -= dt;
        const spike = react && bass - weatherState.prevBass > 0.12 && bass > 0.34;
        if (weatherState.boltCooldown <= 0 && (spike || Math.random() < dt * 0.28 * intensity)) {
          weatherState.boltCooldown = spike ? 1.4 : 2.6 + Math.random() * 4.5;
          spawnLightningBolt(cw, ch, tinted([170, 196, 255], 0, 0.55));
        }
        weatherState.prevBass = bass;
        ctx.globalCompositeOperation = 'lighter';
        for (let i = weatherState.bolts.length - 1; i >= 0; i--) {
          const b = weatherState.bolts[i];
          b.life += dt;
          if (b.life >= b.maxLife) { weatherState.bolts.splice(i, 1); continue; }
          // strike, go dark, strike again, fade
          const k = b.life / b.maxLife;
          const a = k < 0.18 ? 1 : k < 0.3 ? 0.15 : Math.pow(1 - (k - 0.3) / 0.7, 1.6);
          stamp(ctx, softDot(snap(b.col)), b.x, 0, cw * 0.8, ch * 0.75, a * (lowFx ? 0.18 : 0.42), vis);
          ctx.lineCap = ctx.lineJoin = 'round';
          for (const [pts, weight] of b.paths) {
            for (const [lw, col, alpha] of [[18, b.col, 0.14], [7, b.col, 0.4], [2.2, [255, 255, 255], 1]]) {
              ctx.globalAlpha = clamp01(a * alpha * vis);
              ctx.strokeStyle = rgb(col, 1);
              ctx.lineWidth = lw * weight * scale * 1.2;
              ctx.beginPath();
              pts.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
              ctx.stroke();
            }
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      const drop = streak(tinted([196, 218, 255], 0, 0.4));
      for (const p of weatherState.pool) {
        const vx = wind * p.z + (storm ? 190 : 40) * p.z;
        const vy = (900 + p.z * 700) * p.speed * audioMul * (storm ? 1.15 : 1) * scale;
        p.x += vx * dt;
        p.y += vy * dt;
        const floor = ch * (p.z > 1 ? 1 : 0.985);
        if (p.y > floor && p.y - vy * dt <= floor && weatherState.splashes.length < 60 && Math.random() < 0.3) {
          weatherState.splashes.push({ x: p.x, y: floor - Math.random() * 8 * scale, z: p.z, life: 0 });
        }
        respawn(p, 60);
        const len = (34 + p.z * 56) * (storm ? 1.3 : 1) * scale;
        const wide = (1.8 + p.z * 2) * scale * (p.z > 1.2 ? 1.8 : 1);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-Math.atan2(vx, vy));
        stamp(ctx, drop, 0, 0, wide * 1.6, len, p.z > 1.2 ? 0.36 : 0.36 + p.z * 0.5, vis);
        ctx.restore();
      }
      // splash crowns: a ripple and three thrown droplets
      for (let i = weatherState.splashes.length - 1; i >= 0; i--) {
        const sp = weatherState.splashes[i];
        sp.life += dt * 2.6;
        if (sp.life >= 1) { weatherState.splashes.splice(i, 1); continue; }
        const r = (5 + sp.life * 22) * sp.z * scale;
        ctx.globalAlpha = clamp01((1 - sp.life) * 0.7 * vis);
        ctx.strokeStyle = 'rgb(214,232,255)';
        ctx.lineWidth = 1.2 * scale;
        ctx.beginPath(); ctx.ellipse(sp.x, sp.y, r, r * 0.24, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgb(226,240,255)';
        for (const d of [-1, 0.1, 1]) {
          ctx.beginPath();
          ctx.arc(sp.x + d * r * 0.9, sp.y - Math.sin(sp.life * Math.PI) * (20 - Math.abs(d) * 7) * sp.z * scale, 1.6 * sp.z * scale, 0, TAU);
          ctx.fill();
        }
      }
      ctx.globalAlpha = clamp01(vis);
      const mist = tinted([150, 178, 220], 1, 0.3);
      band(ctx, 0, ch * 0.86, cw, ch * 0.14, [[0, rgb(mist, 0)], [1, rgb(mist, storm ? 0.26 : 0.2)]]);
    } else if (mode === 'snow') {
      const col = tinted([244, 249, 255], 0, 0.22);
      for (const p of weatherState.pool) {
        p.phase += dt * (0.9 + p.z * 0.7);
        p.spin += p.spinSpd * dt * 0.4;
        p.x += (wind * 0.45 * p.z + Math.sin(p.phase) * 30 * p.z) * dt;
        p.y += (46 + p.z * 62) * p.speed * (react ? 0.85 + level * 0.6 : 1) * scale * dt;
        respawn(p, 60);
        if (p.z > 1.2) {
          stamp(ctx, softDot(col), p.x, p.y, 34 * p.z * scale, 34 * p.z * scale, 0.34, vis);
        } else if (p.z > 0.65 && p.mix > 0.55) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.spin);
          const s = (16 + p.mix * 18) * p.z * scale;
          stamp(ctx, crystal(col), 0, 0, s, s, 0.9, vis);
          ctx.restore();
        } else {
          const s = (8 + p.z * 11) * scale;
          stamp(ctx, softDot(col), p.x, p.y, s, s, 0.65 + p.z * 0.35, vis);
        }
      }
      // a soft drift settled along the bottom edge
      for (const [base, amp, alpha, seed] of [[30, 16, 0.5, 2.1], [18, 10, 0.88, 0]]) {
        ctx.globalAlpha = clamp01(vis);
        const top = ch - (base + amp) * scale * 1.3;
        const f = ctx.createLinearGradient(0, top, 0, ch);
        f.addColorStop(0, rgb(col, alpha)); f.addColorStop(1, rgb(mixRgb(col, [150, 176, 222], 0.5), alpha));
        ctx.fillStyle = f;
        ctx.beginPath();
        ctx.moveTo(0, ch);
        for (let x = 0; x <= cw + 24; x += 24) {
          const n = Math.sin(x * 0.0041 + seed) * 0.6 + Math.sin(x * 0.0113 + seed * 2) * 0.4;
          ctx.lineTo(x, ch - (base + n * amp) * scale);
        }
        ctx.lineTo(cw, ch);
        ctx.fill();
      }
    } else if (mode === 'sakura') {
      const col = tinted([255, 178, 208], 1, 0.35);
      const img = petal(col);
      for (const p of weatherState.pool) {
        p.phase += dt * (1.3 + p.z * 0.6);
        p.spin += p.spinSpd * dt;
        p.x += (wind * 0.55 * p.z + 24 * p.z + Math.sin(p.phase) * 64 * p.z) * dt;
        p.y += (52 + p.z * 58) * p.speed * (react ? 0.8 + level * 0.6 : 1) * scale * dt * (1 + Math.cos(p.phase * 2) * 0.35);
        respawn(p, 60);
        const s = (p.z > 1.2 ? 34 : 15 + p.z * 12) * scale * (p.z > 1.2 ? p.z : 1);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin * 0.6 + Math.sin(p.phase) * 0.6);
        ctx.scale(1, 0.25 + Math.abs(Math.cos(p.spin * 1.3)) * 0.75); // tumbling
        stamp(ctx, img, 0, 0, s, s * 1.12, p.z > 1.2 ? 0.65 : 0.7 + p.z * 0.3, vis);
        ctx.restore();
      }
      blossomBranch(ctx, ch, t, col, vis);
    } else if (mode === 'embers') {
      const hot = tinted([255, 132, 44], 0, 0.55);
      ctx.globalAlpha = clamp01(vis);
      band(ctx, 0, ch * 0.74, cw, ch * 0.26, [[0, rgb(hot, 0)], [1, rgb(hot, 0.2 + beat * 0.2 + level * 0.08)]]);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        stamp(ctx, softDot(hot), ((i + 0.5) / 6) * cw + Math.sin(t * 0.9 + i * 2) * cw * 0.05, ch,
          cw * 0.24, ch * (0.13 + Math.sin(t * 2.3 + i * 1.3) * 0.03 + beat * 0.08), 0.34, vis);
      }
      const colors = [hot, tinted([255, 198, 92], 1, 0.55)];
      for (const p of weatherState.pool) {
        p.phase += dt * (1.6 + p.z);
        const vx = wind * 0.32 * p.z + Math.sin(p.phase) * 46 + Math.sin(p.phase * 2.7) * 18;
        const vy = -(56 + p.z * 90) * p.speed * audioMul * scale;
        p.x += vx * dt;
        p.y += vy * dt;
        if (p.y < ch * (0.05 + p.mix * 0.55)) { p.y = ch + 20; p.x = Math.random() * cw; }
        respawn(p, 60);
        const life = clamp01((p.y / ch - (0.05 + p.mix * 0.55)) * 3); // burns out as it climbs
        const c = colors[p.mix > 0.5 ? 1 : 0];
        const flick = 0.65 + 0.35 * Math.sin(p.phase * 5 + p.mix * 9);
        const s = (p.z > 1.2 ? 34 * p.z : 14 + p.z * 10) * scale * (1 + beat * 0.5);
        stamp(ctx, softDot(c), p.x, p.y, s, s, life * flick * (p.z > 1.2 ? 0.5 : 1), vis);
        if (p.z <= 1.2) {
          ctx.globalAlpha = clamp01(life * flick * vis);
          ctx.strokeStyle = 'rgb(255,240,205)';
          ctx.lineWidth = (1.4 + p.z * 1.8) * scale;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - vx * 0.05, p.y - vy * 0.05); ctx.stroke();
        }
      }
    } else if (mode === 'starfall') {
      const sky = tinted([70, 84, 170], 0, 0.6);
      ctx.globalAlpha = clamp01(vis);
      band(ctx, 0, 0, cw, ch * 0.45, [[0, rgb(sky, 0.3)], [1, rgb(sky, 0)]]);
      ctx.globalCompositeOperation = 'lighter';
      const white = tinted([230, 238, 255], 0, 0.3), warm = tinted([255, 226, 188], 1, 0.4);
      for (const p of weatherState.pool) {
        p.phase += dt * (0.8 + p.z * 1.6);
        const tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(p.phase), 2);
        const x = (p.x + cw) % cw, y = ((p.y + ch) % ch) * (p.z > 1.2 ? 0.6 : 0.85);
        const c = p.mix > 0.7 ? warm : white;
        if (p.z > 1.2) {
          const s = (30 + beat * 30) * p.z * scale;
          stamp(ctx, glint(c), x, y, s, s, tw, vis);
        } else {
          const s = (6 + p.z * 7) * scale;
          stamp(ctx, softDot(c), x, y, s, s, tw * (0.5 + p.z * 0.5), vis);
        }
      }
      weatherState.starCooldown -= dt;
      if (weatherState.starCooldown <= 0 && (Math.random() < dt * 0.9 * intensity || (beat > 0.4 && Math.random() < 0.2))) {
        weatherState.starCooldown = 0.5;
        const speed = (760 + Math.random() * 640) * scale, ang = Math.PI * (0.16 + Math.random() * 0.12);
        weatherState.meteors.push({
          x: Math.random() * cw * 0.8, y: Math.random() * ch * 0.35, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
          len: (180 + Math.random() * 260) * scale, life: 0, maxLife: 0.8 + Math.random() * 0.5,
        });
      }
      const tail = streak(white), head = glint([255, 255, 255]);
      for (let i = weatherState.meteors.length - 1; i >= 0; i--) {
        const m = weatherState.meteors[i];
        m.life += dt;
        if (m.life >= m.maxLife) { weatherState.meteors.splice(i, 1); continue; }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const a = clamp01(Math.sin((m.life / m.maxLife) * Math.PI));
        const len = m.len * Math.min(1, m.life * 4);
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(-Math.atan2(m.vx, m.vy));
        stamp(ctx, tail, 0, -len / 2, 7 * scale, len, a, vis);
        ctx.restore();
        stamp(ctx, head, m.x, m.y, 40 * scale, 40 * scale, a, vis);
      }
    }
    ctx.restore();
  }

  window.HaloEffects = {
    drawGlowShape,
    updateCompanion,
    clearStage,
    updateWeather,
    CANVAS_COMPANIONS: ['laser', 'pet', 'orb', 'waveform', 'cassette'],
  };
})();
