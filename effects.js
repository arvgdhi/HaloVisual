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

  // ---- Corner light: wide, shallow leaks that run along the edges they touch.
  function drawCorners(ctx, w, h, st) {
    const { S, now, level, bass, curP, curS, vis, fxScale } = st;
    const zones = Array.isArray(S.cornerZones) ? S.cornerZones : ['tl', 'tr', 'br', 'bl'];
    const R = (260 + (level * 260 + bass * 180) * fxScale) * S.glowSize + S.thickness * 4;
    const anchors = {
      tl: [0, 0, 0], tr: [w, 0, 1], br: [w, h, 0], bl: [0, h, 1],
      t: [w / 2, 0, 0.5], b: [w / 2, h, 0.5], l: [0, h / 2, 0.25], r: [w, h / 2, 0.75],
    };
    const pool = (x, y, rx, ry, col, a) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      [[0, 1], [0.18, 0.66], [0.4, 0.3], [0.68, 0.08], [1, 0]].forEach(([p, m]) => g.addColorStop(p, rgb(col, m * a)));
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    };
    ctx.globalCompositeOperation = 'lighter';
    zones.forEach((z, i) => {
      const at = anchors[z];
      if (!at) return;
      const [x, y, m] = at;
      const col = mixRgb(curP, curS, m);
      const breathe = 0.9 + 0.1 * Math.sin(now / 900 + i * 1.7);
      const a = clamp01((0.6 + level * 0.4) * vis);
      const corner = z.length === 2, horiz = z === 't' || z === 'b';
      const long = R * 1.9 * breathe, short = R * 0.55 * breathe;
      if (corner) {
        pool(x, y, long, short, col, a * 0.8);
        pool(x, y, short, long * 0.8, col, a * 0.8);
        pool(x, y, R * 0.45, R * 0.45, mixRgb(col, WHITE, 0.45), a * 0.85);
      } else {
        pool(x, y, horiz ? Math.max(long, w * 0.45) : short, horiz ? short : Math.max(long, h * 0.45), col, a * 0.9);
        pool(x, y, horiz ? w * 0.22 : R * 0.14, horiz ? R * 0.14 : h * 0.22, mixRgb(col, WHITE, 0.5), a * 0.8);
      }
    });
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

  // ---------- blob pet ----------
  function drawBlobPet(ctx, s, st) {
    const { level, bass, curP, curS, dt, mood, playing, demo } = st;
    const active = playing || demo;
    const m = active ? (mood || 'pop') : 'sleep';
    const tint = { pop: [255, 140, 196], electronic: [70, 232, 214], rock: [255, 98, 86], hiphop: [178, 126, 255], chill: [138, 214, 170], sleep: [146, 156, 196] }[m] || [255, 140, 196];
    const top = mixRgb(curP, tint, 0.65), bottom = mixRgb(curS, tint, 0.3);
    const tempo = { rock: 7.4, electronic: 6.6, hiphop: 4.6, chill: 2.6, sleep: 1.2 }[m] || 5.2;
    comp.pet += dt * tempo;
    const t = comp.pet;
    // spring the body on each kick
    if (beatEdge(st, 0.22)) comp.squashV += 2.6 * clamp(bass, 0.3, 1);
    comp.squashV += (-comp.squash * 190 - comp.squashV * 12) * dt;
    comp.squash += comp.squashV * dt;
    const hop = active && m !== 'chill' ? Math.abs(Math.sin(t * 0.5)) * (0.02 + level * 0.07) : 0;
    const sq = clamp(comp.squash, -0.25, 0.25) + Math.sin(t * 0.5) * 0.018;

    const cx = s * 0.5, floor = s * 0.8, r = s * 0.25;
    const bw = r * (1 + sq), bh = r * (0.94 - sq);
    const cy = floor - bh - hop * s;

    const sh = ctx.createRadialGradient(cx, floor, 0, cx, floor, bw * 1.2);
    sh.addColorStop(0, `rgba(0,0,0,${0.34 - hop * 2})`);
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(0, floor); ctx.scale(1, 0.18); ctx.translate(0, -floor);
    ctx.fillStyle = sh;
    ctx.fillRect(cx - bw * 1.3, floor - bw * 1.3, bw * 2.6, bw * 2.6);
    ctx.restore();

    // body: a flat-bottomed dome
    const body = new Path2D();
    body.moveTo(cx - bw, cy + bh * 0.15);
    body.bezierCurveTo(cx - bw, cy - bh * 1.22, cx + bw, cy - bh * 1.22, cx + bw, cy + bh * 0.15);
    body.bezierCurveTo(cx + bw * 1.04, cy + bh * 1.12, cx + bw * 0.55, cy + bh, cx, cy + bh);
    body.bezierCurveTo(cx - bw * 0.55, cy + bh, cx - bw * 1.04, cy + bh * 1.12, cx - bw, cy + bh * 0.15);
    const fill = ctx.createLinearGradient(cx - bw, cy - bh, cx + bw * 0.6, cy + bh);
    fill.addColorStop(0, rgb(mixRgb(top, WHITE, 0.42)));
    fill.addColorStop(0.45, rgb(top));
    fill.addColorStop(1, rgb(bottom));
    ctx.fillStyle = fill;
    ctx.fill(body);
    ctx.save();
    ctx.clip(body);
    const rim = ctx.createRadialGradient(cx - bw * 0.3, cy - bh * 0.45, r * 0.1, cx, cy, r * 1.5);
    rim.addColorStop(0, 'rgba(255,255,255,0.3)');
    rim.addColorStop(0.55, 'rgba(255,255,255,0)');
    rim.addColorStop(1, 'rgba(20,10,50,0.45)');
    ctx.fillStyle = rim;
    ctx.fillRect(cx - bw * 1.2, cy - bh * 1.3, bw * 2.4, bh * 2.6);
    ctx.restore();

    // face
    comp.blink -= dt; comp.nextBlink -= dt;
    if (comp.nextBlink <= 0) { comp.blink = 0.13; comp.nextBlink = 2 + Math.random() * 3.5; }
    const ex = bw * 0.36, ey = cy - bh * 0.02, er = r * 0.12;
    const ink = 'rgb(28,18,44)';
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineCap = 'round'; ctx.lineWidth = r * 0.055;
    const shades = m === 'electronic' || m === 'hiphop';
    const closed = m === 'sleep' || m === 'chill' || comp.blink > 0;
    for (const side of [-1, 1]) {
      const x = cx + side * ex;
      if (shades) {
        ctx.beginPath(); ctx.roundRect(x - er * 1.7, ey - er * 1.1, er * 3.4, er * 2.1, er); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(x - er, ey - er * 0.7, er * 0.5, er * 0.9); ctx.fillStyle = ink;
      } else if (closed) {
        ctx.beginPath(); ctx.arc(x, ey, er, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(x, ey, er, er * 1.28, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + er * 0.32, ey - er * 0.45, er * 0.38, 0, TAU); ctx.fill(); ctx.fillStyle = ink;
      }
    }
    if (shades) { ctx.beginPath(); ctx.moveTo(cx - ex + er, ey - er * 0.5); ctx.lineTo(cx + ex - er, ey - er * 0.5); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,90,140,0.32)';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + side * bw * 0.6, ey + r * 0.23, er * 1.2, er * 0.7, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = ink;
    const open = m === 'rock' || (active && bass > 0.55);
    ctx.beginPath();
    if (open) { ctx.ellipse(cx, ey + r * 0.3, r * 0.09, r * (0.07 + bass * 0.08), 0, 0, TAU); ctx.fill(); }
    else { ctx.arc(cx, ey + r * 0.2, r * 0.11, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }

    if (m !== 'sleep') { // headphones
      ctx.strokeStyle = 'rgb(236,238,248)'; ctx.lineWidth = r * 0.09;
      ctx.beginPath(); ctx.ellipse(cx, cy - bh * 0.1, bw * 1.02, bh * 1.04, 0, Math.PI * 1.04, Math.PI * 1.96); ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgb(236,238,248)';
        ctx.beginPath(); ctx.roundRect(cx + side * bw * 0.98 - r * 0.12, cy - bh * 0.3, r * 0.24, r * 0.5, r * 0.11); ctx.fill();
        ctx.fillStyle = rgb(curS);
        ctx.beginPath(); ctx.roundRect(cx + side * bw * 1.04 - r * 0.045, cy - bh * 0.2, r * 0.09, r * 0.3, r * 0.045); ctx.fill();
      }
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 3; i++) {
        const p = frac(t * 0.12 + i / 3);
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.8;
        ctx.font = `700 ${r * (0.16 + p * 0.2)}px sans-serif`;
        ctx.fillText('z', cx + bw * (0.7 + p * 0.5), cy - bh * (0.6 + p * 0.9));
      }
      ctx.globalAlpha = 1;
    }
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

  const COMPANION_PAINTERS = { pet: drawBlobPet, orb: drawCore, waveform: drawSpectrum, cassette: drawCassette };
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
  // ======================================================================
  const weatherState = {
    mode: 'off',
    pool: [],
    splashes: [],
    bolts: [],
    flash: 0,
    prevBass: 0,
    boltCooldown: 1.5,
    starCooldown: 0.6,
  };

  function makeWeatherParticle(mode, w, h, scatter) {
    const z = 0.35 + Math.random() * 0.95; // depth layer
    const x = Math.random() * (w * 1.2) - w * 0.1;
    const y = scatter ? Math.random() * h : (mode === 'embers' ? h + 20 : -30 - Math.random() * 120);
    return {
      x, y, z,
      vx: (Math.random() - 0.5) * 35 * z,
      vy: mode === 'rain' || mode === 'storm' ? (580 + Math.random() * 440) * z
        : mode === 'snow' ? (42 + Math.random() * 68) * z
          : mode === 'sakura' ? (56 + Math.random() * 62) * z
            : mode === 'embers' ? -(42 + Math.random() * 92) * z
              : 0,
      size: mode === 'rain' || mode === 'storm' ? (10 + Math.random() * 20) * z
        : mode === 'snow' ? (2 + Math.random() * 5) * z
          : mode === 'sakura' ? (6 + Math.random() * 8) * z
            : mode === 'embers' ? (2 + Math.random() * 4.5) * z
              : (1.2 + Math.random() * 2.4) * z,
      phase: Math.random() * TAU,
      spin: Math.random() * TAU,
      spinSpd: (Math.random() - 0.5) * 3.8,
      mix: Math.random(),
      life: 0,
    };
  }

  function spawnLightningBolt(w, h, col) {
    const x0 = w * (0.14 + Math.random() * 0.72);
    const segs = [];
    function branch(ax, ay, angle, len, depth) {
      if (depth <= 0 || len < 14) return;
      const steps = depth === 3 ? 8 : 5;
      let cx = ax, cy = ay, ca = angle;
      const stepLen = len / steps;
      for (let i = 0; i < steps; i++) {
        ca += (Math.random() - 0.5) * 0.65;
        const nx = cx + Math.sin(ca) * stepLen;
        const ny = cy + Math.cos(ca) * stepLen;
        segs.push([cx, cy, nx, ny, depth]);
        if (depth > 1 && Math.random() < 0.32) {
          branch(nx, ny, ca + (Math.random() < 0.5 ? -0.6 : 0.6), len * 0.52, depth - 1);
        }
        cx = nx; cy = ny;
      }
    }
    branch(x0, -10, (Math.random() - 0.5) * 0.25, h * (0.48 + Math.random() * 0.32), 3);
    weatherState.bolts.push({ segs, life: 0, maxLife: 0.34, col });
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
      weatherState.pool.length = 0;
      weatherState.bolts.length = 0;
      weatherState.splashes.length = 0;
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
    const windBase = (S.weatherWind || 0) * 180;
    const audioMul = S.weatherAudio ? (0.85 + level * 0.85 + bass * 0.65) : 1;
    const wind = windBase * (S.weatherAudio ? (0.8 + level * 1.1) : 1);
    const tint = !!S.weatherTint;

    const baseCounts = { rain: 110, storm: 155, snow: 85, sakura: 42, embers: 68, starfall: 75 };
    const areaFactor = clamp((innerWidth * innerHeight) / (1920 * 1080), 0.55, 1.6);
    const targetCount = Math.min(lowFx ? 120 : 340, Math.round((baseCounts[mode] || 60) * intensity * areaFactor));

    if (weatherState.mode !== mode) {
      weatherState.mode = mode;
      weatherState.pool.length = 0;
      weatherState.bolts.length = 0;
      weatherState.splashes.length = 0;
      weatherState.flash = 0;
    }
    while (weatherState.pool.length < targetCount) {
      weatherState.pool.push(makeWeatherParticle(mode, cw, ch, true));
    }
    if (weatherState.pool.length > targetCount) weatherState.pool.length = targetCount;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    ctx.globalAlpha = clamp01(vis);

    if (mode === 'rain' || mode === 'storm') {
      if (mode === 'storm') {
        weatherState.boltCooldown -= dt;
        const bassSpike = S.weatherAudio && bass - weatherState.prevBass > 0.12 && bass > 0.34;
        if (weatherState.boltCooldown <= 0 && (bassSpike || Math.random() < dt * (0.28 * intensity))) {
          weatherState.boltCooldown = bassSpike ? 1.4 : 2.6 + Math.random() * 4.5;
          const bCol = tint ? mixRgb(curP, [220, 238, 255], 0.65) : [215, 234, 255];
          spawnLightningBolt(cw, ch, bCol);
          weatherState.flash = lowFx ? 0.08 : 0.2;
        }
        weatherState.prevBass = bass;
        if (weatherState.flash > 0.002) {
          ctx.fillStyle = rgb(tint ? mixRgb(curP, [225, 238, 255], 0.7) : [220, 235, 255], weatherState.flash * vis);
          ctx.fillRect(0, 0, cw, ch);
          weatherState.flash *= Math.pow(0.08, dt * 6);
        }
      }

      // Rain streaks
      ctx.lineCap = 'round';
      for (const p of weatherState.pool) {
        p.x += (wind * p.z + p.vx * 0.2) * dt;
        p.y += p.vy * audioMul * dt;
        if (p.y > ch + 20) {
          if (weatherState.splashes.length < 28 && Math.random() < 0.22) {
            weatherState.splashes.push({ x: p.x, y: ch - 3 - Math.random() * 6, r: 1, maxR: (7 + Math.random() * 12) * p.z, alpha: 0.55 });
          }
          p.y = -25 - Math.random() * 60;
          p.x = Math.random() * (cw * 1.25) - cw * 0.12;
        }
        if (p.x > cw + 60) p.x -= cw + 120;
        if (p.x < -60) p.x += cw + 120;

        const ang = Math.atan2(wind * p.z, p.vy * audioMul);
        const dx = Math.sin(ang) * p.size * (mode === 'storm' ? 1.35 : 1.0);
        const dy = Math.cos(ang) * p.size * (mode === 'storm' ? 1.35 : 1.0);
        const col = tint ? mixRgb([195, 220, 255], mixRgb(curP, curS, p.mix), 0.36) : [200, 222, 255];
        ctx.strokeStyle = rgb(col, clamp01((0.18 + p.z * 0.28) * (mode === 'storm' ? 1.15 : 1)));
        ctx.lineWidth = Math.max(0.8, p.z * 1.25);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + dx, p.y + dy);
        ctx.stroke();
      }

      // Bottom edge splash ripples
      for (let i = weatherState.splashes.length - 1; i >= 0; i--) {
        const sp = weatherState.splashes[i];
        sp.r += dt * 42;
        sp.alpha = clamp01(1 - sp.r / sp.maxR) * 0.45;
        if (sp.r >= sp.maxR) { weatherState.splashes.splice(i, 1); continue; }
        ctx.strokeStyle = rgb(tint ? mixRgb([210, 230, 255], curP, 0.35) : [215, 232, 255], sp.alpha);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.28, 0, 0, TAU);
        ctx.stroke();
      }

      // Forked lightning bolts
      if (mode === 'storm') {
        ctx.globalCompositeOperation = 'lighter';
        for (let i = weatherState.bolts.length - 1; i >= 0; i--) {
          const b = weatherState.bolts[i];
          b.life += dt;
          if (b.life >= b.maxLife) { weatherState.bolts.splice(i, 1); continue; }
          const a = clamp01(1 - b.life / b.maxLife);
          for (const [x1, y1, x2, y2, depth] of b.segs) {
            ctx.strokeStyle = rgb(b.col, a * (depth === 3 ? 0.55 : 0.32));
            ctx.lineWidth = depth * 3.2;
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.strokeStyle = rgb([255, 255, 255], a * 0.95);
            ctx.lineWidth = Math.max(0.8, depth * 0.9);
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (mode === 'snow') {
      for (const p of weatherState.pool) {
        p.phase += dt * (1.2 + p.z * 0.8);
        p.x += (wind * 0.45 * p.z + Math.sin(p.phase) * 26 * p.z) * dt;
        p.y += p.vy * (S.weatherAudio ? 0.85 + level * 0.5 : 1) * dt;
        if (p.y > ch + 20) { p.y = -20; p.x = Math.random() * cw; }
        if (p.x > cw + 20) p.x = -20;
        if (p.x < -20) p.x = cw + 20;
        const col = tint ? mixRgb([255, 255, 255], mixRgb(curP, curS, p.mix), 0.25) : [248, 251, 255];
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 1.4);
        g.addColorStop(0, rgb(col, 0.85 * clamp01(0.45 + p.z * 0.45)));
        g.addColorStop(0.55, rgb(col, 0.3));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.4, 0, TAU);
        ctx.fill();
      }
    } else if (mode === 'sakura') {
      for (const p of weatherState.pool) {
        p.phase += dt * (1.4 + p.z * 0.7);
        p.spin += p.spinSpd * dt;
        p.x += (wind * 0.55 * p.z + Math.sin(p.phase) * 42 * p.z) * dt;
        p.y += p.vy * (S.weatherAudio ? 0.8 + level * 0.55 : 1) * dt;
        if (p.y > ch + 30) { p.y = -25; p.x = Math.random() * cw; }
        if (p.x > cw + 30) p.x = -30;
        if (p.x < -30) p.x = cw + 30;
        const col = tint ? mixRgb([255, 184, 214], curS, 0.32) : [255, 188, 215];
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin * 0.6);
        ctx.scale(0.35 + Math.abs(Math.cos(p.spin)) * 0.65, 1);
        ctx.fillStyle = rgb(col, clamp01(0.42 + p.z * 0.42));
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.6, p.size * 0.9, p.size * 0.6, 0, p.size);
        ctx.bezierCurveTo(-p.size * 0.9, p.size * 0.6, -p.size * 0.9, -p.size * 0.6, 0, -p.size);
        ctx.fill();
        ctx.restore();
      }
    } else if (mode === 'embers') {
      ctx.globalCompositeOperation = 'lighter';
      for (const p of weatherState.pool) {
        p.phase += dt * (1.8 + p.z * 1.1);
        p.x += (wind * 0.32 * p.z + Math.sin(p.phase) * 32) * dt;
        p.y += p.vy * audioMul * dt;
        if (p.y < -30) { p.y = ch + 20; p.x = Math.random() * cw; }
        if (p.x > cw + 30) p.x = -30;
        if (p.x < -30) p.x = cw + 30;
        const tw = 0.4 + 0.6 * Math.sin(p.phase * 1.7);
        const warm = p.mix < 0.5 ? [255, 165, 65] : [255, 226, 120];
        const col = tint ? mixRgb(warm, mixRgb(curP, curS, p.mix), 0.55) : warm;
        const r = p.size * (1.5 + level * 1.1);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.2);
        g.addColorStop(0, rgb([255, 255, 230], tw * 0.9));
        g.addColorStop(0.35, rgb(col, tw * 0.55));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    } else if (mode === 'starfall') {
      ctx.globalCompositeOperation = 'lighter';
      // Twinkling background stars
      for (const p of weatherState.pool) {
        p.phase += dt * (1.2 + p.z * 1.8);
        const tw = 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.sin(p.phase), 2);
        const col = tint ? mixRgb([255, 255, 255], mixRgb(curP, curS, p.mix), 0.35) : [255, 255, 255];
        ctx.fillStyle = rgb(col, tw * 0.72);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.7 + level * 0.45), 0, TAU);
        ctx.fill();
      }
      // Shooting stars triggered organically or on beats
      weatherState.starCooldown -= dt;
      if (weatherState.starCooldown <= 0 && (Math.random() < dt * (1.1 * intensity) || (S.weatherAudio && bass > 0.4 && Math.random() < 0.2))) {
        weatherState.starCooldown = 0.45;
        const speed = 520 + Math.random() * 480;
        const ang = Math.PI * (0.2 + Math.random() * 0.14);
        weatherState.bolts.push({
          x: Math.random() * cw * 0.85,
          y: Math.random() * ch * 0.42,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          len: 90 + Math.random() * 140,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.45,
          col: tint ? mixRgb(curP, [255, 255, 255], 0.5) : [255, 255, 255],
        });
      }
      for (let i = weatherState.bolts.length - 1; i >= 0; i--) {
        const s = weatherState.bolts[i];
        s.life += dt;
        if (s.life >= s.maxLife) { weatherState.bolts.splice(i, 1); continue; }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const mag = Math.hypot(s.vx, s.vy) || 1;
        const tx = s.x - (s.vx / mag) * s.len;
        const ty = s.y - (s.vy / mag) * s.len;
        const a = clamp01(Math.sin((s.life / s.maxLife) * Math.PI));
        const g = ctx.createLinearGradient(tx, ty, s.x, s.y);
        g.addColorStop(0, rgb(s.col, 0));
        g.addColorStop(0.75, rgb(s.col, a * 0.65));
        g.addColorStop(1, rgb([255, 255, 255], a));
        ctx.strokeStyle = g;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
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
