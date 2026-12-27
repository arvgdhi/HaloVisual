/* Halo Effects Engine:
   1. Redesigned volumetric optical screen glows + 8-zone corner/edge picker
   2. Non-disc companion visualizers (Laser Show, Genre-Reactive Blob Pet, Plasma Core, Radial Spectrum, Retro Cassette)
   3. Weather & Atmosphere overlay (Rain, Thunderstorm, Snow, Sakura, Embers, Starfall) */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  const ALL_ZONES = ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'];
  const ALL_EDGES = ['top', 'right', 'bottom', 'left'];
  const EDGE_INDEX = { top: 0, right: 1, bottom: 2, left: 3 };

  function enabledEdges(S) {
    if (!Array.isArray(S.glowEdges)) return ALL_EDGES;
    return S.glowEdges;
  }
  function hasEdge(S, name) {
    if (!Array.isArray(S.glowEdges)) return true;
    return S.glowEdges.includes(name);
  }
  function forEachEnabledEdge(ctx, w, h, S, fn) {
    const E = [
      ['top', 0, 0, 0, w],
      ['right', w, 0, Math.PI / 2, h],
      ['bottom', w, h, Math.PI, w],
      ['left', 0, h, -Math.PI / 2, h],
    ];
    for (let i = 0; i < E.length; i++) {
      const [name, x, y, r, len] = E[i];
      if (!hasEdge(S, name)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(r);
      fn(len, i, name);
      ctx.restore();
    }
  }
  function edgeGrad(ctx, len, cP, cS, a = 1) {
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, rgb(cP, a));
    g.addColorStop(0.5, rgb(cS, a));
    g.addColorStop(1, rgb(cP, a));
    return g;
  }
  function bandAt(bands, NB, t) {
    return bands[Math.min(NB - 1, Math.floor(Math.abs(2 * t - 1) * NB))] || 0;
  }

  // ======================================================================
  // 1. OPTICAL SCREEN GLOWS
  // ======================================================================
  const glowState = {
    ripplePhase: 0,
    liquidPhase: 0,
    auroraPhase: 0,
    nebulaPhase: 0,
    prevBass: 0,
    pulseCooldown: 0,
    pulses: [],      // [{ edge, pos, speed, col, life, width }]
    rippleRings: [], // [{ edge, x, r, maxR, alpha, col }]
    motes: [],       // [{ edge, t, y, vy, size, life, maxLife, col }]
    dust: [],        // nebula bokeh particles
  };

  function ensureNebulaDust() {
    if (glowState.dust.length) return;
    for (let i = 0; i < 42; i++) {
      glowState.dust.push({
        edge: i % 4,
        t: (i * 0.6180339) % 1,
        depth: 0.1 + ((i * 37) % 100) / 115,
        speed: 0.012 + ((i * 19) % 100) / 3600,
        r: 1.5 + (i % 5) * 1.15,
        phase: i * 1.37,
        mix: (i % 3) / 2,
      });
    }
  }

  function drawCorners(ctx, w, h, st) {
    const { S, now, level, bass, curP, curS, vis, fxScale } = st;
    const zones = Array.isArray(S.cornerZones) ? S.cornerZones : ['tl', 'tr', 'br', 'bl'];
    if (!zones.length) return;
    const R = (210 + (level * 360 + bass * 180) * fxScale) * S.glowSize + S.thickness * 5.5;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp01((0.48 + level * 0.52) * vis);

    const anchors = {
      tl: [0, 0, curP, 1, 1],
      tr: [w, 0, curS, 1, 1],
      br: [w, h, curP, 1, 1],
      bl: [0, h, curS, 1, 1],
      t: [w * 0.5, 0, mixRgb(curP, curS, 0.5), 0, 1],
      b: [w * 0.5, h, mixRgb(curS, curP, 0.5), 0, 1],
      l: [0, h * 0.5, mixRgb(curP, curS, 0.35), 1, 0],
      r: [w, h * 0.5, mixRgb(curS, curP, 0.35), 1, 0],
    };

    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      const info = anchors[z];
      if (!info) continue;
      const [ax, ay, col, isSide, isVert] = info;
      const pulse = 0.8 + 0.2 * Math.sin(now / 700 + i * 1.45);
      const rad = Math.max(40, R * pulse);

      if (z.length === 2) {
        // Corner radial bloom
        const g = ctx.createRadialGradient(ax, ay, 0, ax, ay, rad);
        g.addColorStop(0, rgb(col, 0.92));
        g.addColorStop(0.32, rgb(col, 0.42));
        g.addColorStop(0.68, rgb(col, 0.12));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        const rx = Math.max(0, ax - rad), ry = Math.max(0, ay - rad);
        const rw = Math.min(w, ax + rad) - rx, rh = Math.min(h, ay + rad) - ry;
        if (rw > 0 && rh > 0) ctx.fillRect(rx, ry, rw, rh);
      } else {
        // Wide elliptical bloom spanning the selected screen edge
        const isHorizEdge = z === 't' || z === 'b';
        const rx = isHorizEdge ? Math.max(rad, w * 0.62) : rad * 0.78;
        const ry = isHorizEdge ? rad * 0.72 : Math.max(rad, h * 0.62);
        const sx = rx / rad;
        const sy = ry / rad;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.scale(sx, sy);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, rgb(col, 0.82));
        g.addColorStop(0.36, rgb(col, 0.34));
        g.addColorStop(0.72, rgb(col, 0.09));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(-rad, -rad, rad * 2, rad * 2);
        ctx.restore();
      }
      void isSide; void isVert;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Halo Rim: volumetric inward optical wash + glowing core filament (no boxy strokeRect)
  function drawHaloRim(ctx, w, h, st, rounded) {
    const { S, now, level, bass, curP, curS, vis, fxScale, lowFx } = st;
    const depth = (65 + (level * 150 + bass * 85) * fxScale) * S.glowSize + S.thickness * 3.8;
    const aShift = (Math.sin(now / 3600) + 1) * 0.5;
    ctx.globalCompositeOperation = 'lighter';

    if (rounded) {
      const inset = Math.max(8, Math.min(48, 12 + S.thickness * 0.45));
      const rad = Math.min(46, Math.max(18, 28 + S.thickness * 0.35));
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, rgb(curP, 0.95));
      g.addColorStop(clamp(0.25 + aShift * 0.5, 0.2, 0.8), rgb(curS, 0.95));
      g.addColorStop(1, rgb(curP, 0.95));
      const passes = lowFx ? [
        [depth * 0.5, 0.16],
        [S.thickness * 1.4 + 4, 0.42],
        [Math.max(2, S.thickness * 0.65), 0.9],
      ] : [
        [depth * 0.72, 0.08],
        [depth * 0.36, 0.17],
        [S.thickness * 2.1 + 8, 0.3],
        [Math.max(2, S.thickness * 0.9), 0.68],
        [Math.max(1.5, S.thickness * 0.35), 0.96],
      ];
      for (const [lw, al] of passes) {
        ctx.strokeStyle = lw < 3.5 ? '#ffffff' : g;
        ctx.lineWidth = lw;
        ctx.globalAlpha = clamp01(al * (0.48 + level * 0.52) * vis);
        ctx.beginPath();
        ctx.roundRect(inset, inset, Math.max(10, w - inset * 2), Math.max(10, h - inset * 2), rad);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      return;
    }

    // Inward feathered wash per enabled edge with smooth corner rolloff
    forEachEnabledEdge(ctx, w, h, S, (len, i) => {
      const cA = i % 2 === 0 ? curP : curS;
      const cB = i % 2 === 0 ? curS : curP;
      const gradV = ctx.createLinearGradient(0, 0, 0, depth);
      gradV.addColorStop(0, rgb(mixRgb(cA, cB, 0.3 + 0.4 * aShift), 0.78));
      gradV.addColorStop(0.18, rgb(cA, 0.42));
      gradV.addColorStop(0.55, rgb(cB, 0.1));
      gradV.addColorStop(1, rgb(cB, 0));

      ctx.globalAlpha = clamp01((0.46 + level * 0.54) * vis);
      ctx.fillStyle = gradV;
      ctx.fillRect(0, 0, len, depth);

      // Soft bright rim filament
      const rimH = Math.max(2, S.thickness * (0.75 + level * 0.6));
      const rimG = ctx.createLinearGradient(0, 0, len, 0);
      rimG.addColorStop(0, rgb(cA, 0.25));
      rimG.addColorStop(0.18, rgb(cA, 0.9));
      rimG.addColorStop(0.5, rgb(mixRgb(cB, [255, 255, 255], 0.32), 0.95));
      rimG.addColorStop(0.82, rgb(cB, 0.9));
      rimG.addColorStop(1, rgb(cB, 0.25));
      ctx.fillStyle = rimG;
      ctx.fillRect(0, 0, len, rimH);

      // Specular inner core line
      if (!lowFx) {
        ctx.globalAlpha = clamp01((0.35 + bass * 0.65) * vis);
        ctx.fillStyle = rgb([255, 255, 255], 0.55);
        ctx.fillRect(len * 0.04, 0, len * 0.92, Math.max(1, rimH * 0.28));
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // Music Ripple: phase-integrated travelling waves whose speed and height react directly to music
  function drawMusicRipple(ctx, w, h, st) {
    const { S, level, bass, curP, curS, vis, bands, NB, fxScale, lowFx, dt } = st;
    const speed = 1.45 + level * 7.8 + bass * 7.2 * Math.min(2, fxScale);
    glowState.ripplePhase += dt * speed;
    const ph = glowState.ripplePhase;

    // Spawn expanding edge shockwave rings on strong bass hits
    if (bass - glowState.prevBass > 0.085 && bass > 0.22 && glowState.pulseCooldown <= 0) {
      glowState.pulseCooldown = 0.24;
      const edges = enabledEdges(S);
      if (edges.length) {
        const chosen = edges[(Math.random() * edges.length) | 0];
        const eLen = chosen === 'top' || chosen === 'bottom' ? w : h;
        glowState.rippleRings.push({
          edge: chosen,
          t: 0.16 + Math.random() * 0.68,
          r: 8,
          maxR: Math.max(160, Math.min(eLen * 0.45, (180 + bass * 380 * fxScale) * S.glowSize)),
          alpha: 0.72,
          col: Math.random() < 0.5 ? curP : curS,
        });
        if (glowState.rippleRings.length > 10) glowState.rippleRings.shift();
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    const baseDepth = S.thickness * 2.4 + 26 * S.glowSize;
    const maxAmp = (52 + (level * 135 + bass * 105) * fxScale) * S.glowSize;
    const layers = lowFx ? 2 : 3;

    forEachEnabledEdge(ctx, w, h, S, (len, ei, edgeName) => {
      const step = Math.max(lowFx ? 26 : 16, len / (lowFx ? 40 : 72));
      for (let l = 0; l < layers; l++) {
        const col = l === 0 ? curP : l === 1 ? curS : mixRgb(curP, curS, 0.5);
        const colPeak = mixRgb(col, [255, 255, 255], l === layers - 1 ? 0.28 : 0.05);
        const depthCap = baseDepth + maxAmp * (1.05 - l * 0.18);
        const fillG = ctx.createLinearGradient(0, 0, 0, depthCap);
        fillG.addColorStop(0, rgb(colPeak, l === 0 ? 0.7 : 0.42));
        fillG.addColorStop(0.38, rgb(col, 0.26));
        fillG.addColorStop(0.78, rgb(col, 0.06));
        fillG.addColorStop(1, rgb(col, 0));

        ctx.beginPath();
        ctx.moveTo(0, 0);
        let prevX = 0, prevY = 0;
        const nSteps = Math.ceil(len / step);
        const pts = [];
        for (let k = 0; k <= nSteps; k++) {
          const x = Math.min(len, k * step);
          const t = x / len;
          const env = Math.sin(t * Math.PI); // feather smoothly to corners
          const b = bandAt(bands, NB, t);
          const wv =
            0.55 +
            0.3 * Math.sin(t * (9 + l * 3.5) - ph * (1 + l * 0.22) + ei * 1.4) +
            0.15 * Math.cos(t * (19 + l * 4) + ph * 1.35 - ei * 0.9);
          const y = Math.max(2, (baseDepth * 0.55 + maxAmp * (0.45 * b + 0.55 * Math.max(0, wv))) * (0.35 + 0.65 * env) * (1 - l * 0.14));
          pts.push([x, y]);
          if (k === 0) ctx.lineTo(x, y);
          else ctx.quadraticCurveTo(prevX, prevY, (prevX + x) * 0.5, (prevY + y) * 0.5);
          prevX = x; prevY = y;
        }
        ctx.lineTo(len, pts[pts.length - 1][1]);
        ctx.lineTo(len, 0);
        ctx.closePath();
        ctx.globalAlpha = clamp01((0.52 + level * 0.45) * vis * (l === 0 ? 1 : 0.72));
        ctx.fillStyle = fillG;
        ctx.fill();

        // Crisp luminous travelling crest filament
        if (!lowFx || l === 0) {
          ctx.beginPath();
          for (let k = 0; k < pts.length; k++) {
            const [x, y] = pts[k];
            if (k === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgb(colPeak, 0.55);
          ctx.lineWidth = Math.max(1.5, 2.2 - l * 0.5 + bass * 2);
          ctx.globalAlpha = clamp01((0.35 + level * 0.55) * vis);
          ctx.stroke();
        }
      }

      // Draw expanding shockwave arcs anchored on this edge
      for (const ring of glowState.rippleRings) {
        if (ring.edge !== edgeName) continue;
        const cx = ring.t * len;
        const g = ctx.createRadialGradient(cx, 0, Math.max(1, ring.r * 0.72), cx, 0, ring.r);
        g.addColorStop(0, rgb(ring.col, 0));
        g.addColorStop(0.68, rgb(ring.col, 0.42 * ring.alpha));
        g.addColorStop(0.92, rgb([255, 255, 255], 0.35 * ring.alpha));
        g.addColorStop(1, rgb(ring.col, 0));
        ctx.fillStyle = g;
        ctx.globalAlpha = clamp01(vis);
        ctx.beginPath();
        ctx.arc(cx, 0, ring.r, 0, Math.PI);
        ctx.fill();
      }
    });

    // Advance shockwave rings
    for (let i = glowState.rippleRings.length - 1; i >= 0; i--) {
      const r = glowState.rippleRings[i];
      r.r += dt * (260 + level * 680 * fxScale);
      r.alpha = clamp01(1 - r.r / r.maxR);
      if (r.r >= r.maxR) glowState.rippleRings.splice(i, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Plasma Silk (redesigned Liquid): translucent layered light ribbons with specular crest
  function drawPlasmaSilk(ctx, w, h, st) {
    const { S, level, bass, curP, curS, vis, bands, NB, fxScale, lowFx, dt } = st;
    glowState.liquidPhase += dt * (0.9 + level * 4.4 + bass * 3.8);
    const tNow = glowState.liquidPhase;
    const layers = lowFx ? 2 : 3;
    ctx.globalCompositeOperation = 'lighter';

    forEachEnabledEdge(ctx, w, h, S, (len, i) => {
      const step = Math.max(lowFx ? 24 : 14, len / (lowFx ? 42 : 76));
      for (let l = 0; l < layers; l++) {
        const amp = (48 + (level * 125 + bass * 90) * fxScale) * S.glowSize;
        const base = S.thickness * 2.2 + 14 * S.glowSize;
        const peak = base + amp;
        const c1 = l === 0 ? curP : l === 1 ? curS : mixRgb(curP, curS, 0.55);
        const c2 = l === 0 ? curS : curP;
        const g = ctx.createLinearGradient(0, 0, 0, peak);
        g.addColorStop(0, rgb(c1, 0.56 - l * 0.1));
        g.addColorStop(0.42, rgb(c2, 0.24 - l * 0.04));
        g.addColorStop(1, rgb(c2, 0));

        ctx.beginPath();
        ctx.moveTo(0, 0);
        let px = 0, py = 0;
        const crest = [];
        for (let x = 0; x <= len + step * 0.5; x += step) {
          const cx = Math.min(len, x);
          const u = cx / len;
          const b = bandAt(bands, NB, u);
          const wob =
            0.5 +
            0.3 * Math.sin(u * (5.2 + l * 1.9) + tNow * (1 + l * 0.35) + i * 1.7 + l * 2.1) +
            0.2 * Math.sin(u * (11.5 - l) - tNow * 1.4 + i);
          const y = Math.max(4, (base + amp * (0.5 * b + 0.5 * wob * (0.45 + 0.55 * level))) * (1 - l * 0.16));
          crest.push([cx, y]);
          if (x === 0) ctx.lineTo(cx, y);
          else ctx.quadraticCurveTo(px, py, (px + cx) * 0.5, (py + y) * 0.5);
          px = cx; py = y;
        }
        ctx.lineTo(len, py);
        ctx.lineTo(len, 0);
        ctx.closePath();
        ctx.globalAlpha = clamp01((0.68 + level * 0.3) * vis);
        ctx.fillStyle = g;
        ctx.fill();

        if (!lowFx) {
          ctx.beginPath();
          for (let k = 0; k < crest.length; k++) {
            if (k === 0) ctx.moveTo(crest[k][0], crest[k][1]);
            else ctx.lineTo(crest[k][0], crest[k][1]);
          }
          ctx.strokeStyle = rgb(mixRgb(c1, [255, 255, 255], 0.4), 0.36);
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // Northern Curtains (redesigned Aurora): shimmering vertical optical plumes
  function drawNorthernCurtains(ctx, w, h, st) {
    const { S, level, curP, curS, vis, bands, NB, fxScale, lowFx, dt } = st;
    glowState.auroraPhase += dt * (0.55 + level * 2.1);
    const time = glowState.auroraPhase;
    ctx.globalCompositeOperation = 'lighter';
    const depth = (90 + level * 200 * fxScale) * S.glowSize + S.thickness * 3.5;
    const layers = lowFx ? 2 : 3;

    forEachEnabledEdge(ctx, w, h, S, (len, i) => {
      const step = Math.max(lowFx ? 26 : 16, len / (lowFx ? 40 : 72));
      for (let layer = 0; layer < layers; layer++) {
        const col = layer === 0 ? curP : layer === 1 ? curS : mixRgb(curP, curS, 0.5);
        const grad = ctx.createLinearGradient(0, 0, 0, depth);
        grad.addColorStop(0, rgb(col, 0.6));
        grad.addColorStop(0.28, rgb(mixRgb(col, [255, 255, 255], 0.14), 0.32));
        grad.addColorStop(0.7, rgb(col, 0.08));
        grad.addColorStop(1, rgb(col, 0));

        ctx.fillStyle = grad;
        ctx.globalAlpha = clamp01((0.46 + level * 0.48) * vis * (1 - layer * 0.14));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let x = 0; x <= len; x += step) {
          const t = x / len;
          const env = 0.28 + 0.72 * Math.sin(t * Math.PI);
          const swell = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * (4.5 + layer * 2.2) + time * (1 + layer * 0.32) + layer * 2.2 + i));
          const shimmer = 0.8 + 0.2 * Math.sin(t * 22 - time * 1.9 + layer);
          ctx.lineTo(x, depth * env * swell * shimmer * (0.72 + 0.58 * bandAt(bands, NB, t)));
        }
        ctx.lineTo(len, 0);
        ctx.closePath();
        ctx.fill();
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // Prism Equalizer (redesigned Bars): diffused Ambilight plumes + floating peak motes
  function drawPrismEqualizer(ctx, w, h, st) {
    const { S, level, bass, curP, curS, vis, bands, NB, fxScale, lowFx, dt } = st;
    ctx.globalCompositeOperation = 'lighter';
    forEachEnabledEdge(ctx, w, h, S, (len, ei, edgeName) => {
      const n = len > 1400 ? (lowFx ? 34 : 52) : (lowFx ? 24 : 36);
      const slot = len / n;
      const bw = Math.max(4, slot * 0.72);

      for (let b = 0; b < n; b++) {
        const t = (b + 0.5) / n;
        const v = bands[Math.min(NB - 1, Math.floor(Math.abs(2 * t - 1) * NB * 0.9))] || 0;
        const hgt = S.thickness * 1.6 + (v * 110 * fxScale + 10) * S.glowSize;
        const x = b * slot + slot * 0.5;
        const col = mixRgb(curP, curS, t);

        // Soft Ambilight plume fading smoothly inward
        const g = ctx.createLinearGradient(x, 0, x, hgt);
        g.addColorStop(0, rgb(mixRgb(col, [255, 255, 255], 0.25), 0.75));
        g.addColorStop(0.32, rgb(col, 0.36));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        ctx.globalAlpha = clamp01((0.45 + v * 0.65) * vis);
        ctx.beginPath();
        ctx.roundRect(x - bw * 0.5, 0, bw, hgt, [0, 0, bw * 0.5, bw * 0.5]);
        ctx.fill();

        // Spawn peak ember mote on strong band spikes
        if (!lowFx && v > 0.74 && Math.random() < 0.08 && glowState.motes.length < 70) {
          glowState.motes.push({
            edge: edgeName,
            t,
            y: hgt * 0.78,
            vy: 38 + Math.random() * 90 + bass * 60,
            size: 2 + Math.random() * 2.8,
            life: 0,
            maxLife: 0.7 + Math.random() * 0.8,
            col,
          });
        }
      }

      // Draw drifting ember motes for this edge
      for (const m of glowState.motes) {
        if (m.edge !== edgeName) continue;
        const a = clamp01(1 - m.life / m.maxLife);
        ctx.fillStyle = rgb(mixRgb(m.col, [255, 255, 255], 0.35), a * 0.85);
        ctx.globalAlpha = clamp01(vis);
        ctx.beginPath();
        ctx.arc(m.t * len, m.y, m.size * (0.4 + 0.6 * a), 0, TAU);
        ctx.fill();
      }
      void ei;
    });

    for (let i = glowState.motes.length - 1; i >= 0; i--) {
      const m = glowState.motes[i];
      m.life += dt;
      m.y += m.vy * dt;
      m.vy *= Math.pow(0.95, dt * 60);
      if (m.life >= m.maxLife) glowState.motes.splice(i, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Beat Shockwave: bass transients fire dual chromatic comet pulses racing along edges
  function drawBeatShockwave(ctx, w, h, st) {
    const { S, level, bass, curP, curS, vis, fxScale, dt } = st;
    const isHit = bass - glowState.prevBass > 0.075 && bass > 0.2;
    if ((isHit && glowState.pulseCooldown <= 0) || (glowState.pulses.length < 2 && level > 0.08 && glowState.pulseCooldown <= 0)) {
      glowState.pulseCooldown = isHit ? 0.19 : 0.9;
      const edges = enabledEdges(S);
      for (const e of edges) {
        glowState.pulses.push({
          edge: e, pos: 0.5, dir: 1,
          speed: 0.55 + bass * 0.95 + level * 0.45,
          col: curP, life: 0, width: (0.14 + bass * 0.16) * Math.min(2, fxScale),
        });
        glowState.pulses.push({
          edge: e, pos: 0.5, dir: -1,
          speed: 0.55 + bass * 0.95 + level * 0.45,
          col: curS, life: 0, width: (0.14 + bass * 0.16) * Math.min(2, fxScale),
        });
      }
      if (glowState.pulses.length > 48) glowState.pulses.splice(0, glowState.pulses.length - 48);
    }

    ctx.globalCompositeOperation = 'lighter';
    const depth = (45 + (level * 110 + bass * 120) * fxScale) * S.glowSize + S.thickness * 3.5;

    // Subtle ambient rim bed so enabled edges stay softly framed between beats
    forEachEnabledEdge(ctx, w, h, S, (len, i, edgeName) => {
      const col = i % 2 === 0 ? curP : curS;
      const bg = ctx.createLinearGradient(0, 0, 0, depth * 0.65);
      bg.addColorStop(0, rgb(col, 0.24 + bass * 0.28));
      bg.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = bg;
      ctx.globalAlpha = clamp01(vis * 0.72);
      ctx.fillRect(0, 0, len, depth * 0.65);

      for (const p of glowState.pulses) {
        if (p.edge !== edgeName) continue;
        const cx = p.pos * len;
        const rad = Math.max(80, len * p.width);
        const fade = clamp01(1 - p.life * 0.85);
        const g = ctx.createRadialGradient(cx, 0, 0, cx, 0, rad);
        g.addColorStop(0, rgb([255, 255, 255], 0.85 * fade));
        g.addColorStop(0.22, rgb(p.col, 0.72 * fade));
        g.addColorStop(0.6, rgb(p.col, 0.22 * fade));
        g.addColorStop(1, rgb(p.col, 0));
        ctx.save();
        ctx.translate(cx, 0);
        ctx.scale(1, clamp(depth / rad * 1.15, 0.22, 1.4));
        ctx.fillStyle = g;
        ctx.translate(-cx, 0);
        ctx.globalAlpha = clamp01(vis);
        ctx.fillRect(cx - rad, 0, rad * 2, rad);
        ctx.restore();
      }
    });

    for (let i = glowState.pulses.length - 1; i >= 0; i--) {
      const p = glowState.pulses[i];
      p.pos += p.dir * p.speed * dt;
      p.life += dt;
      if (p.pos < -0.3 || p.pos > 1.3 || p.life > 1.35) glowState.pulses.splice(i, 1);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Stardust Drift (Nebula): soft drifting clouds + music-twinkling bokeh particles
  function drawNebula(ctx, w, h, st) {
    ensureNebulaDust();
    const { S, level, curP, curS, vis, fxScale, lowFx, dt } = st;
    glowState.nebulaPhase += dt * (0.4 + level * 1.6);
    const t = glowState.nebulaPhase;
    ctx.globalCompositeOperation = 'lighter';
    const spread = (115 + level * 190 * fxScale) * S.glowSize + S.thickness * 4;

    forEachEnabledEdge(ctx, w, h, S, (len, ei) => {
      const puffs = lowFx ? 3 : 4;
      for (let k = 0; k < puffs; k++) {
        const u = (k + 0.5) / puffs + Math.sin(t * 0.45 + k * 2.1 + ei) * 0.14;
        const px = clamp(u, 0.05, 0.95) * len;
        const rad = spread * (0.8 + 0.28 * Math.sin(t * 0.8 + k * 1.7 + ei));
        const col = (k + ei) % 2 === 0 ? curP : curS;
        const g = ctx.createRadialGradient(px, 0, 0, px, 0, rad);
        g.addColorStop(0, rgb(col, 0.52 + level * 0.3));
        g.addColorStop(0.45, rgb(col, 0.18));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        ctx.globalAlpha = clamp01(vis * 0.88);
        ctx.fillRect(px - rad, 0, rad * 2, rad);
      }

      // Twinkling bokeh motes
      for (const d of glowState.dust) {
        if (d.edge !== ei) continue;
        const dtPos = (d.t + t * d.speed * 1.6) % 1;
        const x = dtPos * len;
        const y = d.depth * spread * 0.82;
        const tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.4 + d.phase), 2);
        const col = mixRgb(curP, curS, d.mix);
        const rr = d.r * (0.75 + level * 0.65 * Math.min(2, fxScale));
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr * 2.6);
        g.addColorStop(0, rgb([255, 255, 255], 0.8 * tw));
        g.addColorStop(0.4, rgb(col, 0.45 * tw));
        g.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = g;
        ctx.globalAlpha = clamp01(vis);
        ctx.fillRect(x - rr * 2.6, y - rr * 2.6, rr * 5.2, rr * 5.2);
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawGlowShape(ctx, w, h, st) {
    glowState.pulseCooldown = Math.max(0, glowState.pulseCooldown - st.dt);
    switch (st.S.shape) {
      case 'corners': drawCorners(ctx, w, h, st); break;
      case 'ripple': drawMusicRipple(ctx, w, h, st); break;
      case 'liquid': drawPlasmaSilk(ctx, w, h, st); break;
      case 'aurora': drawNorthernCurtains(ctx, w, h, st); break;
      case 'bars': drawPrismEqualizer(ctx, w, h, st); break;
      case 'pulse': drawBeatShockwave(ctx, w, h, st); break;
      case 'nebula': drawNebula(ctx, w, h, st); break;
      case 'rounded': drawHaloRim(ctx, w, h, st, true); break;
      default: drawHaloRim(ctx, w, h, st, false); break;
    }
    glowState.prevBass = st.bass;
  }

  // ======================================================================
  // 2. COMPANION VISUALIZERS & GENRE-REACTIVE BLOB PET
  // ======================================================================
  const compState = {
    phase: 0,
    laserPhase: 0,
    orbPhase: 0,
    reelAngle: 0,
    petPhase: 0,
    petBlink: 0,
    petNextBlink: 2.5,
    petRadii: new Float32Array(16).fill(1),
    petVel: new Float32Array(16).fill(0),
    petParticles: [],
    petPrevBass: 0,
    orbParticles: Array.from({ length: 28 }, (_, i) => ({
      a: (i / 28) * TAU,
      tilt: (i % 5) * 0.28 - 0.56,
      r: 0.72 + (i % 4) * 0.12,
      spd: 0.6 + (i % 3) * 0.35,
      sz: 1.5 + (i % 3) * 1.1,
    })),
  };

  function drawLaserShow(ctx, cw, ch, st) {
    const { level, bass, curP, curS, fxScale, dt, bands, NB, lowFx } = st;
    const treble = bands[Math.floor(NB * 0.72)] || 0;
    compState.laserPhase += dt * (0.9 + level * 3.6 + treble * 2.2);
    const t = compState.laserPhase;
    const cx = cw * 0.5;
    const baseY = ch * 0.84;
    const reach = Math.min(cw, ch) * (0.72 + bass * 0.14 * Math.min(2, fxScale));

    ctx.globalCompositeOperation = 'lighter';

    // Volumetric stage haze
    const haze = ctx.createRadialGradient(cx, baseY - reach * 0.25, 0, cx, baseY - reach * 0.25, reach * 0.8);
    haze.addColorStop(0, rgb(mixRgb(curP, curS, 0.5), 0.22 + level * 0.24));
    haze.addColorStop(0.55, rgb(curP, 0.08 + bass * 0.1));
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, cw, ch);

    // 3 emitter pods across base arc
    const emitters = [
      { x: cx - cw * 0.24, y: baseY - ch * 0.02, col: curP, off: 0 },
      { x: cx, y: baseY + ch * 0.03, col: mixRgb(curP, curS, 0.5), off: 1.7 },
      { x: cx + cw * 0.24, y: baseY - ch * 0.02, col: curS, off: 3.1 },
    ];
    const beamsPerPod = lowFx ? 3 : 5;
    for (const em of emitters) {
      for (let b = 0; b < beamsPerPod; b++) {
        const k = b - (beamsPerPod - 1) * 0.5;
        const spread = 0.22 + 0.16 * Math.sin(t * 0.8 + em.off) + treble * 0.18 * Math.min(2, fxScale);
        const sweep = Math.sin(t * 1.15 + em.off + k * 0.18) * 0.52;
        const ang = -Math.PI / 2 + sweep + k * spread;
        const x2 = em.x + Math.cos(ang) * reach;
        const y2 = em.y + Math.sin(ang) * reach;

        const wBeam = 4 + bass * 9 * Math.min(2, fxScale);
        const g = ctx.createLinearGradient(em.x, em.y, x2, y2);
        const col = b % 2 === 0 ? em.col : mixRgb(curP, curS, 1 - (em.off / 3.2));
        g.addColorStop(0, rgb([255, 255, 255], 0.92));
        g.addColorStop(0.18, rgb(col, 0.72));
        g.addColorStop(0.75, rgb(col, 0.22));
        g.addColorStop(1, rgb(col, 0));

        // Fan haze triangle
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(em.x, em.y);
        ctx.lineTo(x2 - Math.sin(ang) * wBeam * 3.8, y2 + Math.cos(ang) * wBeam * 3.8);
        ctx.lineTo(x2 + Math.sin(ang) * wBeam * 3.8, y2 - Math.cos(ang) * wBeam * 3.8);
        ctx.closePath();
        ctx.globalAlpha = 0.18 + level * 0.22;
        ctx.fill();

        // Coherent bright laser beam
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1.5, wBeam * 0.34);
        ctx.globalAlpha = 0.65 + level * 0.35;
        ctx.beginPath();
        ctx.moveTo(em.x, em.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Hot white filament core
        if (!lowFx) {
          ctx.strokeStyle = rgb([255, 255, 255], 0.75);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(em.x, em.y);
          ctx.lineTo(em.x + Math.cos(ang) * reach * 0.72, em.y + Math.sin(ang) * reach * 0.72);
          ctx.stroke();
        }
      }

      // Emitter aperture dot
      const eg = ctx.createRadialGradient(em.x, em.y, 0, em.x, em.y, cw * 0.065);
      eg.addColorStop(0, 'rgba(255,255,255,0.95)');
      eg.addColorStop(0.35, rgb(em.col, 0.7));
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = eg;
      ctx.fillRect(em.x - cw * 0.07, em.y - cw * 0.07, cw * 0.14, cw * 0.14);
    }

    // Laser deck horizon bar
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(16, 18, 28, 0.85)';
    ctx.strokeStyle = rgb(curP, 0.45);
    ctx.lineWidth = Math.max(1.5, cw * 0.006);
    ctx.beginPath();
    ctx.roundRect(cx - cw * 0.3, baseY - ch * 0.035, cw * 0.6, ch * 0.085, ch * 0.04);
    ctx.fill();
    ctx.stroke();
  }

  function drawBlobPet(ctx, cw, ch, st) {
    const { level, bass, curP, curS, fxScale, dt, bands, NB, mood, playing, demo } = st;
    const active = playing || demo;
    const effMood = active ? (mood || 'pop') : 'sleep';

    // Mood-tinted palette
    const moodPal = {
      pop: [mixRgb(curP, [255, 118, 198], 0.48), mixRgb(curS, [120, 224, 255], 0.42)],
      electronic: [mixRgb(curP, [0, 245, 212], 0.55), mixRgb(curS, [255, 42, 133], 0.5)],
      rock: [mixRgb(curP, [255, 68, 78], 0.6), mixRgb(curS, [255, 148, 38], 0.45)],
      hiphop: [mixRgb(curP, [168, 85, 247], 0.45), mixRgb(curS, [250, 204, 21], 0.4)],
      chill: [mixRgb(curP, [134, 239, 172], 0.45), mixRgb(curS, [147, 197, 253], 0.5)],
      sleep: [mixRgb(curP, [140, 148, 196], 0.5), mixRgb(curS, [96, 104, 152], 0.5)],
    };
    const [pCol, sCol] = moodPal[effMood] || moodPal.pop;

    const tempo = effMood === 'rock' ? 4.8 : effMood === 'electronic' ? 4.2 : effMood === 'hiphop' ? 2.9 : effMood === 'chill' ? 1.5 : effMood === 'sleep' ? 0.9 : 3.2;
    compState.petPhase += dt * (tempo + (active ? level * 3.2 : 0));
    const t = compState.petPhase;

    // Blink timer
    compState.petBlink = Math.max(0, compState.petBlink - dt);
    compState.petNextBlink -= dt;
    if (compState.petNextBlink <= 0) {
      compState.petBlink = 0.16;
      compState.petNextBlink = 2.6 + Math.random() * 2.8;
    }
    const blinking = compState.petBlink > 0 || effMood === 'sleep';

    // Spring-physics 16-node jelly boundary
    const N = 16;
    const bounceAmp = active ? (bass * 0.24 + level * 0.1) * Math.min(2.2, fxScale) : 0.025;
    const squash = active ? Math.sin(t * 1.9) * bounceAmp * 0.5 + bass * 0.16 * Math.min(2, fxScale) : Math.sin(t) * 0.03 - 0.08;
    const baseR = Math.min(cw, ch) * 0.27;
    const cx = cw * 0.5 + (effMood === 'chill' ? Math.sin(t * 0.9) * baseR * 0.14 : effMood === 'rock' ? Math.sin(t * 2.2) * baseR * 0.08 : 0);
    const cy = ch * 0.56 - (active ? Math.abs(Math.sin(t * 1.4)) * baseR * (effMood === 'hiphop' ? 0.22 : effMood === 'electronic' ? 0.26 : 0.16) * (0.4 + level * 1.2) : -baseR * 0.14);
    const tilt = effMood === 'rock' ? Math.sin(t * 2.4) * 0.18 : effMood === 'chill' ? Math.sin(t * 0.9) * 0.09 : effMood === 'hiphop' ? Math.sin(t * 1.5) * 0.11 : Math.sin(t * 1.1) * 0.05;

    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const bIdx = Math.min(NB - 1, Math.floor((Math.abs(Math.sin(a * 2)) * 0.7) * NB));
      const bandE = active ? (bands[bIdx] || 0) : 0;
      const target = 1 +
        Math.sin(a * 3 + t * 2.2) * (active ? 0.04 + bandE * 0.11 : 0.015) +
        Math.cos(a * 2 - t * 1.5) * (active ? 0.035 : 0.02);
      const k = 110, damp = 10;
      const acc = (target - compState.petRadii[i]) * k - compState.petVel[i] * damp;
      compState.petVel[i] += acc * dt;
      compState.petRadii[i] = clamp(compState.petRadii[i] + compState.petVel[i] * dt, 0.75, 1.38);
    }

    // Spawn mood particles
    const hit = active && bass - compState.petPrevBass > 0.08 && bass > 0.2;
    compState.petPrevBass = bass;
    if ((hit || Math.random() < dt * (effMood === 'sleep' ? 0.8 : 2.1)) && compState.petParticles.length < 18) {
      const kind = effMood === 'sleep' ? 'z' : effMood === 'chill' ? 'note' : effMood === 'rock' ? 'spark' : effMood === 'electronic' ? 'ring' : 'star';
      compState.petParticles.push({
        kind,
        x: cx + (Math.random() - 0.5) * baseR * 1.8,
        y: cy - baseR * (0.4 + Math.random() * 0.65),
        vx: (Math.random() - 0.5) * baseR * 0.45,
        vy: -baseR * (0.35 + Math.random() * 0.45),
        sz: baseR * (0.14 + Math.random() * 0.12),
        life: 0,
        maxLife: kind === 'ring' ? 0.7 : 1.5,
        col: Math.random() < 0.5 ? pCol : sCol,
      });
    }

    // Ground contact shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, ch * 0.82, baseR * (0.95 + squash * 0.4), baseR * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Electronic beat pulse ring behind blob
    for (let i = compState.petParticles.length - 1; i >= 0; i--) {
      const pt = compState.petParticles[i];
      if (pt.kind !== 'ring') continue;
      const p = pt.life / pt.maxLife;
      ctx.save();
      ctx.strokeStyle = rgb(pt.col, (1 - p) * 0.65);
      ctx.lineWidth = Math.max(1.5, baseR * 0.04 * (1 - p));
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (1.0 + p * 0.9), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.scale(1 + squash * 0.55, 1 - squash * 0.48);

    // Rock horns (behind body)
    if (effMood === 'rock') {
      ctx.fillStyle = rgb(mixRgb(sCol, [30, 12, 24], 0.45));
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * baseR * 0.36, -baseR * 0.72);
        ctx.quadraticCurveTo(side * baseR * 0.78, -baseR * 1.28, side * baseR * 0.56, -baseR * 1.4);
        ctx.quadraticCurveTo(side * baseR * 0.92, -baseR * 1.0, side * baseR * 0.68, -baseR * 0.55);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Soft-body closed smooth contour
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const r = baseR * compState.petRadii[i];
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    ctx.beginPath();
    const firstMidX = (pts[N - 1][0] + pts[0][0]) * 0.5;
    const firstMidY = (pts[N - 1][1] + pts[0][1]) * 0.5;
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < N; i++) {
      const nxt = pts[(i + 1) % N];
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + nxt[0]) * 0.5, (pts[i][1] + nxt[1]) * 0.5);
    }
    ctx.closePath();

    // Luminous jelly body gradient + glow
    ctx.shadowColor = rgb(pCol, 0.7);
    ctx.shadowBlur = baseR * 0.48;
    const bg = ctx.createRadialGradient(-baseR * 0.28, -baseR * 0.32, baseR * 0.1, 0, baseR * 0.15, baseR * 1.15);
    bg.addColorStop(0, rgb(mixRgb(pCol, [255, 255, 255], 0.42), 0.96));
    bg.addColorStop(0.55, rgb(pCol, 0.94));
    bg.addColorStop(1, rgb(sCol, 0.96));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Glossy inner jelly highlight
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.ellipse(-baseR * 0.3, -baseR * 0.44, baseR * 0.28, baseR * 0.13, -0.5, 0, TAU);
    ctx.fill();

    // Electronic DJ Headphones
    if (effMood === 'electronic') {
      ctx.strokeStyle = '#181c2b';
      ctx.lineWidth = baseR * 0.16;
      ctx.beginPath();
      ctx.arc(0, -baseR * 0.05, baseR * 1.02, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
      ctx.strokeStyle = rgb(pCol, 0.9);
      ctx.lineWidth = baseR * 0.04;
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#141724';
        ctx.beginPath();
        ctx.roundRect(side * baseR * 0.88 - baseR * 0.17, -baseR * 0.22, baseR * 0.34, baseR * 0.56, baseR * 0.14);
        ctx.fill();
        ctx.fillStyle = rgb(sCol, 0.92);
        ctx.beginPath();
        ctx.roundRect(side * baseR * 0.91 - baseR * 0.07, -baseR * 0.1, baseR * 0.14, baseR * 0.32, baseR * 0.07);
        ctx.fill();
      }
    }

    // Rosy cheeks
    if (effMood !== 'electronic' && effMood !== 'hiphop') {
      ctx.fillStyle = effMood === 'rock' ? 'rgba(255,90,90,0.32)' : 'rgba(255,140,185,0.42)';
      ctx.beginPath();
      ctx.ellipse(-baseR * 0.42, baseR * 0.12, baseR * 0.14, baseR * 0.08, 0, 0, TAU);
      ctx.ellipse(baseR * 0.42, baseR * 0.12, baseR * 0.14, baseR * 0.08, 0, 0, TAU);
      ctx.fill();
    }

    // Eyes & Accessories by mood
    const eyeY = -baseR * 0.06;
    const eyeX = baseR * 0.28;
    ctx.lineCap = 'round';
    if (effMood === 'hiphop') {
      // Cool wraparound sunglasses
      ctx.fillStyle = '#0e1018';
      ctx.beginPath();
      ctx.roundRect(-baseR * 0.62, eyeY - baseR * 0.14, baseR * 0.56, baseR * 0.3, baseR * 0.08);
      ctx.roundRect(baseR * 0.06, eyeY - baseR * 0.14, baseR * 0.56, baseR * 0.3, baseR * 0.08);
      ctx.fillRect(-baseR * 0.1, eyeY - baseR * 0.07, baseR * 0.2, baseR * 0.08);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(1.5, baseR * 0.045);
      ctx.beginPath();
      ctx.moveTo(-baseR * 0.5, eyeY + baseR * 0.07);
      ctx.lineTo(-baseR * 0.32, eyeY - baseR * 0.09);
      ctx.moveTo(baseR * 0.18, eyeY + baseR * 0.07);
      ctx.lineTo(baseR * 0.36, eyeY - baseR * 0.09);
      ctx.stroke();
    } else if (effMood === 'electronic') {
      // Glowing neon visor
      ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
      ctx.beginPath();
      ctx.roundRect(-baseR * 0.62, eyeY - baseR * 0.14, baseR * 1.24, baseR * 0.3, baseR * 0.15);
      ctx.fill();
      ctx.strokeStyle = rgb(pCol, 0.9);
      ctx.lineWidth = Math.max(1.5, baseR * 0.035);
      ctx.stroke();
      // Animated equalizer bars inside visor
      const vb = 7;
      for (let i = 0; i < vb; i++) {
        const bx = -baseR * 0.42 + (i / (vb - 1)) * baseR * 0.84;
        const bh = Math.max(baseR * 0.05, baseR * 0.18 * (0.2 + (bands[i * 4] || level)));
        ctx.fillStyle = i % 2 ? rgb(sCol) : rgb(pCol);
        ctx.fillRect(bx - baseR * 0.03, eyeY - bh * 0.5, baseR * 0.06, bh);
      }
    } else if (blinking || effMood === 'chill') {
      ctx.strokeStyle = '#141522';
      ctx.lineWidth = Math.max(2.2, baseR * 0.07);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        if (effMood === 'chill') {
          ctx.arc(side * eyeX, eyeY + baseR * 0.04, baseR * 0.11, Math.PI * 1.15, Math.PI * 1.85);
        } else {
          ctx.arc(side * eyeX, eyeY - baseR * 0.02, baseR * 0.11, Math.PI * 0.15, Math.PI * 0.85);
        }
        ctx.stroke();
      }
    } else {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#12131f';
        ctx.beginPath();
        ctx.ellipse(side * eyeX, eyeY, baseR * 0.11, baseR * (effMood === 'pop' ? 0.14 : 0.12), 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(side * eyeX - baseR * 0.035, eyeY - baseR * 0.045, baseR * 0.044, 0, TAU);
        ctx.fill();
        if (effMood === 'pop') {
          ctx.beginPath();
          ctx.arc(side * eyeX + baseR * 0.03, eyeY + baseR * 0.04, baseR * 0.02, 0, TAU);
          ctx.fill();
        }
      }
      if (effMood === 'rock') {
        ctx.strokeStyle = '#12131f';
        ctx.lineWidth = Math.max(2.2, baseR * 0.065);
        ctx.beginPath();
        ctx.moveTo(-eyeX - baseR * 0.12, eyeY - baseR * 0.22);
        ctx.lineTo(-eyeX + baseR * 0.12, eyeY - baseR * 0.12);
        ctx.moveTo(eyeX + baseR * 0.12, eyeY - baseR * 0.22);
        ctx.lineTo(eyeX - baseR * 0.12, eyeY - baseR * 0.12);
        ctx.stroke();
      }
    }

    // Mouth
    const mouthY = baseR * 0.2;
    ctx.strokeStyle = '#141522';
    ctx.lineWidth = Math.max(2, baseR * 0.055);
    if (effMood === 'rock' && level > 0.2) {
      ctx.fillStyle = '#1c1220';
      ctx.beginPath();
      ctx.roundRect(-baseR * 0.18, mouthY - baseR * 0.05, baseR * 0.36, baseR * (0.1 + level * 0.16), baseR * 0.08);
      ctx.fill();
    } else if (effMood === 'sleep') {
      ctx.beginPath();
      ctx.arc(0, mouthY + baseR * 0.02, baseR * 0.06, 0, TAU);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, mouthY - baseR * 0.04, baseR * (effMood === 'pop' ? 0.16 : 0.13), Math.PI * 0.18, Math.PI * 0.82);
      ctx.stroke();
    }
    ctx.restore();

    // Floating particles (stars / notes / sparks / zZz)
    for (let i = compState.petParticles.length - 1; i >= 0; i--) {
      const pt = compState.petParticles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) { compState.petParticles.splice(i, 1); continue; }
      if (pt.kind === 'ring') continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const a = clamp01(Math.sin((pt.life / pt.maxLife) * Math.PI));
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.kind === 'z' ? 'rgba(220,230,255,0.9)' : rgb(pt.col, 0.95);
      if (pt.kind === 'star') {
        const s = pt.sz;
        ctx.beginPath();
        ctx.moveTo(0, -s); ctx.quadraticCurveTo(0, 0, s, 0);
        ctx.quadraticCurveTo(0, 0, 0, s); ctx.quadraticCurveTo(0, 0, -s, 0);
        ctx.quadraticCurveTo(0, 0, 0, -s);
        ctx.fill();
      } else if (pt.kind === 'note' || pt.kind === 'z') {
        ctx.font = `700 ${Math.round(pt.sz * 1.8)}px "Google Sans", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pt.kind === 'z' ? (pt.sz > baseR * 0.2 ? 'Z' : 'z') : '♪', 0, 0);
      } else {
        ctx.strokeStyle = rgb(mixRgb(pt.col, [255, 240, 120], 0.5), 0.95);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-pt.sz * 0.7, pt.sz * 0.5);
        ctx.lineTo(0, 0);
        ctx.lineTo(pt.sz * 0.2, -pt.sz * 0.7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawPlasmaCore(ctx, cw, ch, st) {
    const { level, bass, curP, curS, fxScale, dt, bands, NB } = st;
    compState.orbPhase += dt * (0.9 + level * 2.8);
    const t = compState.orbPhase;
    const cx = cw * 0.5, cy = ch * 0.5;
    const R = Math.min(cw, ch) * (0.28 + bass * 0.08 * Math.min(2, fxScale));

    ctx.globalCompositeOperation = 'lighter';
    // Outer halo
    const hg = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R * 1.75);
    hg.addColorStop(0, rgb(curP, 0.38 + level * 0.25));
    hg.addColorStop(0.5, rgb(curS, 0.16));
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, cw, ch);

    // 3 overlapping harmonic plasma shells
    const cols = [curP, curS, mixRgb(curP, [255, 255, 255], 0.45)];
    for (let l = 0; l < 3; l++) {
      ctx.beginPath();
      const segs = 48;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const b = bands[Math.floor((i % (segs / 2)) / (segs / 2) * (NB * 0.7))] || 0;
        const deform = 1 +
          Math.sin(a * (3 + l) + t * (1.2 + l * 0.4)) * (0.06 + level * 0.14 * Math.min(2, fxScale)) +
          Math.cos(a * (5 - l) - t * 1.7) * (0.04 + b * 0.12);
        const rr = R * (1 - l * 0.14) * deform;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(cx - R * 0.22, cy - R * 0.22, R * 0.08, cx, cy, R * 1.1);
      g.addColorStop(0, rgb([255, 255, 255], 0.45 - l * 0.08));
      g.addColorStop(0.45, rgb(cols[l], 0.56 - l * 0.08));
      g.addColorStop(1, rgb(cols[(l + 1) % 3], 0.12));
      ctx.fillStyle = g;
      ctx.fill();
    }

    // Orbital particle ring
    for (const p of compState.orbParticles) {
      p.a += dt * p.spd * (0.8 + level * 1.6);
      const rx = R * p.r * 1.48;
      const ry = R * p.r * 0.45;
      const px = cx + Math.cos(p.a) * rx;
      const py = cy + Math.sin(p.a) * ry * Math.cos(p.tilt) + Math.cos(p.a) * rx * Math.sin(p.tilt) * 0.3;
      const depth = 0.4 + 0.6 * (Math.sin(p.a) * 0.5 + 0.5);
      ctx.fillStyle = rgb(mixRgb(curP, curS, depth), depth * 0.9);
      ctx.beginPath();
      ctx.arc(px, py, p.sz * (cw / 260) * depth, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawRadialSpectrum(ctx, cw, ch, st) {
    const { level, bass, curP, curS, fxScale, bands, NB, artImg, dt } = st;
    compState.phase += dt * (1.2 + level * 3.0);
    const cx = cw * 0.5, cy = ch * 0.5;
    const innerR = Math.min(cw, ch) * 0.21;
    const maxBar = Math.min(cw, ch) * 0.23 * Math.min(2.2, fxScale);

    // Center glowing core / album art
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR * 0.9, 0, TAU);
    ctx.clip();
    if (artImg && artImg.complete && artImg.naturalWidth > 0) {
      ctx.drawImage(artImg, cx - innerR * 0.9, cy - innerR * 0.9, innerR * 1.8, innerR * 1.8);
    } else {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, innerR);
      g.addColorStop(0, rgb(curP));
      g.addColorStop(1, rgb(curS));
      ctx.fillStyle = g;
      ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);
    }
    ctx.restore();

    // Inner oscilloscope ring
    ctx.save();
    ctx.strokeStyle = rgb(mixRgb(curP, [255, 255, 255], 0.5), 0.72);
    ctx.lineWidth = Math.max(1.5, cw * 0.007);
    ctx.beginPath();
    const oscPts = 64;
    for (let i = 0; i <= oscPts; i++) {
      const a = (i / oscPts) * TAU;
      const b = bands[i % NB] || 0;
      const rr = innerR * (0.97 + Math.sin(a * 6 + compState.phase * 2) * (0.02 + level * 0.05) + b * 0.06);
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    // 48 radial frequency bars mirrored
    const nBars = 48;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < nBars; i++) {
      const a = -Math.PI / 2 + (i / nBars) * TAU;
      const u = i < nBars / 2 ? i / (nBars / 2) : (nBars - i) / (nBars / 2);
      const v = bands[Math.min(NB - 1, Math.floor(u * NB * 0.85))] || 0;
      const len = Math.max(cw * 0.015, v * maxBar + bass * cw * 0.015);
      const r0 = innerR * 1.07;
      const x1 = cx + Math.cos(a) * r0, y1 = cy + Math.sin(a) * r0;
      const x2 = cx + Math.cos(a) * (r0 + len), y2 = cy + Math.sin(a) * (r0 + len);
      ctx.strokeStyle = rgb(mixRgb(curP, curS, u), 0.82);
      ctx.lineWidth = Math.max(2, (TAU * r0) / nBars * 0.56);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCassette(ctx, cw, ch, st) {
    const { level, bass, curP, curS, artImg, playing, trackProgress, dt } = st;
    if (playing) compState.reelAngle = (compState.reelAngle + dt * 2.4) % TAU;
    const w = cw * 0.72, h = w * 0.64;
    const x0 = (cw - w) * 0.5, y0 = (ch - h) * 0.5;
    const rad = w * 0.065;

    // Shadow & translucent acrylic shell
    ctx.save();
    ctx.shadowColor = rgb(curP, 0.45);
    ctx.shadowBlur = w * 0.14;
    ctx.fillStyle = 'rgba(16, 18, 28, 0.88)';
    ctx.strokeStyle = rgb(mixRgb(curP, [255, 255, 255], 0.35), 0.65);
    ctx.lineWidth = Math.max(1.5, w * 0.012);
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, rad);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Label sticker
    const lx = x0 + w * 0.08, ly = y0 + h * 0.09, lw = w * 0.84, lh = h * 0.56;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(lx, ly, lw, lh, rad * 0.55);
    ctx.clip();
    if (artImg && artImg.complete && artImg.naturalWidth > 0) {
      ctx.drawImage(artImg, lx, ly, lw, lh);
      ctx.fillStyle = 'rgba(8, 10, 18, 0.35)';
      ctx.fillRect(lx, ly, lw, lh);
    } else {
      const lg = ctx.createLinearGradient(lx, ly, lx + lw, ly + lh);
      lg.addColorStop(0, rgb(curP, 0.88));
      lg.addColorStop(1, rgb(curS, 0.88));
      ctx.fillStyle = lg;
      ctx.fillRect(lx, ly, lw, lh);
    }
    ctx.restore();

    // Tape window with progress-synced spool radii
    const wx = x0 + w * 0.2, wy = y0 + h * 0.24, ww = w * 0.6, wh = h * 0.29;
    ctx.fillStyle = 'rgba(8, 10, 16, 0.88)';
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, wh * 0.45);
    ctx.fill();

    const prog = clamp01(trackProgress || 0.35);
    const hubs = [
      { cx: x0 + w * 0.32, cy: wy + wh * 0.5, tapeR: wh * (0.48 + (1 - prog) * 0.26) },
      { cx: x0 + w * 0.68, cy: wy + wh * 0.5, tapeR: wh * (0.48 + prog * 0.26) },
    ];
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, wh * 0.45);
    ctx.clip();
    for (const hub of hubs) {
      ctx.fillStyle = '#1f1614';
      ctx.beginPath();
      ctx.arc(hub.cx, hub.cy, hub.tapeR, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    for (const hub of hubs) {
      const hr = wh * 0.32;
      ctx.fillStyle = '#eef2ff';
      ctx.beginPath();
      ctx.arc(hub.cx, hub.cy, hr, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(hub.cx, hub.cy);
      ctx.rotate(compState.reelAngle);
      ctx.fillStyle = '#121420';
      ctx.beginPath();
      ctx.arc(0, 0, hr * 0.55, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#eef2ff';
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * TAU;
        ctx.fillRect(Math.cos(a) * hr * 0.48 - 1.5, Math.sin(a) * hr * 0.48 - 1.5, 3, 3);
      }
      ctx.restore();
    }

    // Bottom VU LED meter strip
    const leds = 14;
    const vu = clamp01(level * 1.15 + bass * 0.35);
    const barW = (w * 0.66) / leds;
    const by = y0 + h * 0.78;
    for (let i = 0; i < leds; i++) {
      const lit = i / leds < vu;
      const col = i < 9 ? curP : i < 12 ? curS : [255, 80, 100];
      ctx.fillStyle = lit ? rgb(col, 0.95) : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(x0 + w * 0.17 + i * barW + 1, by, barW - 2.5, h * 0.085, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function updateCompanion(canvas, st) {
    const { S } = st;
    const canvasModes = new Set(['laser', 'pet', 'orb', 'waveform', 'cassette']);
    if (!canvasModes.has(S.discStyle)) {
      if (canvas.width !== 1 || canvas.height !== 1) { canvas.width = 1; canvas.height = 1; }
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, st.lowFx ? 1 : 1.75);
    const size = Math.max(64, Math.min(1600, Math.round(S.discSize * 1.36 * dpr)));
    if (canvas.width !== size || canvas.height !== size) {
      canvas.width = size;
      canvas.height = size;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    switch (S.discStyle) {
      case 'laser': drawLaserShow(ctx, size, size, st); break;
      case 'pet': drawBlobPet(ctx, size, size, st); break;
      case 'orb': drawPlasmaCore(ctx, size, size, st); break;
      case 'waveform': drawRadialSpectrum(ctx, size, size, st); break;
      case 'cassette': drawCassette(ctx, size, size, st); break;
    }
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
    updateWeather,
    CANVAS_COMPANIONS: ['laser', 'pet', 'orb', 'waveform', 'cassette'],
  };
})();
