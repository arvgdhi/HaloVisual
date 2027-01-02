/* Cover styles for the full-screen player.
   HaloCovers.create(img, w, h, id) -> draw(ctx, t, level, bass) */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const make = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
    c.getContext('2d', { willReadFrequently: false }).imageSmoothingQuality = 'high';
    return c;
  };

  // The square cover centred at full height (or width), with softened mirror images filling the rest
  function scene(img, w, h) {
    const c = make(w, h), g = c.getContext('2d');
    const side = Math.min(w, h), x = (w - side) / 2, y = (h - side) / 2;
    const mirrored = (blur, dim) => {
      g.save();
      g.filter = `blur(${blur}px) brightness(${dim})`;
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          if (x + i * side >= w || x + (i + 1) * side <= 0 || y + j * side >= h || y + (j + 1) * side <= 0) continue;
          g.save();
          g.translate(x + i * side + (i & 1 ? side : 0), y + j * side + (j & 1 ? side : 0));
          g.scale(i & 1 ? -1 : 1, j & 1 ? -1 : 1);
          g.drawImage(img, 0, 0, side, side);
          g.restore();
        }
      }
      g.restore();
    };
    mirrored(Math.round(side * 0.035), 0.62);
    // sharp centre with feathered edges
    const mid = make(side, side), m = mid.getContext('2d');
    m.drawImage(img, 0, 0, side, side);
    m.globalCompositeOperation = 'destination-in';
    const f = w >= h ? m.createLinearGradient(0, 0, side, 0) : m.createLinearGradient(0, 0, 0, side);
    f.addColorStop(0, 'transparent'); f.addColorStop(0.16, '#000'); f.addColorStop(0.84, '#000'); f.addColorStop(1, 'transparent');
    m.fillStyle = f;
    m.fillRect(0, 0, side, side);
    g.drawImage(mid, x, y);
    return c;
  }

  function sample(source, cols, rows) {
    const s = document.createElement('canvas');
    s.width = cols; s.height = rows;
    const g = s.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, cols, rows);
    return g.getImageData(0, 0, cols, rows).data;
  }
  const lum = (d, i) => (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
  const lift = (v) => Math.min(255, Math.round(v * 1.18 + 12));

  const STYLES = {
    original(img, w, h) {
      const base = scene(img, w, h);
      return (ctx, t, level, bass) => {
        const z = 1.045 + Math.sin(t * 0.11) * 0.025 + bass * 0.025;
        const dx = Math.sin(t * 0.07) * w * 0.012, dy = Math.cos(t * 0.09) * h * 0.012;
        ctx.drawImage(base, (w - w * z) / 2 + dx, (h - h * z) / 2 + dy, w * z, h * z);
      };
    },

    // the cover as a field of tiny dots that swell with the music
    microdots(img, w, h) {
      const base = scene(img, w, h);
      const pitch = Math.max(5, Math.round(Math.sqrt((w * h) / 26000)));
      const cols = Math.ceil(w / pitch), rows = Math.ceil(h / pitch);
      const d = sample(base, cols, rows);
      const colors = new Map();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          const key = `rgb(${lift(d[i]) & 240},${lift(d[i + 1]) & 240},${lift(d[i + 2]) & 240})`;
          if (!colors.has(key)) colors.set(key, []);
          colors.get(key).push(x, y, 0.3 + lum(d, i) * 0.62);
        }
      }
      return (ctx, t, level, bass) => {
        ctx.fillStyle = '#04050a';
        ctx.fillRect(0, 0, w, h);
        for (const [color, list] of colors) {
          ctx.fillStyle = color;
          for (let i = 0; i < list.length; i += 3) {
            const x = list[i], y = list[i + 1];
            const wave = Math.sin(x * 0.09 + y * 0.05 - t * 2.2) + Math.sin(y * 0.11 - t * 1.3);
            const size = pitch * list[i + 2] * (1 + wave * (0.08 + level * 0.14) + bass * 0.22);
            ctx.fillRect(x * pitch + (pitch - size) / 2, y * pitch + wave * pitch * level * 0.45 + (pitch - size) / 2, size, size);
          }
        }
      };
    },

    // the cover typed out in monospaced characters
    codestyle(img, w, h) {
      const base = scene(img, w, h);
      const ch = Math.max(9, Math.round(h / 92)), cw = ch * 0.6;
      const cols = Math.ceil(w / cw), rows = Math.ceil(h / ch);
      const d = sample(base, cols, rows);
      const ramp = ' .·:-~=+*o#%@';
      const code = 'const halo = await play(song); return glow(beat) && render(cover);{}[]<>/\\|';
      const art = make(w, h), g = art.getContext('2d');
      g.fillStyle = '#030408';
      g.fillRect(0, 0, w, h);
      g.font = `700 ${ch}px 'Cascadia Mono', Consolas, 'DejaVu Sans Mono', monospace`;
      g.textBaseline = 'top';
      let n = 0;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4, l = lum(d, i);
          if (l < 0.04) continue;
          g.fillStyle = `rgb(${lift(d[i])},${lift(d[i + 1])},${lift(d[i + 2])})`;
          g.fillText(l > 0.45 ? code[n++ % code.length] : ramp[Math.floor(l * (ramp.length - 1) * 1.7)] || '·', x * cw, y * ch);
        }
      }
      return (ctx, t, level, bass) => {
        ctx.drawImage(art, 0, 0);
        // a scan of light travels down the screen; a few rows stutter on the beat
        const y = ((t * 0.12) % 1.3 - 0.15) * h;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.45 + level * 0.4;
        ctx.drawImage(art, 0, Math.max(0, y), w, ch * 6, 0, Math.max(0, y), w, ch * 6);
        if (bass > 0.45) {
          for (let k = 0; k < 5; k++) {
            const row = ((Math.floor(t * 9) * 37 + k * 53) % rows) * ch;
            ctx.drawImage(art, 0, row, w, ch, (k % 2 ? 1 : -1) * cw * 2, row, w, ch);
          }
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      };
    },

    // a gig poster: the title as giant type behind a framed print of the cover
    headliner(img, w, h, meta) {
      const bg = scene(img, w, h);
      const title = (meta.title || 'Halo').toUpperCase(), artist = (meta.artist || '').toUpperCase();
      const size = h * 0.3;
      const strip = (text, fill) => {
        const probe = make(2, 2).getContext('2d');
        const font = `900 ${size}px 'Google Sans', 'Segoe UI', sans-serif`;
        probe.font = font;
        const width = Math.min(16000, Math.ceil(probe.measureText(`${text}   `).width) || 1);
        const c = make(width, size * 1.1), g = c.getContext('2d');
        g.font = font; g.textBaseline = 'middle';
        if (fill) { g.fillStyle = '#fff'; g.fillText(text, 0, size * 0.55); }
        else { g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = Math.max(1.5, size * 0.008); g.strokeText(text, 0, size * 0.55); }
        return c;
      };
      const rows = [strip(title, false), strip(title, true), strip(artist || title, false)];
      return (ctx, t, level, bass) => {
        ctx.drawImage(bg, 0, 0);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(0, 0, w, h);
        rows.forEach((row, i) => {
          const speed = (i === 1 ? -1 : 1) * (26 + i * 8);
          let x = (((t * speed) % row.width) + row.width) % row.width - row.width;
          ctx.globalAlpha = i === 1 ? 0.92 : 0.6;
          for (; x < w; x += row.width) ctx.drawImage(row, x, h * (0.04 + i * 0.3));
        });
        ctx.globalAlpha = 1;
        const side = Math.min(w, h) * 0.4 * (1 + bass * 0.035);
        ctx.save();
        ctx.translate(w / 2, h * 0.34);
        ctx.rotate(Math.sin(t * 0.35) * 0.025 - 0.02);
        ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 24;
        ctx.fillStyle = '#f4f1ea';
        ctx.fillRect(-side / 2 - 12, -side / 2 - 12, side + 24, side + 24);
        ctx.shadowColor = 'transparent';
        ctx.drawImage(img, -side / 2, -side / 2, side, side);
        ctx.restore();
      };
    },

    // cross-stitch on dark cloth
    stitch(img, w, h) {
      const base = scene(img, w, h);
      const pitch = Math.max(8, Math.round(h / 105));
      const cols = Math.ceil(w / pitch), rows = Math.ceil(h / pitch);
      const d = sample(base, cols, rows);
      const art = make(w, h), g = art.getContext('2d');
      g.fillStyle = '#101014';
      g.fillRect(0, 0, w, h);
      g.lineCap = 'round';
      const thread = (x0, y0, x1, y1, r, gr, b) => {
        g.lineWidth = pitch * 0.36; g.strokeStyle = `rgb(${r * 0.55 | 0},${gr * 0.55 | 0},${b * 0.55 | 0})`;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        g.lineWidth = pitch * 0.2; g.strokeStyle = `rgb(${r},${gr},${b})`;
        g.beginPath(); g.moveTo(x0, y0 - 0.5); g.lineTo(x1, y1 - 0.5); g.stroke();
      };
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          const [r, gr, b] = [lift(d[i]), lift(d[i + 1]), lift(d[i + 2])];
          const px = x * pitch, py = y * pitch, p = pitch * 0.18;
          thread(px + p, py + p, px + pitch - p, py + pitch - p, r * 0.86 | 0, gr * 0.86 | 0, b * 0.86 | 0);
          thread(px + pitch - p, py + p, px + p, py + pitch - p, r, gr, b);
        }
      }
      return (ctx, t, level, bass) => {
        ctx.drawImage(art, 0, 0);
        // light raking across the threads
        const x = ((t * 0.07) % 1.6 - 0.3) * w;
        const sheen = ctx.createLinearGradient(x, 0, x + w * 0.3, h * 0.4);
        sheen.addColorStop(0, 'rgba(255,255,255,0)');
        sheen.addColorStop(0.5, `rgba(255,255,255,${0.08 + level * 0.1 + bass * 0.08})`);
        sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
      };
    },
  };

  window.HaloCovers = {
    LIST: [['original', 'Original'], ['microdots', 'Microdots'], ['codestyle', 'Codestyle'], ['headliner', 'Headliner'], ['stitch', 'Stitch']],
    create: (id, img, w, h, meta = {}) => (STYLES[id] || STYLES.original)(img, w, h, meta),
  };
})();
