const {
  dialog, app, BrowserWindow, Tray, Menu, Notification, nativeImage, screen, session, desktopCapturer, ipcMain, globalShortcut, powerMonitor, powerSaveBlocker,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const readline = require('readline');
const { spawn } = require('child_process');
const mediaFilter = require('./media-filter');
const REPO_SLUG = 'arvgdhi/HaloVisual';
const isStoreBuild = Boolean(process.windowsStore);
const apiUserAgent = () => `Halo/${app.getVersion()} (https://github.com/${REPO_SLUG})`;
app.setAppUserModelId('com.halo.overlay');

if (!app.requestSingleInstanceLock()) app.quit();

let quitting = false;

// ---------- catalogue ----------
const FONTS_FALLBACK = [
  'Segoe UI', 'Segoe UI Variable Display', 'Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia',
  'Times New Roman', 'Cambria', 'Constantia', 'Calibri', 'Candara', 'Corbel', 'Consolas', 'Courier New',
  'Bahnschrift', 'Impact', 'Comic Sans MS', 'Lucida Handwriting', 'Brush Script MT', 'Ink Free', 'Segoe Script',
];
const SHAPES = [
  ['corners', 'Corner glow'], ['classic', 'Halo rim'], ['ripple', 'Music ripple'],
  ['liquid', 'Plasma silk'], ['aurora', 'Northern curtains'], ['bars', 'Prism equalizer'],
  ['pulse', 'Beat shockwave'], ['nebula', 'Stardust drift'], ['rounded', 'Floating frame'],
];
// rec = the box size (width, height) each style looks best in
const STYLE_DEFS = [
  { id: 'simple', group: 'Lyric lines', name: 'Simple', desc: 'Clean Spotify-style line shifts — no blur, word fills, or reveals.', rec: [760, 280] },
  { id: 'classic', group: 'Lyric lines', name: 'Classic', desc: 'Each word fills with colour as it is sung.', rec: [760, 170] },
  { id: 'pop', group: 'Lyric lines', name: 'Pop', desc: 'A colour sticker slaps in behind the word being sung.', rec: [760, 170] },
  { id: 'rise', group: 'Lyric lines', name: 'Rise', desc: 'Words slide up out of an invisible slot.', rec: [760, 170] },
  { id: 'typewriter', group: 'Lyric lines', name: 'Typewriter', desc: 'Fixed-pitch letters typed behind a block caret.', rec: [760, 170] },
  { id: 'wave', group: 'Lyric lines', name: 'Wave', desc: 'Letters ripple with speed and height driven by the music.', rec: [760, 170] },
  { id: 'beat', group: 'Lyric lines', name: 'Beat pulse', desc: 'Poster type whose colour plates split on every beat.', rec: [760, 170] },
  { id: 'blur', group: 'Lyric lines', name: 'Silk', desc: 'Letters come into focus where they stand, like a lens finding them.', rec: [760, 170] },
  { id: 'spotlight', group: 'Lyric lines', name: 'Spotlight', desc: 'One big word at a time, the line small underneath.', rec: [760, 240] },

  { id: 'ship', group: 'Kinetic type', name: 'Wall', desc: 'The song on one rising wall, each word popping up letter by letter.', rec: [780, 340] },
  { id: 'fisheye', group: 'Kinetic type', name: 'Fisheye', desc: 'Lyrics warped through a bulging spherical fisheye lens.', rec: [680, 380] },
  { id: 'visual', group: 'Kinetic type', name: 'Visual', desc: 'A centred stack built around the biggest word, with a drawn icon.', rec: [640, 300] },
  { id: 'fisheyeVisual', group: 'Kinetic type', name: 'Fisheye Visual', desc: 'Fisheye lens, with icons beside the words that have one.', rec: [680, 380] },

  { id: 'butter', group: 'Kinetic type', name: 'Butter', desc: 'Short phrases glide in and out, with icons and a passing light.', rec: [820, 200] },
  { id: 'slot', group: 'Kinetic type', name: 'Slot Machine', desc: 'Three words at a time, dropped in like reels beside a changing icon.', rec: [640, 260] },
  { id: 'magnetic', group: 'Motion scenes', name: 'Magnetic', desc: 'A turning record of dots that snaps into the words.', rec: [760, 340] },

  { id: 'code', group: 'Motion scenes', name: 'Code', desc: 'The lyric typed out as code, under a blinking red cursor.', rec: [720, 250] },
  { id: 'codeVisual', group: 'Motion scenes', name: 'Code Visual', desc: 'Code, with icons beside the words that have one.', rec: [720, 250] },
  { id: 'branches', group: 'Motion scenes', name: 'Branches', desc: 'A line draws itself, and each word lights a node on it.', rec: [820, 240] },
  { id: 'web', group: 'Motion scenes', name: 'Web', desc: 'Each line spun into a spider\u2019s web, a strand for every word.', rec: [580, 440] },
  { id: 'constellation', group: 'Motion scenes', name: 'Constellation', desc: 'Each line traced as a constellation, star by star.', rec: [820, 290] },
  { id: 'halfDisc', group: 'Motion scenes', name: 'Disc Orbit', desc: 'Half a spinning disc on the screen edge with lyrics curving outside its rim.', rec: [540, 620] },
  { id: 'ribbons', group: 'Motion scenes', name: 'Ribbons', desc: 'The line rides a broad silk ribbon that moves with the music.', rec: [920, 320] },

  { id: 'chat', group: 'Native design', name: 'Messages', desc: 'The song as a message thread, a bubble for every line.', rec: [520, 330] },
  { id: 'money', group: 'Native design', name: 'Payments', desc: 'The song as a run of payments, one for every line.', rec: [520, 310] },
  { id: 'map', group: 'Native design', name: 'Map', desc: 'A walk across the city, with a pin for every line.', rec: [680, 380] },
  { id: 'notify', group: 'Native design', name: 'Notifications', desc: 'Lines arrive as lock-screen notifications, stacks and widgets.', rec: [520, 350] },
];
const styleDef = (id) => STYLE_DEFS.find((s) => s.id === id);
const DISC_STYLES = [
  { id: 'vinyl', group: 'Records', name: 'Classic Vinyl', desc: 'Dark grooved LP with the album cover as its centre label and a tonearm.' },
  { id: 'picture', group: 'Records', name: 'Picture Disc', desc: 'Full-bleed album art pressed across the entire spinning vinyl surface.' },
  { id: 'neon', group: 'Records', name: 'Neon Acrylic', desc: 'Translucent glowing vinyl tinted with your active accent colours.' },
  { id: 'cd', group: 'Records', name: 'Holographic CD', desc: 'Compact disc with iridescent prism reflections and a clear inner hub.' },
  { id: 'turntable', group: 'Records', name: 'Turntable Deck', desc: 'Minimalist dark plinth deck with a glowing strobe dot and tonearm.' },
  { id: 'sleeve', group: 'Records', name: 'Album Sleeve', desc: 'Rounded album cover sleeve with the spinning vinyl record sliding out.' },

  { id: 'laser', group: 'Visualizers & Pets', name: 'Laser Show', desc: 'Multi-beam concert lasers that sweep, split, and strobe with the beat.' },
  { id: 'pet', group: 'Visualizers & Pets', name: 'Stick Figure', desc: 'Nods to the beat, changes pose, and dozes off when the music stops.' },
  { id: 'orb', group: 'Visualizers & Pets', name: 'Plasma Core', desc: '3D harmonic energy orb morphing with bass, mids, and vocals.' },
  { id: 'waveform', group: 'Visualizers & Pets', name: 'Radial Spectrum', desc: 'Circular studio frequency analyzer with live oscilloscope wave.' },
  { id: 'cassette', group: 'Visualizers & Pets', name: 'Retro Cassette', desc: 'Translucent neon tape deck with progress-synced spools and VU meters.' },
];
const CANVAS_COMPANIONS = new Set(['laser', 'pet', 'orb', 'waveform', 'cassette']);
const LYRIC_THEMES = [
  ['white', 'Pure White', ['#ffffff']],
  ['album', 'Match Album', ['album1']],
  ['album-duo', 'Album Duo', ['album1', 'album2']],
  ['cyber-duo', 'Cyber Duo', ['#00f5d4', '#ff2a85']],
  ['ember-duo', 'Ember & Gold', ['#ff4d4d', '#ffd166']],
  ['sunset-trio', 'Sunset Trio', ['#ff5e7e', '#ff9f1c', '#ffe66d']],
  ['aurora-trio', 'Aurora Trio', ['#4ade80', '#38bdf8', '#c084fc']],
  ['ocean-trio', 'Deep Ocean', ['#00bbf9', '#00f5d4', '#9b5de5']],
  ['candy-quad', 'Candy Pop', ['#ff7eb3', '#7afcff', '#feff9c', '#c490ff']],
  ['synth-quad', 'Synthwave', ['#ff2a6d', '#05d9e8', '#f9c80e', '#d1f7ff']],
  ['prism-quad', 'Prism', ['#ff595e', '#ffca3a', '#8ac926', '#38bdf8']],
  ['custom', 'Custom', []],
];
const WEATHER_TYPES = [
  ['off', 'Off', 'Clear desktop with no weather overlay.'],
  ['rain', 'Midnight Rain', 'Parallax slanted rain streaks with subtle bottom edge splashes.'],
  ['storm', 'Thunderstorm', 'Driving rain with branching lightning bolts and beat-reactive flashes.'],
  ['snow', 'Snowfall', 'Soft depth-of-field snowflakes drifting on musical gusts.'],
  ['sakura', 'Sakura Petals', 'Fluttering blossoms tumbling diagonally on the wind.'],
  ['embers', 'Embers & Fireflies', 'Warm glowing sparks and fireflies rising with the beat.'],
  ['starfall', 'Shooting Stars', 'Twinkling night dust with luminous meteors on musical peaks.'],
];
const VIBE_PRESETS = [
  {
    id: 'midnight-rain',
    name: 'Midnight Rain',
    desc: 'Simple lyrics, rain, cool bottom glow & vinyl',
    colors: ['#38bdf8', '#818cf8'],
    patch: {
      lyricStyle: 'simple', pastLines: 1, futureLines: 2, lineBlur: false,
      lyricTheme: 'ocean-trio', lyricHueShift: 0, lyricHueCycle: false,
      glow: true, shape: 'corners', cornerZones: ['bl', 'b', 'br'],
      useAlbum: false, rainbow: false, primary: '#38bdf8', secondary: '#818cf8',
      weather: 'rain', weatherIntensity: 1.1, weatherWind: 0.3, weatherTint: true,
      showDisc: true, discStyle: 'vinyl',
    },
  },
  {
    id: 'cyber-club',
    name: 'Cyber Club',
    desc: 'Laser show, music ripple, neon ribbons',
    colors: ['#00f5d4', '#ff2a85'],
    patch: {
      lyricStyle: 'ribbons', lyricTheme: 'synth-quad', lyricHueShift: 0, lyricHueCycle: true, lyricHueSpeed: 1.2,
      glow: true, shape: 'ripple', glowEdges: ['top', 'right', 'bottom', 'left'],
      useAlbum: false, rainbow: false, primary: '#00f5d4', secondary: '#ff2a85',
      weather: 'embers', weatherIntensity: 1.2, weatherTint: true,
      showDisc: true, discStyle: 'laser', effectScale: 1.5,
    },
  },
  {
    id: 'cozy-orbit',
    name: 'Cozy Orbit',
    desc: 'Half-disc edge orbit, warm sakura & blob pet',
    colors: ['#ff9ecd', '#ffd166'],
    patch: {
      lyricStyle: 'halfDisc', halfDiscSide: 'left', halfDiscG: null,
      lyricTheme: 'sunset-trio', lyricHueShift: 0, lyricHueCycle: false,
      glow: true, shape: 'aurora', glowEdges: ['top', 'bottom', 'left'],
      useAlbum: true, rainbow: false,
      weather: 'sakura', weatherIntensity: 1.0, weatherWind: 0.35, weatherTint: false,
      showDisc: true, discStyle: 'pet', petMood: 'auto',
    },
  },
  {
    id: 'thunder-drop',
    name: 'Thunder Drop',
    desc: 'Beat shockwave, storm lightning & plasma core',
    colors: ['#60a5fa', '#c084fc'],
    patch: {
      lyricStyle: 'ship', lyricTheme: 'cyber-duo', lyricHueShift: 0, lyricHueCycle: false,
      glow: true, shape: 'pulse', glowEdges: ['top', 'right', 'bottom', 'left'],
      useAlbum: false, rainbow: false, primary: '#60a5fa', secondary: '#c084fc',
      weather: 'storm', weatherIntensity: 1.5, weatherWind: 0.45, weatherAudio: true, weatherTint: true,
      showDisc: true, discStyle: 'orb', effectScale: 1.6,
    },
  },
  {
    id: 'starlight',
    name: 'Starlight',
    desc: 'Constellation lines, stardust drift & meteors',
    colors: ['#a78bfa', '#38bdf8'],
    patch: {
      lyricStyle: 'constellation', lyricTheme: 'aurora-trio', lyricHueShift: 0, lyricHueCycle: false,
      glow: true, shape: 'nebula', glowEdges: ['top', 'right', 'bottom', 'left'],
      useAlbum: false, rainbow: false, primary: '#a78bfa', secondary: '#38bdf8',
      weather: 'starfall', weatherIntensity: 1.2, weatherTint: true,
      showDisc: true, discStyle: 'waveform',
    },
  },
];
const ALL_CORNER_ZONES = ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'];
const ALL_EDGES = ['top', 'right', 'bottom', 'left'];
const PET_CHARACTERS = ['headphones', 'cat', 'earbuds', 'beanie', 'cap', 'bucket', 'speaker'];
const PET_POSES = ['auto', 'stand', 'sit', 'kick', 'lean'];
const PET_COLORS = ['white', 'black', 'album', 'pink', 'blue', 'yellow', 'green'];
const PET_MOODS = ['auto', 'pop', 'electronic', 'rock', 'hiphop', 'chill'];
const LYRIC_COLORS = [
  ['White', 'white'], ['Match album art', 'album'], ['Pink', '#ff6bb5'], ['Cyan', '#4fe3ff'],
  ['Yellow', '#ffe14f'], ['Green', '#62f08c'], ['Orange', '#ff9a3c'], ['Violet', '#a98bff'],
];
const PALETTES = [
  ['Violet / Pink', '#7c5cff', '#ff4fa3'],
  ['Cyan / Blue', '#22d3ee', '#3b82f6'],
  ['Sunset', '#ff7a18', '#ff3d6e'],
  ['Mint / Teal', '#34d399', '#06b6d4'],
  ['Gold / Red', '#ffd166', '#ef476f'],
  ['White', '#ffffff', '#9aa4ff'],
];
const HEX = /^#[0-9a-f]{6}$/i;

// ---------- settings ----------
const DEFAULTS = {
  glow: true,
  lyrics: true,
  idleGlow: true,
  thickness: 6,
  glowSize: 1,
  effectScale: 1,
  useAlbum: true,
  rainbow: false,
  primary: '#7c5cff',
  secondary: '#ff4fa3',
  shape: 'corners',
  cornerZones: ['tl', 'tr', 'br', 'bl'],
  glowEdges: ['top', 'right', 'bottom', 'left'],
  offsetMs: 0,
  font: 'Segoe UI',
  bold: true,
  fontSize: 34,
  lyricStyle: 'classic',
  lyricAlign: 'center',    // left | center | right
  lyricColor: 'white',
  lyricTheme: 'white',
  lyricCustomCount: 3,
  lyricCustomColors: ['#ff6bb5', '#4fe3ff', '#ffe14f', '#a98bff'],
  lyricHueShift: 0,
  lyricHueCycle: false,
  lyricHueSpeed: 1,
  halfDiscSide: 'left',
  halfDiscG: null,
  nativeTheme: 'dark',     // dark | light, for Messages, Payments and Map
  lyricRot: 0,
  lyricW: 760,             // lyric box size (DIP)
  lyricH: 170,
  boxAuto: true,           // true until the box is resized by hand; then styles stop resizing it
  pastLines: 0,            // Spotify-style: lines shown before the current one
  futureLines: 1,          // ...and after it
  lineBlur: false,         // blur lines that are further from the current one
  layer: 'desktop',        // 'desktop' = behind all apps, 'top' = above all apps
  fadeSec: 10,             // fade everything after this many seconds paused (0 = never)
  musicOnly: true,         // ignore browser videos like Reels/Shorts unless they look like music
  glowDisplays: null,      // null = every screen, otherwise an array of display ids
  showDisc: true,
  discStyle: 'vinyl',
  petMood: 'auto',
  petCharacter: 'headphones',
  petPose: 'auto',
  petColor: 'white',
  discSize: 200,
  discRot: 0,
  weather: 'off',
  weatherIntensity: 1,
  weatherWind: 0.25,
  weatherAudio: true,
  weatherTint: true,
  trackToast: true,
  savedPresets: [],
  lyricG: null,            // global desktop position (DIP) of the lyric box centre, null = default
  discG: null,             // same for the record
  startWithWindows: false,
  autoUpdate: true,
  onlineLookups: true,
  installedAssetId: null,
  settingsShown: false,
  pauseFullscreen: true,
  pauseMaximized: true,
  batteryMode: 'eco',      // 'off' | 'eco' | 'pause'
  fpsCap: 60,              // 0 (native) | 20 | 30 | 60
  glowQuality: 'medium',   // 'low' | 'medium' | 'high'
  reducedEffects: false,
  audioReactive: true,
  startMinimized: false,
  playerStyle: 'original', // cover style of the full-screen player
  playerKeepAwake: true,   // hold the screen on while the player is open and music plays
  playerTour: 0,           // version of the welcome tour already seen
  playerDisplay: null,     // display id, null = primary
};
const PLAYER_STYLES = ['original', 'microdots', 'codestyle', 'headliner', 'stitch'];
let settings = { ...DEFAULTS };
let editMode = false;
let manualPaused = false;
let systemLocked = false;
let onBattery = false;
let occludedFs = new Set();
let occludedMax = new Set();
let mediaIdleSent = null;
let lastRuntimeSig = '';
let lastAudioOwner = null;
let lastZConfig = '';
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    settings = { ...DEFAULTS, ...saved };
    if (typeof saved.futureLines !== 'number' && saved.showNext === false) settings.futureLines = 0; // from older versions
    if (typeof saved.bold !== 'boolean' && typeof saved.fontWeight === 'number') settings.bold = saved.fontWeight >= 600;
    if (!saved.lyricTheme && saved.lyricColor) {
      if (saved.lyricColor === 'white') settings.lyricTheme = 'white';
      else if (saved.lyricColor === 'album') settings.lyricTheme = 'album';
      else if (HEX.test(saved.lyricColor)) {
        settings.lyricTheme = 'custom';
        settings.lyricCustomCount = 1;
        const cols = Array.isArray(settings.lyricCustomColors) ? settings.lyricCustomColors.slice(0, 4) : DEFAULTS.lyricCustomColors.slice();
        cols[0] = saved.lyricColor;
        settings.lyricCustomColors = cols;
      }
    }
    if (!LYRIC_THEMES.some(([id]) => id === settings.lyricTheme)) settings.lyricTheme = 'white';
    if (!Array.isArray(settings.lyricCustomColors) || settings.lyricCustomColors.length < 4) {
      settings.lyricCustomColors = DEFAULTS.lyricCustomColors.map((c, i) => (Array.isArray(saved.lyricCustomColors) && HEX.test(saved.lyricCustomColors[i] || '') ? saved.lyricCustomColors[i] : c));
    }
    if (!Array.isArray(settings.cornerZones)) settings.cornerZones = DEFAULTS.cornerZones.slice();
    else settings.cornerZones = settings.cornerZones.filter((z) => ALL_CORNER_ZONES.includes(z));
    if (!Array.isArray(settings.glowEdges)) settings.glowEdges = ALL_EDGES.slice();
    else settings.glowEdges = settings.glowEdges.filter((e) => ALL_EDGES.includes(e));
    if (!WEATHER_TYPES.some(([id]) => id === settings.weather)) settings.weather = 'off';
    if (!PET_MOODS.includes(settings.petMood)) settings.petMood = 'auto';
    if (!PET_CHARACTERS.includes(settings.petCharacter)) settings.petCharacter = 'headphones';
    if (!PET_POSES.includes(settings.petPose)) settings.petPose = 'auto';
    if (!PET_COLORS.includes(settings.petColor)) settings.petColor = 'white';
    if (settings.halfDiscSide !== 'right') settings.halfDiscSide = 'left';
    if (!Array.isArray(settings.savedPresets)) settings.savedPresets = [];
    if (!SHAPES.some(([id]) => id === settings.shape)) settings.shape = 'corners';
    if (!styleDef(settings.lyricStyle)) settings.lyricStyle = 'classic';
    if (!DISC_STYLES.some((s) => s.id === settings.discStyle)) settings.discStyle = 'vinyl';
    if (!['off', 'eco', 'pause'].includes(settings.batteryMode)) settings.batteryMode = 'eco';
    if (!['low', 'medium', 'high'].includes(settings.glowQuality)) settings.glowQuality = 'medium';
    if (![0, 20, 30, 60].includes(settings.fpsCap)) settings.fpsCap = 60;
  } catch { /* first run */ }
}
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch { /* ignore */ }
  }, 300);
}

function scriptPath(name) {
  return app.isPackaged ? path.join(process.resourcesPath, name) : path.join(__dirname, name);
}

// ---------- displays and global positions ----------
function virtualBounds() {
  const all = screen.getAllDisplays();
  const x1 = Math.min(...all.map((d) => d.bounds.x));
  const y1 = Math.min(...all.map((d) => d.bounds.y));
  const x2 = Math.max(...all.map((d) => d.bounds.x + d.bounds.width));
  const y2 = Math.max(...all.map((d) => d.bounds.y + d.bounds.height));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
function insideSomeDisplay(p) {
  return screen.getAllDisplays().some((d) =>
    p.x >= d.bounds.x && p.x <= d.bounds.x + d.bounds.width && p.y >= d.bounds.y && p.y <= d.bounds.y + d.bounds.height);
}
function effPos(saved, fx, fy) {
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) && insideSomeDisplay(saved)) return saved;
  const b = screen.getPrimaryDisplay().bounds;
  return { x: Math.round(b.x + b.width * fx), y: Math.round(b.y + b.height * fy) };
}
function effLyricPos() {
  if (settings.lyricStyle === 'halfDisc') {
    if (settings.halfDiscG && Number.isFinite(settings.halfDiscG.x) && Number.isFinite(settings.halfDiscG.y) && insideSomeDisplay(settings.halfDiscG)) {
      return settings.halfDiscG;
    }
    const b = screen.getPrimaryDisplay().bounds;
    const x = settings.halfDiscSide === 'right'
      ? Math.round(b.x + b.width - settings.lyricW / 2)
      : Math.round(b.x + settings.lyricW / 2);
    return { x, y: Math.round(b.y + b.height * 0.5) };
  }
  return effPos(settings.lyricG, 0.5, 0.84);
}
function glowOn(id) {
  return !Array.isArray(settings.glowDisplays) || settings.glowDisplays.includes(id);
}
function displayList() {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id, primary: d.id === primaryId,
    label: `Screen ${i + 1}${d.id === primaryId ? ' (primary)' : ''} \u00b7 ${d.size.width}\u00d7${d.size.height}`,
  }));
}

// ---------- overlay windows ----------
let overlays = [];
let lastMedia = null;
let lastArt = null;
let lastLyrics = { lines: null };

function liveOverlays() { return overlays.filter((w) => !w.isDestroyed()); }
function broadcast(channel, data) {
  for (const w of liveOverlays()) w.webContents.send(channel, data);
  if (channel === 'media' || channel === 'art') {
    sendPlayer({ [channel]: data });
    if (channel === 'media') { updateKeepAwake(); fetchSharpArt(); }
  }
}

let audioRetryTimer = null;
let lastAudioTriggerAt = 0;

function effectivePerf() {
  const ecoActive = !!(onBattery && settings.batteryMode === 'eco');
  const fpsCap = ecoActive
    ? (settings.fpsCap === 0 ? 30 : Math.min(settings.fpsCap, 30))
    : settings.fpsCap;
  const glowQuality = ecoActive ? 'low' : settings.glowQuality;
  const reducedEffects = !!(settings.reducedEffects || ecoActive);
  return { fpsCap, glowQuality, reducedEffects, ecoActive, onBattery };
}

function rectsIntersect(a, b) {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

function displayHasContent(win) {
  if (editMode) return true;
  if (!win || win.isDestroyed()) return false;
  if ((settings.glow || settings.weather !== 'off') && glowOn(win.displayId)) return true;
  const disp = screen.getAllDisplays().find((d) => d.id === win.displayId);
  if (!disp) return true;
  const db = {
    x1: disp.bounds.x,
    y1: disp.bounds.y,
    x2: disp.bounds.x + disp.bounds.width,
    y2: disp.bounds.y + disp.bounds.height,
  };
  if (settings.lyrics) {
    const lp = effLyricPos();
    const r = Math.hypot(settings.lyricW, settings.lyricH) / 2 + 80;
    if (rectsIntersect({ x1: lp.x - r, y1: lp.y - r, x2: lp.x + r, y2: lp.y + r }, db)) return true;
  }
  if (settings.showDisc) {
    const dp = effPos(settings.discG, 0.11, 0.76);
    const r = settings.discSize * 0.85 + 80;
    if (rectsIntersect({ x1: dp.x - r, y1: dp.y - r, x2: dp.x + r, y2: dp.y + r }, db)) return true;
  }
  return false;
}

function pauseReasonFor(win) {
  if (editMode) return null;
  if (playerDisplayId() === win.displayId) return 'player'; // the player covers this screen
  if (manualPaused) return 'manual';
  if (systemLocked) return 'locked';
  if (onBattery && settings.batteryMode === 'pause') return 'battery';
  if (settings.pauseFullscreen && occludedFs.has(win.displayId)) return 'fullscreen';
  if (settings.layer === 'desktop' && settings.pauseMaximized && occludedMax.has(win.displayId)) return 'maximized';
  if (!displayHasContent(win)) return 'empty';
  return null;
}

function needsAudio(win) {
  return !!(
    win &&
    !win.isDestroyed() &&
    !win.paused &&
    settings.audioReactive &&
    (
      (settings.glow && glowOn(win.displayId)) ||
      (settings.weather !== 'off' && settings.weatherAudio && glowOn(win.displayId)) ||
      (settings.showDisc && CANVAS_COMPANIONS.has(settings.discStyle)) ||
      (settings.lyrics && ['beat', 'wave', 'ribbons', 'halfDisc', 'fisheye', 'fisheyeVisual'].includes(settings.lyricStyle))
    )
  );
}
function needsArt() {
  return !!(
    playerOpen() ||
    settings.showDisc ||
    settings.useAlbum ||
    settings.lyricColor === 'album' ||
    settings.lyricTheme === 'album' ||
    settings.lyricTheme === 'album-duo' ||
    settings.lyricStyle === 'halfDisc' ||
    settings.trackToast
  );
}
function runtimeObj() {
  const live = liveOverlays();
  const totalCount = live.length;
  let activeCount = 0;
  const pauseReasons = [];
  for (const w of live) {
    if (w.paused) {
      if (w.pauseReason && !pauseReasons.includes(w.pauseReason)) pauseReasons.push(w.pauseReason);
    } else {
      activeCount++;
    }
  }
  const perf = effectivePerf();
  return {
    manualPaused,
    onBattery,
    ecoActive: perf.ecoActive,
    allPaused: totalCount > 0 ? activeCount === 0 : (manualPaused || systemLocked || (onBattery && settings.batteryMode === 'pause')),
    activeCount,
    totalCount,
    pauseReasons,
  };
}

function audioOwnerWin() {
  const live = liveOverlays().filter(needsAudio);
  if (!live.length) return null;
  return live.find((w) => settings.glow && glowOn(w.displayId)) || live[0];
}
function triggerAudio(win, forceRestart = false) {
  if (!win || win.isDestroyed()) return;
  lastAudioTriggerAt = Date.now();
  // getDisplayMedia needs a user gesture, hence the `true`
  win.webContents
    .executeJavaScript(`typeof startAudio==="function"&&startAudio(${forceRestart ? 'true' : 'false'})`, true)
    .catch(() => {});
}

function sendSettings(win, owner = audioOwnerWin()) {
  if (win.isDestroyed()) return;
  const id = win.displayId;
  const disp = screen.getAllDisplays().find((d) => d.id === id) || screen.getPrimaryDisplay();
  const live = liveOverlays();
  const isOwner = owner === win;
  win.webContents.send('settings', {
    ...settings,
    paused: !!win.paused,
    pauseReason: win.pauseReason || null,
    perf: effectivePerf(),
    here: {
      glow: glowOn(id),
      primary: id === screen.getPrimaryDisplay().id,
      audioOwner: isOwner,
      multiScreen: live.length > 1,
    },
    editMode,
    preview: false,
    origin: { x: disp.bounds.x, y: disp.bounds.y }, // this window's top-left in global desktop coordinates
    virt: virtualBounds(),
    lyricPos: effLyricPos(),
    discPos: effPos(settings.discG, 0.11, 0.76),
  });
}

let lastTop = null;
function applyLayerFlags(nudge = false) {
  const top = editMode || settings.layer === 'top';
  if (top !== lastTop) {
    lastTop = top;
    for (const w of liveOverlays()) {
      if (top) w.setAlwaysOnTop(true, 'screen-saver');
      else w.setAlwaysOnTop(false);
    }
  }
  applyZ(nudge);
}

function reconcileOverlays(forceSettings = false) {
  const live = liveOverlays();
  const changes = new Map();
  for (const win of live) {
    const reason = pauseReasonFor(win);
    const nextPaused = !!reason;
    const prevPaused = !!win.paused;
    const stateChanged = nextPaused !== prevPaused || reason !== (win.pauseReason || null);
    const becamePaused = nextPaused && !prevPaused;
    const becameActive = !nextPaused && prevPaused;
    win.paused = nextPaused;
    win.pauseReason = reason;
    changes.set(win, { stateChanged, becamePaused, becameActive });
  }

  const curOwner = audioOwnerWin();
  const ownerChanged = curOwner !== lastAudioOwner;
  lastAudioOwner = curOwner;

  let anyBecameActive = false;
  for (const win of live) {
    const c = changes.get(win);
    if (c.becamePaused) {
      sendSettings(win, curOwner);
      if (!win.isDestroyed()) win.hide();
    } else if (c.becameActive) {
      if (!win.isDestroyed()) win.showInactive();
      sendSettings(win, curOwner);
      anyBecameActive = true;
    } else if (forceSettings || ownerChanged || c.stateChanged) {
      sendSettings(win, curOwner);
    }

    if (win === curOwner) {
      if (forceSettings || ownerChanged || c.becameActive) triggerAudio(win, false);
    } else if (forceSettings || ownerChanged || c.becamePaused) {
      win.webContents.executeJavaScript('typeof stopAudio==="function"&&stopAudio()', false).catch(() => {});
    }
  }

  if (anyBecameActive) applyLayerFlags(true);

  const rt = runtimeObj();
  if (mediaProc && mediaProc.stdin.writable && rt.allPaused !== mediaIdleSent) {
    mediaIdleSent = rt.allPaused;
    try { mediaProc.stdin.write(rt.allPaused ? 'idle:1\n' : 'idle:0\n'); } catch { /* ignore */ }
  }

  const sig = JSON.stringify(rt);
  if (sig !== lastRuntimeSig) {
    lastRuntimeSig = sig;
    sendState();
    scheduleTray();
  }
}

function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function createOverlay(display) {
  const { x, y, width, height } = display.bounds;
  const win = new BrowserWindow({
    x, y, width, height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    thickFrame: false,
    alwaysOnTop: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false,
    },
  });
  hardenWindow(win);
  win.displayId = display.id;
  win.paused = false;
  win.pauseReason = null;
  win.webContents.on('console-message', (_e, _lvl, msg) => console.log('[overlay]', msg));
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, 'overlay.html'));
  win.webContents.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    const reason = pauseReasonFor(win);
    win.paused = !!reason;
    win.pauseReason = reason;
    if (!win.paused) win.showInactive();
    if (lastMedia) win.webContents.send('media', lastMedia);
    if (lastArt) win.webContents.send('art', lastArt);
    win.webContents.send('lyrics', lastLyrics);
    lastTop = null;
    applyLayerFlags(true);
    reconcileOverlays(true);
    applyZ(true);
  });
  return win;
}

function createOverlays() {
  clearTimeout(audioRetryTimer);
  audioRetryTimer = null;
  lastAudioOwner = null;
  lastTop = null;
  for (const w of liveOverlays()) w.destroy();
  overlays = screen.getAllDisplays().map(createOverlay);
}

// ---------- z-order helper (keeps the overlay behind apps, via PowerShell + user32) ----------
let zproc = null;
function startZorder() {
  const ps = spawn('powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath('zorder.ps1')],
    { windowsHide: true });
  ps.stdin.on('error', () => {});
  readline.createInterface({ input: ps.stdout }).on('line', (line) => {
    if (!line.startsWith('occ:')) return;
    try {
      const data = JSON.parse(line.slice(4));
      occludedFs = new Set(Array.isArray(data.fs) ? data.fs.map(Number) : []);
      occludedMax = new Set(Array.isArray(data.max) ? data.max.map(Number) : []);
      reconcileOverlays(false);
    } catch (e) {
      console.log('[zorder parse error]', e.message);
    }
  });
  readline.createInterface({ input: ps.stderr }).on('line', (l) => console.log('[zorder error]', l));
  ps.on('exit', () => { zproc = null; lastZConfig = ''; if (!quitting) setTimeout(startZorder, 3000); });
  zproc = ps;
  lastZConfig = '';
  try { ps.stdin.write(`pid:${process.pid}\n`); } catch { /* ignore */ }
  applyZ(true);
}
function applyZ(nudge = false) {
  if (!zproc || !zproc.stdin.writable) return;
  const mode = editMode || settings.layer === 'top' ? 'top' : 'bottom';
  const watchFs = !editMode && settings.pauseFullscreen ? '1' : '0';
  const watchMax = !editMode && settings.layer === 'desktop' && settings.pauseMaximized ? '1' : '0';
  const displays = screen.getAllDisplays();
  const entries = [];
  for (const w of liveOverlays()) {
    const h = w.getNativeWindowHandle();
    const hwnd = (h.length >= 8 ? h.readBigUInt64LE(0) : BigInt(h.readUInt32LE(0))).toString();
    const disp = displays.find((d) => d.id === w.displayId);
    const b = disp ? disp.bounds : w.getBounds();
    const centerDip = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    const pt = screen.dipToScreenPoint ? screen.dipToScreenPoint(centerDip) : centerDip;
    entries.push(`${w.displayId}=${hwnd}=${Math.round(pt.x)}=${Math.round(pt.y)}`);
  }
  const cfg = `config:${mode}|${watchFs}|${watchMax}|${entries.join(',')}`;
  if (cfg !== lastZConfig) {
    lastZConfig = cfg;
    try { zproc.stdin.write(cfg + '\n'); } catch { /* ignore */ }
  } else if (nudge) {
    try { zproc.stdin.write('nudge\n'); } catch { /* ignore */ }
  }
}

// ---------- on-screen layout editing ----------
// Overlays stay click-through except exactly where the lyric box / record / handles are,
// so the settings window and the rest of Windows remain usable while editing.
let editTimer = null;
function setEdit(on) {
  editMode = on;
  clearTimeout(editTimer);
  for (const win of liveOverlays()) {
    win.setFocusable(on);
    win.setIgnoreMouseEvents(true, on ? { forward: true } : undefined);
  }
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setAlwaysOnTop(on, 'screen-saver');
  applyLayerFlags(true);
  reconcileOverlays(true);
  sendState();
  scheduleTray();
  if (on) editTimer = setTimeout(() => setEdit(false), 20 * 60 * 1000); // safety: auto-exit
}
ipcMain.on('edit-done', () => setEdit(false));
ipcMain.on('ignore', (e, v) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (w && editMode) w.setIgnoreMouseEvents(!!v, { forward: true });
});

function clampGlobal(p) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  const v = virtualBounds();
  return {
    x: Math.max(v.x, Math.min(v.x + v.w, Math.round(p.x))),
    y: Math.max(v.y, Math.min(v.y + v.h, Math.round(p.y))),
  };
}
ipcMain.on('layout', (_e, d) => {
  const patch = {};
  const l = clampGlobal(d && d.lyricPos);
  if (l) {
    if (settings.lyricStyle === 'halfDisc') {
      patch.halfDiscG = l;
      const disp = screen.getDisplayNearestPoint(l) || screen.getPrimaryDisplay();
      patch.halfDiscSide = l.x >= disp.bounds.x + disp.bounds.width * 0.5 ? 'right' : 'left';
    } else {
      patch.lyricG = l;
    }
  }
  const c = clampGlobal(d && d.discPos); if (c) patch.discG = c;
  commit(patch);
});
// live values while dragging, so the overlays on other screens follow along
ipcMain.on('live-pos', (e, d) => {
  if (!d || (d.key !== 'lyricPos' && d.key !== 'discPos')) return;
  const pos = clampGlobal(d.pos);
  if (!pos) return;
  for (const w of liveOverlays()) if (w.webContents !== e.sender) w.webContents.send('live-pos', { key: d.key, pos });
});
ipcMain.on('live-box', (e, d) => {
  if (!d || !Number.isFinite(d.w) || !Number.isFinite(d.h)) return;
  for (const w of liveOverlays()) if (w.webContents !== e.sender) w.webContents.send('live-box', { w: d.w, h: d.h });
});

// ---------- one place that validates and applies every setting change ----------
const NUM = {
  fontSize: [8, 400, 0], discSize: [32, 2200, 0], thickness: [1, 200, 0], glowSize: [0.05, 15, 2],
  effectScale: [0.1, 8, 2], lyricRot: [-180, 180, 0], discRot: [-180, 180, 0],
  lyricW: [80, 5000, 0], lyricH: [30, 3000, 0], pastLines: [0, 16, 0], futureLines: [0, 16, 0],
  offsetMs: [-8000, 8000, 0], fadeSec: [0, 300, 0], lyricHueShift: [-180, 180, 0],
  lyricHueSpeed: [0.1, 5, 2], lyricCustomCount: [1, 4, 0],
  weatherIntensity: [0.1, 4, 2], weatherWind: [-1.5, 1.5, 2],
};
const BOOL = [
  'glow', 'lyrics', 'showDisc', 'idleGlow', 'rainbow', 'useAlbum', 'lineBlur', 'bold',
  'lyricHueCycle', 'weatherAudio', 'weatherTint', 'trackToast',
  'startWithWindows', 'musicOnly', 'autoUpdate', 'onlineLookups',
  'pauseFullscreen', 'pauseMaximized', 'reducedEffects', 'audioReactive', 'startMinimized', 'playerKeepAwake',
];

function sanitize(d) {
  const patch = {};
  if (!d || typeof d !== 'object') return patch;
  for (const [k, [lo, hi, dp]] of Object.entries(NUM)) {
    if (Number.isFinite(d[k])) {
      const f = 10 ** dp;
      patch[k] = Math.max(lo, Math.min(hi, Math.round(d[k] * f) / f));
    }
  }
  for (const k of BOOL) if (typeof d[k] === 'boolean') patch[k] = d[k];
  if (styleDef(d.lyricStyle)) patch.lyricStyle = d.lyricStyle;
  if (PLAYER_STYLES.includes(d.playerStyle)) patch.playerStyle = d.playerStyle;
  if (Number.isInteger(d.playerTour) && d.playerTour >= 0 && d.playerTour < 1000) patch.playerTour = d.playerTour;
  if (DISC_STYLES.some((s) => s.id === d.discStyle)) patch.discStyle = d.discStyle;
  if (SHAPES.some(([id]) => id === d.shape)) patch.shape = d.shape;
  if (['left', 'center', 'right'].includes(d.lyricAlign)) patch.lyricAlign = d.lyricAlign;
  if (d.halfDiscSide === 'left' || d.halfDiscSide === 'right') patch.halfDiscSide = d.halfDiscSide;
  if (d.halfDiscG === null) patch.halfDiscG = null;
  else if (d.halfDiscG && Number.isFinite(d.halfDiscG.x) && Number.isFinite(d.halfDiscG.y)) patch.halfDiscG = clampGlobal(d.halfDiscG);
  if (PET_MOODS.includes(d.petMood)) patch.petMood = d.petMood;
  if (PET_CHARACTERS.includes(d.petCharacter)) patch.petCharacter = d.petCharacter;
  if (PET_POSES.includes(d.petPose)) patch.petPose = d.petPose;
  if (PET_COLORS.includes(d.petColor)) patch.petColor = d.petColor;
  if (WEATHER_TYPES.some(([id]) => id === d.weather)) patch.weather = d.weather;
  if (LYRIC_THEMES.some(([id]) => id === d.lyricTheme)) patch.lyricTheme = d.lyricTheme;
  if (Array.isArray(d.lyricCustomColors)) {
    const base = Array.isArray(settings.lyricCustomColors) ? settings.lyricCustomColors.slice(0, 4) : DEFAULTS.lyricCustomColors.slice();
    for (let i = 0; i < 4; i++) if (HEX.test(d.lyricCustomColors[i] || '')) base[i] = d.lyricCustomColors[i];
    patch.lyricCustomColors = base;
  }
  if (Array.isArray(d.cornerZones)) {
    patch.cornerZones = [...new Set(d.cornerZones.filter((z) => ALL_CORNER_ZONES.includes(z)))];
  }
  if (Array.isArray(d.glowEdges)) {
    patch.glowEdges = [...new Set(d.glowEdges.filter((e) => ALL_EDGES.includes(e)))];
  }
  if (Array.isArray(d.savedPresets)) {
    patch.savedPresets = d.savedPresets
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.patch && typeof p.patch === 'object')
      .slice(0, 24)
      .map((p) => ({
        id: p.id.slice(0, 48),
        name: p.name.trim().slice(0, 40) || 'Custom Vibe',
        colors: Array.isArray(p.colors) ? p.colors.filter((c) => HEX.test(c || '')).slice(0, 4) : [],
        patch: p.patch,
      }));
  }
  if (d.nativeTheme === 'dark' || d.nativeTheme === 'light') patch.nativeTheme = d.nativeTheme;
  if (d.layer === 'desktop' || d.layer === 'top') patch.layer = d.layer;
  if (['off', 'eco', 'pause'].includes(d.batteryMode)) patch.batteryMode = d.batteryMode;
  if (['low', 'medium', 'high'].includes(d.glowQuality)) patch.glowQuality = d.glowQuality;
  if ([0, 20, 30, 60].includes(d.fpsCap)) patch.fpsCap = d.fpsCap;
  if (d.lyricColor === 'white' || d.lyricColor === 'album' || HEX.test(d.lyricColor || '')) patch.lyricColor = d.lyricColor;
  if (typeof d.font === 'string') {
    const f = d.font.replace(/['"\\;{}<>\r\n]/g, '').trim().slice(0, 80); // any installed font name
    if (f) patch.font = f;
  }
  if (HEX.test(d.primary || '')) patch.primary = d.primary;
  if (HEX.test(d.secondary || '')) patch.secondary = d.secondary;
  if ((patch.primary || patch.secondary) && !('useAlbum' in patch) && !('rainbow' in patch)) {
    patch.useAlbum = false; patch.rainbow = false; // picking a colour means "custom"
  }
  if (d.glowDisplays === null) patch.glowDisplays = null;
  else if (Array.isArray(d.glowDisplays)) {
    const ids = screen.getAllDisplays().map((x) => x.id);
    patch.glowDisplays = d.glowDisplays.filter((x) => ids.includes(x));
  }
  if (patch.halfDiscSide && patch.halfDiscSide !== settings.halfDiscSide && !('halfDiscG' in d)) {
    patch.halfDiscG = null;
  }
  if (patch.lyricStyle === 'simple' && settings.lyricStyle !== 'simple' && settings.pastLines === 0 && settings.futureLines <= 1 && !('pastLines' in d)) {
    patch.pastLines = 1;
    patch.futureLines = 2;
  }
  // box size follows the style until you size the box yourself
  if (patch.lyricStyle && patch.lyricStyle !== settings.lyricStyle && (settings.boxAuto !== false || patch.lyricStyle === 'halfDisc' || settings.lyricStyle === 'halfDisc')) {
    const rec = styleDef(patch.lyricStyle).rec;
    if (!('lyricW' in d)) patch.lyricW = rec[0];
    if (!('lyricH' in d)) patch.lyricH = rec[1];
  } else if (('lyricW' in patch || 'lyricH' in patch) && !patch.lyricStyle && !d.keepBoxAuto) {
    patch.boxAuto = false;
  }
  return patch;
}

function commit(patch) {
  if (!patch || !Object.keys(patch).length) return;
  const hadArt = needsArt();
  settings = { ...settings, ...patch };
  if ('startWithWindows' in patch && app.isPackaged) {
    try { app.setLoginItemSettings({ openAtLogin: !!patch.startWithWindows }); } catch { /* Store/MSIX fallback */ }
  }
  scheduleSave();
  applyLayerFlags();
  reconcileOverlays(true);
  if ('musicOnly' in patch) applySessions(lastSessions);
  if ('onlineLookups' in patch && patch.onlineLookups && currentKey && lastMedia && !lastMedia.none) {
    if (!lastLyrics.lines) loadLyrics(lastMedia);
    if (needsArt() && !lastArt) {
      const token = ++artToken;
      setTimeout(() => { if (token === artToken && !lastArt) fetchArtFallback(lastMedia, token); }, 800);
    }
  }
  if (!hadArt && needsArt() && currentKey && !lastArt && lastMedia && !lastMedia.none) {
    if (lastMedia.hasThumb && thumbRequestedFor !== currentKey && mediaProc && mediaProc.stdin.writable) {
      thumbRequestedFor = currentKey;
      try { mediaProc.stdin.write(`thumb:${currentKey}\n`); } catch { /* ignore */ }
    } else {
      const token = ++artToken;
      setTimeout(() => { if (token === artToken && !lastArt) fetchArtFallback(lastMedia, token); }, 800);
    }
  }
  sendState();
  sendPlayer({ settings: { ...settings } });
  updateKeepAwake();
  scheduleTray();
}
ipcMain.on('prefs', (_e, d) => commit(sanitize(d)));

// ---------- GitHub auto-updater (tagged releases + SHA-256 verified) ----------
const ALLOWED_UPDATE_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);
const SHA256_RE = /^[a-f0-9]{64}$/i;
const SEMVER_TAG_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?)$/i;
const updateDir = () => path.join(app.getPath('userData'), 'updates');

let updateState = {
  status: 'idle',
  version: null,
  releaseName: null,
  progress: 0,
  error: null,
  installerPath: null,
  assetId: null,
  assetUrl: null,
  assetName: null,
  checksumUrl: null,
  sha256: null,
};
let lastReleaseEtag = null;
let lastReleaseJson = null;

function isTrustedUpdateUrl(rawUrl, requireRepoPrefix = false) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    if (requireRepoPrefix) {
      return u.hostname === 'github.com' && u.pathname.startsWith(`/${REPO_SLUG}/releases/download/`);
    }
    return ALLOWED_UPDATE_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

function parseSha256ForFile(text, fileName) {
  const want = path.basename(fileName || '').toLowerCase();
  if (!want || typeof text !== 'string') return null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (!m) continue;
    const entryName = path.basename(m[2].trim().replace(/^["']|["']$/g, '')).toLowerCase();
    if (entryName === want) return m[1].toLowerCase();
  }
  return null;
}

function hashFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(64 * 1024);
    let n = 0;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function digestsEqual(a, b) {
  if (!SHA256_RE.test(a || '') || !SHA256_RE.test(b || '')) return false;
  return crypto.timingSafeEqual(Buffer.from(a.toLowerCase(), 'hex'), Buffer.from(b.toLowerCase(), 'hex'));
}

function cmpVer(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

async function checkForUpdates(manual = false) {
  if (isStoreBuild) return;
  if (updateState.status === 'checking' || updateState.status === 'downloading') return;
  const prevReady = updateState.status === 'ready' && updateState.installerPath && fs.existsSync(updateState.installerPath) ? { ...updateState } : null;
  updateState = { ...updateState, status: 'checking', error: null };
  sendState();
  try {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': apiUserAgent() };
    if (lastReleaseEtag) headers['If-None-Match'] = lastReleaseEtag;
    const r = await fetch(`https://api.github.com/repos/${REPO_SLUG}/releases/latest`, {
      headers,
      signal: AbortSignal.timeout(15000),
    });
    let rel = null;
    if (r.status === 304 && lastReleaseJson) {
      rel = lastReleaseJson;
    } else if (r.status === 404) {
      updateState = {
        status: 'up-to-date', version: app.getVersion(), releaseName: null, progress: 0, error: null,
        installerPath: null, assetId: null, assetUrl: null, assetName: null, checksumUrl: null, sha256: null,
      };
      sendState();
      return;
    } else if (!r.ok) {
      throw new Error(r.status === 403 ? 'GitHub rate limit reached; try again later' : `GitHub HTTP ${r.status}`);
    } else {
      rel = await r.json();
      const etag = r.headers.get('etag');
      if (etag) lastReleaseEtag = etag;
      lastReleaseJson = rel;
    }

    const tagMatch = rel && !rel.draft && !rel.prerelease ? String(rel.tag_name || '').match(SEMVER_TAG_RE) : null;
    const assets = Array.isArray(rel && rel.assets) ? rel.assets : [];
    const asset = tagMatch ? assets.find((a) => a && /^Halo-Setup-\d+\.\d+\.\d+.*\.exe$/i.test(a.name)) : null;
    const checksumAsset = tagMatch ? assets.find((a) => a && /^SHA256SUMS\.txt$/i.test(a.name)) : null;
    const ver = tagMatch ? tagMatch[1] : null;
    const isNewer = Boolean(
      ver &&
      asset &&
      isTrustedUpdateUrl(asset.browser_download_url, true) &&
      cmpVer(ver, app.getVersion()) > 0
    );

    if (!isNewer) {
      updateState = {
        status: 'up-to-date', version: app.getVersion(), releaseName: null, progress: 0, error: null,
        installerPath: null, assetId: null, assetUrl: null, assetName: null, checksumUrl: null, sha256: null,
      };
      sendState();
      return;
    }

    if (!checksumAsset || !isTrustedUpdateUrl(checksumAsset.browser_download_url, true)) {
      throw new Error('Release is missing SHA256SUMS.txt verification file');
    }

    if (prevReady && prevReady.assetId === asset.id && prevReady.sha256) {
      updateState = prevReady;
      sendState();
      return;
    }

    updateState = {
      status: 'available',
      version: ver,
      releaseName: rel.name || rel.tag_name || `v${ver}`,
      progress: 0,
      error: null,
      installerPath: null,
      assetId: asset.id,
      assetUrl: asset.browser_download_url,
      assetName: asset.name,
      checksumUrl: checksumAsset.browser_download_url,
      sha256: null,
    };
    console.log('[update] available:', updateState.releaseName, updateState.assetName);
    sendState();
    if (settings.autoUpdate || manual === 'download') downloadUpdate();
  } catch (e) {
    console.log('[update] check failed:', e.message);
    updateState = { ...updateState, status: 'error', error: e.message || 'Check failed' };
    sendState();
  }
}

async function downloadUpdate() {
  if (isStoreBuild) return;
  if (!updateState.assetUrl || !updateState.checksumUrl || updateState.status === 'downloading') return;
  if (!isTrustedUpdateUrl(updateState.assetUrl, true) || !isTrustedUpdateUrl(updateState.checksumUrl, true)) {
    updateState = { ...updateState, status: 'error', error: 'Untrusted update URL' };
    sendState();
    return;
  }
  const safeName = path.basename(updateState.assetName || '');
  if (!/^Halo-Setup-\d+\.\d+\.\d+.*\.exe$/i.test(safeName)) {
    updateState = { ...updateState, status: 'error', error: 'Invalid installer filename' };
    sendState();
    return;
  }
  const dir = updateDir();
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, safeName);
  const part = `${dest}.${Date.now()}.part`;
  updateState = { ...updateState, status: 'downloading', progress: 0, error: null };
  sendState();
  try {
    const sumRes = await fetch(updateState.checksumUrl, {
      headers: { 'User-Agent': apiUserAgent() },
      signal: AbortSignal.timeout(15000),
    });
    if (!sumRes.ok || (sumRes.url && !isTrustedUpdateUrl(sumRes.url, false))) {
      throw new Error(`Checksum HTTP ${sumRes.status}`);
    }
    const expectedSha = parseSha256ForFile(await sumRes.text(), safeName);
    if (!expectedSha) throw new Error('SHA-256 entry missing for installer');

    const r = await fetch(updateState.assetUrl, {
      headers: { 'User-Agent': apiUserAgent() },
      signal: AbortSignal.timeout(5 * 60 * 1000),
    });
    if (!r.ok || !r.body || (r.url && !isTrustedUpdateUrl(r.url, false))) {
      throw new Error(`Download HTTP ${r.status}`);
    }
    const total = Number(r.headers.get('content-length')) || 0;
    let loaded = 0;
    let lastEmit = 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(part, { mode: 0o600 });
    let writeErr = null;
    out.on('error', (err) => { writeErr = err; });
    const reader = r.body.getReader();
    while (true) {
      if (writeErr) throw writeErr;
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      if (!out.write(value)) {
        await new Promise((resolve, reject) => {
          if (writeErr) return reject(writeErr);
          out.once('drain', resolve);
        });
      }
      loaded += value.length;
      if (total > 0) {
        const pct = Math.min(99, Math.round((loaded / total) * 100));
        const now = Date.now();
        if (pct !== updateState.progress && now - lastEmit > 150) {
          lastEmit = now;
          updateState.progress = pct;
          sendState();
        }
      }
    }
    if (writeErr) throw writeErr;
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));

    const actualSha = hash.digest('hex');
    if (!digestsEqual(actualSha, expectedSha)) {
      throw new Error('Integrity check failed (SHA-256 mismatch)');
    }

    // Clean out previous downloaded installers in the private updates folder
    try {
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (full !== part && full !== dest) {
          try { fs.unlinkSync(full); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }

    fs.renameSync(part, dest);
    updateState = { ...updateState, status: 'ready', progress: 100, installerPath: dest, sha256: actualSha, error: null };
    console.log('[update] downloaded and verified:', dest);
    sendState();
    scheduleTray();
    notifyUpdateReady();
  } catch (e) {
    try { if (fs.existsSync(part)) fs.unlinkSync(part); } catch { /* ignore */ }
    console.log('[update] download failed:', e.message);
    updateState = { ...updateState, status: 'error', error: e.message || 'Download failed' };
    sendState();
  }
}

let notifiedAssetId = null;
function notifyUpdateReady() {
  if (updateState.status !== 'ready' || updateState.assetId === notifiedAssetId) return;
  if (!Notification.isSupported()) return;
  notifiedAssetId = updateState.assetId;
  const label = updateState.releaseName || ('v' + updateState.version);
  const n = new Notification({
    title: 'Halo update ready',
    body: `${label} is verified and ready. Click to launch the installer and restart Halo.`,
    icon: path.join(__dirname, 'build', 'icon.png'),
  });
  n.on('click', () => installUpdate());
  n.show();
}

let installingUpdate = false;
function installUpdate() {
  if (isStoreBuild) return;
  if (installingUpdate || updateState.status !== 'ready' || !updateState.installerPath || !updateState.sha256) return;
  const resolved = path.resolve(updateState.installerPath);
  const allowedDir = path.resolve(updateDir()) + path.sep;
  if (!resolved.startsWith(allowedDir) || !fs.existsSync(resolved)) {
    updateState = { ...updateState, status: 'error', error: 'Installer file missing; please re-download' };
    sendState();
    return;
  }
  try {
    const diskSha = hashFileSha256(resolved);
    if (!digestsEqual(diskSha, updateState.sha256)) {
      try { fs.unlinkSync(resolved); } catch { /* ignore */ }
      updateState = { ...updateState, status: 'error', installerPath: null, error: 'Installer changed on disk (SHA-256 mismatch)' };
      sendState();
      return;
    }
  } catch (e) {
    updateState = { ...updateState, status: 'error', error: e.message || 'Could not verify installer' };
    sendState();
    return;
  }
  installingUpdate = true;
  settings.installedAssetId = updateState.assetId;
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch { /* ignore */ }
  const child = spawn(resolved, [], { detached: true, stdio: 'ignore' });
  child.unref();
  app.quit();
}

// ---------- the settings window ----------
let settingsWin = null;
function stateObj() {
  const np = lastMedia && !lastMedia.none
    ? {
      title: lastMedia.title || '',
      artist: lastMedia.artist || '',
      album: lastMedia.album || '',
      genre: lastMedia.genre || '',
      mood: lastMedia.genreMood || 'pop',
      playing: !!lastMedia.playing,
    }
    : null;
  return {
    settings: { ...settings },
    editMode,
    runtime: runtimeObj(),
    displays: displayList(),
    nowPlaying: np,
    art: lastArt || null,
    packaged: app.isPackaged,
    storeBuild: isStoreBuild,
    version: app.getVersion(),
    update: { ...updateState },
  };
}
function metaObj() {
  return {
    fonts: systemFonts.length ? systemFonts : FONTS_FALLBACK,
    shapes: SHAPES,
    styles: STYLE_DEFS,
    discStyles: DISC_STYLES,
    palettes: PALETTES,
    lyricColors: LYRIC_COLORS,
    lyricThemes: LYRIC_THEMES,
    weatherTypes: WEATHER_TYPES,
    vibePresets: VIBE_PRESETS,
  };
}
function sendState() {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('state', stateObj());
}
function openSettings() {
  loadSystemFonts();
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 1060, height: 760, minWidth: 820, minHeight: 580,
    backgroundColor: '#000000', title: 'Halo', icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  hardenWindow(settingsWin);
  settingsWin.removeMenu();
  if (editMode) settingsWin.setAlwaysOnTop(true, 'screen-saver');
  settingsWin.loadFile(path.join(__dirname, 'settings.html'));
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => { settingsWin = null; });
}
ipcMain.handle('hs-init', () => ({ meta: metaObj(), state: stateObj() }));
ipcMain.on('hs-set', (_e, d) => commit(sanitize(d)));
ipcMain.on('hs-act', (_e, name) => {
  if (name === 'toggle-edit') setEdit(!editMode);
  else if (name === 'open-player') openPlayer();
  else if (name === 'toggle-pause') { manualPaused = !manualPaused; reconcileOverlays(false); }
  else if (name === 'reset-all') resetEverything();
  else if (name === 'reset-layout') commit({ lyricG: null, halfDiscG: null, discG: null, lyricRot: 0, discRot: 0 });
  else if (name === 'fit-box') { const r = styleDef(settings.lyricStyle).rec; commit({ lyricW: r[0], lyricH: r[1], boxAuto: true }); }
  else if (name === 'check-update') checkForUpdates(true);
  else if (name === 'download-update') downloadUpdate();
  else if (name === 'install-update') installUpdate();
  else if (name === 'quit') app.quit();
});

// ---------- every font installed on this PC (loaded lazily when Settings opens) ----------
let systemFonts = [];
let fontsLoaded = false;
let fontsLoading = false;
function loadSystemFonts() {
  if (fontsLoaded || fontsLoading) return;
  fontsLoading = true;
  const cmd = '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; ' +
    '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name } | ConvertTo-Json -Compress';
  const ps = spawn('powershell.exe', ['-NoProfile', '-Command', cmd], { windowsHide: true });
  let out = '';
  ps.stdout.on('data', (c) => { out += c; });
  ps.stderr.on('data', (c) => console.log('[fonts error]', String(c).trim()));
  ps.on('exit', () => {
    fontsLoading = false;
    try {
      let list = JSON.parse(out);
      if (typeof list === 'string') list = [list];
      systemFonts = [...new Set(list.filter((n) => typeof n === 'string' && n.trim()))]
        .sort((a, b) => a.localeCompare(b));
      fontsLoaded = true;
      console.log('[fonts]', systemFonts.length, 'installed fonts found');
      if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('meta', metaObj());
    } catch (e) { console.log('[fonts] could not read the font list:', e.message); }
  });
}

// ---------- back to a fresh install ----------
async function resetEverything() {
  const parent = settingsWin && !settingsWin.isDestroyed() ? settingsWin : undefined;
  const options = {
    type: 'warning',
    buttons: ['Cancel', 'Reset everything'],
    defaultId: 0,
    cancelId: 0,
    message: 'Reset Halo to its default settings?',
    detail: 'Every setting and on-screen position goes back to how it was on first launch. Your saved looks are kept.',
  };
  const { response } = await (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options));
  if (response !== 1) return;
  setEdit(false);
  const fresh = structuredClone(DEFAULTS);
  delete fresh.savedPresets; // the person's own work
  delete fresh.playerTour;
  commit(fresh);
}

// ---------- full-screen player ----------
let playerWin = null;
let awakeId = null;
const playerOpen = () => !!playerWin && !playerWin.isDestroyed();
function playerScreen() {
  return screen.getAllDisplays().find((d) => d.id === settings.playerDisplay) || screen.getPrimaryDisplay();
}
function playerDisplayId() {
  if (!playerOpen() || !playerWin.isFullScreen()) return null;
  return screen.getDisplayMatching(playerWin.getBounds()).id;
}
function sendPlayer(data) {
  if (playerOpen()) playerWin.webContents.send('pl-state', data);
}
function updateKeepAwake() {
  const want = playerOpen() && settings.playerKeepAwake && !!(lastMedia && lastMedia.playing);
  if (want && awakeId === null) awakeId = powerSaveBlocker.start('prevent-display-sleep');
  else if (!want && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
}
function playerState() {
  return {
    settings: { ...settings },
    media: lastMedia || { none: true },
    art: lastArt,
    hiArt: hiArt && hiArt.key === currentKey ? hiArt.b64 : null,
    shapes: SHAPES,
    displays: displayList(),
    windowDisplay: playerOpen() ? screen.getDisplayMatching(playerWin.getBounds()).id : playerScreen().id,
  };
}
function openPlayer() {
  if (playerOpen()) { playerWin.show(); playerWin.focus(); return; }
  const b = playerScreen().bounds;
  const win = new BrowserWindow({
    x: b.x + Math.round(b.width * 0.12), y: b.y + Math.round(b.height * 0.1),
    width: Math.round(b.width * 0.76), height: Math.round(b.height * 0.8), minWidth: 720, minHeight: 520,
    frame: false, backgroundColor: '#000000', title: 'Halo player', icon: path.join(__dirname, 'build', 'icon.png'), show: false,
    webPreferences: {
      preload: path.join(__dirname, 'player-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  playerWin = win;
  hardenWindow(win);
  win.loadFile(path.join(__dirname, 'player.html'));
  win.once('ready-to-show', () => {
    win.show();
    win.setFullScreen(true);
    if (lastMedia && !lastMedia.none) requestArt();
    win.webContents.executeJavaScript('typeof startAudio==="function"&&startAudio()', true).catch(() => {});
  });
  const changed = () => { if (!win.isDestroyed()) sendPlayer({ windowDisplay: screen.getDisplayMatching(win.getBounds()).id }); reconcileOverlays(false); };
  win.on('enter-full-screen', changed);
  win.on('leave-full-screen', changed);
  win.on('closed', () => { playerWin = null; updateKeepAwake(); reconcileOverlays(true); });
}
// a large copy of the cover, only for the full-screen player
let hiArt = null; // { key, b64 }
async function fetchSharpArt() {
  const m = lastMedia, key = currentKey;
  if (!playerOpen() || !m || m.none || !key || (hiArt && hiArt.key === key)) return;
  hiArt = { key, b64: null };
  sendPlayer({ hiArt: null });
  if (!m.title || !m.artist || !canQueryExternalApis(m)) return;
  try {
    const term = `${m.artist} ${mediaFilter.cleanTitle(m.title) || m.title}`;
    const r = await fetchJson(`https://itunes.apple.com/search?${new URLSearchParams({ term, entity: 'song', limit: '5' })}`);
    const meta = r && mediaFilter.pickBestItunesMeta(m, r.results);
    const url = meta && meta.artworkUrl100 && meta.artworkUrl100.replace('100x100bb', '1500x1500bb');
    if (!url || !isTrustedArtUrl(url)) return;
    const res = await fetch(url, { headers: { 'User-Agent': apiUserAgent() }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return;
    const b64 = Buffer.from(await res.arrayBuffer()).toString('base64');
    if (currentKey !== key) return;
    hiArt = { key, b64 };
    sendPlayer({ hiArt: b64 });
  } catch (e) { console.log('[art] large cover failed:', e.message); }
}

// the player always wants a cover, even if nothing on the desktop does
function requestArt() {
  fetchSharpArt();
  if (lastArt || !lastMedia || lastMedia.none) return;
  if (lastMedia.hasThumb && mediaProc && mediaProc.stdin.writable) {
    thumbRequestedFor = currentKey;
    try { mediaProc.stdin.write(`thumb:${currentKey}\n`); } catch { /* ignore */ }
  }
  const token = artToken;
  setTimeout(() => { if (token === artToken && !lastArt) fetchArtFallback(lastMedia, token); }, 1500);
}
function mediaControl(cmd, arg = 0) {
  if (!currentKey || !mediaProc || !mediaProc.stdin.writable) return;
  try { mediaProc.stdin.write(`ctl|${cmd}|${Math.round(arg)}|${currentKey}\n`); } catch { /* ignore */ }
}
ipcMain.handle('pl-init', () => playerState());
ipcMain.on('pl-act', (e, name, arg) => {
  if (!playerOpen() || e.sender !== playerWin.webContents) return;
  if (name === 'control' && ['toggle', 'next', 'prev', 'back', 'fwd'].includes(arg)) mediaControl(arg);
  else if (name === 'seek' && Number.isFinite(arg) && arg >= 0) mediaControl('seek', arg);
  else if (name === 'window') playerWin.setFullScreen(!playerWin.isFullScreen());
  else if (name === 'close') playerWin.close();
  else if (name === 'settings') { playerWin.setFullScreen(false); openSettings(); }
  else if (name === 'display') {
    const d = screen.getAllDisplays().find((x) => x.id === arg);
    if (!d) return;
    commit({ playerDisplay: d.id });
    const win = playerWin;
    const full = win.isFullScreen();
    const move = () => {
      if (win.isDestroyed()) return;
      win.setBounds({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: Math.max(720, d.bounds.width - 80), height: Math.max(520, d.bounds.height - 80) });
      if (full) win.setFullScreen(true);
      sendPlayer({ windowDisplay: d.id });
    };
    if (full) { win.once('leave-full-screen', move); win.setFullScreen(false); } else move();
  }
});

// ---------- system audio loopback (no native modules needed) ----------
let pendingSources = null;
function getScreenSources() {
  if (!pendingSources) {
    pendingSources = desktopCapturer
      .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .finally(() => { pendingSources = null; });
  }
  return pendingSources;
}
function isAllowedPermission(permission, details) {
  if (permission === 'local-fonts' || permission === 'display-capture') return true;
  if (permission === 'media') {
    // Electron 33 triggers 'media' with mediaTypes: [] for getDisplayMedia loopback capture;
    // still deny camera/microphone checks where mediaType/mediaTypes specify 'audio' or 'video'.
    if (details && Array.isArray(details.mediaTypes)) return details.mediaTypes.length === 0;
    if (details && details.mediaType) return details.mediaType === 'unknown';
  }
  return false;
}
function isLocalOrigin(wc, origin) {
  const url = origin || (wc && !wc.isDestroyed() ? wc.getURL() : '');
  return !url || url === 'null' || url.startsWith('file://');
}
function setupLoopback() {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const ok = isLocalOrigin(wc, details && details.requestingUrl) && isAllowedPermission(permission, details);
    if (!ok) console.log('[perm denied]', permission, details && details.mediaTypes);
    cb(ok);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin, details) => {
    const ok = isLocalOrigin(wc, origin) && isAllowedPermission(permission, details);
    if (!ok) console.log('[perm check denied]', permission, details && details.mediaType);
    return ok;
  });
  session.defaultSession.setDisplayMediaRequestHandler((_req, callback) => {
    getScreenSources()
      .then((sources) => {
        if (!sources || !sources.length) {
          console.log('[loopback] no screen sources available');
          callback({});
          return;
        }
        callback({ video: sources[0], audio: 'loopback' });
      })
      .catch((e) => {
        console.log('[loopback] getSources failed:', e && e.message);
        callback({});
      });
  });
}

ipcMain.on('audio-frame', (e, data) => {
  const owner = audioOwnerWin();
  if (!owner || e.sender !== owner.webContents) return;
  for (const w of liveOverlays()) {
    if (w !== owner && needsAudio(w)) w.webContents.send('audio-frame', data);
  }
});
ipcMain.on('audio-retry', (e, opts) => {
  const owner = audioOwnerWin();
  if (!owner || e.sender !== owner.webContents) return;
  const restart = !!(opts && opts.restart);
  const reqDelay = Number(opts && opts.delayMs) || 0;
  const minWait = Math.max(0, 1200 - (Date.now() - lastAudioTriggerAt));
  const wait = Math.max(minWait, reqDelay);
  clearTimeout(audioRetryTimer);
  audioRetryTimer = setTimeout(() => {
    audioRetryTimer = null;
    const curOwner = audioOwnerWin();
    if (curOwner) triggerAudio(curOwner, restart);
  }, wait);
});

// ---------- tray ----------
let tray = null;
let trayTimer = null;
function scheduleTray() { clearTimeout(trayTimer); trayTimer = setTimeout(buildTray, 250); }
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'logo.png'));
  return img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 32, height: 32 });
}
function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.on('click', openSettings);
  }
  const rt = runtimeObj();
  tray.setToolTip(rt.allPaused ? 'Halo (Paused) \u2013 click for settings' : 'Halo \u2013 click for settings');
  const toggle = (label, key) => ({ label, type: 'checkbox', checked: !!settings[key], click: (i) => commit({ [key]: i.checked }) });
  const items = [
    { label: 'Open Halo settings', click: openSettings },
    { label: 'Full-screen player  (Ctrl+Alt+N)', click: openPlayer },
    {
      label: manualPaused ? 'Resume desktop overlay  (Ctrl+Alt+P)' : 'Pause desktop overlay  (Ctrl+Alt+P)',
      click: () => { manualPaused = !manualPaused; reconcileOverlays(false); },
    },
  ];
  if (updateState.status === 'ready') {
    items.push({ label: `Install update (${updateState.releaseName || 'new'}) & restart`, click: installUpdate });
  }
  items.push(
    { type: 'separator' },
    toggle('Edge glow', 'glow'),
    toggle('Lyrics', 'lyrics'),
    toggle('Companion / Record', 'showDisc'),
    {
      label: 'Weather',
      submenu: WEATHER_TYPES.map(([id, label]) => ({
        label,
        type: 'radio',
        checked: settings.weather === id,
        click: () => commit({ weather: id }),
      })),
    },
    { type: 'separator' },
    { label: 'Edit layout on screen  (Ctrl+Alt+L)', type: 'checkbox', checked: editMode, click: () => setEdit(!editMode) },
    { type: 'separator' },
    { label: 'Quit Halo  (Ctrl+Alt+Q)', click: () => app.quit() },
  );
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

// ---------- lyrics (LRCLIB, free, no key) ----------
let lyricToken = 0;
const lyricsCache = new Map();
const artCache = new Map();
const CACHE_LIMIT = 100;

function cacheSet(map, key, val) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  if (map.size > CACHE_LIMIT) map.delete(map.keys().next().value);
}

function canQueryExternalApis(m) {
  if (!settings.onlineLookups || !m) return false;
  // Even if musicOnly is off, never send comms/social/video-call titles to external APIs.
  if (mediaFilter.classifyApp(m.app) === 'blocked') return false;
  return true;
}

function parseLrc(text) {
  const out = [];
  for (const raw of text.split('\n')) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const line = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const t of tags) out.push({ t: Math.round((+t[1] * 60 + +t[2]) * 1000), text: line });
  }
  return out.sort((a, b) => a.t - b.t);
}

async function fetchJson(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': apiUserAgent() },
    signal: AbortSignal.timeout(10000),
  });
  return r.ok ? r.json() : null;
}

async function loadLyrics(m) {
  const token = ++lyricToken;
  lastLyrics = { lines: null };
  broadcast('lyrics', lastLyrics);
  if (!m.title || !canQueryExternalApis(m)) return;

  const cacheKey = `${(m.artist || '').toLowerCase()}|${m.title.toLowerCase()}|${Math.round((m.durMs || 0) / 1000)}`;
  if (lyricsCache.has(cacheKey)) {
    lastLyrics = { lines: lyricsCache.get(cacheKey) };
    broadcast('lyrics', lastLyrics);
    return;
  }

  let data = null;
  let failed = false;
  try {
    const q = new URLSearchParams({ artist_name: m.artist || '', track_name: m.title });
    if (m.durMs) q.set('duration', String(Math.round(m.durMs / 1000)));
    data = await fetchJson(`https://lrclib.net/api/get?${q}`);
    const clean = mediaFilter.cleanTitle(m.title);
    if ((!data || !data.syncedLyrics) && clean && clean !== m.title) {
      const q2 = new URLSearchParams({ artist_name: m.artist || '', track_name: clean });
      if (m.durMs) q2.set('duration', String(Math.round(m.durMs / 1000)));
      data = await fetchJson(`https://lrclib.net/api/get?${q2}`);
    }
    if ((!data || !data.syncedLyrics) && m.artist) {
      const term = clean || m.title;
      const list = await fetchJson(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${m.artist} ${term}` })}`);
      data = mediaFilter.pickBestLyricMatch(m, list);
    }
  } catch (e) { failed = true; console.log('[lyrics] lookup failed:', e.message); }
  if (token !== lyricToken) return; // track changed meanwhile
  const parsed = data && data.syncedLyrics ? parseLrc(data.syncedLyrics) : null;
  if (!failed) cacheSet(lyricsCache, cacheKey, parsed); // a network error is not "no lyrics"
  lastLyrics = { lines: parsed };
  console.log('[lyrics]', lastLyrics.lines ? `${lastLyrics.lines.length} lines` : 'none found', '-', m.artist, '-', m.title);
  broadcast('lyrics', lastLyrics);
}

// ---------- album cover fallback (iTunes search, free, no key) ----------
let artToken = 0;
function isTrustedArtUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && (u.hostname === 'mzstatic.com' || u.hostname.endsWith('.mzstatic.com'));
  } catch {
    return false;
  }
}

async function fetchItunesMeta(m, token, wantArt = true) {
  try {
    if (!m.title || !m.artist || !canQueryExternalApis(m)) return;
    const sz = settings.discSize <= 260 ? '300x300bb' : '600x600bb';
    const cacheKey = `${m.artist.toLowerCase()}|${m.title.toLowerCase()}|${sz}`;
    const hit = artCache.get(cacheKey);
    // a genre-only lookup stores no picture; don't let it block a later cover request
    if (artCache.has(cacheKey) && !(wantArt && hit && !hit.b64)) {
      const cached = artCache.get(cacheKey);
      if (cached && token === artToken) {
        if (cached.genre && !lastGenre) {
          lastGenre = cached.genre;
          enrichAndBroadcastMedia();
        }
        if (wantArt && cached.b64 && !lastArt) {
          lastArt = cached.b64;
          broadcast('art', cached.b64);
          sendState();
        }
      }
      return;
    }
    const clean = mediaFilter.cleanTitle(m.title) || m.title;
    const r = await fetchJson(`https://itunes.apple.com/search?${new URLSearchParams({ term: `${m.artist} ${clean}`, entity: 'song', limit: '5' })}`);
    if (!r) return; // HTTP error: try again next time
    const meta = mediaFilter.pickBestItunesMeta(m, r.results);
    if (!meta) { cacheSet(artCache, cacheKey, null); console.log('[art] fallback found nothing'); return; }
    let b64 = null;
    if (wantArt && meta.artworkUrl100 && !lastArt) {
      const imgUrl = meta.artworkUrl100.replace('100x100bb', sz);
      if (isTrustedArtUrl(imgUrl)) {
        const img = await fetch(imgUrl, { headers: { 'User-Agent': apiUserAgent() }, signal: AbortSignal.timeout(10000) });
        if (img.ok) b64 = Buffer.from(await img.arrayBuffer()).toString('base64');
      }
    }
    cacheSet(artCache, cacheKey, { b64, genre: meta.genre || '' });
    if (token !== artToken) return;
    if (meta.genre && !lastGenre) {
      lastGenre = meta.genre;
      enrichAndBroadcastMedia();
    }
    if (wantArt && b64 && !lastArt) {
      lastArt = b64;
      console.log('[art] fallback cover from iTunes,', Math.round(b64.length / 1024), 'KB');
      broadcast('art', b64);
      sendState();
    }
  } catch (e) { console.log('[art] fallback failed:', e.message); }
}
const fetchArtFallback = (m, token) => fetchItunesMeta(m, token, true);

// ---------- media session via PowerShell ----------
let currentKey = null;
let lastGenre = '';
let lastLogged = '';
let lastIgnoredSig = '';
let lastSessions = [];
let thumbRequestedFor = null;
let lastSentMedia = null;
let lastSentAt = 0;

function enrichAndBroadcastMedia() {
  if (!lastMedia || lastMedia.none) return;
  const gInfo = mediaFilter.classifyGenre(lastGenre || lastMedia.rawGenre || '', lastMedia.title, lastMedia.artist);
  lastMedia = { ...lastMedia, genre: gInfo.label, genreMood: gInfo.mood };
  lastSentMedia = { ...lastMedia };
  lastSentAt = Date.now();
  broadcast('media', lastMedia);
  sendState();
}

function applySessions(sessions) {
  lastSessions = Array.isArray(sessions) ? sessions : [];
  const m = mediaFilter.pickBestSession(lastSessions, settings.musicOnly);

  if (!m) {
    const playingOther = lastSessions.filter((s) => s && s.playing);
    if (playingOther.length) {
      const igSig = playingOther.map((s) => `${s.app}|${s.artist}-${s.title}`).join(';');
      if (igSig !== lastIgnoredSig) {
        lastIgnoredSig = igSig;
        console.log('[media] ignored non-music:', igSig);
      }
    }
    const noneMsg = { none: true };
    if (lastLogged !== 'none') { lastLogged = 'none'; console.log('[media] none'); }
    if (currentKey !== null) {
      currentKey = null; lastArt = null; lastGenre = ''; thumbRequestedFor = null;
      ++lyricToken; ++artToken;
      lastLyrics = { lines: null };
      broadcast('lyrics', lastLyrics);
      broadcast('art', null);
    }
    lastMedia = noneMsg;
    if (lastSentMedia !== 'none') {
      lastSentMedia = 'none';
      lastSentAt = Date.now();
      broadcast('media', noneMsg);
      sendState();
    }
    return;
  }

  lastIgnoredSig = '';
  const sig = `${m.app} | ${m.artist} - ${m.title} | playing=${m.playing}`;
  if (sig !== lastLogged) { lastLogged = sig; console.log('[media]', sig); }

  if (m.key !== currentKey) {
    currentKey = m.key;
    lastArt = null;
    lastGenre = m.genre || '';
    thumbRequestedFor = null;
    broadcast('art', null);
    loadLyrics(m);
    const token = ++artToken;
    // Fetch cover fallback (if needed) and genre metadata from iTunes
    if (needsArt()) {
      setTimeout(() => { if (token === artToken) fetchItunesMeta(m, token, !lastArt); }, 2500);
    } else if (!lastGenre && canQueryExternalApis(m)) {
      setTimeout(() => { if (token === artToken && !lastGenre) fetchItunesMeta(m, token, false); }, 1200);
    }
  } else if (m.genre && !lastGenre) {
    lastGenre = m.genre;
  }

  const art = m.art;
  if (art) {
    delete m.art;
    lastArt = art;
    console.log('[art] cover from Windows,', Math.round(art.length / 1024), 'KB');
    broadcast('art', art);
    sendState();
  } else if (needsArt() && !lastArt && m.hasThumb && thumbRequestedFor !== m.key && mediaProc && mediaProc.stdin.writable) {
    thumbRequestedFor = m.key;
    try { mediaProc.stdin.write(`thumb:${m.key}\n`); } catch { /* ignore */ }
  }

  const gInfo = mediaFilter.classifyGenre(lastGenre || m.genre || '', m.title, m.artist);
  const out = { ...m, rawGenre: m.genre || '', genre: gInfo.label, genreMood: gInfo.mood };
  delete out.art;
  const now = Date.now();
  const prev = lastSentMedia && typeof lastSentMedia === 'object' ? lastSentMedia : null;
  const wasPlaying = !!(prev && prev.playing);
  let shouldSend = !prev || prev.key !== out.key || prev.playing !== out.playing || prev.durMs !== out.durMs || prev.genre !== out.genre;
  if (!shouldSend && out.playing) {
    const predictedPos = (prev.posMs || 0) + (now - lastSentAt);
    if (Math.abs((out.posMs || 0) - predictedPos) > 350 || now - lastSentAt >= 2000) {
      shouldSend = true;
    }
  } else if (!shouldSend && !out.playing && prev.posMs !== out.posMs) {
    shouldSend = true;
  }
  lastMedia = out;
  if (shouldSend) {
    lastSentMedia = { ...out };
    lastSentAt = now;
    broadcast('media', out);
    sendState();
  }
  if (!wasPlaying && out.playing) {
    const owner = audioOwnerWin();
    if (owner) triggerAudio(owner, false);
  }
}

function onMediaLine(line) {
  let msg;
  try { msg = JSON.parse(line); } catch { console.log('[media raw]', line.slice(0, 200)); return; }
  if (msg && 'sessions' in msg) {
    const arr = Array.isArray(msg.sessions) ? msg.sessions : (msg.sessions ? [msg.sessions] : []);
    applySessions(arr);
    return;
  }
  if (msg && msg.none) { applySessions([]); return; }
  if (msg && msg.key) applySessions([msg]);
}

let mediaProc = null;
function startMedia() {
  const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath('media.ps1')], { windowsHide: true });
  ps.stdin.on('error', () => {});
  readline.createInterface({ input: ps.stdout }).on('line', onMediaLine);
  readline.createInterface({ input: ps.stderr }).on('line', (l) => console.log('[media.ps1 error]', l));
  ps.on('exit', () => {
    mediaProc = null;
    mediaIdleSent = null;
    if (!quitting) setTimeout(startMedia, 3000);
  });
  mediaProc = ps;
  const allPaused = runtimeObj().allPaused;
  if (allPaused && ps.stdin.writable) {
    mediaIdleSent = true;
    try { ps.stdin.write('idle:1\n'); } catch { /* ignore */ }
  }
}

// ---------- boot ----------
app.whenReady().then(() => {
  loadSettings();
  onBattery = powerMonitor.isOnBatteryPower();
  setupLoopback();
  buildTray();
  createOverlays();
  startMedia();
  startZorder();
  const refresh = () => { editMode = false; createOverlays(); buildTray(); sendState(); };
  const recoverAudio = () => {
    setTimeout(() => {
      const owner = audioOwnerWin();
      if (owner) triggerAudio(owner, true);
    }, 1500);
  };
  const updateBattery = () => {
    const next = powerMonitor.isOnBatteryPower();
    if (next !== onBattery) {
      onBattery = next;
      reconcileOverlays(true);
    }
  };
  // emergency exits that work even if the overlay or tray is hard to reach
  globalShortcut.register('CommandOrControl+Alt+L', () => setEdit(!editMode));
  globalShortcut.register('CommandOrControl+Alt+P', () => { manualPaused = !manualPaused; reconcileOverlays(false); });
  globalShortcut.register('CommandOrControl+Alt+Q', () => app.quit());
  globalShortcut.register('CommandOrControl+Alt+N', openPlayer);
  screen.on('display-added', refresh);
  screen.on('display-removed', refresh);
  screen.on('display-metrics-changed', refresh);
  powerMonitor.on('on-battery', updateBattery);
  powerMonitor.on('on-ac', updateBattery);
  powerMonitor.on('lock-screen', () => { systemLocked = true; reconcileOverlays(false); });
  powerMonitor.on('suspend', () => { systemLocked = true; reconcileOverlays(false); });
  powerMonitor.on('unlock-screen', () => { systemLocked = false; reconcileOverlays(false); recoverAudio(); });
  powerMonitor.on('resume', () => { systemLocked = false; reconcileOverlays(false); recoverAudio(); });
  // Open the desktop window alongside the background desktop overlays on startup unless minimized
  if (!settings.startMinimized || !settings.settingsShown) {
    settings.settingsShown = true;
    scheduleSave();
    openSettings();
  }
  if (!isStoreBuild) {
    setTimeout(() => { if (settings.autoUpdate) checkForUpdates(false); }, 6000);
    setInterval(() => { if (settings.autoUpdate) checkForUpdates(false); }, 12 * 60 * 60 * 1000);
  }
});

app.on('second-instance', openSettings);
app.on('before-quit', () => {
  quitting = true;
  clearTimeout(audioRetryTimer);
  globalShortcut.unregisterAll();
  if (mediaProc) mediaProc.kill();
  if (zproc) zproc.kill();
});
app.on('window-all-closed', (e) => e.preventDefault()); // keep running in the tray
