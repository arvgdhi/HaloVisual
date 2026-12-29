'use strict';
const $ = (id) => document.getElementById(id);
let meta = null, st = null;
const updaters = [];

// ---------- tiny DOM helper ----------
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const S = () => st.settings;
const set = (patch) => { Object.assign(st.settings, patch); hs.set(patch); sync(); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmtN = (v, step) => String(step < 1 ? +Number(v).toFixed(2) : Math.round(v));

// ---------- color helpers for UI tint & live lyric preview ----------
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hh = 0;
  if (d) {
    if (max === r) hh = ((g - b) / d) % 6;
    else if (max === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    hh /= 6; if (hh < 0) hh += 1;
  }
  return [hh, max ? d / max : 0, max];
}
function hsvToRgb(hh, s, v) {
  const f = (n) => { const k = (n + hh * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}
function shiftHueHex(hex, deg) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return '#ffffff';
  if (!deg) return hex;
  const [r, g, b] = hexToRgb(hex);
  let [hh, s, v] = rgbToHsv(r, g, b);
  if (s < 0.04) s = 0.52;
  hh = ((hh + deg / 360) % 1 + 1) % 1;
  const out = hsvToRgb(hh, s, Math.max(v, 0.85));
  return `rgb(${out[0] | 0},${out[1] | 0},${out[2] | 0})`;
}
function previewThemeColors() {
  const s = S();
  const themes = meta && meta.lyricThemes ? meta.lyricThemes : [];
  let raw = ['#ffffff'];
  if (s.lyricTheme === 'custom') {
    const cnt = clamp(s.lyricCustomCount | 0 || 3, 1, 4);
    const list = Array.isArray(s.lyricCustomColors) ? s.lyricCustomColors : ['#ff6bb5', '#4fe3ff', '#ffe14f', '#a98bff'];
    raw = list.slice(0, cnt);
  } else {
    const found = themes.find(([id]) => id === s.lyricTheme);
    if (found && Array.isArray(found[2]) && found[2].length) {
      raw = found[2].map((tok) => (tok === 'album1' ? (s.primary || '#7c5cff') : tok === 'album2' ? (s.secondary || '#ff4fa3') : tok));
    }
  }
  return raw.map((hex) => shiftHueHex(hex, s.lyricHueShift || 0));
}

// ---------- controls ----------
function mod(...rows) { return h('div', { class: 'mod' }, rows); }
function more(...rows) { return h('details', { class: 'more' }, h('summary', null, 'More options'), rows); }
function head(title) { return h('h2', null, title); }
function row(label, hint, control, block) {
  return h('div', { class: 'row' + (block ? ' block' : '') },
    h('div', { class: 'lab' }, label, hint ? h('span', null, hint) : null),
    control ? h('div', { class: 'ctl' }, control) : null);
}
function toggle(key, disabled) {
  const inp = h('input', { type: 'checkbox', role: 'switch', disabled: !!disabled });
  inp.addEventListener('change', () => set({ [key]: inp.checked }));
  updaters.push(() => { inp.checked = !!S()[key]; });
  return h('label', { class: 'sw' }, inp, h('i'));
}
function slider(key, o) {
  const r = h('input', { type: 'range', min: o.rmin ?? o.min, max: o.rmax ?? o.max, step: o.step });
  const n = h('input', { type: 'number', min: o.min, max: o.max, step: o.step, 'aria-label': o.label || key });
  const paint = () => { const lo = +r.min, hi = +r.max; r.style.setProperty('--pct', clamp((+r.value - lo) / (hi - lo), 0, 1) * 100 + '%'); };
  r.addEventListener('input', () => { paint(); set({ [key]: +r.value }); n.value = fmtN(r.value, o.step); });
  n.addEventListener('input', () => {
    const v = parseFloat(n.value);
    if (Number.isFinite(v) && v >= o.min && v <= o.max) { r.value = v; paint(); set({ [key]: v }); }
  });
  n.addEventListener('change', () => {
    let v = parseFloat(n.value);
    if (!Number.isFinite(v)) v = S()[key];
    v = clamp(Math.round(v / o.step) * o.step, o.min, o.max);
    n.value = fmtN(v, o.step); r.value = v; paint(); set({ [key]: v });
  });
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter') n.blur(); });
  updaters.push(() => {
    const v = S()[key];
    if (!Number.isFinite(v)) return;
    if (document.activeElement !== r) r.value = clamp(v, +r.min, +r.max);
    if (document.activeElement !== n) n.value = o.zero && v === 0 ? o.zero : fmtN(v, o.step);
    paint();
  });
  return h('div', { class: 'fader' }, r, h('div', { class: 'lcd' }, n, h('u', null, o.unit || '')));
}
function seg(key, options) {
  const btns = options.map(([v, label]) => h('button', { type: 'button', onclick: () => set({ [key]: v }) }, label));
  updaters.push(() => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(S()[key] === options[i][0]))));
  return h('div', { class: 'seg', role: 'group' }, btns);
}
function colorInput(get, put) {
  const c = h('input', { type: 'color', class: 'color' });
  c.addEventListener('input', () => put(c.value));
  updaters.push(() => { if (document.activeElement !== c) c.value = get(); });
  return c;
}
function chip(label, onclick, pressed, dotStyle) {
  const b = h('button', { type: 'button', class: 'chip', onclick }, dotStyle ? h('span', { class: 'dot', style: dotStyle }) : null, label);
  updaters.push(() => b.setAttribute('aria-pressed', String(!!pressed())));
  return b;
}

// ---------- font picker ----------
let fontNames = [];
const fontPickers = [];
function fontPicker() {
  const input = h('input', { type: 'text', spellcheck: 'false', placeholder: 'Search or type a font', autocomplete: 'off', role: 'combobox' });
  const caret = h('button', { type: 'button', class: 'caret', tabindex: '-1', 'aria-label': 'Show fonts' });
  const list = h('div', { class: 'fplist', role: 'listbox' });
  const wrap = h('div', { class: 'fp' }, input, caret, list);
  let hl = -1;
  const esc = (n) => n.replace(/['"\\]/g, '');
  function render(filter) {
    const f = (filter || '').trim().toLowerCase();
    const shown = fontNames.filter((n) => !f || n.toLowerCase().includes(f));
    list.textContent = '';
    if (!shown.length) list.append(h('div', { class: 'fpempty' }, f ? `No match. Press Enter to use "${filter.trim()}" anyway.` : 'Loading fonts\u2026'));
    for (const n of shown) {
      const it = h('div', { class: 'fpi', role: 'option', style: `font-family:'${esc(n)}', 'Google Sans', sans-serif` }, n);
      it.setAttribute('aria-selected', String(n === S().font));
      it.addEventListener('mousedown', (e) => { e.preventDefault(); choose(n); });
      list.append(it);
    }
    hl = -1;
  }
  function open() {
    if (wrap.classList.contains('open')) return;
    wrap.classList.add('open');
    render('');
    const sel = list.querySelector('[aria-selected="true"]');
    if (sel) list.scrollTop = Math.max(0, sel.offsetTop - 100);
    loadLocalFonts();
  }
  function close() { wrap.classList.remove('open'); input.value = S().font; }
  function choose(n) { set({ font: n }); wrap.classList.remove('open'); input.value = n; input.blur(); }
  function move(d) {
    const items = list.querySelectorAll('.fpi');
    if (!items.length) return;
    if (items[hl]) items[hl].classList.remove('hl');
    hl = (hl + d + items.length) % items.length;
    items[hl].classList.add('hl'); items[hl].scrollIntoView({ block: 'nearest' });
  }
  input.addEventListener('focus', () => { input.select(); open(); });
  input.addEventListener('click', open);
  caret.addEventListener('mousedown', (e) => { e.preventDefault(); if (wrap.classList.contains('open')) { close(); input.blur(); } else input.focus(); });
  input.addEventListener('input', () => { wrap.classList.add('open'); render(input.value); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); open(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      const items = list.querySelectorAll('.fpi');
      if (items[hl]) choose(items[hl].textContent);
      else if (input.value.trim()) choose(input.value.trim());
    } else if (e.key === 'Escape') { close(); input.blur(); }
  });
  updaters.push(() => { if (document.activeElement !== input) input.value = S().font; });
  fontPickers.push({ refresh: () => { if (wrap.classList.contains('open')) render(input.value === S().font ? '' : input.value); } });
  return wrap;
}
let localFontsTried = false;
async function loadLocalFonts() {
  if (localFontsTried) return;
  localFontsTried = true;
  try {
    if (!window.queryLocalFonts) return;
    const all = await window.queryLocalFonts();
    const fam = [...new Set(all.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
    if (fam.length) { fontNames = fam; fontPickers.forEach((p) => p.refresh()); }
  } catch (e) { /* keep system list */ }
}

// ---------- thumbnails ----------
const T = (inner) => `<div class="th">${inner}</div>`;
function waveLetters(word) {
  return [...word].map((c, i) => `<span style="display:inline-block;transform:translateY(${(Math.sin(i * 1.1) * 5).toFixed(1)}px)">${c}</span>`).join('');
}
function webSvg() {
  let s = '<svg viewBox="0 0 190 118"><g stroke="#fff" fill="none" stroke-linecap="round">';
  const cx = 95, cy = 59, n = 7;
  for (let j = 0; j < n; j++) { const a = -Math.PI / 2 + (j * 2 * Math.PI) / n; s += `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * 46).toFixed(1)}" y2="${(cy + Math.sin(a) * 46).toFixed(1)}" stroke-opacity=".8" stroke-width="1.4"/>`; }
  for (const r of [12, 23, 34, 45]) {
    let d = '';
    for (let j = 0; j < n; j++) {
      const a1 = -Math.PI / 2 + (j * 2 * Math.PI) / n, a2 = -Math.PI / 2 + ((j + 1) * 2 * Math.PI) / n, am = (a1 + a2) / 2;
      const x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r, x2 = cx + Math.cos(a2) * r, y2 = cy + Math.sin(a2) * r;
      const cr = r * Math.cos(Math.PI / n) * 0.82;
      d += `${j ? '' : 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1)} Q${(cx + Math.cos(am) * cr).toFixed(1)} ${(cy + Math.sin(am) * cr).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)} `;
    }
    s += `<path d="${d}" stroke-opacity=".55" stroke-width="1.1"/>`;
  }
  return s + '</g></svg>';
}
const STAR = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-6 L1.4-1.4 L6 0 L1.4 1.4 L0 6 L-1.4 1.4 L-6 0 L-1.4-1.4Z" fill="#fff"/>`;

const THUMBS = {
  simple: () => T('<div class="stack" style="align-items:flex-start;padding:0 18px;gap:5px"><span style="font-size:.76em;opacity:.42">Wait another minute</span><span style="font-size:1.12em;font-weight:750">Fire in my heart</span><span style="font-size:.76em;opacity:.42">Dancing under the moon</span></div>'),
  classic: () => T('<div style="padding:0 12px;text-align:center"><span>Each word</span> <span class="dim">fills in</span></div>'),
  pop: () => T('<div style="display:flex;align-items:baseline;gap:6px"><span style="font-size:.9em">Words</span><span style="font-size:1.5em;color:#5ac8fa">pop</span><span style="font-size:1em">in</span></div>'),
  rise: () => T('<div style="display:flex;gap:7px"><span style="transform:translateY(5px) rotate(-6deg)">Words</span><span style="transform:translateY(-4px) rotate(3deg)">float</span><span>up</span></div>'),
  typewriter: () => T('<div>Type it out<span class="caret"></span></div>'),
  wave: () => T(`<div>${waveLetters('Ripple like')}<br><span style="display:block;text-align:center">${waveLetters('a wave')}</span></div>`),
  beat: () => T('<div style="position:relative;display:grid;place-items:center"><span style="position:absolute;width:116px;height:52px;border-radius:50%;box-shadow:0 0 0 6px rgba(255,255,255,.09),0 0 0 15px rgba(255,255,255,.04)"></span><span style="font-size:1.3em;position:relative">Feel it</span></div>'),
  blur: () => T('<div style="display:flex;gap:7px"><span>Sharp</span><span style="filter:blur(1.6px);opacity:.7">then</span><span style="filter:blur(3.4px);opacity:.45">blur</span></div>'),
  spotlight: () => T('<div class="stack"><span class="sm">Wait another minute</span><span style="font-size:2.05em;font-weight:800">another</span></div>'),

  ship: () => T('<div style="perspective:260px"><div style="transform:rotateY(-18deg) rotateX(6deg);display:flex;flex-direction:column;gap:5px;align-items:center"><div style="display:flex;gap:5px;opacity:.48;font-size:.76em"><span style="background:rgba(255,255,255,.08);padding:2px 6px;border-radius:5px">Words</span><span style="background:rgba(255,255,255,.08);padding:2px 6px;border-radius:5px">never</span></div><div style="display:flex;gap:5px;font-size:1.08em"><span style="background:rgba(124,92,255,.32);padding:2px 7px;border-radius:5px">clash</span><span style="background:rgba(255,79,163,.28);padding:2px 7px;border-radius:5px">anymore</span></div><div style="opacity:.3;font-size:.72em">on a clean 3D wall</div></div></div>'),
  fisheye: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="fe-g" x1="0" x2="1"><stop offset="0%" stop-color="#8b6cff"/><stop offset="100%" stop-color="#ff5fb0"/></linearGradient><path id="fe-top" d="M22 42 Q95 14 168 42"/><path id="fe-bot" d="M22 78 Q95 106 168 78"/></defs><ellipse cx="95" cy="59" rx="78" ry="49" fill="rgba(255,255,255,.03)" stroke="#fff" stroke-opacity=".18" stroke-width="1"/><text font-size="11" font-weight="600" fill="#fff" opacity=".62" text-anchor="middle"><textPath href="#fe-top" startOffset="50%">another minute</textPath></text><text x="95" y="67" font-size="27" font-weight="900" fill="url(#fe-g)" text-anchor="middle" letter-spacing="-.02em">LENS</text><text font-size="11" font-weight="600" fill="#fff" opacity=".62" text-anchor="middle"><textPath href="#fe-bot" startOffset="50%">under the moon</textPath></text></svg>'),
  visual: () => T('<div class="stack"><span style="font-size:.75em;font-style:italic;font-weight:600">wait ⏳</span><span style="font-size:1.95em;font-weight:900;letter-spacing:-.02em">another</span><span class="pillw" style="font-size:.95em;margin-top:3px">minute</span></div>'),
  fisheyeVisual: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="fev-g" x1="0" x2="1"><stop offset="0%" stop-color="#8b6cff"/><stop offset="100%" stop-color="#ff5fb0"/></linearGradient><path id="fev-top" d="M20 42 Q95 14 170 42"/><path id="fev-bot" d="M20 78 Q95 106 170 78"/></defs><ellipse cx="95" cy="59" rx="78" ry="49" fill="rgba(255,255,255,.03)" stroke="#fff" stroke-opacity=".18" stroke-width="1"/><text font-size="10.5" font-weight="600" fill="#fff" opacity=".62" text-anchor="middle"><textPath href="#fev-top" startOffset="50%">🌙 night sky</textPath></text><text x="95" y="67" font-size="23" font-weight="900" fill="url(#fev-g)" text-anchor="middle">❤️ heart</text><text font-size="10.5" font-weight="600" fill="#fff" opacity=".62" text-anchor="middle"><textPath href="#fev-bot" startOffset="50%">🔥 fire burns</textPath></text></svg>'),

  code: () => T('<div class="code"><i class="gr">1</i> <i class="f">sing</i>(<i class="s">"wait"</i>);<br><i class="gr">2</i> <i class="k">const</i> line = <i class="s">"minu<span class="caret redcaret"></span>"</i></div>'),
  codeVisual: () => T('<div class="code"><i class="gr">1</i> <i class="f">sing</i>(<i class="s">"wait ⏳ another"</i>);<br><i class="gr">2</i> <i class="k">const</i> line = <i class="s">"minu<span class="caret redcaret"></span>"</i></div>'),
  branches: () => T('<svg viewBox="0 0 190 118"><path d="M6 69 C36 37 58 95 95 65 S150 39 184 59" stroke="#8b6cff" stroke-width="3.2" fill="none" stroke-linecap="round"/><g fill="#fff" stroke="#8b6cff" stroke-width="2"><circle cx="38" cy="61" r="4.2"/><circle cx="95" cy="65" r="4.2"/><circle cx="148" cy="48" r="4.2"/></g><g stroke="#ff5fb0" stroke-width="2" fill="none" stroke-linecap="round"><path d="M38 61 q8 12 14 20"/><path d="M95 65 q6 -10 14 -18"/></g><g fill="#fff" font-size="10.5" font-weight="700" text-anchor="middle"><text x="38" y="48">wait</text><text x="95" y="87">another</text><text x="148" y="35">minute</text></g></svg>'),
  web: () => T(webSvg()),
  constellation: () => T(`<svg viewBox="0 0 190 118"><polyline points="28,82 68,45 114,72 158,35" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.4"/>${STAR(28, 82, 1.1)}${STAR(68, 45, 1.3)}${STAR(114, 72, 1.1)}${STAR(158, 35, 1.35)}<g fill="#fff" font-size="10" font-weight="700" text-anchor="middle"><text x="28" y="100">wait</text><text x="68" y="64">another</text><text x="114" y="91">minute</text></g></svg>`),
  halfDisc: () => T('<svg viewBox="0 0 190 118"><defs><path id="hd-arc" d="M22 10 A56 56 0 0 1 22 108"/><radialGradient id="hd-glow" cx="0%" cy="50%" r="60%"><stop offset="0%" stop-color="#7c5cff" stop-opacity=".65"/><stop offset="100%" stop-color="#7c5cff" stop-opacity="0"/></radialGradient></defs><rect width="190" height="118" fill="url(#hd-glow)"/><circle cx="2" cy="59" r="44" fill="#111218" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"/><circle cx="2" cy="59" r="32" fill="none" stroke="#fff" stroke-opacity=".1"/><circle cx="2" cy="59" r="18" fill="#ff4fa3"/><circle cx="2" cy="59" r="62" fill="none" stroke="#fff" stroke-opacity=".16" stroke-dasharray="3 5"/><text font-size="11.5" font-weight="800" fill="#fff"><textPath href="#hd-arc" startOffset="12%">Dancing under</textPath></text></svg>'),
  ribbons: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="rb-g" x1="0" x2="1"><stop offset="0%" stop-color="#00f5d4" stop-opacity=".1"/><stop offset="50%" stop-color="#7c5cff" stop-opacity=".6"/><stop offset="100%" stop-color="#ff4fa3" stop-opacity=".1"/></linearGradient><path id="rb-p" d="M-10 68 Q48 24 95 62 T200 54"/></defs><path d="M-10 34 Q50 12 105 32 T200 26" stroke="#fff" stroke-opacity=".14" stroke-width="10" fill="none"/><path d="M-10 68 Q48 24 95 62 T200 54" stroke="url(#rb-g)" stroke-width="24" fill="none" stroke-linecap="round"/><path d="M-10 92 Q62 110 118 88 T200 94" stroke="#fff" stroke-opacity=".12" stroke-width="9" fill="none"/><text font-size="12" font-weight="800" fill="#fff" text-anchor="middle"><textPath href="#rb-p" startOffset="50%">flowing ribbons</textPath></text></svg>'),

  butter: () => T('<div style="font-size:1.9em;font-weight:900;letter-spacing:-.06em;transform:skewX(-9deg);background:linear-gradient(180deg,#fff3b0,#ffc93c);-webkit-background-clip:text;color:transparent">butter</div>'),
  slot: () => T('<div style="display:flex;gap:6px">' + ['the','wait','more'].map((w, i) => `<span style="padding:14px 8px;border-radius:8px;background:linear-gradient(#0b0c12,#2a2d3e 50%,#0b0c12);opacity:${i === 1 ? 1 : .55}">${w}</span>`).join('') + '</div>'),
  magnetic: () => T('<svg viewBox="0 0 190 118"><g fill="none" stroke="#fff" stroke-dasharray="0.1 6" stroke-linecap="round" stroke-width="3.6"><circle cx="95" cy="59" r="44"/><circle cx="95" cy="59" r="34" opacity=".7"/><circle cx="95" cy="59" r="24" opacity=".45"/></g><circle cx="95" cy="59" r="11" fill="#ff5fa2"/></svg>'),

  chat: () => T('<div class="bub" style="left:10%;top:18px;background:#3a3a44">Wait another minute</div><div class="bub" style="right:10%;top:50px;background:#0a84fe">Fire in my heart</div><div class="bub" style="left:10%;top:82px;background:#3a3a44;letter-spacing:2px">•••</div>'),
  money: () => T('<div class="row2" style="top:16px"><em style="background:#ff6b6b"></em>Another minute<u>+$24</u></div><div class="row2" style="top:48px;opacity:.85"><em style="background:#51cf66"></em>Fire in my heart<u>+$6</u></div><div class="row2" style="top:80px;opacity:.6"><em style="background:#339af0"></em>The moon<u>+$48</u></div>'),
  map: () => T('<div class="mapbg"></div><svg viewBox="0 0 190 118"><path d="M10 100 H60 V67 H112 V35 H152" stroke="#4285f4" stroke-width="4.5" fill="none" stroke-linejoin="round"/><path d="M152 35 m-6.5 -2 a6.5 6.5 0 1 1 13 0 c0 5 -6.5 11 -6.5 11 c0 0 -6.5 -6 -6.5 -11z" fill="#ea4335" transform="translate(0 -4)"/><circle cx="60" cy="67" r="3.5" fill="#ea4335"/></svg><div class="bub" style="left:50%;top:8px;transform:translateX(-12%);background:#fff;color:#1f2430;font-weight:700;font-size:10.5px">Another minute</div>'),
  notify: () => T('<div style="position:absolute;inset:0;background:linear-gradient(165deg,#2c2a7a,#b24a8d 60%,#f29a5c)"></div><div style="position:absolute;top:9px;width:100%;text-align:center;font-size:22px;font-weight:700">9:41</div><div class="notif" style="top:46px;opacity:.55;transform:scale(.93) translateY(6px)"></div><div class="notif" style="top:44px">Messages<br><span style="font-weight:500;opacity:.82">Another minute</span></div><div style="position:absolute;left:8%;right:8%;bottom:8px;height:22px;border-radius:9px;background:rgba(30,30,38,.62)"></div>'),
};

const DISC_THUMBS = {
  vinyl: () => T('<svg viewBox="0 0 190 118"><circle cx="95" cy="59" r="43" fill="#111217" stroke="#2c2e38" stroke-width="1.5"/><circle cx="95" cy="59" r="33" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="1"/><circle cx="95" cy="59" r="23" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="1"/><circle cx="95" cy="59" r="16" fill="#ff375f"/><circle cx="95" cy="59" r="3.5" fill="#0d0e12"/><path d="M148 22 L120 48" stroke="#d4d7e0" stroke-width="2.4" stroke-linecap="round"/><circle cx="148" cy="22" r="4" fill="#484a56" stroke="#b0b4c0" stroke-width="1"/></svg>'),
  picture: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="pd-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff375f"/><stop offset="50%" stop-color="#5e5ce6"/><stop offset="100%" stop-color="#30d158"/></linearGradient></defs><circle cx="95" cy="59" r="43" fill="url(#pd-g)"/><circle cx="95" cy="59" r="33" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1"/><circle cx="95" cy="59" r="21" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1"/><circle cx="95" cy="59" r="7" fill="#121318"/><circle cx="95" cy="59" r="2.5" fill="#fff" fill-opacity=".4"/><path d="M148 22 L120 48" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>'),
  neon: () => T('<svg viewBox="0 0 190 118"><defs><radialGradient id="ne-g" cx="35%" cy="35%"><stop offset="0%" stop-color="#22d3ee"/><stop offset="100%" stop-color="#ff375f" stop-opacity=".85"/></radialGradient></defs><circle cx="95" cy="59" r="45" fill="#0a84ff" fill-opacity=".2"/><circle cx="95" cy="59" r="41" fill="url(#ne-g)" stroke="#fff" stroke-opacity=".45" stroke-width="1.5"/><circle cx="95" cy="59" r="29" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1"/><circle cx="95" cy="59" r="14" fill="#181922"/><circle cx="95" cy="59" r="3" fill="#fff" fill-opacity=".55"/></svg>'),
  cd: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="cd-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f472b6"/><stop offset="30%" stop-color="#60a5fa"/><stop offset="60%" stop-color="#4ade80"/><stop offset="100%" stop-color="#facc15"/></linearGradient></defs><circle cx="95" cy="59" r="43" fill="url(#cd-g)" stroke="#fff" stroke-opacity=".55" stroke-width="1.5"/><circle cx="95" cy="59" r="15" fill="#1d202b" fill-opacity=".7" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/><circle cx="95" cy="59" r="6.5" fill="#14151c" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/></svg>'),
  turntable: () => T('<svg viewBox="0 0 190 118"><rect x="44" y="9" width="102" height="100" rx="18" fill="#232530" stroke="#fff" stroke-opacity=".16" stroke-width="1.2"/><circle cx="95" cy="59" r="36" fill="#101116" stroke="#2c2e38" stroke-width="1"/><circle cx="95" cy="59" r="13" fill="#0a84ff"/><circle cx="95" cy="59" r="3" fill="#0d0e12"/><circle cx="57" cy="94" r="3.5" fill="#0a84ff"/><path d="M134 24 L114 48" stroke="#d4d7e0" stroke-width="2.2" stroke-linecap="round"/></svg>'),
  sleeve: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="sl-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#5e5ce6"/><stop offset="100%" stop-color="#ff375f"/></linearGradient></defs><circle cx="116" cy="59" r="35" fill="#111218" stroke="#2c2e38" stroke-width="1.2"/><circle cx="116" cy="59" r="12" fill="#ff375f"/><circle cx="116" cy="59" r="3" fill="#0d0e12"/><rect x="38" y="17" width="76" height="84" rx="10" fill="url(#sl-g)" stroke="#fff" stroke-opacity=".22" stroke-width="1"/></svg>'),

  laser: () => T('<svg viewBox="0 0 190 118"><g stroke-linecap="round"><path d="M95 96 L32 10 L58 10 Z" fill="#00f5d4" fill-opacity=".18"/><path d="M95 96 L78 8 L112 8 Z" fill="#7c5cff" fill-opacity=".24"/><path d="M95 96 L132 10 L158 10 Z" fill="#ff2a85" fill-opacity=".18"/><line x1="56" y1="96" x2="26" y2="12" stroke="#00f5d4" stroke-width="2.2"/><line x1="95" y1="96" x2="95" y2="8" stroke="#fff" stroke-width="2.4"/><line x1="95" y1="96" x2="132" y2="14" stroke="#7c5cff" stroke-width="2"/><line x1="134" y1="96" x2="168" y2="14" stroke="#ff2a85" stroke-width="2.2"/></g><rect x="44" y="92" width="102" height="10" rx="5" fill="#1b1e2e" stroke="#7c5cff" stroke-opacity=".6"/></svg>'),
  pet: () => T('<svg viewBox="0 0 190 118"><defs><radialGradient id="pet-g" cx="38%" cy="32%"><stop offset="0%" stop-color="#ffd1ff"/><stop offset="55%" stop-color="#ff5fa2"/><stop offset="100%" stop-color="#7c5cff"/></radialGradient></defs><ellipse cx="95" cy="94" rx="34" ry="7" fill="rgba(0,0,0,.4)"/><path d="M62 60 C62 34 80 24 95 24 C112 24 128 34 128 60 C128 84 114 90 95 90 C76 90 62 84 62 60 Z" fill="url(#pet-g)"/><ellipse cx="81" cy="40" rx="9" ry="4.5" transform="rotate(-24 81 40)" fill="#fff" fill-opacity=".4"/><rect x="70" y="50" width="22" height="12" rx="4" fill="#111320"/><rect x="98" y="50" width="22" height="12" rx="4" fill="#111320"/><rect x="90" y="53" width="10" height="4" fill="#111320"/><path d="M88 70 Q95 76 102 70" stroke="#151722" stroke-width="2.5" fill="none" stroke-linecap="round"/><text x="136" y="38" fill="#ffe66d" font-size="14">✦</text></svg>'),
  orb: () => T('<svg viewBox="0 0 190 118"><defs><radialGradient id="orb-g" cx="36%" cy="32%"><stop offset="0%" stop-color="#fff"/><stop offset="40%" stop-color="#00f5d4"/><stop offset="100%" stop-color="#7c5cff" stop-opacity=".2"/></radialGradient></defs><ellipse cx="95" cy="59" rx="58" ry="18" fill="none" stroke="#ff4fa3" stroke-opacity=".65" stroke-width="1.6" transform="rotate(-14 95 59)"/><circle cx="95" cy="59" r="34" fill="url(#orb-g)"/><circle cx="148" cy="47" r="3" fill="#fff"/></svg>'),
  waveform: () => T('<svg viewBox="0 0 190 118"><circle cx="95" cy="59" r="22" fill="#7c5cff" fill-opacity=".55" stroke="#fff" stroke-opacity=".4"/><g stroke-linecap="round" stroke-width="3"><line x1="95" y1="30" x2="95" y2="14" stroke="#00f5d4"/><line x1="116" y1="38" x2="128" y2="26" stroke="#7c5cff"/><line x1="124" y1="59" x2="142" y2="59" stroke="#ff4fa3"/><line x1="116" y1="80" x2="128" y2="92" stroke="#7c5cff"/><line x1="95" y1="88" x2="95" y2="104" stroke="#00f5d4"/><line x1="74" y1="80" x2="62" y2="92" stroke="#7c5cff"/><line x1="66" y1="59" x2="48" y2="59" stroke="#ff4fa3"/><line x1="74" y1="38" x2="62" y2="26" stroke="#7c5cff"/></g></svg>'),
  cassette: () => T('<svg viewBox="0 0 190 118"><rect x="40" y="24" width="110" height="70" rx="10" fill="#171926" stroke="#7c5cff" stroke-opacity=".7" stroke-width="1.5"/><rect x="49" y="32" width="92" height="40" rx="6" fill="#2c2246"/><rect x="64" y="42" width="62" height="20" rx="10" fill="#0d0f18"/><circle cx="78" cy="52" r="7" fill="#eef2ff"/><circle cx="112" cy="52" r="7" fill="#eef2ff"/><rect x="62" y="80" width="10" height="5" rx="2" fill="#00f5d4"/><rect x="76" y="80" width="10" height="5" rx="2" fill="#00f5d4"/><rect x="90" y="80" width="10" height="5" rx="2" fill="#7c5cff"/><rect x="104" y="80" width="10" height="5" rx="2" fill="#ff4fa3"/><rect x="118" y="80" width="10" height="5" rx="2" fill="#33384d"/></svg>'),
};

const WEATHER_THUMBS = {
  off: () => T('<div style="color:var(--dim);font-size:12.5px;font-weight:500">Clear desktop</div>'),
  rain: () => T('<svg viewBox="0 0 190 118"><g stroke="#7dd3fc" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"><line x1="30" y1="10" x2="22" y2="38"/><line x1="68" y1="24" x2="60" y2="54"/><line x1="108" y1="8" x2="98" y2="42"/><line x1="146" y1="30" x2="136" y2="62"/><line x1="48" y1="62" x2="40" y2="90"/><line x1="92" y1="68" x2="84" y2="98"/><line x1="168" y1="62" x2="158" y2="94"/></g><ellipse cx="82" cy="108" rx="12" ry="3" fill="none" stroke="#7dd3fc" stroke-opacity=".55"/></svg>'),
  storm: () => T('<svg viewBox="0 0 190 118"><rect width="190" height="118" fill="#1e293b" fill-opacity=".4"/><path d="M108 6 L92 48 L108 48 L84 108" stroke="#e0f2fe" stroke-width="3.2" fill="none" stroke-linejoin="round"/><path d="M98 48 L122 72" stroke="#bae6fd" stroke-width="1.8" fill="none"/><g stroke="#93c5fd" stroke-opacity=".55" stroke-width="1.4"><line x1="28" y1="16" x2="18" y2="50"/><line x1="148" y1="14" x2="138" y2="48"/><line x1="48" y1="66" x2="36" y2="100"/><line x1="164" y1="62" x2="152" y2="96"/></g></svg>'),
  snow: () => T('<svg viewBox="0 0 190 118"><g fill="#f1f5f9"><circle cx="32" cy="24" r="3" opacity=".8"/><circle cx="72" cy="48" r="4.5" opacity=".6"/><circle cx="118" cy="20" r="3.5" opacity=".9"/><circle cx="154" cy="42" r="2.8" opacity=".7"/><circle cx="52" cy="84" r="4" opacity=".65"/><circle cx="96" cy="76" r="2.5" opacity=".85"/><circle cx="144" cy="88" r="5" opacity=".55"/></g></svg>'),
  sakura: () => T('<svg viewBox="0 0 190 118"><g fill="#f9a8d4"><ellipse cx="38" cy="28" rx="8" ry="4" transform="rotate(32 38 28)" opacity=".9"/><ellipse cx="92" cy="52" rx="9" ry="4.5" transform="rotate(-28 92 52)" opacity=".85"/><ellipse cx="148" cy="30" rx="7" ry="3.5" transform="rotate(42 148 30)" opacity=".75"/><ellipse cx="64" cy="86" rx="8" ry="4" transform="rotate(-18 64 86)" opacity=".8"/><ellipse cx="132" cy="82" rx="7.5" ry="3.8" transform="rotate(22 132 82)" opacity=".7"/></g></svg>'),
  embers: () => T('<svg viewBox="0 0 190 118"><g><circle cx="44" cy="82" r="5" fill="#fb923c" opacity=".8"/><circle cx="88" cy="48" r="7" fill="#facc15" opacity=".65"/><circle cx="128" cy="70" r="4.5" fill="#fb7185" opacity=".8"/><circle cx="152" cy="34" r="3.5" fill="#fde68a" opacity=".85"/><circle cx="62" cy="32" r="3" fill="#fdba74" opacity=".75"/></g></svg>'),
  starfall: () => T('<svg viewBox="0 0 190 118"><defs><linearGradient id="st-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#fff"/></linearGradient></defs><line x1="28" y1="22" x2="108" y2="66" stroke="url(#st-g)" stroke-width="2.4" stroke-linecap="round"/><line x1="88" y1="16" x2="154" y2="52" stroke="url(#st-g)" stroke-width="1.8" stroke-linecap="round"/><circle cx="108" cy="66" r="2.6" fill="#fff"/><g fill="#fff" opacity=".65"><circle cx="44" cy="86" r="1.4"/><circle cx="136" cy="92" r="1.6"/><circle cx="164" cy="24" r="1.2"/><circle cx="24" cy="60" r="1.1"/></g></svg>'),
};

const GROUP_CLASS = { 'Lyric lines': 'g-lines', 'Kinetic type': 'g-kinetic', 'Motion scenes': 'g-motion', 'Native design': 'g-native' };

function pauseReasonLabel(reason) {
  if (reason === 'manual') return 'Paused manually';
  if (reason === 'player') return 'Player open';
  if (reason === 'fullscreen') return 'Fullscreen app';
  if (reason === 'maximized') return 'Maximized window';
  if (reason === 'battery') return 'Battery saver';
  if (reason === 'locked') return 'Screen locked';
  if (reason === 'empty') return 'Nothing on screen';
  return 'Paused';
}

// ---------- Styles ----------
let styleFilter = 'All';
function styleSnapshot() {
  const keys = ['lyricStyle', 'pastLines', 'futureLines', 'lineBlur', 'lyricTheme', 'lyricCustomCount', 'lyricCustomColors',
    'lyricHueShift', 'lyricHueCycle', 'lyricHueSpeed', 'halfDiscSide', 'glow', 'shape', 'cornerZones', 'glowEdges', 'useAlbum',
    'rainbow', 'primary', 'secondary', 'weather', 'weatherIntensity', 'weatherWind', 'weatherTint', 'showDisc', 'discStyle', 'petMood', 'effectScale'];
  return Object.fromEntries(keys.map((k) => [k, S()[k]]));
}
function cardFor(id, name, desc, thumb, pick, on) {
  const card = h('button', { type: 'button', class: 'card', onclick: pick },
    h('div', { class: 'th-wrap', html: (thumb || (() => T(name)))() }),
    h('div', { class: 'meta' }, h('b', null, name), h('span', null, desc)));
  card.dataset.sid = id;
  updaters.push(() => card.setAttribute('aria-pressed', String(on())));
  return card;
}
function buildStyles(sec) {
  sec.textContent = '';

  // one-click looks, built in and saved
  const vibes = h('div', { class: 'chips' });
  const nameIn = h('input', { type: 'text', placeholder: 'Name this look', maxlength: '32', 'aria-label': 'Name this look' });
  const saveVibe = () => {
    const name = nameIn.value.trim();
    if (!name) { nameIn.focus(); return; }
    const cur = Array.isArray(S().savedPresets) ? S().savedPresets : [];
    set({ savedPresets: [...cur, { id: 'v-' + Date.now(), name, colors: [S().primary, S().secondary], patch: styleSnapshot() }] });
    nameIn.value = '';
  };
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveVibe(); });
  let vibeSig = '';
  updaters.push(() => {
    const saved = Array.isArray(S().savedPresets) ? S().savedPresets : [];
    const sig = saved.map((v) => v.id).join();
    if (vibes.childElementCount && sig === vibeSig) return;
    vibeSig = sig;
    vibes.textContent = '';
    for (const v of [...(meta.vibePresets || []), ...saved]) {
      const colors = (v.colors || ['#7c5cff', '#ff4fa3']).join(',');
      const chipEl = h('button', { type: 'button', class: 'chip', title: v.desc || 'Your saved look', onclick: () => set({ ...v.patch }) },
        h('span', { class: 'dot', style: `background:linear-gradient(135deg,${colors})` }), v.name);
      if (saved.includes(v)) {
        chipEl.append(h('span', { class: 'x', title: 'Remove', onclick: (e) => { e.stopPropagation(); set({ savedPresets: saved.filter((x) => x.id !== v.id) }); } }, '\u00d7'));
      }
      vibes.append(chipEl);
    }
  });

  const groups = [...new Set(meta.styles.map((s) => s.group))];
  const names = ['All', ...groups];
  const filter = h('div', { class: 'seg', role: 'group', 'aria-label': 'Style category' });
  const gallery = h('div', { class: 'gal' });
  const themeRow = mod(row('Card theme', 'For Messages, Payments, Map and notifications', seg('nativeTheme', [['dark', 'Dark'], ['light', 'Light']])));
  const sideRow = mod(row('Disc side', 'Which screen edge the half disc sits on', seg('halfDiscSide', [['left', 'Left'], ['right', 'Right']])));
  updaters.push(() => {
    sideRow.hidden = S().lyricStyle !== 'halfDisc';
    themeRow.hidden = !['chat', 'money', 'map', 'notify'].includes(S().lyricStyle);
  });
  const cards = meta.styles.map((s) => {
    const card = cardFor(s.id, s.name, s.desc, THUMBS[s.id], () => set({ lyricStyle: s.id }), () => S().lyricStyle === s.id);
    card.classList.add(GROUP_CLASS[s.group] || 'g-lines');
    return { s, card };
  });
  const show = () => {
    [...filter.children].forEach((b, i) => b.setAttribute('aria-pressed', String(names[i] === styleFilter)));
    for (const { s, card } of cards) card.hidden = styleFilter !== 'All' && s.group !== styleFilter;
  };
  filter.append(...names.map((g) => h('button', { type: 'button', onclick: () => { styleFilter = g; show(); } }, g)));
  gallery.append(...cards.map((c) => c.card));

  sec.append(
    mod(row('Lyrics on your desktop', null, toggle('lyrics'))),
    h('div', { class: 'tools' }, filter),
    sideRow, themeRow, gallery,
    head('Ready-made looks'),
    mod(row('', null, vibes, true), row('Save the look you have now', null, [nameIn, h('button', { type: 'button', class: 'btn', onclick: saveVibe }, 'Save')])),
  );
  show();
}

// ---------- Text ----------
function buildText(sec) {
  sec.textContent = '';
  const words = ['Wait', 'another', 'minute', 'fire', 'in', 'my', 'heart'];
  const spans = words.map((w) => h('span', null, w));
  const prev = h('div', { class: 'preview-line' }, spans);

  const themeChips = (meta.lyricThemes || []).map(([id, label, cols]) => {
    let dot = 'background:#fff';
    if (id === 'custom') dot = 'background:conic-gradient(#ff5e7e,#ffe66d,#4ade80,#38bdf8,#c084fc,#ff5e7e)';
    else if (id === 'album') dot = 'background:var(--ui-c1)';
    else if (id === 'album-duo') dot = 'background:linear-gradient(135deg,var(--ui-c1),var(--ui-c2))';
    else if (cols.length > 1) dot = `background:linear-gradient(135deg,${cols.join(',')})`;
    else if (cols.length === 1) dot = `background:${cols[0]}`;
    return chip(label, () => set({ lyricTheme: id }), () => S().lyricTheme === id, dot);
  });
  const pickers = [0, 1, 2, 3].map((idx) => h('div', { class: 'csw' }, colorInput(
    () => (S().lyricCustomColors || [])[idx] || '#ffffff',
    (v) => {
      const list = (S().lyricCustomColors || ['#ff6bb5', '#4fe3ff', '#ffe14f', '#a98bff']).slice(0, 4);
      list[idx] = v;
      set({ lyricTheme: 'custom', lyricCustomColors: list });
    },
  ), `${idx + 1}`));
  const custom = h('div', { class: 'custom-box' },
    seg('lyricCustomCount', [[1, '1 colour'], [2, '2'], [3, '3'], [4, '4']]),
    h('div', { class: 'custom-swatches' }, pickers));

  updaters.push(() => {
    prev.style.fontFamily = `'${S().font}', 'Segoe UI', sans-serif`;
    prev.style.fontWeight = S().bold ? 700 : 500;
    const pal = previewThemeColors();
    spans.forEach((sp, i) => { sp.style.color = pal[i % pal.length]; });
    custom.classList.toggle('active', S().lyricTheme === 'custom');
    const cnt = clamp(S().lyricCustomCount | 0 || 3, 1, 4);
    pickers.forEach((el, i) => { el.hidden = i >= cnt; });
  });

  sec.append(
    prev,
    mod(
      row('Font', null, fontPicker()),
      row('Size', null, slider('fontSize', { rmin: 10, rmax: 220, min: 8, max: 400, step: 1, unit: 'px' })),
      row('Bold', null, toggle('bold')),
      row('Alignment', null, seg('lyricAlign', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]))),
    head('Colour'),
    mod(
      row('', null, h('div', { class: 'chips' }, themeChips), true),
      h('div', { class: 'row block' }, custom),
      more(
        row('Hue shift', null, slider('lyricHueShift', { min: -180, max: 180, step: 1, unit: '\u00b0' })),
        row('Cycle the hue', null, toggle('lyricHueCycle')),
        row('Cycle speed', null, slider('lyricHueSpeed', { rmin: 0.2, rmax: 4, min: 0.1, max: 5, step: 0.1, unit: '\u00d7' })))),
    head('Lines and timing'),
    mod(
      row('Lines before', null, slider('pastLines', { rmin: 0, rmax: 10, min: 0, max: 16, step: 1 })),
      row('Lines after', null, slider('futureLines', { rmin: 0, rmax: 10, min: 0, max: 16, step: 1 })),
      row('Timing', 'Positive shows the words later', slider('offsetMs', { rmin: -3000, rmax: 3000, min: -8000, max: 8000, step: 50, unit: 'ms' })),
      more(
        row('Blur far lines', null, toggle('lineBlur')),
        row('Box width', null, slider('lyricW', { rmin: 160, rmax: 3000, min: 80, max: 5000, step: 1, unit: 'px' })),
        row('Box height', null, slider('lyricH', { rmin: 60, rmax: 1600, min: 30, max: 3000, step: 1, unit: 'px' })),
        row('Size the box for this style', null, h('button', { class: 'btn', type: 'button', onclick: () => hs.act('fit-box') }, 'Fit')),
        row('Rotation', null, slider('lyricRot', { min: -180, max: 180, step: 1, unit: '\u00b0' })))),
  );
}

// ---------- Light ----------
function buildLight(sec) {
  sec.textContent = '';
  const shapeChips = meta.shapes.map(([id, label]) => chip(label, () => set({ shape: id }), () => S().shape === id));
  const own = () => !S().useAlbum && !S().rainbow;
  const palChips = meta.palettes.map(([label, a, b]) => chip(label,
    () => set({ primary: a, secondary: b, useAlbum: false, rainbow: false }),
    () => own() && S().primary.toLowerCase() === a && S().secondary.toLowerCase() === b,
    `background:linear-gradient(135deg,${a},${b})`));
  const rainbow = chip('Rainbow', () => set({ rainbow: true }), () => S().rainbow, 'background:linear-gradient(90deg,#f66,#fc3,#6f9,#4cf,#a6f)');
  const pickOwn = (key) => colorInput(() => S()[key], (v) => set({ [key]: v, useAlbum: false, rainbow: false }));
  const albumSw = h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Match the album cover' });
  albumSw.addEventListener('change', () => set({ useAlbum: albumSw.checked, rainbow: false }));
  updaters.push(() => { albumSw.checked = !!S().useAlbum && !S().rainbow; });

  // Interactive zone picker container (switches cleanly between 8-zone corners and 4-edge modes)
  const zoneWrap = h('div', { class: 'zone-wrap' });
  const zoneScreen = h('div', { class: 'zone-screen' });
  const zoneCenter = h('div', { class: 'zone-center-lbl' });
  const zonePresets = h('div', { class: 'chips' });
  zoneWrap.append(
    h('div', { class: 'zone-monitor' }, zoneScreen, h('div', { class: 'zone-stand' })),
    h('div', { class: 'zone-side' },
      h('b', null, 'Where it glows'),
      h('small', null, 'Click a corner or edge to switch it on or off.'),
      zonePresets),
  );

  function renderZonePicker() {
    const isCorners = S().shape === 'corners';
    zoneScreen.textContent = '';
    zonePresets.textContent = '';
    zoneScreen.append(zoneCenter);

    if (isCorners) {
      const cur = Array.isArray(S().cornerZones) ? S().cornerZones : ['tl', 'tr', 'br', 'bl'];
      zoneCenter.textContent = cur.length ? `${cur.length} zone${cur.length === 1 ? '' : 's'} lit` : 'Off';
      const defs = [
        ['tl', 'z-tl', 'TL'], ['t', 'z-t', 'Top'], ['tr', 'z-tr', 'TR'],
        ['l', 'z-l', 'L'], ['r', 'z-r', 'R'],
        ['bl', 'z-bl', 'BL'], ['b', 'z-b', 'Bottom'], ['br', 'z-br', 'BR'],
      ];
      for (const [id, cls, lbl] of defs) {
        const on = cur.includes(id);
        zoneScreen.append(h('button', {
          type: 'button',
          class: `zbtn ${cls}${on ? ' on' : ''}`,
          onclick: () => {
            const next = on ? cur.filter((x) => x !== id) : [...cur, id];
            set({ cornerZones: next });
          },
        }, lbl));
      }
      const presets = [
        ['4 Corners', ['tl', 'tr', 'br', 'bl']],
        ['Bottom only', ['bl', 'b', 'br']],
        ['Top only', ['tl', 't', 'tr']],
        ['Top + Left', ['tl', 't', 'l', 'bl']],
        ['Left & Right', ['tl', 'l', 'bl', 'tr', 'r', 'br']],
        ['All around', ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l']],
      ];
      for (const [label, arr] of presets) {
        const match = arr.length === cur.length && arr.every((x) => cur.includes(x));
        const b = h('button', { type: 'button', class: 'chip', onclick: () => set({ cornerZones: arr }) }, label);
        b.setAttribute('aria-pressed', String(match));
        zonePresets.append(b);
      }
    } else {
      const cur = Array.isArray(S().glowEdges) ? S().glowEdges : ['top', 'right', 'bottom', 'left'];
      zoneCenter.textContent = cur.length ? `${cur.length} edge${cur.length === 1 ? '' : 's'} lit` : 'Off';
      const defs = [
        ['top', 'z-full-t', 'Top'],
        ['bottom', 'z-full-b', 'Bottom'],
        ['left', 'z-full-l', 'L'],
        ['right', 'z-full-r', 'R'],
      ];
      for (const [id, cls, lbl] of defs) {
        const on = cur.includes(id);
        zoneScreen.append(h('button', {
          type: 'button',
          class: `zbtn ${cls}${on ? ' on' : ''}`,
          onclick: () => {
            const next = on ? cur.filter((x) => x !== id) : [...cur, id];
            set({ glowEdges: next });
          },
        }, lbl));
      }
      const presets = [
        ['All edges', ['top', 'right', 'bottom', 'left']],
        ['Bottom only', ['bottom']],
        ['Top & Bottom', ['top', 'bottom']],
        ['Top & Left', ['top', 'left']],
        ['Left & Right', ['left', 'right']],
      ];
      for (const [label, arr] of presets) {
        const match = arr.length === cur.length && arr.every((x) => cur.includes(x));
        const b = h('button', { type: 'button', class: 'chip', onclick: () => set({ glowEdges: arr }) }, label);
        b.setAttribute('aria-pressed', String(match));
        zonePresets.append(b);
      }
    }
  }
  updaters.push(renderZonePicker);

  const screens = h('div', { class: 'chips' });
  updaters.push(() => {
    const key = st.displays.map((d) => d.id + d.label).join('|');
    if (screens.dataset.key !== key) {
      screens.dataset.key = key;
      screens.textContent = '';
      for (const d of st.displays) {
        const b = h('button', { type: 'button', class: 'chip', onclick: () => {
          const all = st.displays.map((x) => x.id);
          const cur = Array.isArray(S().glowDisplays) ? S().glowDisplays : all;
          const next = cur.includes(d.id) ? cur.filter((x) => x !== d.id) : [...cur, d.id];
          set({ glowDisplays: next.length === all.length ? null : next });
        } }, d.label);
        b.dataset.id = d.id;
        screens.append(b);
      }
    }
    const gd = S().glowDisplays;
    for (const b of screens.children) b.setAttribute('aria-pressed', String(!Array.isArray(gd) || gd.includes(+b.dataset.id)));
  });

  sec.append(
    mod(
      row('Edge light', null, toggle('glow')),
      row('Shape', null, h('div', { class: 'chips' }, shapeChips), true)),
    head('Colour'),
    mod(
      row('Match the album cover', null, h('label', { class: 'sw' }, albumSw, h('i'))),
      row('Your own', null, [pickOwn('primary'), pickOwn('secondary'),
        h('button', { type: 'button', class: 'btn', onclick: () => set({ useAlbum: true, rainbow: false }) }, 'Reset')]),
      row('', null, h('div', { class: 'chips' }, rainbow, palChips), true)),
    head('Size and motion'),
    mod(
      row('Thickness', null, slider('thickness', { rmin: 1, rmax: 100, min: 1, max: 200, step: 1, unit: 'px' })),
      row('Spill', null, slider('glowSize', { rmin: 0.1, rmax: 8, min: 0.05, max: 15, step: 0.05, unit: '\u00d7' })),
      row('Beat reaction', 'Also moves the lyric effects', slider('effectScale', { rmin: 0.2, rmax: 4, min: 0.1, max: 8, step: 0.05, unit: '\u00d7' })),
      more(
        row('Stay softly lit when quiet', null, toggle('idleGlow')),
        h('div', { class: 'row block' }, zoneWrap),
        row('Screens with light and weather', null, screens, true))),
  );
}

// ---------- Extras: companions and weather ----------
let extrasView = 'companion';
function buildExtras(sec) {
  sec.textContent = '';
  const comp = h('div'), sky = h('div');
  const views = [['companion', 'Companion', comp], ['weather', 'Weather', sky]];
  const picker = h('div', { class: 'seg', role: 'group' });
  const show = () => views.forEach(([id, , el], i) => {
    el.hidden = id !== extrasView;
    picker.children[i].setAttribute('aria-pressed', String(id === extrasView));
  });
  picker.append(...views.map(([id, label]) => h('button', { type: 'button', onclick: () => { extrasView = id; show(); } }, label)));

  const discs = meta.discStyles || [];
  const discGrid = h('div', { class: 'gal' }, discs.map((d) => {
    const card = cardFor(d.id, d.name, d.desc, DISC_THUMBS[d.id], () => set({ discStyle: d.id, showDisc: true }), () => (S().discStyle || 'vinyl') === d.id);
    card.classList.add('g-disc');
    return card;
  }));

  const petHint = h('span', null, 'Uses track genre or live spectral analysis');
  const petRow = row('Blob Pet mood', petHint, h('div', { class: 'chips' },
    chip('Auto (genre)', () => set({ petMood: 'auto' }), () => S().petMood === 'auto'),
    chip('Pop', () => set({ petMood: 'pop' }), () => S().petMood === 'pop'),
    chip('EDM', () => set({ petMood: 'electronic' }), () => S().petMood === 'electronic'),
    chip('Rock', () => set({ petMood: 'rock' }), () => S().petMood === 'rock'),
    chip('Hip-Hop', () => set({ petMood: 'hiphop' }), () => S().petMood === 'hiphop'),
    chip('Chill', () => set({ petMood: 'chill' }), () => S().petMood === 'chill'),
  ), true);
  updaters.push(() => {
    const np = st.nowPlaying;
    petHint.textContent = np && np.genre ? `Detected genre: ${np.genre} (${np.mood})` : 'Uses track genre metadata or live audio spectrum fallback';
  });

  updaters.push(() => { petRow.hidden = S().discStyle !== 'pet'; });
  comp.append(
    mod(
      row('Show companion', null, toggle('showDisc')),
      row('Size', null, slider('discSize', { rmin: 48, rmax: 1200, min: 32, max: 2200, step: 1, unit: 'px' })),
      petRow,
      more(row('Rotation', null, slider('discRot', { min: -180, max: 180, step: 1, unit: '\u00b0' })))),
    discGrid);

  const skyGrid = h('div', { class: 'gal' }, (meta.weatherTypes || []).map(([id, name, desc]) => {
    const card = cardFor(id, name, desc, WEATHER_THUMBS[id], () => set({ weather: id }), () => (S().weather || 'off') === id);
    card.classList.add('g-weather');
    return card;
  }));
  sky.append(
    mod(
      row('Intensity', null, slider('weatherIntensity', { rmin: 0.2, rmax: 3, min: 0.1, max: 4, step: 0.05, unit: '\u00d7' })),
      row('React to music', null, toggle('weatherAudio')),
      more(
        row('Wind', 'Negative blows left', slider('weatherWind', { rmin: -1.5, rmax: 1.5, min: -1.5, max: 1.5, step: 0.05 })),
        row('Tint with your colours', null, toggle('weatherTint')))),
    skyGrid);

  sec.append(h('div', { class: 'tools' }, picker), comp, sky);
  show();
}

// ---------- App ----------
function buildApp(sec) {
  sec.textContent = '';
  const ver = h('span', null, '');
  const upHint = h('span', null, 'Up to date');
  const upFill = h('i');
  const upBar = h('div', { class: 'up-bar' }, upFill);
  const upBtn = h('button', { class: 'btn', type: 'button' }, 'Check for updates');
  upBtn.addEventListener('click', () => {
    const u = st.update || {};
    if (u.status === 'ready') hs.act('install-update');
    else if (u.status === 'available') hs.act('download-update');
    else hs.act('check-update');
  });

  updaters.push(() => {
    ver.textContent = 'Version ' + st.version;
    const u = st.update || { status: 'idle' };
    upBar.classList.toggle('show', u.status === 'downloading');
    upFill.style.width = (u.progress || 0) + '%';
    upBtn.disabled = u.status === 'checking' || u.status === 'downloading';
    upBtn.className = 'btn' + (u.status === 'ready' ? ' ok' : u.status === 'available' ? ' pri' : '');
    if (u.status === 'checking') { upHint.textContent = 'Checking GitHub releases\u2026'; upBtn.textContent = 'Checking\u2026'; }
    else if (u.status === 'available') { upHint.textContent = `${u.releaseName || ('v' + u.version)} is available on GitHub`; upBtn.textContent = 'Download update'; }
    else if (u.status === 'downloading') { upHint.textContent = `Downloading ${u.releaseName || ('v' + u.version)} (${u.progress || 0}%)`; upBtn.textContent = 'Downloading\u2026'; }
    else if (u.status === 'ready') { upHint.textContent = `${u.releaseName || ('v' + u.version)} verified (SHA-256) \u2014 click Install & restart when ready`; upBtn.textContent = 'Install & restart'; }
    else if (u.status === 'up-to-date') { upHint.textContent = `Halo v${st.version} is up to date`; upBtn.textContent = 'Check for updates'; }
    else if (u.status === 'error') { upHint.textContent = `Update check failed (${u.error || 'network error'})`; upBtn.textContent = 'Retry'; }
    else { upHint.textContent = `Halo v${st.version} \u00b7 GitHub Releases`; upBtn.textContent = 'Check for updates'; }
  });

  const updates = st.storeBuild
    ? mod(row('Updates', 'Handled by the Microsoft Store'))
    : mod(
      row('Update automatically', 'From GitHub releases, checksum verified', toggle('autoUpdate')),
      h('div', { class: 'row' }, h('div', { class: 'lab' }, upHint, upBar), h('div', { class: 'ctl' }, upBtn)));

  const quality = h('div', { class: 'chips' },
    chip('Best looking', () => set({ fpsCap: 0, glowQuality: 'high', reducedEffects: false }),
      () => S().fpsCap === 0 && S().glowQuality === 'high' && !S().reducedEffects),
    chip('Balanced', () => set({ fpsCap: 60, glowQuality: 'medium', reducedEffects: false }),
      () => S().fpsCap === 60 && S().glowQuality === 'medium' && !S().reducedEffects),
    chip('Light on the PC', () => set({ fpsCap: 30, glowQuality: 'low', reducedEffects: true, pauseFullscreen: true, pauseMaximized: true }),
      () => S().fpsCap === 30 && S().glowQuality === 'low' && !!S().reducedEffects));

  sec.append(
    head('Full-screen player'),
    mod(
      row('Keep the screen awake', 'While music plays in the player', toggle('playerKeepAwake')),
      row('Cover art, light and controls', 'Ctrl+Alt+N', h('button', { class: 'btn pri', type: 'button', onclick: () => hs.act('open-player') }, 'Open player'))),
    head('Desktop'),
    mod(
      row('Layer', null, seg('layer', [['desktop', 'Behind apps'], ['top', 'Above apps']])),
      row('Now-playing card on new songs', null, toggle('trackToast')),
      row('Hide after pause', '0 keeps everything visible', slider('fadeSec', { rmin: 0, rmax: 60, min: 0, max: 300, step: 1, unit: 's', zero: 'never' })),
      row('Only react to music', 'Ignores videos in your browser', toggle('musicOnly')),
      row('Put everything back', 'Resets lyric and companion positions', h('button', { class: 'btn', type: 'button', onclick: () => hs.act('reset-layout') }, 'Reset positions'))),
    head('Performance'),
    mod(
      row('', null, quality, true),
      more(
        row('Pause under fullscreen apps', null, toggle('pauseFullscreen')),
        row('Pause under maximised apps', null, toggle('pauseMaximized')),
        row('On battery', null, seg('batteryMode', [['off', 'Keep running'], ['eco', 'Eco'], ['pause', 'Pause']])),
        row('Frame rate', null, seg('fpsCap', [[20, '20'], [30, '30'], [60, '60'], [0, 'Native']])),
        row('Light resolution', null, seg('glowQuality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])),
        row('Fewer effects', 'Turns off heavy blurs and shadows', toggle('reducedEffects')),
        row('Listen to the music', 'Off stops audio capture', toggle('audioReactive')))),
    head('Startup and privacy'),
    mod(
      row('Start with Windows', st.packaged ? null : 'Needs the installed version', toggle('startWithWindows', !st.packaged)),
      row('Start in the tray', null, toggle('startMinimized')),
      row('Online lyrics and cover art', 'Sends title and artist to LRCLIB and iTunes', toggle('onlineLookups'))),
    head('Updates'),
    updates,
    head('Shortcuts'),
    mod(
      row('Move and resize', null, h('kbd', null, 'Ctrl + Alt + L')),
      row('Full-screen player', null, h('kbd', null, 'Ctrl + Alt + N')),
      row('Pause or resume', null, h('kbd', null, 'Ctrl + Alt + P')),
      row('Quit', null, h('kbd', null, 'Ctrl + Alt + Q'))),
    mod(row(ver, 'MIT licence. Not affiliated with Microsoft, Spotify, Apple or Google.', h('button', { class: 'btn danger', type: 'button', onclick: () => hs.act('quit') }, 'Quit Halo'))),
  );
}

// ---------- header ----------
function syncShell() {
  const s = S();
  const root = document.documentElement.style;
  root.setProperty('--ui-c1', s.primary || '#7c5cff');
  root.setProperty('--ui-c2', s.secondary || '#ff4fa3');
  const np = st.nowPlaying;
  $('np-title').textContent = np ? np.title || 'Unknown track' : 'Nothing playing';
  $('np-sub').textContent = np ? [np.artist, np.genre].filter(Boolean).join(', ') || (np.playing ? 'Playing' : 'Paused') : 'Play some music and Halo follows along';
  const url = st.art && /^[A-Za-z0-9+/=]+$/.test(st.art) ? `url("data:image/jpeg;base64,${st.art}")` : '';
  $('np-art').style.backgroundImage = url;
  $('np-art').textContent = url ? '' : '\u266a';
  $('wash').style.backgroundImage = url;
  const rt = st.runtime || {};
  $('pause').textContent = rt.manualPaused ? 'Resume' : 'Pause';
  $('edit').textContent = st.editMode ? 'Done moving' : 'Move & resize';
  $('edit').classList.toggle('ok', !!st.editMode);
}

// ---------- shell ----------
function sync() {
  syncShell();
  for (const u of updaters) u();
}
function fillFonts() {
  if (!localFontsTried || !fontNames.length) fontNames = meta.fonts.slice();
  fontPickers.forEach((p) => p.refresh());
}
function showTab(name) {
  for (const s of document.querySelectorAll('main > section')) s.classList.toggle('show', s.id === 'tab-' + name);
  for (const n of document.querySelectorAll('.nav')) { if (n.dataset.tab === name) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); }
  document.querySelector('main').scrollTop = 0;
  try { sessionStorage.setItem('tab', name); } catch { /* ignore */ }
}
function build() {
  updaters.length = 0;
  buildStyles($('tab-styles'));
  buildText($('tab-text'));
  buildLight($('tab-light'));
  buildExtras($('tab-extras'));
  buildApp($('tab-app'));
  fillFonts();
  sync();
}
document.querySelectorAll('.nav').forEach((n) => n.addEventListener('click', () => showTab(n.dataset.tab)));
$('edit').addEventListener('click', () => hs.act('toggle-edit'));
$('pause').addEventListener('click', () => hs.act('toggle-pause'));
$('player').addEventListener('click', () => hs.act('open-player'));

hs.init().then(({ meta: m, state }) => {
  meta = m; st = state;
  build();
  let tab = 'styles';
  try { tab = sessionStorage.getItem('tab') || 'styles'; } catch { /* ignore */ }
  showTab(document.getElementById('tab-' + tab) ? tab : 'styles');
});
hs.onState((s) => { st = s; if (meta) sync(); });
hs.onMeta((m) => { meta = m; fillFonts(); });
