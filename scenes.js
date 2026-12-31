/* Halo scene styles. Each one is SC[id](root, env) -> { update(pos, now, idx) }.
   env: { L (lyric lines), S() settings, W(), H() box size, media(), level(), demo } */
(() => {
  'use strict';
  const SC = {};
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const smooth = (t) => t * t * (3 - 2 * t);

  function hash(n) {
    n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4);
    n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15);
    return n >>> 0;
  }
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function mk(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // ---------- word timing (lyrics are line-synced; words are timed by length) ----------
  const wordCache = new WeakMap();
  function lineWords(L, idx) {
    let m = wordCache.get(L);
    if (!m) { m = new Map(); wordCache.set(L, m); }
    if (m.has(idx)) return m.get(idx);
    const line = L[idx];
    const out = [];
    if (line && line.text) {
      const t0 = line.t;
      const t1 = L[idx + 1] ? L[idx + 1].t : t0 + 4000;
      const parts = line.text.split(/\s+/).filter(Boolean);
      const total = parts.reduce((n, p) => n + p.length + 1, 0);
      const dur = Math.max(300, Math.min(t1 - t0 - 80, total * 90 + 400));
      let cum = 0, gi = 0;
      for (const p of parts) {
        const start = t0 + (cum / total) * dur;
        cum += p.length + 1;
        out.push({ text: p, start, end: t0 + (cum / total) * dur, gi, t0, t1 });
        gi += p.length;
      }
    }
    m.set(idx, out);
    return out;
  }

  const wordOffsetCache = new WeakMap();
  function lineWordOffset(L, idx) {
    if (!L || idx <= 0) return 0;
    let arr = wordOffsetCache.get(L);
    if (!arr) {
      arr = new Int32Array(L.length);
      let acc = 0;
      for (let i = 0; i < L.length; i++) {
        arr[i] = acc;
        acc += lineWords(L, i).length;
      }
      wordOffsetCache.set(L, arr);
    }
    return idx < arr.length ? arr[idx] : 0;
  }
  function getWordCol(env, seqIdx, alpha = 1) {
    if (env && typeof env.wordColor === 'function') return env.wordColor(seqIdx, alpha);
    return alpha >= 0.99 ? '#ffffff' : `rgba(255,255,255,${alpha})`;
  }

  // ---------- icons for words ----------
  const ICON = {
    wait: '⏳', minute: '⏱️', second: '⏱️', hour: '⌛', time: '⏰', clock: '⏰',
    love: '❤️', heart: '❤️', broken: '💔', fire: '🔥', burn: '🔥', flame: '🔥',
    sun: '☀️', sunshine: '☀️', moon: '🌙', tonight: '🌙', star: '⭐', stars: '✨',
    night: '🌃', midnight: '🌃', day: '🌅', morning: '🌅', dream: '💭',
    dance: '💃', music: '🎵', song: '🎶', sing: '🎤', voice: '🎤',
    eye: '👀', look: '👀', see: '👀', run: '🏃', rain: '🌧️',
    water: '💧', sea: '🌊', ocean: '🌊', wave: '🌊', home: '🏠', house: '🏠',
    car: '🚗', drive: '🚗', money: '💰', cash: '💵', dollar: '💵', gold: '🏅',
    diamond: '💎', ring: '💍', kiss: '💋', lip: '💋', smile: '😊', laugh: '😂',
    cry: '😢', tear: '😢', die: '💀', dead: '💀', death: '💀', skull: '💀',
    god: '🙏', pray: '🙏', light: '💡', sky: '☁️', cloud: '☁️', wind: '💨',
    flower: '🌸', pink: '🌸', rose: '🌹', hand: '✋', phone: '📞', call: '📞',
    baby: '👶', fly: '🕊️', free: '🕊️', wing: '🕊️', bird: '🐦',
    heaven: '😇', angel: '😇', hell: '😈', devil: '😈', crown: '👑', king: '👑',
    queen: '👑', ice: '🧊', cold: '🥶', hot: '🥵', party: '🎉', drink: '🍸',
    wine: '🍷', beer: '🍺', girl: '👧', boy: '👦', world: '🌍', earth: '🌍',
    road: '🛣️', ghost: '👻', thunder: '⚡', lightning: '⚡', storm: '⛈️', snow: '❄️',
    winter: '❄️', summer: '🏖️', beach: '🏖️', paradise: '🏝️', island: '🏝️',
    city: '🏙️', town: '🏙️', train: '🚂', plane: '✈️', boat: '⛵',
    key: '🔑', lock: '🔒', door: '🚪', bed: '🛏️', sleep: '😴', tired: '😴',
    coffee: '☕', tea: '🍵', pizza: '🍕', cake: '🎂', gift: '🎁', camera: '📸',
    picture: '📸', game: '🎮', fight: '🥊', blood: '🩸', guitar: '🎸', rock: '🎸',
    drum: '🥁', piano: '🎹', radio: '📻', wish: '🌠', magic: '✨', shine: '✨',
    glow: '✨', sparkle: '✨', peace: '☮️', goodbye: '👋', hello: '👋', hi: '👋',
    mind: '🧠', brain: '🧠', tree: '🌳', forest: '🌲', mountain: '⛰️', fall: '🍂',
    spring: '🌱', life: '🌱', forever: '♾️', alone: '😔', lonely: '😔', angry: '😡',
    mad: '😡', shout: '📢', whisper: '🤫', secret: '🤫', truth: '✅', rocket: '🚀',
    high: '🚀', space: '🪐', cool: '😎', glasses: '😎', shoe: '👟', dress: '👗',
    drunk: '🥴', red: '🔴', blue: '🔵', green: '🟢', black: '⚫', white: '⚪',
    yellow: '🟡', purple: '🟣', orange: '🟠', alive: '💓', body: '🕺', face: '🙂',
  };
  function iconFor(raw) {
    const w = String(raw).toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return '';
    if (ICON[w]) return ICON[w];
    const cands = [];
    for (const suf of ['s', 'es', 'ing', 'ed', 'er', 'ly', 'y']) {
      if (w.length > suf.length + 2 && w.endsWith(suf)) {
        const s = w.slice(0, -suf.length);
        cands.push(s, s + 'e', s.slice(0, -1));
      }
    }
    for (const c of cands) if (ICON[c]) return ICON[c];
    return '';
  }

  const fontFor = (S) => `'${S.font}', 'Segoe UI', sans-serif`;

  // ---------- line icons for the styles that pair words with pictures ----------
  const ART = {
    clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l3.5 2',
    heart: 'M12 20S3.5 15 3.5 8.8C3.5 6 5.6 4.5 7.8 4.5c1.8 0 3.3 1 4.2 2.6c.9-1.6 2.4-2.6 4.2-2.6c2.2 0 4.3 1.5 4.3 4.3C20.5 15 12 20 12 20z',
    flame: 'M12 21c-3.8 0-6.5-2.5-6.5-6.2C5.5 10 10 8.500 10.500 3c3.500 2 8 6.500 8 11.800c0 3.700-2.700 6.200-6.500 6.200zM12 21c-1.700 0-2.800-1.200-2.800-2.900c0-2 2.800-3.600 2.800-5.600c1.800 1.400 2.800 3.600 2.800 5.600c0 1.700-1.100 2.900-2.800 2.900z',
    sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v2.500M12 19.500V22M4.900 4.900l1.800 1.800M17.300 17.300l1.800 1.800M2 12h2.500M19.500 12H22M4.900 19.100l1.800-1.800M17.300 6.700l1.800-1.800',
    moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z',
    star: 'M12 3l2.700 5.800l6.300.700l-4.700 4.300l1.300 6.200L12 16.800L6.400 20l1.300-6.200L3 9.500l6.300-.700z',
    music: 'M9 18V5l11-2v13M9 18a3 2.500 0 1 1-6 0a3 2.500 0 0 1 6 0M20 16a3 2.500 0 1 1-6 0a3 2.500 0 0 1 6 0',
    mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21',
    eye: 'M2.500 12S6 5.500 12 5.500S21.500 12 21.500 12S18 18.500 12 18.500S2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6',
    drop: 'M12 3s6.500 7.200 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10.200 12 3 12 3z',
    wave: 'M2 9c2.500-3 5-3 7.500 0s5 3 7.500 0s3.500-2.200 5-1.500M2 16c2.500-3 5-3 7.500 0s5 3 7.500 0s3.500-2.200 5-1.500',
    home: 'M3.500 11L12 4l8.500 7M6 9.500V20h12V9.500M10 20v-5.500h4V20',
    car: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2.500M17 16v2.500M7.500 14h.100M16.500 14h.100',
    coin: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M14.500 9c-.600-1-1.500-1.500-2.600-1.500c-1.500 0-2.600.900-2.600 2.100c0 3 5.400 1.600 5.400 4.700c0 1.300-1.200 2.200-2.800 2.200c-1.200 0-2.300-.600-2.800-1.600M12 5.800v12.400',
    gem: 'M7 4h10l4 5.500L12 21L3 9.500zM3 9.500h18M9.500 9.500L12 21l2.500-11.500L12 4z',
    smile: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 14.500c2.200 2.500 5.800 2.500 8 0M9 9.500h.100M15 9.500h.100',
    cloud: 'M7 18.500a4.500 4.500 0 0 1-.400-9A6 6 0 0 1 18 10a4.300 4.300 0 0 1-.500 8.500z',
    bulb: 'M9 17.500h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.700.600.500 1.600.500 1.600h6s-.200-1 .500-1.600A6 6 0 0 0 12 3z',
    phone: 'M7 3h10v18H7zM11 18h2',
    crown: 'M4 18h16M4 18L3 7l5 4l4-6l4 6l5-4l-1 11',
    bolt: 'M13 2L5 13.500h6L10 22l9-12.500h-6z',
    snow: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9 4.500l3 2.500l3-2.500M9 19.500l3-2.500l3 2.500',
    flower: 'M12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 0 0 0-5M12 9.500C8 2 16 2 12 9.500M14.500 12C22 8 22 16 14.500 12M12 14.500C16 22 8 22 12 14.500M9.500 12C2 16 2 8 9.500 12',
    city: 'M3 21V9h6v12M9 21V3h7v18M16 21v-9h5v9M2 21h20M12 7h1M12 11h1M12 15h1',
    send: 'M21 3L10.500 13.500M21 3l-6.500 18l-4-7.500L3 9.500z',
    key: 'M14.500 4a5.500 5.500 0 1 0 0 11a5.500 5.500 0 0 0 0-11M10.500 13.500L3 21M6 18l2.500 2.500',
    moonz: 'M5 6h6l-6 7h6M14 11h5l-5 6h5',
    hand: 'M8 13V5.500a1.500 1.500 0 0 1 3 0V11V4a1.500 1.500 0 0 1 3 0v7V5.500a1.500 1.500 0 0 1 3 0V13a7 7 0 0 1-7 8c-3 0-4.500-2-6.500-6.500c-.500-1.500 1.500-2.500 2.500-.500z',
  };
  const ART_WORDS = {
    clock: 'wait minute second hour time clock forever', heart: 'love heart broken kiss alive baby', flame: 'fire burn flame hot',
    sun: 'sun sunshine day morning summer beach paradise island', moon: 'moon tonight night midnight dream', star: 'star stars wish magic shine glow sparkle heaven angel high space',
    music: 'music song guitar rock drum piano radio dance party', mic: 'sing voice shout whisper secret', eye: 'eye look see watch',
    drop: 'water rain tear cry blood drink wine beer coffee tea', wave: 'sea ocean wave boat', home: 'home house door bed room', car: 'car drive road train',
    coin: 'money cash dollar gold', gem: 'diamond ring', smile: 'smile laugh face happy', cloud: 'sky cloud wind', bulb: 'light mind brain truth', phone: 'phone call',
    crown: 'crown king queen', bolt: 'thunder lightning storm fight', snow: 'snow ice cold winter', flower: 'flower rose pink spring life tree forest fall',
    city: 'city town world earth', send: 'fly free wing bird plane rocket goodbye', key: 'key lock', moonz: 'sleep tired', hand: 'hand hello hi peace pray god',
  };
  const WORD_ART = {};
  for (const [name, words] of Object.entries(ART_WORDS)) for (const w of words.split(' ')) WORD_ART[w] = name;
  function artFor(raw) {
    const w = String(raw).toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return '';
    if (WORD_ART[w]) return WORD_ART[w];
    for (const suf of ['s', 'es', 'ing', 'ed', 'er', 'ly', 'y']) {
      if (w.length > suf.length + 2 && w.endsWith(suf)) {
        const s = w.slice(0, -suf.length);
        for (const c of [s, s + 'e', s.slice(0, -1)]) if (WORD_ART[c]) return WORD_ART[c];
      }
    }
    return '';
  }
  function icon(name, parent, cls = 'li') {
    const s = sv('svg', { viewBox: '0 0 24 24', class: cls }, parent);
    sv('path', { d: ART[name] || ART.music }, s);
    return s;
  }
  const lineArt = (ws) => { for (const w of ws) { const a = artFor(w.text); if (a) return a; } return ''; };

  // Shared bits: rebuild only when the line, box or type settings change
  function watcher(env) {
    let sig = '';
    return (idx) => {
      const S = env.S();
      const next = [idx, env.W(), env.H(), S.fontSize, S.font, S.bold, S.lyricAlign, env.paletteSig()].join('|');
      if (next === sig) return false;
      sig = next;
      return true;
    };
  }
  // shrink an element until it fits inside w x h
  function fitInto(el, w, h, max = 1) {
    const s = Math.min(max, w / Math.max(1, el.offsetWidth), h / Math.max(1, el.offsetHeight));
    el.style.setProperty('--fit', s.toFixed(3));
  }
  const phrases = (ws, size) => {
    const out = [];
    for (let i = 0; i < ws.length;) {
      let take = Math.min(size, ws.length - i);
      if (ws.length - i - take === 1) take = take > 2 ? take - 1 : take + 1; // never strand one word
      out.push(ws.slice(i, i + take));
      i += take;
    }
    return out;
  };
  const activeAt = (list, pos) => {
    let at = -1;
    for (let i = 0; i < list.length; i++) if (pos >= list[i]) at = i;
    return at;
  };

  // ======================================================================
  // Kinetic type
  // ======================================================================

  // Wall: the song on one rising wall, each word popping up bold, letter by letter
  SC.ship = (root, env) => {
    root.classList.add('sc-wall');
    const track = mk('div', 'wtrack', root);
    const rows = new Map();
    let y = 0, placed = false, last = 0, style = '';
    function row(i) {
      if (rows.has(i)) return rows.get(i);
      const ws = lineWords(env.L, i);
      let r = null;
      if (ws.length) {
        const el = document.createElement('div');
        el.className = 'wrow';
        el.dataset.i = i;
        const base = lineWordOffset(env.L, i);
        const words = ws.map((w, k) => {
          const sp = mk('span', 'ww', el, '');
          sp.style.setProperty('--on', env.wordColor(base + k, 1));
          const step = Math.min(55, Math.max(18, (w.end - w.start) / Math.max(1, w.text.length) * 0.8));
          return { chars: [...w.text].map((ch, c) => ({ el: mk('i', '', sp, ch), at: w.start + c * step, on: null })) };
        });
        let before = null;
        for (const c of track.children) if (+c.dataset.i > i) { before = c; break; }
        track.insertBefore(el, before);
        r = { el, words };
      }
      rows.set(i, r);
      return r;
    }
    return {
      update(pos, now, idx) {
        const S = env.S(), H = env.H();
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
        last = now;
        const sig = [S.fontSize, H, env.paletteSig(), env.W()].join('|');
        if (sig !== style) {
          style = sig;
          root.style.fontSize = Math.max(14, Math.min(S.fontSize * 1.5, H * 0.22)) + 'px';
          track.textContent = ''; rows.clear(); placed = false;
        }
        const lo = Math.max(0, idx - 4), hi = Math.min(env.L.length - 1, Math.max(0, idx) + 3);
        for (const [i, r] of rows) if (i < lo || i > hi) { if (r) r.el.remove(); rows.delete(i); }
        for (let i = lo; i <= hi; i++) {
          const r = row(i);
          if (!r) continue;
          r.el.dataset.state = i < idx ? 'past' : i === idx ? 'now' : 'next';
          if (i !== idx) continue;
          for (const w of r.words) {
            for (const c of w.chars) {
              const on = pos >= c.at;
              if (on !== c.on) { c.on = on; c.el.classList.toggle('on', on); }
            }
          }
        }
        const cur = rows.get(idx);
        const target = cur ? H * 0.5 - (cur.el.offsetTop + cur.el.offsetHeight / 2) : placed ? y : H * 0.5;
        if (!placed) { y = target; placed = !!cur; }
        else y += (target - y) * (1 - Math.exp(-dt * 6));
        track.style.transform = `translateY(${y.toFixed(1)}px)`;
      },
    };
  };

  // Fisheye: true spherical barrel-distortion lens via offscreen 2D text + WebGL fragment shader
  const FISH_VS = 'attribute vec2 aPos;varying vec2 vUv;void main(){vUv=vec2(aPos.x*0.5+0.5,0.5-aPos.y*0.5);gl_Position=vec4(aPos,0.0,1.0);}';
  const FISH_FS = `
    precision mediump float;
    varying vec2 vUv;
    uniform sampler2D uTex;
    uniform float uZoom;
    uniform float uK1;
    uniform float uK2;
    uniform float uChroma;
    vec4 sampleSafe(vec2 uv) {
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
      return texture2D(uTex, uv);
    }
    void main() {
      vec2 p = (vUv - 0.5) * 2.0;
      float r2 = dot(p, p);
      float r = sqrt(r2);
      float warp = uZoom * (1.0 + uK1 * r2 + uK2 * r2 * r2);
      float shade = 1.0 - 0.22 * min(r2, 1.0);
      float edge = 1.0 - smoothstep(0.76, 1.0, r);
      vec2 uvG = 0.5 + 0.5 * p * warp;
      vec4 tG = sampleSafe(uvG);
      if (uChroma <= 0.0001) {
        gl_FragColor = vec4(tG.rgb * shade * edge, tG.a * edge);
        return;
      }
      float ca = uChroma * r2;
      vec2 uvR = 0.5 + 0.5 * p * warp * (1.0 + ca);
      vec2 uvB = 0.5 + 0.5 * p * warp * (1.0 - ca);
      vec4 tR = sampleSafe(uvR);
      vec4 tB = sampleSafe(uvB);
      float a = max(tR.a, max(tG.a, tB.a));
      vec3 rgb = vec3(tR.r, tG.g, tB.b) * shade * edge;
      gl_FragColor = vec4(rgb, a * edge);
    }
  `;

  function fisheyeScene(icons) {
    return (root, env) => {
      root.classList.add('sc-fish');
      const glCanvas = mk('canvas', 'fish-gl', root);
      const srcCanvas = document.createElement('canvas');
      const sctx = srcCanvas.getContext('2d');

      let gl = glCanvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
      let prog = null, buf = null, tex = null, uLoc = null;
      if (gl) {
        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
          return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, FISH_VS);
        const fs = compile(gl.FRAGMENT_SHADER, FISH_FS);
        if (vs && fs) {
          prog = gl.createProgram();
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); prog = null; }
        }
        if (prog) {
          gl.useProgram(prog);
          buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
          const aPos = gl.getAttribLocation(prog, 'aPos');
          gl.enableVertexAttribArray(aPos);
          gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          uLoc = {
            tex: gl.getUniformLocation(prog, 'uTex'),
            zoom: gl.getUniformLocation(prog, 'uZoom'),
            k1: gl.getUniformLocation(prog, 'uK1'),
            k2: gl.getUniformLocation(prog, 'uK2'),
            chroma: gl.getUniformLocation(prog, 'uChroma'),
          };
          gl.uniform1i(uLoc.tex, 0);
        } else {
          gl = null;
        }
      }
      const fbCtx = gl ? null : glCanvas.getContext('2d');

      const nonEmpty = [];
      const lineToSlot = new Map();
      for (let i = 0; i < env.L.length; i++) {
        if (env.L[i] && env.L[i].text) {
          lineToSlot.set(i, nonEmpty.length);
          nonEmpty.push({ idx: i, words: lineWords(env.L, i), t: env.L[i].t });
        }
      }

      let cw = 0, ch = 0, scale = 1, lastNow = 0;
      let scrollX = 0, scrollY = 0, placedX = false, placedY = false, lastSlot = -1;
      let colTick = -999, cols = { c1: '#7c5cff', c2: '#ff4fa3', on: '#ffffff', off: 'rgba(255,255,255,0.42)', glow: 'rgba(124,92,255,0.55)' };
      const layoutCache = new Map();
      let cacheSig = '', lastFrameSig = '';

      function refreshColors(now) {
        if (env.colors) {
          const c = env.colors();
          cols.c1 = c.c1; cols.c2 = c.c2; cols.on = c.on; cols.off = c.off; cols.glow = c.glow;
          return;
        }
        if (now - colTick < 250) return;
        colTick = now;
        const st = getComputedStyle(document.documentElement);
        cols.c1 = st.getPropertyValue('--c1').trim() || '#7c5cff';
        cols.c2 = st.getPropertyValue('--c2').trim() || '#ff4fa3';
        cols.on = st.getPropertyValue('--ly-on').trim() || '#ffffff';
        cols.off = st.getPropertyValue('--ly-off').trim() || 'rgba(255,255,255,0.42)';
        cols.glow = st.getPropertyValue('--glow').trim() || 'rgba(124,92,255,0.55)';
      }

      function measureSlot(slotIdx, fontSpec, fs) {
        const key = slotIdx + '|' + fontSpec;
        if (layoutCache.has(key)) return layoutCache.get(key);
        const ws = nonEmpty[slotIdx].words;
        sctx.font = fontSpec;
        const spaceW = fs * 0.3;
        const icGap = fs * 0.14;
        const items = [];
        let total = 0;
        for (let k = 0; k < ws.length; k++) {
          if (k > 0) total += spaceW;
          const w = ws[k];
          const tw = sctx.measureText(w.text).width;
          const ic = icons ? iconFor(w.text) : '';
          let iw = 0;
          if (ic) {
            sctx.font = `600 ${(fs * 0.8).toFixed(1)}px ${fontFor(env.S())}`;
            iw = sctx.measureText(ic).width + icGap;
            sctx.font = fontSpec;
          }
          const fullW = tw + iw;
          items.push({ w, tw, ic, iw, icGap, fullW, x0: total, cx: total + fullW * 0.5 });
          total += fullW;
        }
        const res = { items, total };
        layoutCache.set(key, res);
        return res;
      }

      function drawFallback2D(zoom, k1) {
        if (!fbCtx) return;
        fbCtx.clearRect(0, 0, cw, ch);
        const strips = 36;
        const sw = cw / strips;
        for (let i = 0; i < strips; i++) {
          const nx = ((i + 0.5) / strips) * 2 - 1;
          const bend = zoom * (1 + k1 * nx * nx);
          const dh = ch / Math.max(0.45, bend);
          const dy = (ch - dh) * 0.5;
          const alpha = clamp01(1 - Math.pow(Math.abs(nx), 2.4));
          fbCtx.globalAlpha = alpha;
          fbCtx.drawImage(srcCanvas, i * sw, 0, sw + 0.5, ch, i * sw, dy, sw + 0.5, dh);
        }
        fbCtx.globalAlpha = 1;
      }

      return {
        update(pos, now, idx) {
          const W = env.W(), H = env.H(), S = env.S();
          const perf = env.perf ? env.perf() : { glowQuality: 'medium', reducedEffects: false };
          const lowFx = !!perf.reducedEffects;
          const q = perf.glowQuality || 'medium';
          const maxDpr = lowFx ? 1 : (q === 'high' ? 2 : 1.25);
          const maxDim = lowFx ? 640 : (q === 'high' ? 1280 : 960);
          const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
          scale = Math.min(dpr, maxDim / Math.max(W, H, 1));
          const nw = Math.max(64, Math.round(W * scale));
          const nh = Math.max(64, Math.round(H * scale));
          if (nw !== cw || nh !== ch) {
            cw = nw; ch = nh;
            glCanvas.width = srcCanvas.width = cw;
            glCanvas.height = srcCanvas.height = ch;
            if (gl) gl.viewport(0, 0, cw, ch);
            lastFrameSig = '';
          }

          refreshColors(now);
          if (!nonEmpty.length) {
            if (lastFrameSig !== 'empty') {
              lastFrameSig = 'empty';
              sctx.clearRect(0, 0, cw, ch);
              if (gl) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
              else if (fbCtx) fbCtx.clearRect(0, 0, cw, ch);
            }
            return;
          }

          let curSlot = lineToSlot.has(idx) ? lineToSlot.get(idx) : -1;
          if (curSlot < 0) {
            for (let i = idx; i >= 0; i--) if (lineToSlot.has(i)) { curSlot = lineToSlot.get(i); break; }
            if (curSlot < 0) curSlot = 0;
          }

          const fs = Math.max(14, Math.min(S.fontSize * scale * 1.15, ch * 0.42));
          const lineStep = fs * 1.28;
          const weight = S.bold ? 800 : 600;
          const fontSpec = `${weight} ${fs.toFixed(1)}px ${fontFor(S)}`;
          const newSig = `${S.font}|${weight}|${fs.toFixed(1)}|${icons ? 1 : 0}`;
          if (newSig !== cacheSig) { cacheSig = newSig; layoutCache.clear(); }

          const activeEntry = nonEmpty[curSlot];
          const activeMeas = measureSlot(curSlot, fontSpec, fs);
          let activeWi = 0;
          for (let i = 0; i < activeEntry.words.length; i++) {
            if (pos >= activeEntry.words[i].start) activeWi = i;
          }
          const activeItem = activeMeas.items[activeWi] || activeMeas.items[0];
          const targetX = activeItem ? activeItem.cx - activeMeas.total * 0.5 : 0;
          const targetY = curSlot * lineStep;

          const dt = Math.min(0.1, Math.max(0, lastNow ? (now - lastNow) / 1000 : 0.016));
          lastNow = now;
          if (curSlot !== lastSlot) { lastSlot = curSlot; if (!placedX) scrollX = targetX; }
          if (!placedY) { scrollY = targetY; placedY = true; }
          else scrollY += (targetY - scrollY) * (1 - Math.exp(-dt * 9));
          if (!placedX) { scrollX = targetX; placedX = true; }
          else scrollX += (targetX - scrollX) * (1 - Math.exp(-dt * 11));

          const hitAge = activeItem ? Math.max(0, pos - activeItem.w.start) : 999;
          const wordHit = Math.exp(-hitAge / 150);
          const beat = env.level();

          const palSig = env.paletteSig ? env.paletteSig() : '';
          const frameSig = `${cw}x${ch}|${curSlot}|${activeWi}|${Math.round(scrollX * 4)}|${Math.round(scrollY * 4)}|${Math.round(wordHit * 50)}|${Math.round(beat * 40)}|${cols.c1}|${cols.c2}|${cols.on}|${cols.off}|${palSig}|${cacheSig}|${lowFx ? 1 : 0}`;
          if (frameSig === lastFrameSig) return;
          lastFrameSig = frameSig;

          sctx.clearRect(0, 0, cw, ch);
          sctx.save();
          sctx.textBaseline = 'middle';
          sctx.textAlign = 'left';
          if (!lowFx) {
            sctx.shadowColor = 'rgba(0,0,0,0.7)';
            sctx.shadowBlur = 8 * scale;
            sctx.shadowOffsetY = 2 * scale;
          }

          const nSlots = nonEmpty.length;
          const wrapDemo = !!env.demo && nSlots > 1;
          for (let d = -3; d <= 3; d++) {
            let si = curSlot + d;
            if (wrapDemo) si = ((si % nSlots) + nSlots) % nSlots;
            else if (si < 0 || si >= nSlots) continue;

            const meas = measureSlot(si, fontSpec, fs);
            const y = ch * 0.5 + (curSlot + d) * lineStep - scrollY;
            const dist = Math.abs(d);
            const lineAlpha = [1, 0.72, 0.45, 0.24][dist] || 0.2;
            const isCur = d === 0;
            const lineX = cw * 0.5 - (isCur ? scrollX + meas.total * 0.5 : meas.total * 0.5);

            for (let k = 0; k < meas.items.length; k++) {
              const it = meas.items[k];
              const isHot = isCur && k === activeWi;
              const isSung = d < 0 || (isCur && k < activeWi);
              const wScale = isHot ? 1.18 + 0.14 * wordHit : 1.0;
              const cx = lineX + it.cx;

              sctx.save();
              sctx.translate(cx, y);
              sctx.scale(wScale, wScale);
              sctx.globalAlpha = lineAlpha;

              const wBaseSeq = lineWordOffset(env.L, nonEmpty[si].idx);
              if (isHot) {
                const g = sctx.createLinearGradient(-it.fullW * 0.5, 0, it.fullW * 0.5, 0);
                g.addColorStop(0, getWordCol(env, wBaseSeq + k, 1));
                g.addColorStop(1, cols.c2);
                sctx.fillStyle = g;
                if (!lowFx) {
                  sctx.shadowColor = cols.glow;
                  sctx.shadowBlur = (16 + 10 * beat) * scale;
                  sctx.shadowOffsetY = 0;
                }
              } else {
                sctx.fillStyle = getWordCol(env, wBaseSeq + k, isSung ? 1 : 0.42);
              }

              sctx.font = fontSpec;
              const startX = -it.fullW * 0.5;
              sctx.fillText(it.w.text, startX, 0);
              if (it.ic) {
                sctx.font = `600 ${(fs * 0.8).toFixed(1)}px ${fontFor(S)}`;
                sctx.fillText(it.ic, startX + it.tw + it.icGap, 0);
              }
              sctx.restore();
            }
          }
          sctx.restore();

          const zoom = Math.max(0.42, 0.48 - 0.03 * wordHit - 0.02 * beat);
          const k1 = 0.92 + 0.12 * beat;
          const k2 = 0.32;
          const chroma = lowFx ? 0 : (0.03 + 0.015 * beat);

          if (gl && prog) {
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
            gl.uniform1f(uLoc.zoom, zoom);
            gl.uniform1f(uLoc.k1, k1);
            gl.uniform1f(uLoc.k2, k2);
            gl.uniform1f(uLoc.chroma, chroma);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          } else {
            drawFallback2D(zoom, k1);
          }
        },
        destroy() {
          if (gl) {
            if (tex) gl.deleteTexture(tex);
            if (buf) gl.deleteBuffer(buf);
            if (prog) gl.deleteProgram(prog);
            const ext = gl.getExtension('WEBGL_lose_context');
            if (ext) ext.loseContext();
            gl = null;
          }
        },
      };
    };
  }
  SC.fisheye = fisheyeScene(false);
  SC.fisheyeVisual = fisheyeScene(true);

  // Visual: a centred stack built around the line's biggest word, with a drawn icon
  SC.visual = (root, env) => {
    root.classList.add('sc-visual');
    const changed = watcher(env);
    let words = [];
    function build(idx) {
      root.textContent = ''; words = [];
      const ws = lineWords(env.L, idx);
      if (!ws.length) return;
      const S = env.S();
      root.style.fontSize = S.fontSize + 'px';
      const box = mk('div', 'vbox', root);
      // the longest word is the headline; what comes before and after wraps around it
      let hero = 0;
      ws.forEach((w, i) => { if (w.text.length > ws[hero].text.length) hero = i; });
      const art = lineArt(ws);
      const groups = [['vlead', ws.slice(0, hero), 0], ['vhero', [ws[hero]], hero], ['vtail', ws.slice(hero + 1), hero + 1]];
      const base = lineWordOffset(env.L, idx);
      if (art) icon(art, mk('div', 'vicon', box));
      for (const [cls, list, from] of groups) {
        if (!list.length) continue;
        const row = mk('div', cls, box);
        list.forEach((w, k) => {
          const sp = mk('span', 'vw', row, w.text);
          if (cls === 'vhero') sp.style.color = env.wordColor(base + from + k, 1);
          words.push({ el: sp, start: w.start, on: null });
        });
      }
      const pic = box.querySelector('.vicon');
      if (pic) words.push({ el: pic, start: ws[hero].start, on: null });
      fitInto(box, env.W() * 0.96, env.H() * 0.96, 2.2);
    }
    return {
      update(pos, now, idx) {
        if (changed(idx)) build(idx);
        for (const w of words) {
          const on = pos >= w.start;
          if (on !== w.on) { w.on = on; w.el.classList.toggle('on', on); }
        }
      },
    };
  };

  // Butter: short phrases glide in and out, with an icon and a passing light
  SC.butter = (root, env) => {
    root.classList.add('sc-butter');
    const changed = watcher(env);
    let list = [], starts = [], at = -2, cur = null;
    return {
      update(pos, now, idx) {
        if (changed(idx)) {
          const ws = lineWords(env.L, idx);
          list = phrases(ws, 3);
          starts = list.map((p) => p[0].start - 120);
          root.textContent = ''; cur = null; at = -2;
          root.style.fontSize = Math.min(env.S().fontSize * 1.45, env.H() * 0.36) + 'px';
        }
        const next = activeAt(starts, pos);
        if (next === at) return;
        at = next;
        if (cur) { const old = cur; old.classList.remove('in'); old.classList.add('out'); setTimeout(() => old.remove(), 520); cur = null; }
        if (at < 0) return;
        const p = list[at];
        cur = mk('div', 'bline', root);
        const art = lineArt(p);
        if (art) icon(art, mk('span', 'bicon', cur));
        mk('span', 'btext', cur, p.map((w) => w.text).join(' ')).style.setProperty('--on', env.wordColor(lineWordOffset(env.L, idx) + at, 1));
        fitInto(cur, env.W() * 0.94, env.H() * 0.9);
        void cur.offsetWidth;
        cur.classList.add('in');
      },
    };
  };

  // Slot machine: three words at a time, dropped in like reels beside a changing icon
  SC.slot = (root, env) => {
    root.classList.add('sc-slot');
    const changed = watcher(env);
    let list = [], starts = [], at = -2, reels = [];
    function show(n, idx) {
      root.textContent = ''; reels = [];
      if (n < 0) return;
      const p = list[n];
      const box = mk('div', 'sbox', root);
      icon(lineArt(p) || ['music', 'star', 'heart', 'bolt'][(idx + n) % 4], mk('div', 'sicon', box));
      const stack = mk('div', 'sreels', box);
      const base = lineWordOffset(env.L, idx) + n * 3;
      p.forEach((w, k) => {
        const win = mk('div', 'reel', stack);
        const strip = mk('div', 'strip', win);
        // blanks of the same line spin past before the real word lands
        for (let j = 0; j < 3; j++) mk('span', 'ghost', strip, p[(k + j + 1) % p.length].text);
        mk('span', 'real', strip, w.text).style.color = env.wordColor(base + k, 1);
        reels.push({ el: win, start: w.start, on: false });
      });
      fitInto(box, env.W() * 0.94, env.H() * 0.94);
    }
    return {
      update(pos, now, idx) {
        if (changed(idx)) {
          list = phrases(lineWords(env.L, idx), 3);
          starts = list.map((p) => p[0].start - 80);
          root.style.fontSize = Math.min(env.S().fontSize * 1.25, env.H() * 0.21) + 'px';
          root.textContent = ''; at = -2; reels = [];
        }
        const next = activeAt(starts, pos);
        if (next !== at) { at = next; show(at, idx); }
        for (const r of reels) if (!r.on && pos >= r.start - 80) { r.on = true; r.el.classList.add('on'); }
      },
    };
  };

  // ======================================================================
  // Motion scenes
  // ======================================================================

  // Code: the lyric typed out as code, under a blinking red cursor
  function codeScene(icons) {
    return (root, env) => {
      root.classList.add('sc-code');
      const body = mk('div', 'cbody', root);
      const changed = watcher(env);
      let cur = null, lastN = -1;
      const SHAPES_JS = [
        ['await ', 'sing', '(', ')'],
        ['const ', 'line', ' = ', ''],
        ['yield ', '', '', ''],
      ];
      function makeRow(i, live) {
        const [kw, name, open, close] = SHAPES_JS[i % 3];
        const row = mk('div', 'cl' + (live ? ' live' : ''), body);
        mk('span', 'no', row, String(i + 1));
        const code = mk('span', 'code', row);
        mk('span', 'kw', code, kw);
        if (name) mk('span', name === 'line' ? 'var' : 'fn', code, name === 'line' ? name + i : name);
        if (open) mk('span', 'p', code, open);
        mk('span', 'str', code, '"');
        const txt = mk('span', 'str', code);
        const cursor = live ? mk('span', 'cursor', code) : null;
        mk('span', 'str', code, '"');
        mk('span', 'p', code, close + ';');
        return { txt, cursor, ws: lineWords(env.L, i) };
      }
      function render(r, n) {
        r.txt.textContent = '';
        let used = 0;
        for (let k = 0; k < r.ws.length && n - used > 0; k++) {
          const w = r.ws[k];
          const shown = Math.min(w.text.length, n - used);
          mk('span', 'cw', r.txt, (k ? ' ' : '') + w.text.slice(0, shown));
          used += w.text.length + 1;
          const a = icons && shown === w.text.length ? artFor(w.text) : '';
          if (a) icon(a, r.txt, 'ci');
        }
      }
      return {
        update(pos, now, idx) {
          if (changed(idx)) {
            body.textContent = ''; cur = null; lastN = -1;
            const fs = Math.max(11, Math.min(env.S().fontSize * 0.72, env.H() / 6.5, env.W() / 30));
            root.style.fontSize = fs + 'px';
            const list = [];
            for (let i = idx; i >= 0 && list.length < 4; i--) if (env.L[i] && env.L[i].text) list.unshift(i);
            for (const i of list) {
              const r = makeRow(i, i === idx);
              if (i === idx) cur = r; else render(r, Infinity);
            }
          }
          if (!cur || !cur.ws.length) return;
          const ws = cur.ws, t0 = ws[0].start, t1 = ws[ws.length - 1].end;
          const total = ws.reduce((a, w) => a + w.text.length + 1, 0) - 1;
          const n = Math.floor(clamp01((pos - t0 + 60) / Math.max(200, t1 - t0)) * (total + 0.999));
          if (n !== lastN) { lastN = n; render(cur, n); }
        },
      };
    };
  }
  SC.code = codeScene(false);
  SC.codeVisual = codeScene(true);

  // One SVG per line, redrawn when the line changes
  function lineScene(cls, build) {
    return (root, env) => {
      root.classList.add('sc-svg', cls);
      const changed = watcher(env);
      let paint = null;
      return {
        update(pos, now, idx) {
          if (changed(idx)) {
            root.textContent = ''; paint = null;
            const ws = lineWords(env.L, idx);
            if (!ws.length) return;
            const W = env.W(), H = env.H();
            const svg = sv('svg', { viewBox: `0 0 ${W} ${H}` }, root);
            root.style.fontSize = Math.max(12, Math.min(env.S().fontSize, H * 0.14)) + 'px';
            paint = build({ svg, ws, W, H, idx, env, base: lineWordOffset(env.L, idx), fs: parseFloat(root.style.fontSize) });
          }
          if (paint) paint(pos, now);
        },
      };
    };
  }
  const label = (svg, text, x, y, color, anchor = 'middle') => {
    const t = sv('text', { x, y, 'text-anchor': anchor, class: 'lab' }, svg);
    t.textContent = text;
    t.style.fill = color;
    return t;
  };
  const toggleOn = (el, on) => { if (el.__on !== on) { el.__on = on; el.classList.toggle('on', on); } };
  // keep a centred label inside the box
  const clampLabel = (el, W) => {
    const half = el.getComputedTextLength() / 2, x = +el.getAttribute('x');
    el.setAttribute('x', Math.max(half + 2, Math.min(W - half - 2, x)));
  };
  // long words get squeezed rather than run into their neighbours
  const squeeze = (el, max) => {
    const w = el.getComputedTextLength();
    if (w > max) el.style.fontSize = ((max / w) * 100).toFixed(1) + '%';
  };

  // Branches: a stem grows across the box and every word blooms on its own twig
  SC.branches = lineScene('sc-branches', ({ svg, ws, W, H, base, env, fs }) => {
    const n = ws.length, x0 = W * 0.03, x1 = W * 0.97, mid = H * 0.54;
    const yAt = (u) => mid + Math.sin(u * Math.PI * 2.1 + 0.4) * H * 0.07;
    let d = '';
    for (let i = 0; i <= 60; i++) d += `${i ? 'L' : 'M'}${(x0 + (x1 - x0) * i / 60).toFixed(1)} ${yAt(i / 60).toFixed(1)}`;
    sv('path', { d, class: 'stem ghost' }, svg);
    const stem = sv('path', { d, class: 'stem', pathLength: 1 }, svg);
    const nodes = ws.map((w, i) => {
      const u = (i + 0.7) / (n + 0.4), up = i % 2 === 0;
      const x = x0 + (x1 - x0) * u, y = yAt(u);
      const tx = x + W * 0.025, ty = up ? y - H * 0.25 : y + H * 0.25;
      const g = sv('g', { class: 'twig' }, svg);
      sv('path', { d: `M${x - 14} ${y}C${x + 6} ${y} ${x - 4} ${ty} ${tx} ${ty}`, class: 'branch', pathLength: 1 }, g);
      for (const side of [-1, 1]) sv('path', { d: `M${x} ${(y + ty) / 2}q${side * 10} ${-12} ${side * 20} ${up ? -8 : 2}q${side * -8} ${14} ${side * -20} ${up ? 8 : -2}z`, class: 'leaf' }, g);
      sv('circle', { cx: tx, cy: ty, r: fs * 0.14, class: 'bud' }, g);
      const t = label(g, w.text, tx, up ? ty - fs * 0.45 : ty + fs * 1.15, env.wordColor(base + i, 1));
      squeeze(t, ((x1 - x0) / (n + 0.4)) * 1.8);
      clampLabel(t, W);
      return { g, start: w.start, u };
    });
    return (pos) => {
      let grown = 0;
      nodes.forEach((node, i) => {
        const on = pos >= node.start;
        toggleOn(node.g, on);
        if (on) {
          const next = nodes[i + 1];
          const p = next ? clamp01((pos - node.start) / Math.max(1, next.start - node.start)) : clamp01((pos - node.start) / 600);
          grown = lerp(node.u, next ? next.u : 1, p);
        }
      });
      stem.style.strokeDashoffset = (1 - grown).toFixed(4);
    };
  });

  // Web: a spider's web with a strand, and a word, for every word of the line
  SC.web = lineScene('sc-web', ({ svg, ws, W, H, base, env, fs, idx }) => {
    const n = ws.length, spokes = Math.max(8, n), cx = W / 2, cy = H / 2;
    const rx = W * 0.34, ry = H * 0.36, rand = rng(hash(idx + 5));
    const tips = Array.from({ length: spokes }, (_, i) => {
      const a = -Math.PI / 2 + (i / spokes) * Math.PI * 2 + (rand() - 0.5) * 0.18;
      return [Math.cos(a), Math.sin(a)];
    });
    const point = (i, f) => [cx + tips[i % spokes][0] * rx * f, cy + tips[i % spokes][1] * ry * f];
    tips.forEach((_, i) => sv('path', { d: `M${cx} ${cy}L${point(i, 1.04)}`, class: 'silk faint' }, svg));
    // the word k lights its spoke; rings are spun outwards as the line goes on
    const owner = ws.map((_, k) => Math.round((k * spokes) / n) % spokes);
    const rings = Array.from({ length: 6 }, (_, r) => {
      const f = 0.16 + r * 0.155;
      let d = '';
      for (let i = 0; i <= spokes; i++) {
        const [x, y] = point(i, f);
        if (!i) { d = `M${x} ${y}`; continue; }
        const [px, py] = point(i - 1, f);
        d += `Q${lerp((px + x) / 2, cx, 0.13)} ${lerp((py + y) / 2, cy, 0.13)} ${x} ${y}`;
      }
      return sv('path', { d, class: 'silk ring', pathLength: 1 }, svg);
    });
    const words = ws.map((w, k) => {
      const i = owner[k], [dx, dy] = tips[i];
      const g = sv('g', { class: 'strand' }, svg);
      sv('path', { d: `M${cx} ${cy}L${point(i, 1)}`, class: 'silk lit', pathLength: 1 }, g);
      const [x, y] = point(i, 1);
      sv('circle', { cx: x, cy: y, r: fs * 0.12, class: 'dew' }, g);
      const t = label(g, w.text, x + dx * fs * 0.5, y + dy * fs * 0.7 + fs * 0.34, env.wordColor(base + k, 1), Math.abs(dx) < 0.3 ? 'middle' : dx > 0 ? 'start' : 'end');
      squeeze(t, Math.abs(dx) < 0.3 ? W * 0.3 : Math.max(40, W / 2 - Math.abs(dx) * rx - fs * 0.6));
      return { g, start: w.start };
    });
    const t0 = ws[0].start, t1 = ws[n - 1].end;
    return (pos) => {
      for (const w of words) toggleOn(w.g, pos >= w.start);
      const p = clamp01((pos - t0) / Math.max(400, t1 - t0)) * rings.length;
      rings.forEach((ring, r) => { ring.style.strokeDashoffset = (1 - clamp01(p - r)).toFixed(3); });
    };
  });

  // Constellation: the line traced star by star
  SC.constellation = lineScene('sc-stars', ({ svg, ws, W, H, base, env, fs, idx }) => {
    const n = ws.length, rand = rng(hash(idx + 11));
    for (let i = 0; i < 46; i++) sv('circle', { cx: rand() * W, cy: rand() * H, r: 0.4 + rand() * 1.1, class: 'dust', style: `animation-delay:-${(rand() * 4).toFixed(2)}s` }, svg);
    const per = Math.max(2, Math.min(5, Math.floor(W / (fs * 5))));
    const rows = Math.ceil(n / per);
    const pts = ws.map((w, i) => {
      const r = Math.floor(i / per), inRow = Math.min(per, n - r * per), k = i - r * per;
      const u = (k + 0.5) / inRow;
      return [W * (0.06 + 0.88 * u) + (rand() - 0.5) * fs, H * ((r + 0.5) / rows) - fs * 0.3 + (rand() - 0.5) * (H / rows) * 0.3];
    });
    const segs = pts.slice(1).map((p, i) => sv('path', { d: `M${pts[i]}L${p}`, class: 'seg', pathLength: 1 }, svg));
    const stars = ws.map((w, i) => {
      const [x, y] = pts[i];
      const g = sv('g', { class: 'star' }, svg);
      const r = fs * (0.16 + rand() * 0.08);
      sv('circle', { cx: x, cy: y, r: r * 2.6, class: 'aura' }, g);
      sv('path', { d: `M${x} ${y - r * 2}Q${x} ${y} ${x + r * 2} ${y}Q${x} ${y} ${x} ${y + r * 2}Q${x} ${y} ${x - r * 2} ${y}Q${x} ${y} ${x} ${y - r * 2}Z`, class: 'spark' }, g);
      const t = label(g, w.text, x, y + fs * 1.3, env.wordColor(base + i, 1));
      squeeze(t, (W * 0.88) / Math.min(per, n));
      clampLabel(t, W);
      return { g, start: w.start };
    });
    return (pos) => {
      stars.forEach((s) => toggleOn(s.g, pos >= s.start));
      segs.forEach((seg, i) => { seg.style.strokeDashoffset = (1 - clamp01((pos - stars[i].start) / Math.max(1, stars[i + 1].start - stars[i].start))).toFixed(3); });
    };
  });

  // Magnetic: a turning record of dots that snaps into the words as they are sung
  SC.magnetic = (root, env) => {
    root.classList.add('sc-magnetic');
    const canvas = mk('canvas', '', root);
    const ctx = canvas.getContext('2d');
    const probe = document.createElement('canvas');
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    const changed = watcher(env);
    let dots = [], last = 0, spin = 0, k = 1;
    function layout(idx, W, H) {
      const S = env.S();
      probe.width = Math.round(W); probe.height = Math.round(H);
      const ws = lineWords(env.L, idx);
      const base = lineWordOffset(env.L, idx);
      let fs = Math.min(S.fontSize * 1.75, H * 0.3), rows;
      const font = () => `900 ${fs}px ${fontFor(S)}`;
      for (;;) { // wrap, shrinking until the line fits
        pctx.font = font();
        const space = pctx.measureText(' ').width * 1.2;
        rows = [[]];
        let x = 0;
        ws.forEach((w, i) => {
          const width = pctx.measureText(w.text).width;
          if (x && x + width > W * 0.94) { rows.push([]); x = 0; }
          rows[rows.length - 1].push({ w, i, x, width });
          x += width + space;
        });
        if (rows.length * fs * 1.05 <= H * 0.9 || fs < 14) break;
        fs *= 0.9;
      }
      pctx.clearRect(0, 0, W, H);
      pctx.font = font();
      pctx.textBaseline = 'middle';
      const boxes = [];
      rows.forEach((row, r) => {
        if (!row.length) return;
        const tail = row[row.length - 1];
        const off = (W - (tail.x + tail.width)) / 2;
        const y = H / 2 + (r - (rows.length - 1) / 2) * fs * 1.05;
        for (const item of row) {
          pctx.fillText(item.w.text, off + item.x, y);
          boxes.push({ x0: off + item.x, x1: off + item.x + item.width, y0: y - fs * 0.6, y1: y + fs * 0.6, start: item.w.start, seq: base + item.i });
        }
      });
      const data = pctx.getImageData(0, 0, probe.width, probe.height).data;
      const gap = Math.max(2, Math.round(fs / 22));
      const targets = [];
      for (const b of boxes) {
        for (let y = Math.max(0, b.y0 | 0); y < Math.min(probe.height, b.y1); y += gap) {
          for (let x = Math.max(0, b.x0 | 0); x < Math.min(probe.width, b.x1); x += gap) {
            if (data[(y * probe.width + x) * 4 + 3] > 140) targets.push({ x, y, start: b.start, col: env.wordColor(b.seq, 1) });
          }
        }
      }
      const rand = rng(hash(idx + 23));
      const radius = Math.min(W, H) * 0.46;
      dots = targets.map((t, i) => {
        const old = dots[i];
        const groove = 0.28 + 0.72 * Math.sqrt(rand());
        const d = { t, a: rand() * Math.PI * 2, r: radius * (Math.round(groove * 11) / 11), x: 0, y: 0, vx: 0, vy: 0, size: gap * (0.88 + rand() * 0.2) };
        d.x = old ? old.x : W / 2 + Math.cos(d.a) * d.r;
        d.y = old ? old.y : H / 2 + Math.sin(d.a) * d.r;
        return d;
      });
    }
    return {
      update(pos, now, idx) {
        const W = env.W(), H = env.H();
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
        last = now;
        const dpr = Math.min(window.devicePixelRatio || 1, env.perf().reducedEffects ? 1 : 1.75);
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); k = dpr; }
        if (changed(idx)) layout(idx, W, H);
        spin += dt * 0.5;
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const ease = 1 - Math.exp(-dt * 11);
        for (const d of dots) {
          const free = pos < d.t.start - 140;
          const tx = free ? W / 2 + Math.cos(d.a + spin) * d.r : d.t.x;
          const ty = free ? H / 2 + Math.sin(d.a + spin) * d.r : d.t.y;
          d.x += (tx - d.x) * ease;
          d.y += (ty - d.y) * ease;
          ctx.globalAlpha = free ? 0.3 : 1;
          ctx.fillStyle = free ? 'rgb(255,255,255)' : d.t.col;
          ctx.fillRect(d.x - d.size / 2, d.y - d.size / 2, d.size, d.size);
        }
        ctx.globalAlpha = 1;
      },
    };
  };

  // ======================================================================
  // Disc Orbit (half spinning disc on screen edge + curved outer lyrics)
  // ======================================================================
  SC.halfDisc = (root, env) => {
    root.classList.add('sc-halfdisc');
    const canvas = mk('canvas', '', root);
    const ctx = canvas.getContext('2d');
    let cw = 0, ch = 0, scale = 1, discAng = 0, lastNow = 0, spin = 0;
    let slide = 0, lastIdx = -999;

    function drawArcLine(opts) {
      const { cx, cy, radius, textItems, side, baseAngle, alpha, activeWi, fs, fontSpec, lineWordBase, glowCol, lowFx } = opts;
      if (!textItems.length || alpha <= 0.01) return;
      ctx.save();
      ctx.font = fontSpec;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      // Measure angular width of every character along the circle
      const spaceW = fs * 0.34;
      const charEntries = [];
      let totalArc = 0;
      for (let wi = 0; wi < textItems.length; wi++) {
        const w = textItems[wi];
        if (wi > 0) totalArc += spaceW / radius;
        const seq = lineWordBase + wi;
        for (let ci = 0; ci < w.text.length; ci++) {
          const chStr = w.text[ci];
          const cwPx = ctx.measureText(chStr).width;
          const dAng = (cwPx * 1.03) / radius;
          charEntries.push({
            chStr,
            dAng,
            aOffset: totalArc + dAng * 0.5,
            wi,
            seq,
          });
          totalArc += dAng;
        }
      }

      // Split into 2 concentric outer rings if line exceeds ~130 degrees
      const maxArc = 2.25;
      let chunks = [charEntries];
      if (totalArc > maxArc && textItems.length > 2) {
        const midWord = Math.ceil(textItems.length / 2);
        const c1 = [], c2 = [];
        for (const e of charEntries) (e.wi < midWord ? c1 : c2).push(e);
        chunks = [c1, c2];
      }

      chunks.forEach((chunk, ri) => {
        if (!chunk.length) return;
        const rUse = radius + ri * fs * 1.34;
        // Re-compute tight angular spacing on this ring
        let span = 0;
        const placed = [];
        let prevWi = chunk[0].wi;
        for (const e of chunk) {
          if (e.wi !== prevWi) { span += spaceW / rUse; prevWi = e.wi; }
          const cwPx = ctx.measureText(e.chStr).width;
          const da = (cwPx * 1.04) / rUse;
          placed.push({ ...e, a: span + da * 0.5 });
          span += da;
        }
        const halfSpan = span * 0.5;
        // For left-docked disc (right semicircle): angle runs clockwise (-PI/2 .. +PI/2), chars face outward upright
        // For right-docked disc (left semicircle): angle runs counter-clockwise (3PI/2 .. PI/2), chars stay upright
        for (const p of placed) {
          const isHot = p.wi === activeWi;
          const isSung = activeWi >= 0 ? p.wi <= activeWi : false;
          const charAlpha = alpha * (activeWi >= 0 ? (isHot ? 1 : isSung ? 0.88 : 0.44) : 1);
          const col = getWordCol(env, p.seq, charAlpha);
          const theta = side === 'right'
            ? (Math.PI - baseAngle) + (halfSpan - p.a)
            : baseAngle - halfSpan + p.a;
          const px = cx + Math.cos(theta) * rUse;
          const py = cy + Math.sin(theta) * rUse;

          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(side === 'right' ? theta - Math.PI : theta);
          // Rotate tangent text upright so words read top-to-bottom along both left & right discs
          ctx.rotate(side === 'right' ? -Math.PI / 2 : Math.PI / 2);
          ctx.fillStyle = col;
          if (isHot && !lowFx) {
            ctx.shadowColor = glowCol;
            ctx.shadowBlur = 14 * scale;
          }
          ctx.fillText(p.chStr, 0, 0);
          ctx.restore();
        }
      });

      ctx.restore();
      return chunks.length;
    }

    return {
      update(pos, now, idx) {
        const S = env.S(), W = env.W(), H = env.H();
        const perf = env.perf ? env.perf() : { reducedEffects: false };
        const lowFx = !!perf.reducedEffects;
        const dpr = Math.min(window.devicePixelRatio || 1, lowFx ? 1 : 1.75);
        scale = dpr;
        const nw = Math.max(80, Math.round(W * dpr));
        const nh = Math.max(80, Math.round(H * dpr));
        if (nw !== cw || nh !== ch) { cw = nw; ch = nh; canvas.width = cw; canvas.height = ch; }

        const dt = lastNow ? Math.min(0.1, Math.max(0.001, (now - lastNow) / 1000)) : 0.016;
        lastNow = now;
        const m = env.media();
        const playing = !!(m && m.playing) || !!env.demo;
        const targetSpin = playing ? 0.85 : 0;
        spin += (targetSpin - spin) * Math.min(1, dt * 2.5);
        discAng = (discAng + spin * dt) % (Math.PI * 2);

        if (idx !== lastIdx) {
          slide = idx > lastIdx ? 1 : -1;
          lastIdx = idx;
        }
        slide *= Math.exp(-dt * 6.5);

        const cols = env.colors ? env.colors() : { c1: '#7c5cff', c2: '#ff4fa3', glow: 'rgba(124,92,255,0.55)' };
        const side = S.halfDiscSide === 'right' ? 'right' : 'left';
        const beat = env.level ? env.level() : 0;
        const fxScale = S.effectScale || 1;
        const cx = side === 'right' ? cw : 0;
        const cy = ch * 0.5;
        const discR = Math.max(62 * dpr, Math.min(ch * 0.34, cw * 0.42));
        const fs = Math.max(14 * dpr, Math.min(S.fontSize * dpr * 0.96, ch * 0.14));
        const weight = S.bold ? 800 : 600;
        const fontSpec = `${weight} ${fs.toFixed(1)}px ${fontFor(S)}`;

        ctx.clearRect(0, 0, cw, ch);

        // Glowing rim halo behind half disc
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const haloR = discR * (1.28 + beat * 0.22 * Math.min(2, fxScale));
        const hg = ctx.createRadialGradient(cx, cy, discR * 0.72, cx, cy, haloR);
        hg.addColorStop(0, cols.glow);
        hg.addColorStop(0.45, cols.c1);
        hg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.45 + beat * 0.38;
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Draw spinning half disc clipped cleanly at canvas edge
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(discAng);
        const art = env.artImg ? env.artImg() : null;

        // Vinyl disc body
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.fillStyle = '#0e0f15';
        ctx.fill();

        if (art && art.complete && art.naturalWidth > 0 && S.discStyle === 'picture') {
          ctx.save();
          ctx.clip();
          ctx.drawImage(art, -discR, -discR, discR * 2, discR * 2);
          ctx.restore();
        } else {
          // Grooves
          for (let r = discR * 0.46; r < discR * 0.98; r += Math.max(3, discR * 0.032)) {
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255,255,255,0.065)';
            ctx.lineWidth = Math.max(1, dpr * 0.8);
            ctx.stroke();
          }
        }

        // Conic sheen highlight
        const sg = ctx.createLinearGradient(-discR, -discR, discR, discR);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.45, 'rgba(255,255,255,0.14)');
        sg.addColorStop(0.55, 'rgba(255,255,255,0.03)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.fill();

        // Center album label
        const lr = discR * 0.4;
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, lr, 0, Math.PI * 2);
        ctx.clip();
        if (art && art.complete && art.naturalWidth > 0) {
          ctx.drawImage(art, -lr, -lr, lr * 2, lr * 2);
        } else {
          const lg = ctx.createLinearGradient(-lr, -lr, lr, lr);
          lg.addColorStop(0, cols.c1);
          lg.addColorStop(1, cols.c2);
          ctx.fillStyle = lg;
          ctx.fillRect(-lr, -lr, lr * 2, lr * 2);
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = Math.max(1.5, 2 * dpr);
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Orbiting lyrics STRICTLY OUTSIDE the disc circumference
        const rText = discR + Math.max(24 * dpr, fs * 0.88);
        const curWords = idx >= 0 ? lineWords(env.L, idx) : [];
        let activeWi = -1;
        for (let i = 0; i < curWords.length; i++) if (pos >= curWords[i].start) activeWi = i;

        // Ambient orbital guide ring
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.lineWidth = dpr;
        ctx.setLineDash([4 * dpr, 7 * dpr]);
        ctx.beginPath();
        ctx.arc(cx, cy, rText, side === 'right' ? Math.PI * 0.55 : -Math.PI * 0.45, side === 'right' ? Math.PI * 1.45 : Math.PI * 0.45);
        ctx.stroke();
        ctx.restore();

        // Draw active line centered at angle 0, then place next-line preview strictly outside active rings
        const activeRings = drawArcLine({
          cx, cy, radius: rText,
          textItems: curWords,
          side,
          baseAngle: slide * 0.28,
          alpha: 1,
          activeWi,
          fs,
          fontSpec,
          lineWordBase: lineWordOffset(env.L, idx),
          glowCol: cols.glow,
          lowFx,
        }) || 1;

        const nextWords = idx + 1 < env.L.length ? lineWords(env.L, idx + 1) : [];
        const nextRadius = rText + activeRings * fs * 1.38 + fs * 0.35;
        const maxFitR = Math.min(cw - 18 * dpr, ch * 0.49);
        if (nextWords.length && nextRadius + fs * 0.5 < maxFitR) {
          const nextFs = fs * 0.66;
          drawArcLine({
            cx, cy, radius: nextRadius,
            textItems: nextWords.slice(0, 6),
            side,
            baseAngle: 0.08 + slide * 0.16,
            alpha: 0.34,
            activeWi: -1,
            fs: nextFs,
            fontSpec: `${weight} ${nextFs.toFixed(1)}px ${fontFor(S)}`,
            lineWordBase: lineWordOffset(env.L, idx + 1),
            glowCol: cols.glow,
            lowFx: true,
          });
        }
      },
    };
  };


  // Ribbons: the line rides a broad silk ribbon woven from fine strands
  SC.ribbons = (root, env) => {
    root.classList.add('sc-ribbons');
    const canvas = mk('canvas', '', root);
    const ctx = canvas.getContext('2d');
    let phase = 0, last = 0, curIdx = -9, born = 0;
    return {
      update(pos, now, idx) {
        const S = env.S(), W = env.W(), H = env.H();
        const low = env.perf().reducedEffects;
        const k = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.75);
        if (canvas.width !== Math.round(W * k) || canvas.height !== Math.round(H * k)) { canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); }
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
        last = now;
        const level = env.level();
        const fx = Math.min(2, S.effectScale || 1);
        phase += dt * (0.55 + level * 1.6 * fx);
        if (idx !== curIdx) { curIdx = idx; born = now; }
        const col = env.colors();
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.clearRect(0, 0, W, H);
        const curve = (u, t, lane) => H * (0.5 + lane) + Math.sin(u * 4.4 + t) * H * (0.09 + level * 0.05 * fx) + Math.sin(u * 2.1 - t * 0.6) * H * 0.05;
        const fs = Math.max(14, Math.min(S.fontSize * 1.15, H * 0.2, W * 0.07));
        const band = fs * 1.9;
        const strands = low ? 14 : 30;
        const fade = ctx.createLinearGradient(0, 0, W, 0);
        fade.addColorStop(0, 'rgba(0,0,0,0)');
        fade.addColorStop(0.18, col.c1);
        fade.addColorStop(0.55, col.c2);
        fade.addColorStop(0.84, col.c1);
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = fade;
        ctx.globalCompositeOperation = 'lighter';
        for (let s = 0; s < strands; s++) {
          const v = s / (strands - 1) - 0.5; // across the ribbon
          ctx.beginPath();
          for (let i = 0; i <= 48; i++) {
            const u = i / 48;
            const twist = Math.cos(u * 3.3 - phase * 0.8); // where the ribbon turns over it pinches
            const y = curve(u, phase, 0) + v * band * (0.45 + 0.55 * twist) * 1.25;
            if (i) ctx.lineTo(u * W, y); else ctx.moveTo(u * W, y);
          }
          ctx.lineWidth = band / strands + 0.6;
          ctx.globalAlpha = 0.1 + 0.3 * Math.pow(Math.abs(Math.sin(v * 5 + phase * 0.5)), 3);
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';

        const draw = (i, lane, size, alpha, live) => {
          const ws = lineWords(env.L, i);
          if (!ws.length) return;
          let px = size;
          const set = () => { ctx.font = `${S.bold ? 800 : 600} ${px}px ${fontFor(S)}`; };
          set();
          const text = ws.map((w) => w.text).join(' ');
          const full = ctx.measureText(text).width;
          if (full > W * 0.86) { px *= (W * 0.86) / full; set(); }
          const space = ctx.measureText(' ').width;
          let x = (W - ctx.measureText(text).width) / 2;
          const base = lineWordOffset(env.L, i);
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'center';
          ctx.shadowColor = 'rgba(0,0,0,0.75)';
          ctx.shadowBlur = 8;
          ws.forEach((w, n) => {
            const sung = !live || pos >= w.start;
            ctx.fillStyle = sung ? env.wordColor(base + n, 1) : 'rgb(255,255,255)';
            ctx.globalAlpha = alpha * (sung ? 1 : 0.34);
            for (const ch of w.text) {
              const cw = ctx.measureText(ch).width;
              const u = (x + cw / 2) / W;
              const slope = Math.atan2((curve(u + 0.01, phase, lane) - curve(u - 0.01, phase, lane)), W * 0.02);
              ctx.save();
              ctx.translate(x + cw / 2, curve(u, phase, lane));
              ctx.rotate(slope);
              ctx.fillText(ch, 0, 0);
              ctx.restore();
              x += cw;
            }
            x += space;
          });
          ctx.shadowBlur = 0;
        };
        const enter = easeOutCubic(clamp01((now - born) / 420));
        if (idx > 0) draw(idx - 1, -0.32, fs * 0.6, 0.42 * enter, false);
        if (idx >= 0) draw(idx, 0, fs, enter, true);
        if (idx + 1 < env.L.length) draw(idx + 1, 0.32, fs * 0.6, 0.3 * enter, false);
        ctx.globalAlpha = 1;
      },
    };
  };

  // Messages: a bubble for every line, filling all the way to the top with realistic 1-3 message bursts
  const NAMES = ['Maya Chen', 'Leo Park', 'Ava Torres', 'Noah Kim', 'Zoe Alvarez', 'Ethan Cole', 'Mia Rossi', 'Luca Bennett', 'Ivy Nakamura', 'Omar Haddad'];
  const HUES = ['#ff6b6b', '#ffa94d', '#51cf66', '#339af0', '#845ef7', '#f06595', '#20c997', '#fcc419'];
  const nativeSize = (S, lo, hi, k) => Math.max(lo, Math.min(Math.max(hi, 68), S.fontSize * k));
  const theme = (root, S) => { const d = S.nativeTheme !== 'light'; if (root.classList.contains('dark') !== d) root.classList.toggle('dark', d); };

  SC.chat = (root, env) => {
    root.classList.add('sc-native', 'sc-chat');
    const head = mk('div', 'chead', root);
    const av = mk('div', 'cav', head, '♪');
    const name = mk('div', 'cname', head);
    const thread = mk('div', 'cthread', root);
    const typing = mk('div', 'bub in tail typing', thread);
    for (let k = 0; k < 3; k++) mk('i', '', typing);
    typing.style.display = 'none';

    // Deterministic seeded burst sequence (62% 1-msg, 26% 2-msg, 12% 3-msg bursts)
    let seed = (env.L.length * 2654435761 + 17) >>> 0;
    for (let i = 0; i < Math.min(env.L.length, 12); i++) {
      const t = (env.L[i] && env.L[i].text) || '';
      for (let k = 0; k < Math.min(t.length, 16); k++) seed = (Math.imul(seed, 31) + t.charCodeAt(k)) >>> 0;
    }
    const rand = rng(seed);
    const sides = new Array(env.L.length);
    let curSide = 'out';
    let rem = 0;
    for (let i = 0; i < env.L.length; i++) {
      if (!env.L[i] || !env.L[i].text) { sides[i] = curSide; continue; }
      if (rem <= 0) {
        const u = rand();
        rem = u < 0.62 ? 1 : u < 0.88 ? 2 : 3;
        curSide = curSide === 'in' ? 'out' : 'in';
      }
      sides[i] = curSide;
      rem--;
    }
    const side = (i) => sides[i] || 'in';

    const els = new Map();
    const shown = []; // rendered lyric indices in ascending order
    let curIdx = -9, lastName = '', lastSig = '', lastTypingSig = '';

    function makeBub(i, beforeEl, animate) {
      const b = mk('div', 'bub ' + side(i), null, env.L[i].text);
      thread.insertBefore(b, beforeEl);
      els.set(i, b);
      if (animate) {
        b.classList.add('pre');
        requestAnimationFrame(() => requestAnimationFrame(() => b.classList.remove('pre')));
      }
      return b;
    }

    function fillAndPrune(fs, maxIdx) {
      const availH = thread.clientHeight || Math.max(80, env.H() - (head.offsetHeight || fs * 4.5));
      const gap = parseFloat(getComputedStyle(thread).rowGap || getComputedStyle(thread).gap) || 0;
      const targetH = availH + 96;
      let usedH = 0;
      for (let p = 0; p < shown.length; p++) {
        usedH += els.get(shown[p]).offsetHeight + (p > 0 ? gap : 0);
      }

      // Backfill older lines up to the top of the thread container
      let scan = shown.length ? shown[0] - 1 : Math.min(maxIdx, env.L.length - 1);
      while (scan >= 0 && usedH < targetH && shown.length < 60) {
        if (env.L[scan] && env.L[scan].text) {
          const anchor = shown.length ? els.get(shown[0]) : typing;
          const b = makeBub(scan, anchor, false);
          shown.unshift(scan);
          usedH += b.offsetHeight + (shown.length > 1 ? gap : 0);
        }
        scan--;
      }

      // Trim far-offscreen top bubbles to keep DOM lean
      while (shown.length > 2) {
        const oldestIdx = shown[0];
        const oldest = els.get(oldestIdx);
        const dropH = oldest.offsetHeight + gap;
        if (usedH - dropH > availH + 160) {
          shown.shift();
          oldest.remove();
          els.delete(oldestIdx);
          usedH -= dropH;
        } else {
          break;
        }
      }
    }

    function applyGrouping(showTyping, nxtSide) {
      for (let p = 0; p < shown.length; p++) {
        const i = shown[p], b = els.get(i), s = side(i);
        const prevSame = p > 0 && side(shown[p - 1]) === s;
        const nextSame = p < shown.length - 1 ? side(shown[p + 1]) === s : (showTyping && nxtSide === s);
        b.classList.toggle('same', prevSame);
        b.classList.toggle('tail', !nextSame);
      }
    }

    return {
      update(pos, now, idx) {
        const S = env.S(), m = env.media();
        theme(root, S);
        const nm = (m && m.artist) || 'Halo';
        if (nm !== lastName) { lastName = nm; name.textContent = nm; av.textContent = nm.trim().charAt(0).toUpperCase() || '♪'; }
        const fs = nativeSize(S, 13, 26, 0.5);
        root.style.fontSize = fs.toFixed(1) + 'px';

        let nxt = -1;
        for (let j = idx + 1; j < env.L.length && j < idx + 4; j++) if (env.L[j] && env.L[j].text) { nxt = j; break; }
        const showTyping = nxt >= 0 && pos > env.L[nxt].t - 1100;
        const nxtSide = nxt >= 0 ? side(nxt) : 'in';
        const typingSig = showTyping ? nxtSide : '';
        const typingChanged = typingSig !== lastTypingSig;
        if (typingChanged) {
          lastTypingSig = typingSig;
          typing.style.display = showTyping ? '' : 'none';
          if (showTyping) typing.className = 'bub typing tail ' + nxtSide;
        }

        const sig = `${idx}|${env.W()}|${env.H()}|${fs.toFixed(1)}`;
        if (idx !== curIdx || sig !== lastSig) {
          const inc = idx !== curIdx && curIdx >= -1 && idx > curIdx && idx - curIdx <= 3;
          if (idx !== curIdx && !inc) {
            for (const b of els.values()) b.remove();
            els.clear();
            shown.length = 0;
          }
          if (inc) {
            for (let i = curIdx + 1; i <= idx; i++) {
              if (env.L[i] && env.L[i].text && !els.has(i)) {
                makeBub(i, typing, true);
                shown.push(i);
              }
            }
          }
          curIdx = idx;
          lastSig = sig;
          if (idx >= 0) fillAndPrune(fs, idx);
          applyGrouping(showTyping, nxtSide);
        } else if (typingChanged) {
          applyGrouping(showTyping, nxtSide);
        }
      },
    };
  };

  // Payments: a run of payments, one for every line
  SC.money = (root, env) => {
    root.classList.add('sc-native', 'sc-money');
    const head = mk('div', 'mhead', root);
    mk('div', 'mtitle', head, 'Activity');
    const bal = mk('div', 'mbal', head);
    const list = mk('div', 'mlist', root);
    const amt = (i) => 1 + (hash(i * 31 + 7) % 49900) / 100;
    const cumAt = [];
    let run = 1000;
    for (let i = 0; i < env.L.length; i++) { if (env.L[i].text) run += amt(i); cumAt[i] = run; }
    const els = new Map();
    let curIdx = -9, shown = 1000, lastNow = 0, lastFs = '', lastBal = '';
    const fmt = (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    function row(i, animate) {
      const h = hash(i * 17 + 3);
      const nm = NAMES[h % NAMES.length];
      const r = mk('div', 'prow', null);
      const av = mk('div', 'pav', r, nm.charAt(0));
      av.style.background = HUES[h % HUES.length];
      const mid = mk('div', 'pmid', r);
      mk('div', 'pname', mid, nm);
      mk('div', 'pnote', mid, env.L[i].text);
      const right = mk('div', 'pright', r);
      mk('div', 'pamt', right, '+' + fmt(amt(i)));
      mk('div', 'psub', right, 'Received');
      list.insertBefore(r, list.firstChild);
      els.set(i, r);
      if (animate) { r.classList.add('pre'); requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove('pre'))); }
    }
    return {
      update(pos, now, idx) {
        const S = env.S();
        theme(root, S);
        const fs = nativeSize(S, 13, 26, 0.5).toFixed(1) + 'px';
        if (fs !== lastFs) { lastFs = fs; root.style.fontSize = fs; }
        if (idx !== curIdx) {
          const inc = idx === curIdx + 1;
          if (!inc) { for (const r of els.values()) r.remove(); els.clear(); }
          const keep = [];
          for (let i = idx; i >= 0 && keep.length < 5; i--) if (env.L[i] && env.L[i].text) keep.push(i);
          for (const [i, r] of els) if (!keep.includes(i)) { r.remove(); els.delete(i); }
          for (const i of keep.slice().reverse()) if (!els.has(i)) row(i, inc);
          curIdx = idx;
          keep.forEach((i, d) => { els.get(i).style.setProperty('--d', d); els.get(i).classList.toggle('now', d === 0); });
        }
        const dt = lastNow ? Math.min(0.1, Math.max(0, (now - lastNow) / 1000)) : 0.016;
        lastNow = now;
        const target = idx >= 0 ? cumAt[idx] : 1000;
        shown += (target - shown) * (1 - Math.exp(-dt * 7.5));
        if (Math.abs(target - shown) < 0.01) shown = target;
        const balTxt = fmt(shown);
        if (balTxt !== lastBal) { lastBal = balTxt; bal.textContent = balTxt; }
      },
    };
  };

  // Map: a walk across the city, with a pin for every line
  SC.map = (root, env) => {
    root.classList.add('sc-native', 'sc-map');
    const bg = mk('div', 'mbg', root);
    const layer = mk('div', 'mlayer', root);
    const under = mk('div', 'munder', layer);            // parks and diagonal avenues, always beneath the route
    const svg = sv('svg', { width: 1, height: 1 }, layer);
    svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;z-index:1';
    const casing = sv('path', { class: 'rcase', fill: 'none' }, svg);
    const route = sv('path', { class: 'rline', fill: 'none' }, svg);
    const meas = sv('path', { fill: 'none', stroke: 'none' }, svg);
    const me = mk('div', 'me', layer);
    mk('div', 'chip top', root, '📍 San Francisco');
    const chipBot = mk('div', 'chip bot', root);

    // the walk: every stop turns by a random angle, so the route wanders instead of following the grid
    const P = [];
    function pt(i) {
      while (P.length <= i) {
        const k = P.length;
        if (k === 0) { P.push({ x: 0, y: 0, a: 0.25 }); continue; }
        const p = P[k - 1], r = rng(hash(k * 7919 + 17));
        let a = p.a + (r() - 0.5) * 2.6;                      // up to +-75 degrees at every stop
        a += Math.sin(k * 0.55) * 0.18;                       // slow drift so it does not spiral
        const len = 150 + r() * 140;
        P.push({ x: p.x + Math.cos(a) * len, y: p.y + Math.sin(a) * len * 0.8, a });
      }
      return P[i];
    }
    function pathTo(from, to) {
      const pts = [];
      for (let i = from; i <= to; i++) pts.push(pt(i));
      if (pts.length === 1) return `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2];
      let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 1; i < pts.length - 1; i++) {
        const m1 = mid(pts[i - 1], pts[i]), m2 = mid(pts[i], pts[i + 1]);
        d += ` L${m1[0].toFixed(1)} ${m1[1].toFixed(1)} Q${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${m2[0].toFixed(1)} ${m2[1].toFixed(1)}`;
      }
      const last = pts[pts.length - 1];
      return d + ` L${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    }

    const pins = new Map(), decor = [];
    let curIdx = -9, cam = null, lastNow = 0, lenBefore = 0, lenTotal = 0;
    let lastFs = '', lastDash = '', lastMeTf = '', lastChip = '', lastLayerTf = '', lastBgPos = '';
    function addDecor(kind, x, y, r) {
      const el = mk('div', kind, under);
      if (kind === 'park') {
        const w = 70 + r() * 110, h = 60 + r() * 90;
        el.style.cssText = `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;border-radius:${8 + r() * 30}px;transform:rotate(${((r() - 0.5) * 50).toFixed(1)}deg)`;
      } else {                                                // a long diagonal avenue
        const ang = (r() - 0.5) * 120;
        el.style.cssText = `left:${x - 1100}px;top:${y - 7}px;width:2200px;transform:rotate(${ang.toFixed(1)}deg)`;
      }
      decor.push(el);
      if (decor.length > 46) decor.shift().remove();
    }
    function placePin(i, animate) {
      const p = pt(i);
      const el = mk('div', 'pin' + (animate ? ' drop' : ''), layer);
      el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      mk('div', 'pdrop', el);
      mk('div', 'pcard', el, env.L[i].text);
      pins.set(i, el);
    }
    return {
      update(pos, now, idx) {
        const S = env.S(), W = env.W(), H = env.H();
        theme(root, S);
        const fs = nativeSize(S, 13, 24, 0.5).toFixed(1) + 'px';
        if (fs !== lastFs) { lastFs = fs; root.style.fontSize = fs; }
        const ci = Math.max(0, idx);
        if (idx !== curIdx) {
          lastDash = '';
          lastMeTf = '';
          const inc = idx === curIdx + 1;
          curIdx = idx;
          if (!inc) { for (const e of pins.values()) e.remove(); pins.clear(); for (const e of decor) e.remove(); decor.length = 0; cam = null; }
          for (let i = Math.max(0, ci - 4); i <= ci; i++) {
            if (!pins.has(i) && env.L[i] && env.L[i].text) placePin(i, inc && i === ci);
            if (!inc || i === ci) {
              const p = pt(i), r = rng(hash(i * 977 + 11));
              for (let k = 0; k < 2; k++) if (r() < 0.6) {
                const ang = r() * Math.PI * 2, dist = 90 + r() * 260;
                addDecor('park', p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, r);
              }
              if (r() < 0.35) addDecor("ave", p.x + (r() - 0.5) * 300, p.y + (r() - 0.5) * 300, r);
            }
          }
          for (const [i, e] of pins) if (i < ci - 4 || i > ci) { e.remove(); pins.delete(i); }
          for (const [i, e] of pins) e.classList.toggle('on', i === ci);
          const from = Math.max(0, ci - 10);
          const dFull = pathTo(from, ci);
          casing.setAttribute('d', dFull); route.setAttribute('d', dFull);
          lenTotal = route.getTotalLength();
          meas.setAttribute('d', ci > from ? pathTo(from, ci - 1) : dFull);
          lenBefore = ci > from ? meas.getTotalLength() : 0;
          for (const p of [casing, route]) p.style.strokeDasharray = `${lenTotal + 1} ${lenTotal + 40}`;
        }
        // walk along the final leg
        const line = env.L[ci];
        const nextT = env.L[ci + 1] ? env.L[ci + 1].t : (line ? line.t + 4000 : 0);
        const frac = idx < 0 || !line ? 1 : smooth(clamp01((pos - line.t) / Math.min(1500, Math.max(600, (nextT - line.t) * 0.7))));
        const drawn = ci === 0 ? 0 : lenBefore + frac * (lenTotal - lenBefore);
        const dash = (lenTotal - drawn + 0.5).toFixed(1);
        if (dash !== lastDash) {
          lastDash = dash;
          casing.style.strokeDashoffset = route.style.strokeDashoffset = dash;
          const wp = lenTotal > 0 ? route.getPointAtLength(Math.min(lenTotal, drawn)) : pt(ci);
          const meTf = `translate3d(${wp.x.toFixed(1)}px,${wp.y.toFixed(1)}px,0)`;
          if (meTf !== lastMeTf) { lastMeTf = meTf; me.style.transform = meTf; }
          const chipTxt = '🚶 ' + Math.max(1, Math.round(drawn / 90)) + ' min · ' + (drawn / 900).toFixed(1) + ' mi';
          if (chipTxt !== lastChip) { lastChip = chipTxt; chipBot.textContent = chipTxt; }
        }
        // camera follows
        const b = pt(ci);
        const tx = b.x - W * 0.5, ty = b.y - H * 0.66;
        const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
        if (!cam) cam = { x: tx, y: ty }; else { const k = 1 - Math.exp(-dt * 3.2); cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; }
        const cx = (-cam.x).toFixed(1), cy = (-cam.y).toFixed(1);
        const ltf = `translate3d(${cx}px,${cy}px,0)`;
        if (ltf !== lastLayerTf) { lastLayerTf = ltf; layer.style.transform = ltf; }
        const bpos = `${cx}px ${cy}px`;
        if (bpos !== lastBgPos) { lastBgPos = bpos; bg.style.backgroundPosition = bpos; }
      },
    };
  };

  // Notifications: lock-screen cards, stacks and widgets
  SC.notify = (root, env) => {
    root.classList.add('sc-native', 'sc-notify');
    const clock = mk('div', 'nclock', root);
    const ntime = mk('div', 'ntime', clock);
    const ndate = mk('div', 'ndate', clock);
    const stack = mk('div', 'nstack', root);
    const widgets = mk('div', 'nwidgets', root);
    const wm = mk('div', 'nw music', widgets);
    const wmTop = mk('div', 'wtop', wm);
    mk('span', 'wico', wmTop, '♪');
    const wmTxt = mk('div', 'wtxt', wmTop);
    const wTitle = mk('b', '', wmTxt); const wArtist = mk('span', '', wmTxt);
    const wBar = mk('div', 'wbar', wm); const wFill = mk('i', '', wBar);
    mk('div', 'wctl', wm, '⏮︎   ⏸︎   ⏭︎');
    const wd = mk('div', 'nw date', widgets);
    const wdDay = mk('span', '', wd); const wdNum = mk('b', '', wd);
    const wr = mk('div', 'nw ring', widgets);
    mk('div', 'rg', wr); mk('span', '', wr, '82%');
    const APPS = [
      ['Messages', '💬', 'linear-gradient(#5bf675,#0ebe2b)', true],
      ['Mail', '✉️', 'linear-gradient(#4aa8ff,#0a6cf5)', true],
      ['Music', '🎵', 'linear-gradient(#ff6b8a,#fa233b)', false],
      ['Reminders', '✅', 'linear-gradient(#ffb84a,#ff8a00)', false],
      ['Notes', '📝', 'linear-gradient(#ffe66d,#ffc400)', false],
      ['Photos', '🌸', 'linear-gradient(#ff9ecd,#9b7bff)', false],
    ];
    const cards = new Map();
    let curIdx = -9, lastMin = '', lastClockAt = -10000;
    let lastFs = '', lastTitle = '', lastArtist = '', lastFillW = '', lastHeightSig = '';
    function card(i, animate) {
      const h = hash(i * 23 + 5), app = APPS[h % APPS.length];
      const c = mk('div', 'ncard', stack);
      const ic = mk('div', 'nico', c, app[1]); ic.style.background = app[2];
      const tx = mk('div', 'ntx', c);
      const row = mk('div', 'nrow', tx);
      mk('b', '', row, app[3] ? NAMES[h % NAMES.length].split(' ')[0] : app[0]);
      mk('span', '', row, 'now');
      mk('div', 'nbody', tx, env.L[i].text);
      cards.set(i, c);
      if (animate) { c.classList.add('pre'); requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove('pre'))); }
    }
    return {
      update(pos, now, idx) {
        const S = env.S(), m = env.media();
        const fs = nativeSize(S, 13, 24, 0.5).toFixed(1) + 'px';
        if (fs !== lastFs) { lastFs = fs; root.style.fontSize = fs; }
        if (!lastMin || now - lastClockAt >= 1000) {
          lastClockAt = now;
          const d = new Date();
          const tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '');
          if (tm !== lastMin) {
            lastMin = tm; ntime.textContent = tm;
            ndate.textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
            wdDay.textContent = d.toLocaleDateString([], { weekday: 'short' });
            wdNum.textContent = String(d.getDate());
          }
        }
        const titleTxt = (m && m.title) || 'Nothing playing';
        const artistTxt = (m && m.artist) || '';
        if (titleTxt !== lastTitle) { lastTitle = titleTxt; wTitle.textContent = titleTxt; }
        if (artistTxt !== lastArtist) { lastArtist = artistTxt; wArtist.textContent = artistTxt; }
        const pr = m && m.durMs ? clamp01(pos / m.durMs) : clamp01((pos % 9000) / 9000);
        const fillW = (pr * 100).toFixed(1) + '%';
        if (fillW !== lastFillW) { lastFillW = fillW; wFill.style.width = fillW; }
        const idxChanged = idx !== curIdx;
        if (idxChanged) {
          const inc = idx === curIdx + 1;
          if (!inc) { for (const c of cards.values()) c.remove(); cards.clear(); }
          const keep = [];
          for (let i = idx; i >= 0 && keep.length < 3; i--) if (env.L[i] && env.L[i].text) keep.push(i);
          for (const [i, c] of cards) if (!keep.includes(i)) { c.remove(); cards.delete(i); }
          for (const i of keep.slice().reverse()) if (!cards.has(i)) card(i, inc);
          curIdx = idx;
          keep.forEach((i, k) => {
            const c = cards.get(i);
            c.style.setProperty('--k', k);
            c.style.zIndex = 10 - k;
            c.classList.toggle('back', k > 0);
          });
        }
        const heightSig = `${curIdx}|${env.W()}|${fs}`;
        if (idxChanged || heightSig !== lastHeightSig) {
          lastHeightSig = heightSig;
          const top = [...cards.entries()].sort((a, b) => b[0] - a[0])[0];
          const hh = top ? top[1].offsetHeight : 0;
          for (const c of cards.values()) c.style.setProperty('--h', hh + 'px');
        }
      },
    };
  };

  window.SC = SC;
  window.SceneKit = { lineWords, lineWordOffset, iconFor, hash, rng };
})();
