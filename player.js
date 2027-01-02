(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const api = window.player;
  const artCanvas = $('art'), edgeCanvas = $('edge');
  const actx = artCanvas.getContext('2d'), ectx = edgeCanvas.getContext('2d');
  const TOUR_VERSION = 1;

  let S = null, media = { none: true }, recvAt = 0, shapes = [], displays = [], windowDisplay = null;
  let img = null, artKey = '', albumColors = null, draw = null, drawSig = '';

  // ---------- audio: the player listens for itself, because the desktop overlay sleeps behind it ----------
  const NB = 64, bands = new Float32Array(NB);
  let analyser = null, freq = null, starting = false, level = 0, bass = 0;
  async function startAudio() {
    if (analyser || starting) return;
    starting = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach((t) => t.stop());
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error('no audio track');
      const ac = new AudioContext();
      const an = ac.createAnalyser();
      an.fftSize = 1024;
      an.smoothingTimeConstant = 0.7;
      const mute = ac.createGain();
      mute.gain.value = 0;
      ac.createMediaStreamSource(new MediaStream([track])).connect(an);
      an.connect(mute);
      mute.connect(ac.destination);
      await ac.resume();
      analyser = an;
      freq = new Uint8Array(an.frequencyBinCount);
      track.onended = () => { analyser = null; ac.close().catch(() => {}); };
    } catch (e) { console.log('audio capture failed:', e && e.message); }
    starting = false;
  }
  window.startAudio = startAudio; // the main process calls this with a user gesture

  function listen(t, dt) {
    const sync = S.audioReactive && analyser;
    if (sync) analyser.getByteFrequencyData(freq);
    const playing = media.playing && !media.none;
    let sum = 0;
    for (let i = 0; i < NB; i++) {
      let v = 0;
      if (sync) {
        const a = Math.floor(Math.pow(372, i / NB)), b = Math.max(a + 1, Math.floor(Math.pow(372, (i + 1) / NB)));
        for (let k = a; k < b && k < freq.length; k++) v = Math.max(v, freq[k] / 255);
      } else if (playing) v = 0.16 + 0.08 * Math.sin(t * 1.6 + i * 0.3);
      bands[i] = Math.max(v, bands[i] * Math.pow(0.86, dt * 60));
      sum += bands[i];
    }
    let low = 0;
    for (let i = 0; i < 6; i++) low += bands[i];
    bass = Math.max(low / 6 * (sync ? 1 : 0.6), bass * Math.pow(0.84, dt * 60));
    level = Math.max(sum / NB * 1.4, level * Math.pow(0.88, dt * 60));
  }

  // ---------- colours ----------
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  function pickColors(image) {
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    const scored = [];
    for (let i = 0; i < d.length; i += 4) {
      const max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]);
      scored.push({ c: [d[i], d[i + 1], d[i + 2]], w: (max - min) * max });
    }
    scored.sort((a, b) => b.w - a.w);
    if (!scored[0] || scored[0].w < 2500) return [[225, 225, 255], [140, 150, 210]];
    const boost = (col) => { const m = Math.max(...col, 1); return col.map((v) => Math.round((v * 255) / m)); };
    const first = scored[0].c;
    const second = scored.slice(0, 200).find((s) => Math.abs(s.c[0] - first[0]) + Math.abs(s.c[1] - first[1]) + Math.abs(s.c[2] - first[2]) > 120);
    return [boost(first), boost(second ? second.c : [first[2], first[0], first[1]])];
  }
  const colors = () => (S.useAlbum && albumColors ? albumColors : [hex(S.primary), hex(S.secondary)]);

  // ---------- drawing ----------
  function size(canvas, scale) {
    const w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (!S || document.hidden) return;
    const cap = media.playing ? (S.fpsCap === 0 ? 60 : Math.min(S.fpsCap, 60)) : 20;
    if (now - last < 1000 / cap - 4) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = now / 1000;
    listen(t, dt);

    size(artCanvas, Math.min(window.devicePixelRatio || 1, 2)); // draw at the screen's real pixels
    const sig = [artKey, S.playerStyle, artCanvas.width, artCanvas.height, media.title, media.artist].join('|');
    if (img && sig !== drawSig && artCanvas.width > 1) {
      drawSig = sig;
      draw = window.HaloCovers.create(S.playerStyle, img, artCanvas.width, artCanvas.height, media);
    }
    actx.imageSmoothingQuality = 'high';
    actx.fillStyle = '#05060a';
    actx.fillRect(0, 0, artCanvas.width, artCanvas.height);
    if (img && draw && !media.none) draw(actx, t, level, bass);

    size(edgeCanvas, 1);
    ectx.clearRect(0, 0, edgeCanvas.width, edgeCanvas.height);
    if (S.glow) {
      const [p, s] = colors();
      ectx.save();
      window.HaloEffects.drawGlowShape(ectx, innerWidth, innerHeight, {
        S, now, dt, level, bass, curP: p, curS: s, vis: 1, bands, NB, fxScale: S.effectScale || 1, lowFx: !!S.reducedEffects, sc: 1,
      });
      ectx.restore();
    }
    progress();
  }

  // ---------- transport ----------
  const position = () => (media.none ? 0 : Math.min(media.durMs || Infinity, (media.posMs || 0) + (media.playing ? performance.now() - recvAt : 0)));
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  let lastClock = '';
  function progress() {
    const pos = position(), dur = media.durMs || 0;
    $('bar').querySelector('i').style.width = dur ? `${(pos / dur) * 100}%` : '0';
    const text = clock(pos);
    if (text !== lastClock) { lastClock = text; $('tNow').textContent = text; $('tEnd').textContent = clock(dur); }
  }
  document.querySelectorAll('[data-ctl]').forEach((b) => b.addEventListener('click', () => api.act('control', b.dataset.ctl)));
  $('bar').addEventListener('click', (e) => {
    const r = $('bar').getBoundingClientRect();
    if (media.durMs) api.act('seek', Math.round(((e.clientX - r.left) / r.width) * media.durMs));
  });

  // ---------- controls ----------
  const pops = ['covers', 'light', 'screens'];
  function openPop(id) {
    for (const p of pops) $(p).classList.toggle('open', p === id && !$(p).classList.contains('open'));
    document.querySelectorAll('[data-pop]').forEach((b) => b.setAttribute('aria-pressed', String($(b.dataset.pop).classList.contains('open'))));
    if ($('covers').classList.contains('open')) paintThumbs();
    wake();
  }
  document.querySelectorAll('[data-pop]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openPop(b.dataset.pop); }));
  artCanvas.addEventListener('click', () => openPop(pops.some((p) => $(p).classList.contains('open')) ? null : 'covers'));

  const set = (patch) => { Object.assign(S, patch); api.set(patch); reflect(); };
  $('sync').addEventListener('click', () => set({ audioReactive: !S.audioReactive }));
  $('awake').addEventListener('click', () => set({ playerKeepAwake: !S.playerKeepAwake }));
  $('window').addEventListener('click', () => api.act('window'));
  $('settings').addEventListener('click', () => api.act('settings'));
  $('close').addEventListener('click', () => api.act('close'));
  document.querySelectorAll('[data-bool]').forEach((i) => i.addEventListener('change', () => set({ [i.dataset.bool]: i.checked })));
  document.querySelectorAll('[data-num]').forEach((i) => i.addEventListener('input', () => set({ [i.dataset.num]: Number(i.value) })));
  document.querySelectorAll('[data-color]').forEach((i) => i.addEventListener('input', () => set({ [i.dataset.color]: i.value, useAlbum: false, rainbow: false })));

  const coverButtons = window.HaloCovers.LIST.map(([id, name]) => {
    const b = document.createElement('button');
    const c = document.createElement('canvas');
    c.width = c.height = 220;
    b.append(c, name);
    b.addEventListener('click', () => set({ playerStyle: id }));
    $('covers').querySelector('.grid').append(b);
    return { id, b, c };
  });
  function paintThumbs() {
    if (!img) return;
    for (const { id, c } of coverButtons) {
      const paint = window.HaloCovers.create(id, img, 440, 440, media);
      const big = document.createElement('canvas');
      big.width = big.height = 440;
      paint(big.getContext('2d'), 3, 0.2, 0.1);
      c.getContext('2d').drawImage(big, 0, 0, 220, 220);
    }
  }

  function chips(host, list, current, pick) {
    const sig = JSON.stringify([list, current]);
    if (host.dataset.sig === sig) return;
    host.dataset.sig = sig;
    host.textContent = '';
    for (const [id, name] of list) {
      const b = document.createElement('button');
      b.textContent = name;
      b.setAttribute('aria-pressed', String(id === current));
      b.addEventListener('click', () => pick(id));
      host.append(b);
    }
  }
  function reflect() {
    for (const { id, b } of coverButtons) b.setAttribute('aria-pressed', String(id === S.playerStyle));
    $('sync').setAttribute('aria-pressed', String(!!S.audioReactive));
    $('awake').setAttribute('aria-pressed', String(!!S.playerKeepAwake));
    document.querySelectorAll('[data-bool]').forEach((i) => { i.checked = !!S[i.dataset.bool]; });
    document.querySelectorAll('[data-num],[data-color]').forEach((i) => { if (document.activeElement !== i) i.value = S[i.dataset.num || i.dataset.color]; });
    chips($('shapes'), shapes, S.shape, (id) => set({ shape: id, glow: true }));
    chips($('displays'), displays.map((d) => [d.id, d.label]), windowDisplay, (id) => api.act('display', id));
  }

  // hide the controls when the mouse rests
  let idleTimer = 0;
  function wake() {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (media.none || !$('tour').hidden || pops.some((p) => $(p).classList.contains('open'))) return;
      document.body.classList.add('idle');
    }, 3500);
  }
  addEventListener('mousemove', wake);
  addEventListener('keydown', (e) => {
    wake();
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') { if (e.key === ' ') return; }
    if (e.key === 'Escape') { if (pops.some((p) => $(p).classList.contains('open'))) openPop(null); else api.act('close'); }
    else if (e.key === ' ') { e.preventDefault(); api.act('control', 'toggle'); }
    else if (e.key === 'ArrowLeft' && e.target.tagName !== 'INPUT') api.act('control', 'back');
    else if (e.key === 'ArrowRight' && e.target.tagName !== 'INPUT') api.act('control', 'fwd');
    else if (e.key.toLowerCase() === 'f') api.act('window');
  });

  // ---------- welcome tour ----------
  const STEPS = [
    ['Your music, full screen', 'Whatever is playing fills the screen with its cover art, lit around the edges in its own colours.'],
    ['Five cover styles', 'Click the artwork, or the picture button, to switch between Original, Microdots, Codestyle, Headliner and Stitch.'],
    ['Shape the light', 'The bulb changes the edge light: its shape, colours, thickness and spill. Music sync makes it move with the sound.'],
    ['Stay in control', 'Play, skip and jump 15 seconds from here. Space pauses, F leaves full screen and Esc closes the player.'],
  ];
  let step = 0;
  function showStep() {
    $('tourTitle').textContent = STEPS[step][0];
    $('tourText').textContent = STEPS[step][1];
    $('tourNext').textContent = step === STEPS.length - 1 ? 'Start listening' : 'Next';
    const dots = $('tour').querySelector('.dots');
    dots.textContent = '';
    STEPS.forEach((_, i) => { const d = document.createElement('i'); if (i === step) d.className = 'on'; dots.append(d); });
  }
  const endTour = () => { $('tour').hidden = true; set({ playerTour: TOUR_VERSION }); wake(); };
  $('tourSkip').addEventListener('click', endTour);
  $('tourNext').addEventListener('click', () => { if (++step >= STEPS.length) endTour(); else showStep(); });

  // ---------- state from the app ----------
  function apply(d) {
    if (d.settings) S = d.settings;
    if (d.shapes) shapes = d.shapes;
    if (d.displays) displays = d.displays;
    if ('windowDisplay' in d) windowDisplay = d.windowDisplay;
    if ('media' in d) {
      media = d.media || { none: true };
      recvAt = performance.now();
      $('empty').hidden = !media.none;
      $('title').textContent = media.none ? '' : media.title;
      $('artist').textContent = media.none ? '' : media.artist;
      $('playIcon').setAttribute('d', media.playing ? 'M6.500 5h4v14h-4zM13.500 5h4v14h-4z' : 'M7 4.500v15l12.500-7.500z');
    }
    if ('art' in d) {
      const b64 = clean(d.art);
      if (!b64) { useFallbackArt(); }
      else if (b64 !== artKey) {
        loadImage(b64).then((next) => {
          small = next;
          // a sharp copy may already be here for this song
          if (sharp && sameCover(sharp.img, next)) useArt(sharp.img, sharp.key);
          else useArt(next, b64);
        }).catch(() => {});
      }
    }
    if ('hiArt' in d) {
      const b64 = clean(d.hiArt);
      sharp = null;
      if (b64) {
        loadImage(b64).then((next) => {
          sharp = { img: next, key: b64 };
          if (!small || sameCover(next, small)) useArt(next, b64);
        }).catch(() => {});
      }
    }
    if (S) reflect();
  }
  // ---------- artwork ----------
  // Windows hands over a small thumbnail; a large copy of the same cover replaces it when one is found
  let small = null, sharp = null;
  const clean = (v) => (typeof v === 'string' && /^[A-Za-z0-9+/=]+$/.test(v) ? v : null);
  function loadImage(b64) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = `data:image/jpeg;base64,${b64}`;
    });
  }
  function squared(im) {
    const side = Math.min(im.width, im.height);
    const c = document.createElement('canvas');
    c.width = c.height = side;
    c.getContext('2d').drawImage(im, (im.width - side) / 2, (im.height - side) / 2, side, side, 0, 0, side, side);
    return c;
  }
  function sameCover(a, b) {
    if (a.width <= b.width) return false; // nothing to gain
    const [x, y] = [a, b].map((im) => {
      const c = document.createElement('canvas');
      c.width = c.height = 12;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(squared(im), 0, 0, 12, 12);
      return g.getImageData(0, 0, 12, 12).data;
    });
    let diff = 0;
    for (let i = 0; i < x.length; i += 4) diff += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]);
    return diff / (144 * 3) < 34;
  }
  function useArt(im, key) {
    img = squared(im);
    artKey = key;
    albumColors = pickColors(img);
    if ($('covers').classList.contains('open')) paintThumbs();
  }

  // a plain two-colour cover until the real one arrives
  function useFallbackArt() {
    if (!S) return;
    const c = document.createElement('canvas');
    c.width = c.height = 600;
    const g = c.getContext('2d');
    const fill = g.createLinearGradient(0, 0, 600, 600);
    fill.addColorStop(0, S.primary);
    fill.addColorStop(1, S.secondary);
    g.fillStyle = fill;
    g.fillRect(0, 0, 600, 600);
    img = c;
    artKey = `none|${S.primary}|${S.secondary}`;
    albumColors = null;
  }

  api.onState(apply);
  api.init().then((d) => {
    apply(d);
    if (S.playerTour !== TOUR_VERSION) { showStep(); $('tour').hidden = false; }
    wake();
    requestAnimationFrame(frame);
  });
})();
