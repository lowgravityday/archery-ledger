import { FACE_TYPES, STYLES, CM, defaultTarget, resolve, uid } from './targets.js';
import { homography, apply, isConvex } from './geometry.js';
import { assignSpots } from './assign.js';
import { offsets, summarize, fmtLen, fmtBias, fmtArrow, clock, progressRows, rolling, compareWindows, sightAdvice } from './stats.js';
import { suggestArrows } from './detect.js';
import { Stage } from './stage.js';
import { loadImageFile, flattenTight, flatSize, toBlob, blobToCanvas, blobToDataURL, dataURLToBlob } from './photo.js';
import { drawMark, drawPattern, drawHeat, drawFaceArrows, drawTrend, arrowColor, sizeCanvas, dotCss, cloudCss, setChartTheme } from './plots.js';
import * as plots from './plots.js';
import { drawFace } from './targets.js';
import * as db from './store.js';

const APP_VERSION = '1.13';
const appEl = document.getElementById('app');
const sheetEl = document.getElementById('sheet');

// ---------- Data ----------
const D = {
  sessions: [],
  pins: [],
  targets: [],
  settings: { units: 'in', distUnit: 'yd', marking: 'auto', alignBy: 'paper', theme: 'sherwood' },
};
let V = { name: 'home' };   // the screen showing and its own state
let W = null;               // the end being marked
let sheet = null;           // an open bottom sheet
let stage = null;
const faces = new Map();

const units = () => D.settings.units;
const faceOf = (s) => {
  if (!faces.has(s.id)) faces.set(s.id, resolve(s.target));
  return faces.get(s.id);
};
const sessionById = (id) => D.sessions.find((s) => s.id === id);
const saveSettings = () => db.kvSet('settings', D.settings);

// ---------- Places and the sight ----------
// Places are where you shoot (name, altitude in feet, optional coordinates).
// Each session keeps a copy of its place. The sight is your pin distances
// (yards) and the eye-to-pin distance, used to turn a miss at the target
// into how far to move a pin.
const places = () => (D.settings.places ||= []);
const altUnit = () => (D.settings.distUnit === 'm' ? 'm' : 'ft');
const fmtAlt = (ft) => (ft == null ? '' : altUnit() === 'm' ? `${Math.round(ft * 0.3048).toLocaleString()} m` : `${Math.round(ft).toLocaleString()} ft`);
const placeLabel = (p) => (p ? `${p.name}${p.alt != null ? ` · ${fmtAlt(p.alt)}` : ''}` : '');
const sight = () => ({ pins: [20, 30, 40, 50, 60], radius: 32, mmClick: null, ...(D.settings.sight || {}) });

// ---------- Themes ----------
// The look can be switched in Settings; everything else stays the same.
const THEME_NAMES = [['sherwood', 'Sherwood'], ['glass', 'Glass'], ['nightops', 'Night Ops'], ['treestand', 'Treestand']];
const th = () => plots.T; // current chart colors (live binding)
// Sherwood is the default until a look is picked in Settings (themeChosen).
const theme = () => {
  const t = D.settings.theme;
  return D.settings.themeChosen && THEME_NAMES.some(([k]) => k === t) ? t : 'sherwood';
};

function applyTheme() {
  const name = theme();
  document.body.dataset.theme = name;
  setChartTheme(name);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = { nightops: '#05080a', treestand: '#1b1f12', sherwood: '#0d1a10' }[name] || '#f3f4f7';
  // Dark status bar text on the light look. iOS reads this when the
  // Home Screen app opens, so a change shows from the next launch.
  const bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (bar) bar.content = name === 'glass' ? 'default' : 'black-translucent';
}

const COPY = {
  glass: {
    title: 'Archery Ledger', sub: 'Your shot patterns',
    openEyebrow: 'Session in progress', idleEyebrow: 'Ready when you are', idleTitle: 'Let’s shoot',
    idleText: 'Start a session, then photograph each end.',
    patternsGlyph: '◎', pinGlyph: '⌖', ornament: '', chronicle: 'History',
  },
  sherwood: {
    title: 'Archery Ledger', sub: 'Track your groups, end by end',
    openEyebrow: 'Session in progress', idleEyebrow: 'Ready to shoot', idleTitle: 'Start a session',
    idleText: 'Shoot an end, then photograph your group.',
    patternsGlyph: '⚜', pinGlyph: '⚑', ornament: '❦', chronicle: 'History',
  },
  nightops: {
    title: 'Archery // Ledger', sub: 'Shot pattern analysis',
    openEyebrow: 'Session active', idleEyebrow: 'System ready', idleTitle: 'Range is hot',
    idleText: 'Start a session, then capture each end.',
    patternsGlyph: '◎', pinGlyph: '⌖', ornament: '', chronicle: 'Log',
  },
  treestand: {
    title: 'Archery Ledger', sub: 'Field log · bowhunter edition',
    openEyebrow: 'In the stand', idleEyebrow: 'Season’s open', idleTitle: 'Draw, anchor, release',
    idleText: 'Start a session, then shoot and photograph each end.',
    patternsGlyph: '◉', pinGlyph: '✛', ornament: '', chronicle: 'Field log',
  },
};
const copy = () => COPY[theme()];

// Every arrow is measured from its nearest bullseye. Ends saved before this
// rule (when arrows were matched to the spot they were aimed at) are
// brought up to date once, here.
async function rescore() {
  for (const s of D.sessions) {
    let changed = false;
    for (const e of s.ends) {
      const next = assignSpots(faceOf(s), e.arrows);
      if (next.some((a, i) => a.spot !== e.arrows[i].spot || e.arrows[i].locked)) { e.arrows = next; changed = true; }
    }
    if (changed) await db.put('sessions', s);
  }
}

// ---------- Fitting the screen ----------
// iPhones report their status bar / home bar sizes through CSS env(). If that
// comes back as zero while the page clearly fills the whole screen (Home Screen
// app), fall back to the usual sizes so nothing hides under them. The visible
// height is measured too, so the marking screen's bottom panel stays on screen.
const SCREEN = { top: 0, bottom: 0, fallback: false, standalone: false };
function fitScreen() {
  const root = document.documentElement.style;
  root.setProperty('--app-h', `${window.innerHeight}px`);
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  let top = parseFloat(cs.paddingTop) || 0, bottom = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const iphone = /iPhone/.test(navigator.userAgent);
  const portrait = window.innerHeight > window.innerWidth;
  const fullScreen = Math.abs(window.innerHeight - Math.max(screen.height, screen.width)) < 2;
  let fallback = false;
  if (iphone && standalone && portrait && fullScreen) {
    const notch = Math.max(screen.height, screen.width) >= 812;
    if (!top) { top = notch ? 50 : 20; fallback = true; }
    if (!bottom && notch) { bottom = 34; fallback = true; }
  }
  if (fallback) {
    root.setProperty('--safe-top', `${top}px`);
    root.setProperty('--safe-bottom', `${bottom}px`);
  } else {
    root.removeProperty('--safe-top');
    root.removeProperty('--safe-bottom');
  }
  Object.assign(SCREEN, { top, bottom, fallback, standalone });
}
window.addEventListener('resize', fitScreen);
window.addEventListener('orientationchange', () => setTimeout(fitScreen, 300));

async function boot() {
  fitScreen();
  db.persist();
  const [sessions, pins, targets, settings] = await Promise.all([
    db.getAll('sessions'), db.getAll('pins'), db.getAll('targets'), db.kvGet('settings'),
  ]);
  D.sessions = sessions.sort((a, b) => a.startedAt - b.startedAt);
  D.pins = pins.sort((a, b) => a.at - b.at);
  D.targets = targets.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  Object.assign(D.settings, settings || {});
  if (!D.targets.length) {
    const t = { ...defaultTarget('five-corner'), name: 'Five-spot practice face', createdAt: Date.now() };
    await db.put('targets', t);
    D.targets.push(t);
  }
  await rescore();
  applyTheme();
  render();
  if ('serviceWorker' in navigator && !['127.0.0.1', 'localhost'].includes(location.hostname)) {
    watchForUpdates();
  }
}

// ---------- Helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDay = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const fmtShort = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const fmtTime = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const toUnits = (inches) => +(units() === 'cm' ? inches * CM : inches).toFixed(2);
const fromUnits = (v) => (units() === 'cm' ? v / CM : v);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}

// Session screen: a copy of "Finish the session" pinned to the bottom while
// the real button is scrolled out of view; it slides away once you reach it.
let finishObserver = null;
function watchFinish() {
  finishObserver?.disconnect();
  const inline = document.getElementById('finish-inline');
  const bar = document.getElementById('finish-bar');
  if (!inline || !bar) return;
  finishObserver = new IntersectionObserver(([e]) => {
    const show = !e.isIntersecting;
    bar.classList.toggle('show', show);
    bar.setAttribute('aria-hidden', String(!show));
    bar.querySelector('button').tabIndex = show ? 0 : -1;
  });
  finishObserver.observe(inline);
}

// ---------- Staying up to date ----------
// A Home Screen app often just resumes instead of reloading, so it can keep
// running an old version. Check for a new one whenever the app is opened or
// brought back; when a new version takes over, reload, but never in the
// middle of lining up a photo or marking an end (wait until you leave).
let reloadPending = false;
const busy = () => ['align', 'mark'].includes(V?.name);
async function watchForUpdates() {
  try {
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had) return;              // first install, nothing to refresh
      if (busy()) reloadPending = true; else location.reload();
    });
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    window.addEventListener('focus', check);
    check();
  } catch { /* offline support is optional */ }
}

function go(name, params = {}) {
  if (reloadPending && !['align', 'mark'].includes(name)) { location.reload(); return; }
  V = { name, ...params };
  render();
  window.scrollTo(0, 0);
}

function sessionArrows(s) {
  return s.ends.flatMap((e) => e.arrows);
}

function openSession() {
  const s = D.sessions[D.sessions.length - 1];
  if (!s || s.closedAt) return null;
  const last = Math.max(s.startedAt, ...s.ends.map((e) => e.at));
  return Date.now() - last < 12 * 3600e3 ? s : null;
}

const CREST = `<svg viewBox="0 0 64 72" aria-hidden="true">
  <defs><linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d98c"/><stop offset="1" stop-color="#a9822f"/></linearGradient></defs>
  <path d="M32 3 L60 10 V36 C60 54 46 64 32 69 C18 64 4 54 4 36 V10 Z" fill="#1e3a22" stroke="url(#gl)" stroke-width="3"/>
  <path d="M32 9 L54 14.5 V36 C54 50 43 58 32 62.5 C21 58 10 50 10 36 V14.5 Z" fill="none" stroke="#c9a24a" stroke-opacity=".45" stroke-width="1"/>
  <defs>
    <!-- One arrow, drawn pointing up: head at 0, nock at 44. -->
    <g id="crest-arrow">
      <path d="M0 6 V41.5" stroke="#d9b866" stroke-width="2" stroke-linecap="round"/>
      <path d="M0 -0.5 L3.4 7.5 L0 5.8 L-3.4 7.5 Z" fill="#f3d98c" stroke="#6b5220" stroke-width=".5" stroke-linejoin="round"/>
      <g fill="#8e2a22" stroke="#f3d98c" stroke-width=".55" stroke-linejoin="round">
        <path d="M1.1 30 Q4.8 32.3 5.2 36.5 L5.8 42.2 L1.1 39.2 Z"/>
        <path d="M-1.1 30 Q-4.8 32.3 -5.2 36.5 L-5.8 42.2 L-1.1 39.2 Z"/>
      </g>
      <path d="M1.6 34 L4.9 38.8 M-1.6 34 L-4.9 38.8" stroke="#f3d98c" stroke-opacity=".55" stroke-width=".45"/>
      <path d="M-1.5 41.2 H1.5 V44.6 H0.7 L0 43.4 L-0.7 44.6 H-1.5 Z" fill="#f3d98c" stroke="#6b5220" stroke-width=".4"/>
    </g>
  </defs>
  <use href="#crest-arrow" transform="translate(47 20) rotate(43.2)"/>
  <use href="#crest-arrow" transform="translate(17 20) rotate(-43.2)"/>
  <circle cx="32" cy="36" r="6.5" fill="#f1e3bd" stroke="url(#gl)" stroke-width="1.6"/>
  <circle cx="32" cy="36" r="3" fill="#8e2a22"/>
</svg>`;

function banner(title, { back = null, sub = '', big = false, action = '' } = {}) {
  return `<header class="banner ${big ? 'big' : ''}">
    ${back ? `<button class="banner-back" data-act="go" data-to="${back.to}" ${back.id ? `data-id="${back.id}"` : ''} aria-label="Back">‹</button>` : ''}
    ${action}
    <div class="crest">${{ nightops: RETICLE, treestand: BROADHEAD, glass: GLASS_MARK }[theme()] || CREST}</div>
    <h1>${title}</h1>
    ${sub ? `<p class="banner-sub">${sub}</p>` : ''}
  </header>`;
}

const rule = (t) => {
  const o = copy().ornament;
  return o ? `<h3 class="rule"><span>${o}</span> ${t} <span>${o}</span></h3>` : `<h3 class="rule">${t}</h3>`;
};

const GLASS_MARK = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <defs><linearGradient id="gm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d8bff"/><stop offset="1" stop-color="#5b3df5"/></linearGradient></defs>
  <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#gm)"/>
  <circle cx="32" cy="32" r="18" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>
  <circle cx="32" cy="32" r="10" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>
  <circle cx="32" cy="32" r="3.5" fill="#fff"/>
</svg>`;

const BROADHEAD = `<svg viewBox="0 0 64 72" aria-hidden="true">
  <path d="M32 3 L46 34 L38 31 L32 46 L26 31 L18 34 Z" fill="#ff6a13" stroke="#1b1d12" stroke-width="2" stroke-linejoin="round"/>
  <path d="M32 8 L32 40" stroke="#1b1d12" stroke-width="1.6" stroke-opacity=".55"/>
  <rect x="28.5" y="44" width="7" height="8" rx="1" fill="#c9c2a6" stroke="#1b1d12" stroke-width="1.5"/>
  <path d="M32 52 V70" stroke="#c9c2a6" stroke-width="4" stroke-linecap="round"/>
  <path d="M32 52 V70" stroke="#1b1d12" stroke-width="1" stroke-opacity=".4"/>
</svg>`;

const RETICLE = `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="#3ee6d0" stroke-width="2">
  <circle cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="12" stroke-opacity=".5"/>
  <path d="M32 2v14M32 48v14M2 32h14M48 32h14" stroke-linecap="square"/>
  <path d="M32 26v4M32 34v4M26 32h4M34 32h4" stroke="#ff4d3a"/>
  <circle cx="32" cy="32" r="1.6" fill="#ff4d3a" stroke="none"/>
</svg>`;

// ---------- Render ----------
function render() {
  if (stage) { stage.destroy(); stage = null; }
  const scr = SCREENS[V.name];
  appEl.className = `screen-${V.name} ${scr.full ? 'full' : ''}`;
  document.body.dataset.screen = V.name;
  appEl.innerHTML = scr.html();
  scr.mount?.();
  renderSheet();
}

function renderSheet() {
  if (!sheet) { sheetEl.innerHTML = ''; sheetEl.className = ''; return; }
  sheetEl.className = 'open';
  sheetEl.innerHTML = `<div class="sheet-back" data-act="close-sheet"></div><div class="sheet parchment" role="dialog">${SHEETS[sheet.name](sheet)}</div>`;
}

// ---------- Screens ----------
const SCREENS = {};

SCREENS.home = {
  html() {
    const open = openSession();
    const items = [
      ...D.sessions.map((s) => ({ t: s.startedAt, s })),
      ...D.pins.map((p) => ({ t: p.at, p })),
    ].sort((a, b) => b.t - a.t);
    const C = copy();
    return `${banner(C.title, { big: true, sub: C.sub })}
    <main class="page">
      <section class="parchment hero">
        ${open ? `
          <p class="eyebrow">${C.openEyebrow}</p>
          <h2>${fmtDay(open.startedAt)}</h2>
          <p class="muted">${esc(open.target.name)} · ${plural(open.ends.length, 'end')} · ${plural(sessionArrows(open).length, 'arrow')}</p>
          <button class="btn gold big" data-act="go" data-to="session" data-id="${open.id}">Return to the session</button>
          <button class="btn plain" data-act="go" data-to="newSession">Start a new session</button>`
        : `
          <p class="eyebrow">${C.idleEyebrow}</p>
          <h2>${C.idleTitle}</h2>
          <p class="muted">${C.idleText}</p>
          <button class="btn gold big" data-act="go" data-to="newSession">Start a session</button>`}
      </section>
      <div class="tiles">
        <button class="tile" data-act="pin-sheet"><span class="glyph">${C.pinGlyph}</span><b>Set pins</b><small>Mark a sight adjustment</small></button>
        <button class="tile" data-act="go" data-to="patterns"><span class="glyph">${C.patternsGlyph}</span><b>Patterns</b><small>Heat map and trends</small></button>
      </div>
      ${rule(C.chronicle)}
      ${items.length ? `<div class="chronicle">${items.map((it) => it.s ? sessionRow(it.s) : pinRow(it.p)).join('')}</div>`
        : `<p class="empty">No sessions yet. Each one you shoot shows up here.</p>`}
      <nav class="foot">
        <button data-act="go" data-to="targets">Targets</button>
        <span>⚜</span>
        <button data-act="go" data-to="settings">Settings</button>
      </nav>
    </main>`;
  },
  mount() {
    for (const c of appEl.querySelectorAll('canvas[data-pattern]')) {
      const s = sessionById(c.dataset.pattern);
      const pts = offsets(faceOf(s), sessionArrows(s));
      drawPattern(c, pts, { size: 66, units: units(), bias: summarize(pts).bias, mini: true });
    }
  },
};

// Each end has its own distance. Ends saved before that use their session's.
function endDist(s, e) {
  if (e?.distance != null) return { d: e.distance, u: e.distUnit || s.distUnit || D.settings.distUnit };
  if (s.distance) return { d: +s.distance, u: s.distUnit || D.settings.distUnit };
  return null;
}
// The distance a new end starts at: the last one set, or 20.
const lastDistance = () => +D.settings.lastDistance || 20;
// "20 yd", or "20, 30 yd" when a session's ends were shot at several.
function distLabel(s) {
  const seen = [];
  for (const e of s.ends) {
    const ed = endDist(s, e);
    if (ed && !seen.some((x) => x.d === ed.d && x.u === ed.u)) seen.push(ed);
  }
  if (!seen.length) return '';
  const units = new Set(seen.map((x) => x.u));
  return units.size === 1
    ? `${seen.map((x) => x.d).sort((a, b) => a - b).join(', ')} ${seen[0].u}`
    : seen.map((x) => `${x.d} ${x.u}`).join(', ');
}

function sessionRow(s) {
  const arrows = sessionArrows(s);
  const sum = summarize(offsets(faceOf(s), arrows));
  return `<button class="entry parchment" data-act="go" data-to="session" data-id="${s.id}">
    <canvas data-pattern="${s.id}" width="66" height="66"></canvas>
    <div class="entry-body">
      <b>${fmtDay(s.startedAt)}</b>
      <small>${esc(s.target.name)}${distLabel(s) ? ` · ${distLabel(s)}` : ''}${s.place ? ` · ${esc(s.place.name)}` : ''}</small>
      <small>${plural(s.ends.length, 'end')} · ${plural(arrows.length, 'arrow')}${sum.flyers ? ` · ${plural(sum.flyers, 'flyer')}` : ''}</small>
      ${sum.avgMiss != null ? `<small class="stat">Avg miss <b>${fmtLen(sum.avgMiss, units())}</b> · group sits ${fmtBias(sum.bias, units())}</small>` : ''}
    </div>
    <span class="chev">›</span>
  </button>`;
}

function pinRow(p) {
  return `<div class="pin-row" data-pin="${p.id}" title="Hold to edit"><span class="flag">⚑</span><div><b>Set pins</b> · ${fmtDay(p.at)}, ${fmtTime(p.at)}${p.note ? `<br><i>${esc(p.note)}</i>` : ''}</div>
    <button class="x" data-act="del-pin" data-id="${p.id}" aria-label="Delete pin mark">✕</button></div>`;
}

// ----- New session -----
SCREENS.newSession = {
  html() {
    V.ns ||= { targetId: D.settings.lastTarget && D.targets.some((t) => t.id === D.settings.lastTarget) ? D.settings.lastTarget : D.targets[0].id, note: '',
      placeId: places().some((p) => p.id === D.settings.lastPlace) ? D.settings.lastPlace : '' };
    const ns = V.ns;
    return `${banner('New Session', { back: { to: 'home' } })}
    <main class="page">
      ${rule('Choose the target')}
      <div class="target-list">
        ${D.targets.map((t) => targetCard(t, t.id === ns.targetId, 'pick-target')).join('')}
        <button class="btn plain" data-act="new-target" data-return="newSession">+ Add a target</button>
      </div>
      ${rule('Where')}
      <section class="parchment form">
        <div class="place-pick">${chips('ns-place', [['', 'No place'], ...places().map((p) => [p.id, esc(placeLabel(p))])], ns.placeId || '')}</div>
        <button class="btn plain" data-act="place-new" data-for="ns">+ Add a place</button>
        <p class="muted small">Altitude changes how arrows fly. Sessions with a place can be compared and sighted in for that place.</p>
      </section>
      ${rule('Note')}
      <section class="parchment form">
        <p class="muted small">You set the distance for each end as you mark it.</p>
        <label class="field"><span>Note <i>(optional)</i></span><input type="text" data-input="ns-note" value="${esc(ns.note)}" placeholder="Bow, weather, how you feel…"></label>
      </section>
      <button class="btn gold big" data-act="start-session">Start session</button>
    </main>`;
  },
  mount: mountFaces,
};

function targetCard(t, selected, act) {
  const f = resolve(t);
  return `<button class="target-card parchment ${selected ? 'on' : ''}" data-act="${act}" data-id="${t.id}">
    <canvas data-face="${t.id}"></canvas>
    <div><b>${esc(t.name)}</b><small>${FACE_TYPES[t.type].label}</small>
    <small>${toUnits(f.width)} × ${toUnits(f.height)} ${units()}</small></div>
  </button>`;
}

function mountFaces() {
  for (const c of appEl.querySelectorAll('canvas[data-face]')) {
    const t = D.targets.find((x) => x.id === c.dataset.face) || V.draft;
    const f = resolve(t);
    const w = 64;
    const ctx = sizeCanvas(c, w, Math.round((w * f.height) / f.width));
    drawFace(ctx, f, w / f.width);
  }
}

function chips(name, opts, value) {
  return `<span class="chips" role="radiogroup">${opts.map(([v, label]) =>
    `<button class="chip ${v === value ? 'on' : ''}" role="radio" aria-checked="${v === value}" data-act="chip" data-name="${name}" data-value="${v}">${label}</button>`).join('')}</span>`;
}

// ----- Targets -----
SCREENS.targets = {
  html() {
    return `${banner('Targets', { back: { to: 'home' } })}
    <main class="page">
      <p class="lede">The faces you shoot at. Sizes matter: they turn the photo into true distances.</p>
      <div class="target-list">${D.targets.map((t) => targetCard(t, false, 'edit-target')).join('')}</div>
      <button class="btn gold" data-act="new-target" data-return="targets">+ Add a target</button>
    </main>`;
  },
  mount: mountFaces,
};

SCREENS.targetEdit = {
  html() {
    const d = V.draft;
    const type = FACE_TYPES[d.type];
    const f = resolve(d);
    const isNew = !D.targets.some((t) => t.id === d.id);
    return `${banner(isNew ? 'New Target' : 'Edit Target', { back: { to: V.returnTo || 'targets' } })}
    <main class="page">
      <section class="parchment form">
        <label class="field"><span>Layout</span>
          <select data-change="te-type">${Object.entries(FACE_TYPES).map(([k, t]) => `<option value="${k}" ${k === d.type ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
          <small class="muted">${type.blurb}</small>
        </label>
        <div class="preview"><canvas id="te-preview"></canvas></div>
        <label class="field"><span>Name</span><input type="text" data-input="te-name" value="${esc(d.name)}"></label>
      </section>
      ${rule(`Size (${units() === 'cm' ? 'centimeters' : 'inches'})`)}
      <section class="parchment form">
        ${type.params.map((p) => `<label class="field row"><span>${p.label}</span>
          <span class="inrow"><input type="number" inputmode="decimal" step="0.1" min="0.1" data-input="te-param" data-key="${p.key}" value="${toUnits(d.params[p.key])}"><em>${units()}</em></span></label>`).join('')}
        <label class="field"><span>Colors</span>
          <select data-change="te-style">${Object.entries(STYLES).map(([k, s]) => `<option value="${k}" ${k === f.style ? 'selected' : ''}>${s.label}</option>`).join('')}</select>
        </label>
      </section>
      <button class="btn gold big" data-act="te-save">Save target</button>
      ${!isNew && D.targets.length > 1 ? `<button class="btn danger" data-act="te-delete">Delete target</button>` : ''}
      <p class="muted small center">Changing a target doesn’t alter sessions already shot on it.</p>
    </main>`;
  },
  mount() { drawPreview(); },
};

function drawPreview() {
  const c = document.getElementById('te-preview');
  if (!c) return;
  const f = resolve(V.draft);
  const w = Math.min(260, appEl.clientWidth - 80);
  const ppi = w / Math.max(f.width, f.height);
  const ctx = sizeCanvas(c, Math.round(f.width * ppi), Math.round(f.height * ppi));
  drawFace(ctx, f, ppi);
  ctx.font = '600 11px Cinzel, serif';
  ctx.textAlign = 'center';
  f.spots.forEach((s) => {
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillText(s.key, s.x * ppi, (s.y + s.r) * ppi + 12);
  });
}

// ----- Session -----
SCREENS.session = {
  html() {
    const s = sessionById(V.id);
    if (!s) return `${banner('Session', { back: { to: 'home' } })}<main class="page"><p class="empty">That session is gone.</p></main>`;
    const f = faceOf(s);
    V.mode ||= 'abs';
    const arrows = sessionArrows(s);
    const pts = offsets(f, arrows);
    const sum = summarize(pts);
    const end = s.closedAt || Math.max(Date.now(), ...s.ends.map((e) => e.at));
    const pins = D.pins.filter((p) => p.at >= s.startedAt && p.at <= end);
    const rows = [...s.ends.map((e, i) => ({ t: e.at, e, i })), ...pins.map((p) => ({ t: p.at, p }))].sort((a, b) => a.t - b.t);
    const pinBtn = `<button class="banner-act" data-act="pin-sheet" aria-label="Set pins"><span class="glyph">${copy().pinGlyph}</span><small>Set pins</small></button>`;
    return `${banner('Session', { back: { to: 'home' }, sub: fmtDay(s.startedAt), action: pinBtn })}
    <main class="page">
      <section class="parchment hero">
        <p class="muted">${esc(s.target.name)}${distLabel(s) ? ` · ${distLabel(s)}` : ''}</p>
        <button class="place-line" data-act="sess-place">${s.place ? `⛰ ${esc(placeLabel(s.place))}` : '⛰ Add where you shot'}</button>
        <label class="btn gold big">Photograph an end<input type="file" accept="image/*" capture="environment" data-change="photo" hidden></label>
        <div class="duo">
          <label class="btn moss">Choose a photo<input type="file" accept="image/*" data-change="photo" hidden></label>
          <button class="btn moss" data-act="mark-blank">Mark by hand</button>
        </div>
      </section>
      ${rule('Ends')}
      ${rows.length ? rows.map((r) => r.p ? pinRow(r.p) : endRow(s, f, r.e, r.i)).join('') : `<p class="empty">No ends yet. Shoot an end and photograph it.</p>`}
      ${arrows.length ? `
      ${rule('Group')}
      <section class="parchment">
        <div class="center">${chips('sess-mode', [['abs', 'Actual size'], ['rel', 'Relative to spot']], V.mode)}</div>
        <div class="plots">
          <figure><canvas id="sess-face"></canvas><figcaption>Where they landed</figcaption></figure>
          <figure><canvas id="sess-pattern"></canvas><figcaption>Every arrow against its nearest bullseye</figcaption></figure>
        </div>
        ${legend()}
        ${statsBlock(sum)}
        ${spotTable(f, pts)}
      </section>` : ''}
      ${rule('Notes')}
      <section class="parchment form">
        <textarea data-input="sess-note" placeholder="How it went…">${esc(s.note)}</textarea>
      </section>
      ${!s.closedAt ? `<button class="btn gold" id="finish-inline" data-act="close-session">Finish the session</button>` : ''}
      <button class="btn danger" data-act="del-session">Delete session</button>
    </main>
    ${!s.closedAt ? `<div class="pin-bar" id="finish-bar" aria-hidden="true"><button class="btn gold" data-act="close-session" tabindex="-1">Finish the session</button></div>` : ''}`;
  },
  mount() {
    const s = sessionById(V.id);
    if (!s) return;
    watchFinish();
    const f = faceOf(s);
    const arrows = sessionArrows(s);
    if (!arrows.length) return;
    const w = Math.min(300, appEl.clientWidth - 70);
    drawFaceArrows(document.getElementById('sess-face'), f, arrows.map((a) => ({ ...a })), { width: w, labels: false, size: 5.5 });
    const pts = offsets(f, arrows);
    drawPattern(document.getElementById('sess-pattern'), pts, { size: w, units: units(), mode: V.mode, bias: summarize(pts).bias });
  },
};

function endRow(s, f, e, i) {
  const sum = summarize(offsets(f, e.arrows));
  return `<button class="end-row parchment" data-act="edit-end" data-id="${e.id}">
    ${e.thumb ? `<img src="${e.thumb}" alt="">` : '<span class="noimg"></span>'}
    <div class="entry-body">
      <b>End ${i + 1}</b> <small>${fmtTime(e.at)}${endDist(s, e) ? ` · ${endDist(s, e).d} ${endDist(s, e).u}` : ''}</small>
      <small>${plural(e.arrows.length, 'arrow')}${sum.flyers ? ` · <span class="flyer-tag">${plural(sum.flyers, 'flyer')}</span>` : ''}</small>
      ${sum.avgMiss != null ? `<small class="stat">Avg miss <b>${fmtLen(sum.avgMiss, units())}</b> · group ${fmtLen(sum.spread, units())} · sits ${fmtBias(sum.bias, units())}</small>` : ''}
    </div><span class="chev">›</span>
  </button>`;
}

function legend() {
  return `<div class="legend"><span><i class="swatch" style="background:${arrowColor()}"></i>Arrow</span>
    <span><i class="swatch flyer"></i>Flyer</span><span><i class="xmark">+</i>Center of the group</span></div>`;
}

function statsBlock(sum) {
  const u = units();
  if (!sum.n) return `<p class="muted center">All arrows are flyers.</p>`;
  return `<dl class="stats">
    <div><dt>Arrows</dt><dd>${sum.total}${sum.flyers ? ` <small>(${plural(sum.flyers, 'flyer')} left out)</small>` : ''}</dd></div>
    <div><dt>Average miss</dt><dd>${fmtLen(sum.avgMiss, u)}</dd></div>
    <div><dt>Group sits</dt><dd>${fmtBias(sum.bias, u)}${sum.bias.d >= 0.15 ? ` <small>${clock(sum.bias.dx, sum.bias.dy)}</small>` : ''}</dd></div>
    <div><dt>Group size</dt><dd>${fmtLen(sum.spread, u)} <small>avg from its center</small></dd></div>
  </dl>`;
}

function spotTable(f, pts) {
  const u = units();
  const rows = f.spots.map((s) => {
    const p = pts.filter((q) => q.spot === s.key);
    if (!p.length) return '';
    const m = summarize(p);
    return `<tr><td>${s.label}</td><td>${p.length}${m.flyers ? `<small> (${m.flyers}F)</small>` : ''}</td>
      <td>${fmtLen(m.avgMiss, u)}</td><td>${fmtBias(m.bias, u)}</td></tr>`;
  }).join('');
  return `<table class="spot-table"><thead><tr><th>Spot</th><th>Arrows</th><th>Avg miss</th><th>Sits</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ----- Line up the photo -----
SCREENS.align = {
  full: true,
  html() {
    const f = W.face;
    return `<div class="fbar"><button class="icon" data-act="cancel-end" aria-label="Cancel">✕</button>
      <h2>Line up the paper</h2><button class="icon" data-act="sheet" data-name="photoHelp" aria-label="Help">?</button></div>
      <div class="stage-host" id="stage"></div>
      <div class="fpanel">
        ${f.refs.spots ? `<div class="center">${chips('align-by', [['paper', 'Paper corners'], ['spots', 'Corner spot centers']], W.align.by)}</div>` : ''}
        <p class="hint">Drag the four gold pins onto the ${W.align.by === 'paper' ? 'corners of the paper' : 'centers of the four corner spots'}: top left, top right, bottom right, bottom left, as you face the target. The pale outline should sit on the printed spots.</p>
        <div class="frow">
          <button class="icon" data-act="zoom" data-f="0.8" aria-label="Zoom out">−</button>
          <button class="icon" data-act="fit" aria-label="Fit">⤢</button>
          <button class="icon" data-act="zoom" data-f="1.25" aria-label="Zoom in">+</button>
          <span class="grow"></span>
          <button class="btn gold" data-act="align-next">Next ›</button>
        </div>
      </div>`;
  },
  mount() {
    stage = new Stage(document.getElementById('stage'), {
      image: W.src,
      hit: 36,
      points: () => W.align.pts.map((p, i) => ({ id: i, x: p[0], y: p[1] })),
      onDrag: (id, x, y) => { W.align.pts[id] = [x, y]; W.dirty = true; },
      drawOverlay: drawAlignOverlay,
    });
  },
};

const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'];

function alignH() {
  const refs = W.face.refs[W.align.by];
  return homography(refs, W.align.pts); // paper inches -> photo pixels
}

function drawAlignOverlay(ctx, s) {
  const f = W.face;
  const ok = isConvex(W.align.pts);
  const H = ok ? alignH() : null;
  ctx.save();
  if (H) {
    const P = (x, y) => apply(H, x, y);
    const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
    const outline = (pts) => {
      path(pts);
      ctx.lineWidth = 3.5 / s; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.stroke();
      ctx.lineWidth = 1.6 / s; ctx.strokeStyle = th().reticle ? th().pin : 'rgba(255,247,220,.95)'; ctx.stroke();
    };
    outline(f.refs.paper.map(([x, y]) => P(x, y)));
    for (const sp of f.spots) {
      for (const k of [1, 0.5]) {
        const pts = [];
        for (let a = 0; a < 48; a++) {
          const t = (a / 48) * Math.PI * 2;
          pts.push(P(sp.x + Math.cos(t) * sp.r * k, sp.y + Math.sin(t) * sp.r * k));
        }
        outline(pts);
      }
      const [cx, cy] = P(sp.x, sp.y);
      ctx.lineWidth = 1.5 / s; ctx.strokeStyle = th().reticle ? th().pin : 'rgba(255,247,220,.95)';
      ctx.beginPath(); ctx.moveTo(cx - 6 / s, cy); ctx.lineTo(cx + 6 / s, cy); ctx.moveTo(cx, cy - 6 / s); ctx.lineTo(cx, cy + 6 / s); ctx.stroke();
    }
  } else {
    ctx.beginPath();
    W.align.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.setLineDash([6 / s, 5 / s]);
    ctx.lineWidth = 2 / s; ctx.strokeStyle = '#e05a4a'; ctx.stroke();
    ctx.setLineDash([]);
  }
  W.align.pts.forEach(([x, y], i) => {
    ctx.beginPath(); ctx.arc(x, y, 15 / s, 0, Math.PI * 2);
    ctx.fillStyle = th().glow; ctx.fill();
    ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.stroke();
    ctx.lineWidth = 2 / s; ctx.strokeStyle = th().pin; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 1.8 / s, 0, Math.PI * 2); ctx.fillStyle = th().pin; ctx.fill();
    ctx.font = `700 ${12 / s}px ${th().labelFont}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ly = y + (i < 2 ? -27 : 27) / s;
    ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(CORNER_LABELS[i], x, ly);
    ctx.fillStyle = th().pin; ctx.fillText(CORNER_LABELS[i], x, ly);
  });
  ctx.restore();
}

function initialAlign(face, src, by, session) {
  // Same camera spot as the last end? Start the pins where they were.
  const prev = [...(session?.ends || [])].reverse().find((e) => e.align && e.align.w === src.width && e.align.h === src.height && e.align.by === by);
  if (prev && (!W || prev.id !== W.endId)) return prev.align.pts.map((p) => [...p]);
  const k = Math.min((src.width * 0.76) / face.width, (src.height * 0.76) / face.height);
  const ox = (src.width - face.width * k) / 2, oy = (src.height - face.height * k) / 2;
  return face.refs[by].map(([x, y]) => [ox + x * k, oy + y * k]);
}

// ----- Mark the arrows -----
SCREENS.mark = {
  full: true,
  html() {
    const s = sessionById(W.sessionId);
    const n = W.endId ? s.ends.findIndex((e) => e.id === W.endId) + 1 : s.ends.length + 1;
    return `<div class="fbar"><button class="icon back" data-act="cancel-end" aria-label="Back to the session">‹</button>
      <div class="ftitle"><h2>End ${n}</h2><span class="autosave" id="autosave" role="status"></span></div><span class="count" id="mark-count"></span></div>
      <div class="stage-host" id="stage"></div>
      <div class="fpanel" id="mark-panel"></div>`;
  },
  mount() {
    stage = new Stage(document.getElementById('stage'), {
      image: W.flat,
      hit: 24,
      points: () => W.arrows.map((a) => ({ id: a.id, x: a.x * W.ppi, y: a.y * W.ppi })),
      onTapEmpty: (x, y) => {
        if (W.selected) { W.selected = null; refreshMark(); return; }
        const a = { id: uid(), x: x / W.ppi, y: y / W.ppi, spot: null, locked: false, flyer: false };
        remember();
        W.arrows.push(a);
        W.dirty = true;
        reassign();
        refreshMark();
      },
      onTapPoint: (id) => {
        const a = W.arrows.find((q) => q.id === id);
        if (a) a.suggested = false;
        W.selected = W.selected === id ? null : id;
        refreshMark();
      },
      onDrag: (id, x, y) => {
        const a = W.arrows.find((q) => q.id === id);
        if (!W.dragging) { remember(); W.dragging = true; }
        a.x = x / W.ppi; a.y = y / W.ppi; a.suggested = false;
        W.dirty = true;
      },
      onDragEnd: () => { W.dragging = false; reassign(); refreshMark(); },
      drawOverlay: drawMarkOverlay,
    });
    refreshMark();
    if (W.autoSuggest) {
      W.autoSuggest = false;
      setTimeout(() => runSuggest(true), 60);
    }
  },
};

function reassign() {
  W.arrows = assignSpots(W.face, W.arrows);
}

// Undo: a copy of the arrows is kept before every change.
function remember() {
  (W.undo ||= []).push(structuredClone(W.arrows));
  if (W.undo.length > 50) W.undo.shift();
}

function drawMarkOverlay(ctx, s) {
  const f = W.face, p = W.ppi;
  ctx.save();
  // Faint guide of where the spots should be, to check the line-up.
  if (W.hasPhoto) {
    for (const sp of f.spots) {
      ctx.beginPath(); ctx.arc(sp.x * p, sp.y * p, sp.r * p, 0, Math.PI * 2);
      ctx.lineWidth = 1.2 / s; ctx.strokeStyle = th().guide; ctx.setLineDash([5 / s, 5 / s]); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const sel = W.arrows.find((a) => a.id === W.selected);
  if (sel) { // line from the aim point to the arrow
    const sp = f.spots.find((q) => q.key === sel.spot);
    if (sp) {
      ctx.beginPath(); ctx.moveTo(sp.x * p, sp.y * p); ctx.lineTo(sel.x * p, sel.y * p);
      ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke();
      ctx.lineWidth = 1.5 / s; ctx.strokeStyle = th().pin; ctx.stroke();
    }
  }
  W.arrows.forEach((a, i) => drawMark(ctx, a.x * p, a.y * p, s, {
    color: arrowColor(), label: i + 1, flyer: a.flyer, suggested: a.suggested, selected: a.id === W.selected,
  }));
  ctx.restore();
}

function refreshMark() {
  const panel = document.getElementById('mark-panel');
  if (!panel) return;
  const f = W.face;
  showMarkCount();
  const sel = W.arrows.find((a) => a.id === W.selected);
  const pending = W.arrows.filter((a) => a.suggested).length;
  if (sel) {
    const i = W.arrows.indexOf(sel);
    const off = offsets(f, [sel])[0];
    const sp = f.spots.find((q) => q.key === sel.spot);
    panel.innerHTML = `
      <p class="sel-title"><b>Arrow ${i + 1}</b> · ${sel.flyer ? 'flyer, left out of the numbers' : `${fmtArrow(off, units())} from the nearest bullseye`}</p>
      <div class="frow">
        <button class="btn ${sel.flyer ? 'crimson' : 'moss'}" data-act="arrow-flyer">${sel.flyer ? '✓ Flyer' : 'Call it a flyer'}</button>
        <button class="btn plain" data-act="arrow-remove">Remove</button>
        <span class="grow"></span>
        <button class="btn gold" data-act="arrow-done">Done</button>
      </div>`;
  } else {
    const sum = summarize(offsets(f, W.arrows));
    panel.innerHTML = `
      <div class="end-dist"><span>Distance</span>${distSlider('end', W.distance)}</div>
      <p class="hint">${pending ? `<b>${plural(pending, 'suggestion')}</b> (dashed). Drag any that are off onto the hole; tap one to remove it or call it a flyer.`
        : W.arrows.length ? 'Tap an arrow to call it a flyer or remove it. Drag to move it.'
        : 'Tap where each arrow went in. Pinch to zoom; drag a mark to fine-tune it.'}</p>
      ${sum.avgMiss != null ? `<p class="live">Avg miss <b>${fmtLen(sum.avgMiss, units())}</b> · group ${fmtLen(sum.spread, units())} · sits ${fmtBias(sum.bias, units())}</p>` : ''}
      ${W.hasPhoto ? `<div class="frow tools">
        <button class="btn plain small" data-act="undo" ${W.undo?.length ? '' : 'disabled'}>↶ Undo</button>
        <button class="btn moss small" data-act="suggest">✦ Suggest</button>
        <button class="btn plain small" data-act="realign">Re-align</button>
      </div>` : ''}
      <div class="frow">
        ${W.hasPhoto ? '' : `<button class="btn plain" data-act="undo" ${W.undo?.length ? '' : 'disabled'}>↶ Undo</button>`}
        <span class="grow"></span>
        ${W.endId ? `<button class="btn plain danger-text" data-act="del-end">Delete</button>` : ''}
      </div>`;
  }
  showMarkCount();
  stage?.draw();
  if (W.dirty) scheduleAutosave();
}

// The distance for the end being marked. It also becomes the starting
// distance for the next end, until it's changed again.
function setEndDistance(v) {
  if (!W) return;
  v = clampDist(+v || lastDistance());
  W.distance = v;
  D.settings.lastDistance = v;
  saveSettings();
  W.dirty = true;
  refreshMark();
}

function showMarkCount() {
  const el = document.getElementById('mark-count');
  if (!el || !W) return;
  el.textContent = plural(W.arrows.length, 'arrow');
  const ind = document.getElementById('autosave');
  if (!ind) return;
  const state = W.saving || W.dirty ? 'saving' : W.endId ? 'saved' : 'idle';
  ind.dataset.state = state;
  ind.textContent = { saving: 'Saving…', saved: '✓ Saved', idle: 'Saves as you go' }[state];
}

// While an end is being marked it is saved on its own a moment after each
// change, so leaving the screen (or the app) never loses it.
let autosaveTimer = null;
let saveChain = Promise.resolve();
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => persistEnd(), 700);
}
function persistEnd() {
  clearTimeout(autosaveTimer);
  const w = W;
  saveChain = saveChain
    .then(() => writeEnd(w))
    .catch((e) => { console.error(e); toast('Couldn’t save this end. Try again.'); return null; });
  return saveChain;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && W && W.dirty && document.body.dataset.screen === 'mark') persistEnd();
});

const MAX_SUGGEST = 24;
function runSuggest(auto = false) {
  const f = W.face;
  const keep = W.arrows.filter((a) => !a.suggested);
  // No set number of arrows in an end: offer whatever looks like an arrow,
  // up to a sensible cap.
  const want = MAX_SUGGEST - keep.length;
  if (want <= 0) return;
  const s = sessionById(W.sessionId);
  const avoid = s.ends.filter((e) => e.id !== W.endId).flatMap((e) => e.arrows);
  const found = suggestArrows(W.flat, W.ppi, f, want + keep.length, { avoid })
    .filter((b) => !keep.some((a) => Math.hypot(a.x - b.x, a.y - b.y) < 0.5))
    .slice(0, want);
  if (found.length) remember();
  W.arrows = [...keep, ...found.map((b) => ({ id: uid(), x: b.x, y: b.y, spot: null, locked: false, flyer: false, suggested: true }))];
  if (found.length) W.dirty = true;
  reassign();
  refreshMark();
  toast(found.length ? `Suggested ${plural(found.length, 'arrow')}. Check each one.` : 'Couldn’t spot any arrows. Tap them in by hand.');
}

// ---------- Patterns ----------
SCREENS.patterns = {
  html() {
    V.f ||= { range: 'all', group: 'all', dist: 'all', distPick: 20, flyers: false, mode: 'abs', heat: 'dots' };
    V.f.dist ||= 'all';
    V.f.place ||= 'all';
    const F = V.f;
    const usedPlaces = placesUsed();
    const data = gather(F);
    const lastPin = D.pins[D.pins.length - 1];
    const sum = summarize(data.pts);
    return `${banner('Patterns', { back: { to: 'home' } })}
    <main class="page">
      <section class="filters">
        ${chips('f-range', [['all', 'All time'], ['30', '30 days'], ['90', '90 days'], ...(lastPin ? [['pins', 'Since set pins']] : [])], F.range)}
        ${distFilter(F)}
        ${usedPlaces.length ? chips('f-place', [['all', 'All places'], ...usedPlaces.map((p) => [p.id, esc(p.name)])], F.place) : ''}
        ${chips('f-group', [['all', 'All spots'], ['outer', 'Corners'], ['center', 'Center']], F.group)}
        ${chips('f-mode', [['abs', 'Actual size'], ['rel', 'Relative to spot']], F.mode)}
        <label class="check"><input type="checkbox" data-change="f-flyers" ${F.flyers ? 'checked' : ''}> Show flyers on the map</label>
      </section>
      ${data.pts.length ? `
      ${progressSection(F)}
      ${sightSection(F)}
      ${rule('Heat Map')}
      <section class="parchment">
        <div class="center">${chips('f-heat', [['dots', 'Each arrow'], ['cloud', 'Heat cloud']], F.heat || 'dots')}</div>
        <div class="center"><canvas id="heat"></canvas></div>
        ${F.heat === 'cloud'
          ? `<div class="ramp"><span>Few arrows</span><i style="background:${cloudCss()}"></i><span>Many</span></div>${F.flyers ? `<div class="legend"><span><i class="swatch flyer"></i>Flyer</span></div>` : ''}`
          : `<div class="legend"><span><i class="swatch" style="background:${dotCss()}"></i>One arrow</span>${F.flyers ? `<span><i class="swatch flyer"></i>Flyer</span>` : ''}</div>`}
        <p class="muted small center">Every arrow placed against its nearest bullseye. ${F.heat === 'cloud' ? 'Crimson is where arrows pile up; light blue where they are few.' : 'Darker patches are where arrows pile up.'} The cross is the center of all of them.${F.range === 'pins' ? ` Since ${fmtDay(lastPin.at)}.` : ''}</p>
        ${statsBlock(sum)}
      </section>
      ${rule('Spot by Spot')}
      <section class="parchment">
        <div class="multiples">${data.spots.map((k) => `<figure class="${['C', 'M', 'T', 'B'].includes(k) ? 'wide' : ''}"><canvas data-spot="${k}"></canvas><figcaption>${data.spotLabels[k]}</figcaption></figure>`).join('')}</div>
      </section>
      ${data.rows.length > 1 ? `
      ${rule('Session by Session')}
      <section class="parchment">
        <h4>Miss and group size</h4>
        <div class="legend"><span><i class="line" style="background:${th().series.miss}"></i>Average miss</span><span><i class="line dash" style="color:${th().series.spread}"></i>Group size</span><span><i class="flagkey">⚑</i>Set pins</span></div>
        <figure class="trend"><canvas id="trend-miss"></canvas><div class="tip" hidden></div></figure>
        <p class="muted small">Lower is better for both. When the group is small but the miss stays large, the arrows are landing together in the wrong place: time to move the sight.</p>
        <h4>Where the group sits</h4>
        <div class="legend"><span><i class="line" style="background:${th().series.lr}"></i>Right (+) / left (−)</span><span><i class="line dash" style="color:${th().series.hl}"></i>High (+) / low (−)</span></div>
        <figure class="trend"><canvas id="trend-drift"></canvas><div class="tip" hidden></div></figure>
        <p class="muted small">Zero means centered on the aim point. Watch these jump after a pin change.</p>
      </section>` : ''}
      ` : `<p class="empty">${D.sessions.some((x) => x.ends.length) ? 'No arrows match these filters.' : 'No arrows here yet. Shoot an end to see your patterns.'}</p>`}
      ${rule('Pin Adjustments')}
      <div class="chronicle">${D.pins.length ? [...D.pins].reverse().map(pinRow).join('') : '<p class="empty">None marked yet.</p>'}</div>
      <button class="btn moss" data-act="pin-sheet">⚑ Set pins</button>
    </main>`;
  },
  mount() {
    const F = V.f;
    const data = gather(F);
    if (!data.pts.length) return;
    const w = Math.min(340, appEl.clientWidth - 70);
    const heatPts = F.flyers ? data.pts : data.pts.filter((p) => !p.flyer);
    drawHeat(document.getElementById('heat'), heatPts, { size: w, units: units(), mode: F.mode, bias: summarize(data.pts).bias, style: F.heat || 'dots' });
    const mw = Math.floor((w - 12) / 2);
    for (const c of appEl.querySelectorAll('canvas[data-spot]')) {
      const p = data.pts.filter((q) => q.spot === c.dataset.spot);
      drawPattern(c, p, { size: mw, units: units(), mode: F.mode, bias: summarize(p).bias });
    }
    mountProgress(F, w);
    if (data.rows.length > 1) {
      const pins = D.pins.filter((p) => data.rows.length && p.at >= data.rows[0].t - 30 * 864e5).map((p) => p.at);
      trendChart('trend-miss', data.rows, [
        { key: 'avgMiss', name: 'Average miss', color: th().series.miss },
        { key: 'spread', name: 'Group size', color: th().series.spread, dash: [5, 4] },
      ], pins, w);
      trendChart('trend-drift', data.rows, [
        { key: 'bx', name: 'Right / left', color: th().series.lr },
        { key: 'by', name: 'High / low', color: th().series.hl, dash: [5, 4] },
      ], pins, w, true);
    }
  },
};

// Distance filter: All, or one distance from a slider (10 to 120, by 1).
// The slider settles on the 5s (40, 45, 50…) when you're within a unit of
// one; the − and + buttons step a single unit for anything in between.
const DIST_MIN = 10, DIST_MAX = 120;
const clampDist = (v) => Math.max(DIST_MIN, Math.min(DIST_MAX, Math.round(v)));
// The slider row, shared by the Patterns filter (for="filter") and the
// distance of the end being marked (for="end").
function distSlider(target, v, { off = false } = {}) {
  const u = target === 'end' ? (W?.distUnit || D.settings.distUnit) : D.settings.distUnit;
  return `<div class="dist-row ${off ? 'off' : ''}" data-for="${target}">
      <button class="step" data-act="dist-step" data-d="-1" aria-label="One ${u} less">−</button>
      <input type="range" min="${DIST_MIN}" max="${DIST_MAX}" step="1" value="${clampDist(v)}" list="dist-ticks"
        aria-label="Distance" data-input="dist-slide" data-change="dist-set">
      <button class="step" data-act="dist-step" data-d="1" aria-label="One ${u} more">+</button>
      <output>${clampDist(v)} ${u}</output>
      <datalist id="dist-ticks">${Array.from({ length: (DIST_MAX - DIST_MIN) / 5 + 1 }, (_, i) => `<option value="${DIST_MIN + i * 5}"></option>`).join('')}</datalist>
    </div>`;
}
function distFilter(F) {
  const on = F.dist !== 'all';
  return `<div class="dist-filter">
    ${chips('f-dist', [['all', 'All distances']], on ? '' : 'all')}
    ${distSlider('filter', on ? +F.dist : (F.distPick || 20), { off: !on })}
  </div>`;
}
// Take a slider value into state. While dragging (live) nothing re-renders;
// when the drag ends or −/+ is tapped, the screen updates.
function takeDistance(row, v, live) {
  v = clampDist(v);
  const input = row.querySelector('input');
  input.value = v;
  row.querySelector('output').textContent = `${v} ${row.dataset.for === 'end' ? W.distUnit : D.settings.distUnit}`;
  if (row.dataset.for === 'end') {
    if (live) {
      W.distance = v;
      D.settings.lastDistance = v;
      W.dirty = true;
      scheduleAutosave();
      clearTimeout(takeDistance.t);
      takeDistance.t = setTimeout(saveSettings, 400);
      return;
    }
    setEndDistance(v);
  } else {
    row.classList.remove('off');
    V.f.dist = v;
    V.f.distPick = v;
    if (!live) render();
  }
}

// Was this end shot at distance d (in the chosen distance unit)? Ends logged
// in the other unit are converted.
function atDistance(s, e, d) {
  const ed = endDist(s, e);
  if (!ed) return false;
  const want = D.settings.distUnit;
  const v = ed.u === want ? ed.d : want === 'm' ? ed.d * 0.9144 : ed.d / 0.9144;
  return Math.abs(v - d) < 0.5;
}

function gather(F) {
  const now = Date.now();
  const lastPin = D.pins[D.pins.length - 1];
  const from = F.range === '30' ? now - 30 * 864e5 : F.range === '90' ? now - 90 * 864e5 : F.range === 'pins' && lastPin ? lastPin.at : 0;
  const pts = [], rows = [], spotLabels = {};
  for (const s of D.sessions) {
    if (!inPlace(s, F)) continue;
    const f = faceOf(s);
    const sp = [];
    for (const e of s.ends) {
      if (e.at < from) continue;
      if (F.dist && F.dist !== 'all' && !atDistance(s, e, +F.dist)) continue;
      for (const o of offsets(f, e.arrows)) {
        if (F.group !== 'all' && o.group !== F.group) continue;
        sp.push(o);
        spotLabels[o.spot] ||= f.spots.find((q) => q.key === o.spot).label;
      }
    }
    if (!sp.length) continue;
    pts.push(...sp);
    const m = summarize(sp);
    rows.push({
      t: s.startedAt, label: fmtShort(s.startedAt), id: s.id,
      values: { avgMiss: m.avgMiss, spread: m.spread, bx: m.bias?.dx ?? null, by: m.bias?.dy ?? null },
    });
  }
  const order = ['TL', 'TR', 'T', 'C', 'M', 'BL', 'BR', 'B'];
  const spots = Object.keys(spotLabels).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { pts, rows, spots, spotLabels };
}

// ---------- Progress ----------
// Precision (group size) and accuracy (where the group's center sits),
// with every arrow scaled to one reference distance so ends at 20 and
// 40 yd compare fairly. Uses the same filters as the rest of Patterns.
const PROG_REF = 20; // reference distance, in the user's distance unit
function gatherProgress(F) {
  const now = Date.now();
  const lastPin = D.pins[D.pins.length - 1];
  const from = F.range === '30' ? now - 30 * 864e5 : F.range === '90' ? now - 90 * 864e5 : F.range === 'pins' && lastPin ? lastPin.at : 0;
  const want = D.settings.distUnit;
  const sessions = [];
  for (const s of D.sessions) {
    if (!inPlace(s, F)) continue;
    const f = faceOf(s);
    const ends = s.ends.filter((e) => e.at >= from && (!F.dist || F.dist === 'all' || atDistance(s, e, +F.dist)));
    const half = Math.ceil(ends.length / 2);
    const pts = [];
    ends.forEach((e, i) => {
      const ed = endDist(s, e);
      const v = ed ? (ed.u === want ? ed.d : want === 'm' ? ed.d * 0.9144 : ed.d / 0.9144) : PROG_REF;
      const k = PROG_REF / (v || PROG_REF);
      for (const o of offsets(f, e.arrows)) {
        if (F.group !== 'all' && o.group !== F.group) continue;
        pts.push({ ...o, nx: o.dx * k, ny: o.dy * k, inSpot: o.d <= o.r, late: ends.length > 1 && i >= half });
      }
    });
    if (pts.length) sessions.push({ t: s.startedAt, id: s.id, pts });
  }
  return progressRows(sessions);
}

function progressSection(F) {
  const rows = gatherProgress(F);
  if (!rows.length) return '';
  const u = units(), du = D.settings.distUnit;
  const cmp = compareWindows(rows);
  const lastPin = D.pins[D.pins.length - 1];
  const since = lastPin ? rows.filter((r) => r.t >= lastPin.at) : rows;
  const accRows = since.length ? since : rows;
  const nAcc = accRows.reduce((a, r) => a + r.n, 0);
  const bias = { dx: accRows.reduce((a, r) => a + r.bx * r.n, 0) / nAcc, dy: accRows.reduce((a, r) => a + r.by * r.n, 0) / nAcc };
  bias.d = Math.hypot(bias.dx, bias.dy);
  const roll = rolling(rows.map((r) => r.prec));
  const precNow = cmp.recent ?? roll[roll.length - 1];
  const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
  const delta = cmp.change == null ? '' : `<span class="delta ${cmp.change < 0 ? 'up' : cmp.change > 0 ? 'down' : ''}">${cmp.change < 0 ? '▼' : '▲'} ${pct(cmp.change)}</span>`;
  const verdicts = {
    early: ['Too early to tell', `Once you have ${6 - Math.min(rows.length, 6) ? `${plural(6 - Math.min(rows.length, 6), 'more session')} (3+ arrows each)` : 'a few more arrows'}, this compares your recent sessions with the ones before them.`],
    better: ['Real improvement', `Your groups are ${pct(cmp.change)} tighter over your last ${cmp.k} sessions than the ${cmp.k} before. That’s very unlikely to be chance.`],
    worse: ['Groups are opening up', `Your groups are ${pct(cmp.change)} wider over your last ${cmp.k} sessions than the ${cmp.k} before, more than normal day-to-day ups and downs. Worth checking form, gear or fatigue.`],
    steady: ['No clear change yet', cmp.change == null ? '' : `${pct(cmp.change)} ${cmp.change < 0 ? 'tighter' : 'wider'} over your last ${cmp.k} sessions than the ${cmp.k} before, but that’s still within normal day-to-day ups and downs. More ends will settle it.`],
  };
  const [vTitle, vText] = verdicts[cmp.verdict];
  const best = rows.filter((r) => r.n >= 6).reduce((a, r) => (!a || r.prec < a.prec ? r : a), null);
  const recentRows = cmp.k >= 3 ? rows.slice(-cmp.k) : rows;
  const earlierRows = cmp.k >= 3 ? rows.slice(-2 * cmp.k, -cmp.k) : [];
  const share = (rs, key) => { const n = rs.reduce((a, r) => a + r.n, 0); return n ? rs.reduce((a, r) => a + r[key] * r.n, 0) / n : null; };
  const inNow = share(recentRows, 'inSpot'), inBefore = earlierRows.length ? share(earlierRows, 'inSpot') : null;
  const flyN = recentRows.reduce((a, r) => a + r.flyers, 0), flyT = recentRows.reduce((a, r) => a + r.total, 0);
  const fades = recentRows.filter((r) => r.earlySpread && r.lateSpread).map((r) => r.lateSpread / r.earlySpread - 1);
  const fade = fades.length >= 2 ? fades.reduce((a, v) => a + v, 0) / fades.length : null;
  return `${rule('Progress')}
    <section class="parchment progress">
      <div class="prog-tiles">
        <div class="prog-tile"><span class="pt-label">Precision</span><b>${fmtLen(precNow, u)}</b>${delta}
          <small>Group size at ${PROG_REF} ${du}, ${cmp.k >= 3 ? `last ${plural(cmp.k, 'session')}` : 'recent average'}</small></div>
        <div class="prog-tile"><span class="pt-label">Accuracy</span><b>${fmtLen(bias.d, u)}</b><span class="delta">${esc(aimDir(bias))}</span>
          <small>Group center from the bullseye at ${PROG_REF} ${du}, ${lastPin && since.length ? `since pins set ${fmtShort(lastPin.at)}` : 'all sessions'}</small></div>
      </div>
      <div class="verdict v-${cmp.verdict}"><b>${vTitle}</b>${vText ? `<span>${vText}</span>` : ''}</div>
      <h4>Group size over time</h4>
      <div class="legend"><span><i class="line" style="background:${th().series.spread}"></i>5-session average</span><span><i class="swatch" style="background:${th().series.miss}"></i>Each session</span><span><i class="flagkey">⚑</i>Set pins</span></div>
      <figure class="trend"><canvas id="trend-prog"></canvas><div class="tip" hidden></div></figure>
      <dl class="stats">
        <div><dt>Best session</dt><dd>${best ? `${fmtLen(best.prec, u)} <small>${fmtShort(best.t)}</small>` : '–'}</dd></div>
        <div><dt>In the spot</dt><dd>${inNow != null ? `${Math.round(inNow * 100)}%` : '–'}${inBefore != null ? ` <small>was ${Math.round(inBefore * 100)}%</small>` : ''}</dd></div>
        <div><dt>Flyers</dt><dd>${flyT ? `${Math.round((flyN / flyT) * 100)}%` : '–'} <small>of arrows</small></dd></div>
        <div><dt>Late ends</dt><dd>${fade == null ? '–' : Math.abs(fade) < 0.05 ? 'holding steady' : `${pct(fade)} ${fade > 0 ? 'wider' : 'tighter'}`} <small>vs early ends</small></dd></div>
      </dl>
      <p class="muted small">Precision is the skill number: how tightly your arrows land together. Accuracy is mostly sight setup, so it resets when you move your pins. Every arrow is scaled to ${PROG_REF} ${du} so different distances compare fairly; flyers are left out.</p>
    </section>`;
}
const aimDir = (b) => fmtBias(b, units()).replace(/^[\d.]+ (in|cm) ?/, '') || 'centered';

// ---------- Places: helpers ----------
function placeCopy(id) {
  const p = places().find((x) => x.id === id);
  return p ? { id: p.id, name: p.name, alt: p.alt ?? null, lat: p.lat ?? null, lon: p.lon ?? null } : null;
}
// Places that sessions were shot at (current names where the place still exists).
function placesUsed() {
  const seen = new Map();
  for (const s of D.sessions) if (s.place && !seen.has(s.place.id)) seen.set(s.place.id, places().find((p) => p.id === s.place.id) || s.place);
  return [...seen.values()];
}
const inPlace = (s, F) => !F.place || F.place === 'all' || s.place?.id === F.place;

// ---------- Sight check ----------
// For each pin: where the arrows shot at that pin's distance land, since
// the last time pins were set. Uses the place and spot filters.
const YD = (ed) => (ed.u === 'm' ? ed.d / 0.9144 : ed.d);
function sightArrows(F, placeId) {
  const sg = sight();
  const lastPin = D.pins[D.pins.length - 1];
  const from = lastPin ? lastPin.at : 0;
  const byPin = Object.fromEntries(sg.pins.map((d) => [d, []]));
  for (const s of D.sessions) {
    if (placeId ? s.place?.id !== placeId : !inPlace(s, F)) continue;
    const f = faceOf(s);
    for (const e of s.ends) {
      if (e.at < from) continue;
      const ed = endDist(s, e);
      if (!ed) continue;
      const pin = sg.pins.find((d) => Math.abs(YD(ed) - d) <= 1);
      if (pin == null) continue;
      for (const o of offsets(f, e.arrows)) {
        if (o.flyer || (F.group !== 'all' && o.group !== F.group)) continue;
        byPin[pin].push({ dx: o.dx, dy: o.dy });
      }
    }
  }
  return byPin;
}
const fmtMove = (m) => `${m.dir[0].toUpperCase() + m.dir.slice(1)} ${m.mm < 0.1 ? '<0.1' : m.mm.toFixed(1)} mm${m.clicks ? ` <small>(≈${plural(m.clicks, 'click')})</small>` : ''}`;
const vWord = (dy) => (dy < 0 ? 'low' : 'high');

function sightSection(F) {
  const sg = sight();
  const u = units();
  const lastPin = D.pins[D.pins.length - 1];
  const adv = sightAdvice(sightArrows(F), { radius: sg.radius, mmClick: sg.mmClick });
  if (!adv.pins.some((r) => r.n)) {
    return `${rule('Sight Check')}
      <section class="parchment"><p class="muted small">Shoot ends at your pin distances (${sg.pins.join(', ')} yd)${lastPin ? ` since you set pins on ${fmtShort(lastPin.at)}` : ''} and this shows how far to move each pin.</p></section>`;
  }
  const rows = adv.pins.map((r) => {
    const where = r.n ? `${fmtLen(Math.abs(r.dy), u)} ${vWord(r.dy)}` : '–';
    const move = r.status === 'move' ? `<b class="mv">${fmtMove(r.move)}</b>`
      : r.status === 'on' ? '<span class="on">On. Leave it.</span>'
      : r.status === 'few' ? `<span class="muted">${6 - r.n} more arrows</span>`
      : '<span class="muted">No ends yet</span>';
    return `<tr><td><b>${r.d} yd</b></td><td>${where}<br><small class="muted">${plural(r.n, 'arrow')}</small></td><td>${move}</td></tr>`;
  }).join('');
  const w = adv.windage;
  const wRow = `<tr class="wind"><td><b>Windage</b><br><small class="muted">whole sight</small></td><td>${w.at20 == null ? '–' : `${fmtLen(Math.abs(w.at20), u)} ${w.at20 < 0 ? 'left' : 'right'}`}<br><small class="muted">at 20 yd</small></td>
    <td>${w.status === 'move' ? `<b class="mv">${fmtMove(w.move)}</b>` : w.status === 'on' ? '<span class="on">On. Leave it.</span>' : '<span class="muted">More arrows</span>'}</td></tr>`;
  const moves = adv.pins.filter((r) => r.status === 'move').map((r) => `${r.d} yd pin ${r.move.dir} ${r.move.mm.toFixed(1)} mm`)
    .concat(w.status === 'move' ? [`sight ${w.move.dir} ${w.move.mm.toFixed(1)} mm`] : []);
  const placeName = F.place && F.place !== 'all' ? (places().find((p) => p.id === F.place) || placesUsed().find((p) => p.id === F.place))?.name : null;
  const multi = !placeName && placesUsed().length > 1;
  return `${rule('Sight Check')}
    <section class="parchment sight">
      <p class="muted small">${placeName ? `For <b>${esc(placeName)}</b>. ` : ''}${lastPin ? `Ends since you set pins on ${fmtShort(lastPin.at)}.` : 'All ends (no pin changes marked yet).'} Follow the arrow: move each pin toward where its arrows land.</p>
      ${multi ? `<p class="sight-hint">You shoot at more than one place. Pick a place above to sight in for it; altitude can change where arrows hit.</p>` : ''}
      <div class="table-wrap"><table class="sight-table"><thead><tr><th>Pin</th><th>Group sits</th><th>Move</th></tr></thead><tbody>${rows}${wRow}</tbody></table></div>
      ${moves.length ? `<button class="btn moss" data-act="sight-done" data-note="${esc(moves.join(', '))}">⚑ I made these moves</button>` : ''}
      <p class="muted small">Moves assume ${sg.radius} in from your eye to the pins${sg.mmClick ? ` and ${sg.mmClick} mm per click` : ''}. Set your pins and sight in Settings.</p>
      ${altitudeCompare(F)}
    </section>`;
}

// Same pins, different places: how much higher or lower arrows hit.
function altitudeCompare(F) {
  const used = placesUsed();
  if (used.length < 2) return '';
  const sg = sight();
  const u = units();
  const per = used.map((p) => ({ p, adv: sightAdvice(sightArrows(F, p.id), { radius: sg.radius }) }));
  const pinRows = sg.pins.map((d) => {
    const cells = per.map(({ adv }) => adv.pins.find((r) => r.d === d)).map((r) => (r && r.n >= 6 ? r : null));
    if (cells.filter(Boolean).length < 2) return '';
    return `<tr><td><b>${d} yd</b></td>${cells.map((r) => `<td>${r ? `${r.dy >= 0 ? '+' : '−'}${fmtLen(Math.abs(r.dy), u)}` : '–'}</td>`).join('')}</tr>`;
  }).join('');
  return `<h4>Place by place</h4>
    ${pinRows ? `<div class="table-wrap"><table class="sight-table"><thead><tr><th>Pin</th>${per.map(({ p }) => `<th>${esc(p.name)}${p.alt != null ? `<br><small>${fmtAlt(p.alt)}</small>` : ''}</th>`).join('')}</tr></thead><tbody>${pinRows}</tbody></table></div>
    <p class="muted small">Where each pin’s group sits, high (+) or low (−). Thinner air up high means less drag, so arrows usually hit a little higher at long range. Sight in at the place you’ll hunt, or use the difference to know where to hold.</p>`
    : `<p class="muted small">Shoot the same pins at ${used.map((p) => esc(p.name)).join(' and ')} (6+ arrows each, without moving pins between) to see how altitude shifts your arrows.</p>`}`;
}

function mountProgress(F, w) {
  const c = document.getElementById('trend-prog');
  if (!c) return;
  const rows = gatherProgress(F);
  const roll = rolling(rows.map((r) => r.prec));
  const trows = rows.map((r, i) => ({ t: r.t, label: fmtShort(r.t), id: r.id, values: { prec: r.prec, roll: roll[i] } }));
  const pins = D.pins.filter((p) => trows.length && p.at >= trows[0].t - 30 * 864e5).map((p) => p.at);
  trendChart('trend-prog', trows, [
    { key: 'prec', name: 'Session group size', color: th().series.miss, line: false, dotSize: 3.5 },
    { key: 'roll', name: '5-session average', color: th().series.spread, dots: false, lineWidth: 2.5 },
  ], pins, w);
}

function trendChart(id, rows, series, pins, width, zero = false) {
  const c = document.getElementById(id);
  const res = drawTrend(c, rows, series, pins, { width, height: 200, units: units(), zero });
  const tip = c.parentElement.querySelector('.tip');
  const show = (e) => {
    const r = c.getBoundingClientRect();
    const x = e.clientX - r.left;
    let best = null, bd = 22;
    for (const h of res.hits) { const d = Math.abs(h.x - x); if (d < bd) { bd = d; best = h; } }
    if (!best) { tip.hidden = true; return; }
    const row = rows[best.row];
    tip.hidden = false;
    tip.innerHTML = `<b>${fmtDay(row.t)}</b>${series.map((s) => {
      const v = row.values[s.key];
      if (v == null) return '';
      const val = zero ? `${v >= 0 ? '+' : '−'}${fmtLen(Math.abs(v), units())}` : fmtLen(v, units());
      return `<br>${s.name}: ${val}`;
    }).join('')}`;
    tip.style.left = Math.min(Math.max(0, res.hits[res.hits.indexOf(best)].x - 70), width - 150) + 'px';
  };
  c.addEventListener('pointermove', show);
  c.addEventListener('pointerdown', show);
  c.addEventListener('pointerleave', () => { tip.hidden = true; });
}

// ---------- Settings ----------
SCREENS.settings = {
  html() {
    const st = D.settings;
    return `${banner('Settings', { back: { to: 'home' } })}
    <main class="page">
      <section class="parchment form">
        <div class="field"><span>Look</span>${chips('theme', THEME_NAMES, theme())}</div>
        <div class="field"><span>Measure in</span>${chips('units', [['in', 'Inches'], ['cm', 'Centimeters']], st.units)}</div>
        <div class="field"><span>Distances in</span>${chips('dist-unit', [['yd', 'Yards'], ['m', 'Meters']], st.distUnit)}</div>
        <div class="field"><span>Marking arrows</span>${chips('marking', [['auto', 'Auto-suggest'], ['manual', 'Manual']], st.marking)}
          <small class="muted">${st.marking === 'auto' ? 'Each photo opens with the arrows it found already marked (dashed) for you to check. You can always tap more in.' : 'You tap every arrow yourself. The ✦ Suggest button is still there when you want it.'}</small></div>
        <div class="field"><span>Line up photos by</span>${chips('align-default', [['paper', 'Paper corners'], ['spots', 'Corner spot centers']], st.alignBy)}
          <small class="muted">Spot centers work when the paper’s corners are curled, hidden or out of the frame.</small></div>
      </section>
      ${rule('Places')}
      <section class="parchment form">
        ${places().length ? places().map((p) => `<button class="place-row" data-act="place-edit" data-id="${p.id}"><b>${esc(p.name)}</b><small>${p.alt != null ? fmtAlt(p.alt) : 'no altitude'}</small><span class="chev">›</span></button>`).join('') : '<p class="muted small">No places yet. Add the places you shoot, with their altitude.</p>'}
        <button class="btn plain" data-act="place-new" data-for="settings">+ Add a place</button>
      </section>
      ${rule('Sight')}
      <section class="parchment form">
        <label class="field"><span>Pins (yards)</span><input type="text" inputmode="decimal" data-change="sight-pins" value="${sight().pins.join(', ')}"></label>
        <label class="field"><span>Eye to pins (inches)</span><input type="number" inputmode="decimal" step="0.5" data-change="sight-radius" value="${sight().radius}">
          <small class="muted">Measure from your eye to the pins at full draw (often 30–36 in). It turns a miss at the target into how far to move a pin.</small></label>
        <label class="field"><span>Sight move per click (mm) <i>(optional)</i></span><input type="number" inputmode="decimal" step="0.05" data-change="sight-click" value="${sight().mmClick ?? ''}" placeholder="e.g. 0.25"></label>
      </section>
      ${rule('Backup')}
      <section class="parchment form">
        <p class="muted small">Everything lives on this device only. Export a backup now and then.</p>
        <label class="check"><input type="checkbox" id="exp-photos" checked> Include photos (much larger file)</label>
        <button class="btn moss" data-act="export">Export a backup</button>
        <label class="btn plain">Import a backup<input type="file" accept="application/json,.json" data-change="import" hidden></label>
        <p class="muted small" id="usage"></p>
      </section>
      <button class="btn danger" data-act="erase">Erase everything</button>
      <p class="muted small center">Archery Ledger ${APP_VERSION}</p>
      <p class="muted small center">Screen: ${window.innerWidth}×${window.innerHeight} · top ${Math.round(SCREEN.top)} · bottom ${Math.round(SCREEN.bottom)}${SCREEN.fallback ? ' (estimated)' : ''} · ${SCREEN.standalone ? 'Home Screen app' : 'browser'}</p>
    </main>`;
  },
  async mount() {
    const u = await db.usage();
    const el = document.getElementById('usage');
    if (el && u != null) el.textContent = `Using about ${(u / 1048576).toFixed(1)} MB on this device.`;
  },
};

// ---------- Sheets ----------
const SHEETS = {
  place(sh) {
    const d = sh.draft;
    const altVal = d.alt == null ? '' : Math.round(altUnit() === 'm' ? d.alt * 0.3048 : d.alt);
    return `<h3>⛰ ${sh.id ? 'Edit place' : 'New place'}</h3>
      <label class="field"><span>Name</span><input type="text" id="pl-name" value="${esc(d.name)}" placeholder="Home, the club, elk camp…"></label>
      <label class="field"><span>Altitude (${altUnit()})</span><input type="number" inputmode="numeric" id="pl-alt" value="${altVal}" placeholder="e.g. ${altUnit() === 'm' ? '2400' : '8000'}"></label>
      <div class="frow"><button class="btn plain" data-act="pl-locate">📍 Use my location</button>
        ${d.lat != null ? `<button class="btn plain" data-act="pl-elev">Look up altitude</button>` : ''}</div>
      <p class="muted small">${sh.msg ? esc(sh.msg) : d.lat != null ? `Location saved (${d.lat.toFixed(3)}, ${d.lon.toFixed(3)}).` : 'Your phone’s GPS can fill in the altitude. If it can’t, “Look up altitude” asks open-meteo.com for the ground elevation at your location.'}</p>
      <div class="frow">${sh.id ? '<button class="btn danger slim" data-act="pl-delete">Delete</button>' : '<button class="btn plain" data-act="close-sheet">Cancel</button>'}<span class="grow"></span><button class="btn gold" data-act="pl-save">Save</button></div>`;
  },
  sessPlace() {
    const s = sessionById(V.id);
    return `<h3>⛰ Where you shot</h3>
      <div class="place-pick">${[['', 'No place'], ...places().map((p) => [p.id, esc(placeLabel(p))])].map(([id, label]) =>
        `<button class="chip ${(s.place?.id || '') === id ? 'on' : ''}" data-act="sp-pick" data-id="${id}">${label}</button>`).join('')}</div>
      <div class="frow"><button class="btn plain" data-act="place-new" data-for="session">+ Add a place</button><span class="grow"></span><button class="btn gold" data-act="close-sheet">Done</button></div>`;
  },
  pin(sh) {
    const p = sh.id ? D.pins.find((x) => x.id === sh.id) : null;
    const t = p ? p.at : Date.now();
    const when = new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    return `<h3>⚑ ${p ? 'Edit set pins' : 'Set pins'}</h3>
      <p class="muted small">${p ? 'Change when it happened or what you changed.' : 'Mark when you move your sight pins. It shows as a flag on your sessions and trends, and you can filter to “since set pins”. Hold a pin card later to edit it.'}</p>
      <label class="field"><span>When</span><input type="datetime-local" id="pin-at" value="${when}"></label>
      <label class="field"><span>What changed <i>(optional)</i></span><textarea id="pin-note" placeholder="e.g. 20 yd pin up two clicks, left one">${p ? esc(p.note || '') : ''}</textarea></label>
      <div class="frow"><button class="btn plain" data-act="close-sheet">Cancel</button><span class="grow"></span><button class="btn gold" data-act="save-pin">Save</button></div>`;
  },
  photoHelp() {
    return `<h3>Taking a good photo</h3>
      <ul class="tips">
        <li>Stand square-on to the target, so the camera looks straight at the middle.</li>
        <li>Get the whole paper in the frame, with a little room around it.</li>
        <li>With the arrows still in, aim so the shafts point at you: what you want is where each one goes in.</li>
        <li>Even light helps the auto-suggest. Harsh shadows from the shafts can confuse it.</li>
        <li>If the paper’s corners are curled or hidden, line up by the corner spot centers instead.</li>
      </ul>
      <button class="btn gold" data-act="close-sheet">Got it</button>`;
  },
};

// ---------- Actions ----------
const ACT = {
  go: (el) => go(el.dataset.to, el.dataset.id ? { id: el.dataset.id } : {}),
  sheet: (el) => { sheet = { name: el.dataset.name }; renderSheet(); },
  'close-sheet': () => { sheet = null; renderSheet(); },
  'pin-sheet': () => { sheet = { name: 'pin' }; renderSheet(); },
  'place-new': (el) => { sheet = { name: 'place', for: el.dataset.for, draft: { name: '', alt: null, lat: null, lon: null } }; renderSheet(); },
  'place-edit': (el) => { const p = places().find((x) => x.id === el.dataset.id); sheet = { name: 'place', id: p.id, for: 'settings', draft: { ...p } }; renderSheet(); },
  'pl-locate'() {
    readPlaceForm();
    if (!navigator.geolocation) { sheet.msg = 'This device can’t share its location.'; renderSheet(); return; }
    sheet.msg = 'Finding you…'; renderSheet();
    navigator.geolocation.getCurrentPosition((pos) => {
      const c = pos.coords;
      Object.assign(sheet.draft, { lat: c.latitude, lon: c.longitude });
      if (c.altitude != null) sheet.draft.alt = c.altitude * 3.28084;
      sheet.msg = c.altitude != null ? `Location and GPS altitude filled in (±${Math.round((c.altitudeAccuracy || 0) * 3.28084)} ft). Check it looks right.` : 'Location saved. Your phone didn’t give an altitude: tap “Look up altitude” or type it in.';
      renderSheet();
    }, (err) => { sheet.msg = err.code === 1 ? 'Location permission was turned down. Type the altitude in instead.' : 'Couldn’t get your location. Type the altitude in instead.'; renderSheet(); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  },
  async 'pl-elev'() {
    readPlaceForm();
    const d = sheet.draft;
    sheet.msg = 'Looking up the altitude…'; renderSheet();
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${d.lat.toFixed(4)}&longitude=${d.lon.toFixed(4)}`);
      const m = (await r.json()).elevation?.[0];
      if (m == null) throw new Error('none');
      d.alt = m * 3.28084;
      sheet.msg = 'Ground elevation filled in from open-meteo.com.';
    } catch { sheet.msg = 'Couldn’t look it up (no connection?). Type the altitude in instead.'; }
    renderSheet();
  },
  async 'pl-save'() {
    readPlaceForm();
    const d = sheet.draft;
    d.name = d.name.trim();
    if (!d.name) { sheet.msg = 'Give the place a name.'; renderSheet(); return; }
    const list = places();
    let p = sheet.id && list.find((x) => x.id === sheet.id);
    if (p) Object.assign(p, d); else { p = { ...d, id: uid() }; list.push(p); }
    saveSettings();
    // Sessions keep a copy of their place: bring those up to date.
    for (const s of D.sessions) if (s.place?.id === p.id) { s.place = placeCopy(p.id); await db.put('sessions', s); }
    if (sheet.for === 'ns') V.ns.placeId = p.id;
    if (sheet.for === 'session') { const s = sessionById(V.id); s.place = placeCopy(p.id); await db.put('sessions', s); }
    const back = sheet.for === 'session' ? { name: 'sessPlace' } : null;
    sheet = back; renderSheet(); render();
  },
  'pl-delete'() {
    if (!confirm('Delete this place? Sessions shot there keep their copy of it.')) return;
    D.settings.places = places().filter((x) => x.id !== sheet.id);
    saveSettings();
    sheet = null; renderSheet(); render();
  },
  'sess-place': () => { sheet = { name: 'sessPlace' }; renderSheet(); },
  async 'sp-pick'(el) {
    const s = sessionById(V.id);
    s.place = placeCopy(el.dataset.id);
    D.settings.lastPlace = el.dataset.id || '';
    saveSettings();
    await db.put('sessions', s);
    sheet = null; renderSheet(); render();
  },
  async 'sight-done'(el) {
    const p = { id: uid(), at: Date.now(), note: el.dataset.note };
    await db.put('pins', p);
    D.pins.push(p);
    render();
    toast('Pin adjustment marked. Sight Check starts fresh from here.');
  },
  async 'save-pin'() {
    const at = new Date(document.getElementById('pin-at').value).getTime() || Date.now();
    const note = document.getElementById('pin-note').value.trim();
    const editing = sheet.id ? D.pins.find((x) => x.id === sheet.id) : null;
    const p = editing ? Object.assign(editing, { at, note }) : { id: uid(), at, note };
    await db.put('pins', p);
    if (!editing) D.pins.push(p);
    D.pins.sort((a, b) => a.at - b.at);
    sheet = null;
    render();
    toast(editing ? 'Pin adjustment updated.' : 'Pin adjustment marked.');
  },
  async 'del-pin'(el) {
    if (!confirm('Delete this pin mark?')) return;
    await db.del('pins', el.dataset.id);
    D.pins = D.pins.filter((p) => p.id !== el.dataset.id);
    render();
  },
  chip(el) {
    const { name, value } = el.dataset;
    const st = D.settings;
    switch (name) {
      case 'dist-unit': st.distUnit = value; saveSettings(); break;
      case 'units': st.units = value; saveSettings(); break;
      case 'theme': st.theme = value; st.themeChosen = true; saveSettings(); applyTheme(); break;
      case 'marking': st.marking = value; saveSettings(); break;
      case 'align-default': st.alignBy = value; saveSettings(); break;
      case 'sess-mode': V.mode = value; break;
      case 'f-range': V.f.range = value; break;
      case 'f-group': V.f.group = value; break;
      case 'f-dist': V.f.dist = value; break;
      case 'f-heat': V.f.heat = value; break;
      case 'f-mode': V.f.mode = value; break;
      case 'f-place': V.f.place = value; break;
      case 'ns-place': V.ns.placeId = value; break;
      case 'align-by': {
        if (value === W.align.by) return;
        const H = isConvex(W.align.pts) ? alignH() : null;
        W.align.by = value;
        if (H) W.align.pts = W.face.refs[value].map(([x, y]) => apply(H, x, y));
        else W.align.pts = initialAlign(W.face, W.src, value, null);
        const view = stage && { s: stage.s, tx: stage.tx, ty: stage.ty };
        render();
        if (view) { Object.assign(stage, view); stage.draw(); }
        return;
      }
    }
    render();
  },
  'pick-target': (el) => { V.ns.targetId = el.dataset.id; render(); },
  'new-target': (el) => go('targetEdit', { draft: { ...defaultTarget('five-corner'), name: 'Five-spot practice face' }, returnTo: el.dataset.return }),
  'edit-target': (el) => go('targetEdit', { draft: structuredClone(D.targets.find((t) => t.id === el.dataset.id)), returnTo: 'targets' }),
  async 'te-save'() {
    const d = V.draft;
    d.name = d.name.trim() || FACE_TYPES[d.type].label;
    d.createdAt ||= Date.now();
    await db.put('targets', d);
    const i = D.targets.findIndex((t) => t.id === d.id);
    if (i >= 0) D.targets[i] = d; else D.targets.push(d);
    if (V.returnTo === 'newSession') go('newSession', { ns: { targetId: d.id, note: '' } });
    else go(V.returnTo || 'targets');
  },
  async 'te-delete'() {
    if (!confirm(`Delete “${V.draft.name}”? Sessions already shot on it keep their copy.`)) return;
    await db.del('targets', V.draft.id);
    D.targets = D.targets.filter((t) => t.id !== V.draft.id);
    go('targets');
  },
  async 'start-session'() {
    const ns = V.ns;
    const t = D.targets.find((x) => x.id === ns.targetId) || D.targets[0];
    const s = {
      id: uid(), startedAt: Date.now(), closedAt: null,
      target: structuredClone(t),
      note: ns.note, ends: [],
      place: placeCopy(ns.placeId),
    };
    D.settings.lastTarget = t.id;
    D.settings.lastPlace = ns.placeId || '';
    saveSettings();
    if (D.sessions.length && !D.sessions[D.sessions.length - 1].closedAt) {
      const prev = D.sessions[D.sessions.length - 1];
      prev.closedAt = Math.max(prev.startedAt, ...prev.ends.map((e) => e.at));
      await db.put('sessions', prev);
    }
    await db.put('sessions', s);
    D.sessions.push(s);
    go('session', { id: s.id });
  },
  async 'close-session'() {
    const s = sessionById(V.id);
    s.closedAt = Date.now();
    await db.put('sessions', s);
    go('home');
    toast('Session finished. Nice shooting.');
  },
  async 'del-session'() {
    const s = sessionById(V.id);
    if (!confirm(`Delete the session from ${fmtDay(s.startedAt)} and its ${plural(s.ends.length, 'end')}? This can’t be undone.`)) return;
    for (const e of s.ends) if (e.photoId) await db.del('photos', e.photoId);
    await db.del('sessions', s.id);
    D.sessions = D.sessions.filter((x) => x.id !== s.id);
    faces.delete(s.id);
    go('home');
  },
  'mark-blank'() {
    const s = sessionById(V.id);
    const face = faceOf(s);
    const { ppi, w, h } = flatSize(face);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    drawFace(c.getContext('2d'), face, ppi);
    W = { sessionId: s.id, endId: null, face, src: null, align: null, flat: c, ppi, hasPhoto: false, arrows: [], selected: null, dirty: false,
      distance: lastDistance(), distUnit: D.settings.distUnit };
    go('mark');
  },
  async 'edit-end'(el) {
    const s = sessionById(V.id);
    const e = s.ends.find((x) => x.id === el.dataset.id);
    const face = faceOf(s);
    W = { sessionId: s.id, endId: e.id, face, src: null, align: e.align ? structuredClone(e.align) : null, flat: null, ppi: 0,
      hasPhoto: false, arrows: structuredClone(e.arrows), selected: null, dirty: false, photoId: e.photoId,
      distance: endDist(s, e)?.d ?? lastDistance(), distUnit: endDist(s, e)?.u ?? D.settings.distUnit };
    const photo = e.photoId ? await db.get('photos', e.photoId) : null;
    if (photo) {
      W.flat = await blobToCanvas(photo.flat);
      W.ppi = W.flat.width / face.width;
      W.hasPhoto = true;
      if (photo.orig) W.src = await blobToCanvas(photo.orig);
    } else {
      const { ppi, w, h } = flatSize(face);
      W.flat = document.createElement('canvas');
      W.flat.width = w; W.flat.height = h;
      drawFace(W.flat.getContext('2d'), face, ppi);
      W.ppi = ppi;
    }
    go('mark');
  },
  'cancel-end'() {
    if (V.name === 'mark') return saveEnd();   // the end is kept, as it is
    // Lining up a new photo that has no arrows yet: nothing is saved until marking starts.
    if (!W.endId && !confirm('Leave without keeping this photo?')) return;
    const id = W.sessionId;
    W = null;
    go('session', { id });
  },
  zoom: (el) => stage?.zoomBy(+el.dataset.f),
  fit: () => stage?.fit(),
  'align-next'() {
    if (!isConvex(W.align.pts)) { toast('The pins are crossed. Put them clockwise from top left.'); return; }
    // Keep arrows already marked where they were on the photo.
    const before = W.flatH ? W.arrows.map((a) => apply(W.flatH, a.x, a.y)) : null;
    const res = flattenTight(W.src, W.face, W.align.pts, W.align.by);
    if (!res) { toast('Couldn’t line that up. Try moving the pins.'); return; }
    W.align.pts = res.pts;
    W.flat = res.canvas;
    W.ppi = res.ppi;
    W.flatH = alignH();
    W.photoChanged = true;
    W.hasPhoto = true;
    W.dirty = true;
    if (before) {
      const back = homography(W.align.pts, W.face.refs[W.align.by]);
      W.arrows.forEach((a, i) => { [a.x, a.y] = apply(back, before[i][0], before[i][1]); });
      reassign();
    } else if (!W.arrows.length && D.settings.marking === 'auto') {
      W.autoSuggest = true;
    }
    go('mark');
  },
  realign() {
    if (!W.src) { toast('This end was saved without its original photo, so it can’t be re-aligned.'); return; }
    if (!W.align) W.align = { by: D.settings.alignBy, pts: initialAlign(W.face, W.src, D.settings.alignBy, sessionById(W.sessionId)) };
    W.flatH ||= alignH();
    go('align');
  },
  suggest: () => runSuggest(false),
  'arrow-flyer'() {
    remember();
    const a = W.arrows.find((q) => q.id === W.selected);
    a.flyer = !a.flyer;
    a.suggested = false;
    W.dirty = true;
    refreshMark();
  },
  'arrow-remove'() {
    remember();
    W.arrows = W.arrows.filter((q) => q.id !== W.selected);
    W.selected = null;
    W.dirty = true;
    reassign();
    refreshMark();
  },
  'dist-step'(el) {
    const row = el.closest('.dist-row');
    takeDistance(row, +row.querySelector('input').value + +el.dataset.d, false);
  },
  'arrow-done'() { W.selected = null; refreshMark(); },
  undo() {
    const prev = W.undo?.pop();
    if (!prev) return;
    W.arrows = prev;
    W.selected = null;
    W.dirty = true;
    refreshMark();
  },
  'save-end': () => saveEnd(),
  async 'del-end'() {
    if (!confirm('Delete this end? This can’t be undone.')) return;
    clearTimeout(autosaveTimer);
    W.deleted = true;
    await saveChain;
    const s = sessionById(W.sessionId);
    const e = s.ends.find((x) => x.id === W.endId);
    if (e?.photoId) await db.del('photos', e.photoId);
    s.ends = s.ends.filter((x) => x.id !== W.endId);
    await db.put('sessions', s);
    W = null;
    go('session', { id: s.id });
  },
  export: () => exportBackup(),
  async erase() {
    if (!confirm('Erase every session, pin mark, target and photo on this device? This can’t be undone.')) return;
    if (!confirm('Really erase everything?')) return;
    await db.eraseAll();
    location.reload();
  },
};

const CHANGE = {
  'sight-pins'(el) {
    const pins = [...new Set(el.value.split(/[^\d.]+/).map(Number).filter((v) => v >= 5 && v <= 150))].sort((a, b) => a - b);
    if (!pins.length) { toast('Type pin distances like 20, 30, 40.'); render(); return; }
    D.settings.sight = { ...sight(), pins };
    saveSettings(); render();
  },
  'sight-radius'(el) {
    const v = +el.value;
    if (!(v >= 15 && v <= 50)) { toast('Eye to pins is usually 30–36 inches.'); render(); return; }
    D.settings.sight = { ...sight(), radius: v };
    saveSettings();
  },
  'sight-click'(el) {
    const v = el.value === '' ? null : +el.value;
    D.settings.sight = { ...sight(), mmClick: v > 0 ? v : null };
    saveSettings();
  },
  async photo(el) {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    const s = sessionById(V.id);
    try {
      toast('Opening the photo…', 1200);
      const src = await loadImageFile(file);
      const face = faceOf(s);
      const by = D.settings.alignBy === 'spots' && face.refs.spots ? 'spots' : 'paper';
      W = { sessionId: s.id, endId: null, face, src, flat: null, ppi: 0, hasPhoto: true, arrows: [], selected: null, dirty: true,
        distance: lastDistance(), distUnit: D.settings.distUnit };
      W.align = { by, pts: initialAlign(face, src, by, s) };
      go('align');
    } catch (e) {
      toast(e.message || 'Couldn’t open that photo.');
    }
  },
  'te-type'(el) {
    const keepName = V.draft.name !== FACE_TYPES[V.draft.type].label && V.draft.name !== 'Five-spot practice face';
    const fresh = defaultTarget(el.value);
    V.draft = { ...fresh, id: V.draft.id, createdAt: V.draft.createdAt, name: keepName ? V.draft.name : fresh.name };
    render();
  },
  'te-style'(el) { V.draft.style = el.value; drawPreview(); },
  'f-flyers'(el) { V.f.flyers = el.checked; render(); },
  'dist-set'(el) { takeDistance(el.closest('.dist-row'), +el.value, false); },
  async import(el) {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      // Backups made before the rename say 'greenwood-ledger'; both restore.
      if (data.app !== 'archery-ledger' && data.app !== 'greenwood-ledger') throw new Error('That isn’t an Archery Ledger backup.');
      if (!confirm(`Import ${plural(data.sessions.length, 'session')} and ${plural(data.pins.length, 'pin mark')}? Anything with the same id here is replaced.`)) return;
      for (const s of data.sessions) await db.put('sessions', s);
      for (const p of data.pins) await db.put('pins', p);
      for (const t of data.targets) await db.put('targets', t);
      for (const [id, ph] of Object.entries(data.photos || {})) {
        await db.put('photos', { id, flat: await dataURLToBlob(ph.flat), orig: ph.orig ? await dataURLToBlob(ph.orig) : null });
      }
      location.reload();
    } catch (e) {
      toast(e.message || 'Couldn’t read that backup.');
    }
  },
};

const INPUT = {
  // While dragging: settle on the 5s, and show the value without redrawing.
  'dist-slide'(el) {
    const v = +el.value, five = Math.round(v / 5) * 5;
    takeDistance(el.closest('.dist-row'), v !== five && Math.abs(v - five) <= 1 ? five : v, true);
  },
  'ns-note': (el) => { V.ns.note = el.value; },
  'te-name': (el) => { V.draft.name = el.value; },
  'te-param'(el) {
    const v = parseFloat(el.value);
    if (!(v > 0)) return;
    V.draft.params[el.dataset.key] = fromUnits(v);
    drawPreview();
  },
  'sess-note': debounce(async (el) => {
    const s = sessionById(V.id);
    s.note = el.value;
    await db.put('sessions', s);
  }, 500),
};

// Keep what's typed in the place sheet before it redraws.
function readPlaceForm() {
  const n = document.getElementById('pl-name'), a = document.getElementById('pl-alt');
  if (n) sheet.draft.name = n.value;
  if (a) sheet.draft.alt = a.value === '' ? null : (altUnit() === 'm' ? +a.value / 0.3048 : +a.value);
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

async function writeEnd(w) {
  if (!w || w.deleted) return null;
  const s = sessionById(w.sessionId);
  if (!s) return null;
  const existing = s.ends.find((e) => e.id === w.endId);
  const arrows = w.arrows.map(({ id, x, y, spot, locked, flyer }) => ({ id, x, y, spot, locked, flyer }));
  if (!existing && !arrows.length) return null;   // nothing worth keeping yet
  w.dirty = false;
  w.saving = true;
  if (W === w) showMarkCount();
  const f = w.face;
  if (w.src && w.photoChanged) {
    w.photoChanged = false;
    w.photoId ||= uid();
    const orig = await toBlob(shrink(w.src, 1600), 0.8);
    const flat = await toBlob(w.flat, 0.85);
    await db.put('photos', { id: w.photoId, flat, orig });
  }
  // Small picture for the list of ends.
  const tw = 220, th = Math.round((tw * f.height) / f.width);
  const t = document.createElement('canvas');
  t.width = tw; t.height = th;
  const tc = t.getContext('2d');
  tc.drawImage(w.flat, 0, 0, tw, th);
  const k = tw / f.width;
  arrows.forEach((a) => drawMark(tc, a.x * k, a.y * k, 1, { color: arrowColor(), flyer: a.flyer, size: 5 }));
  const thumb = t.toDataURL('image/jpeg', 0.72);

  const now = s.ends.find((e) => e.id === w.endId);   // may have appeared while the photo encoded
  const align = w.align && w.src ? { by: w.align.by, pts: w.align.pts, w: w.src.width, h: w.src.height } : now?.align || null;
  const end = { id: w.endId || uid(), at: now?.at || Date.now(), photoId: w.photoId || null, align, arrows, thumb,
    distance: w.distance ?? null, distUnit: w.distUnit || D.settings.distUnit };
  if (w.deleted) { w.saving = false; return null; }
  if (now) s.ends[s.ends.indexOf(now)] = end; else s.ends.push(end);
  w.endId = end.id;
  s.closedAt = null;
  await db.put('sessions', s);
  w.saving = false;
  if (W === w) { if (!now) refreshMark(); else showMarkCount(); }   // first save: show Delete
  return end;
}

// "Save end" and the close button: finish any save, then back to the session.
async function saveEnd() {
  if (!W || W.leaving) return;
  W.leaving = true;
  const w = W;
  if (w.dirty || w.saving || w.photoChanged) await persistEnd();
  else await saveChain;
  const s = sessionById(w.sessionId);
  const n = s.ends.findIndex((e) => e.id === w.endId) + 1;
  W = null;
  go('session', { id: s.id });
  if (n) toast(`End ${n} saved.`);
}

function shrink(canvas, max) {
  const k = Math.min(1, max / Math.max(canvas.width, canvas.height));
  if (k === 1) return canvas;
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c;
}

async function exportBackup() {
  const withPhotos = document.getElementById('exp-photos')?.checked;
  toast('Preparing your backup…');
  const photos = {};
  if (withPhotos) {
    for (const p of await db.getAll('photos')) {
      photos[p.id] = { flat: await blobToDataURL(p.flat), orig: p.orig ? await blobToDataURL(p.orig) : null };
    }
  }
  const data = { app: 'archery-ledger', version: 1, exportedAt: Date.now(), sessions: D.sessions, pins: D.pins, targets: D.targets, settings: D.settings, photos };
  const name = `archery-ledger-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Archery Ledger backup' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// Hold a pin card (about half a second) to edit it.
(() => {
  let timer = null, start = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  appEl.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.pin-row[data-pin]');
    if (!row || e.target.closest('button')) return;
    start = { x: e.clientX, y: e.clientY };
    row.classList.add('pressing');
    timer = setTimeout(() => {
      timer = null;
      row.classList.remove('pressing');
      navigator.vibrate?.(12);
      sheet = { name: 'pin', id: row.dataset.pin };
      renderSheet();
    }, 500);
    const clear = () => { cancel(); row.classList.remove('pressing'); };
    row.addEventListener('pointerup', clear, { once: true });
    row.addEventListener('pointercancel', clear, { once: true });
    row.addEventListener('pointerleave', clear, { once: true });
  });
  appEl.addEventListener('pointermove', (e) => {
    if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      cancel();
      document.querySelector('.pin-row.pressing')?.classList.remove('pressing');
    }
  });
  appEl.addEventListener('contextmenu', (e) => { if (e.target.closest('.pin-row')) e.preventDefault(); });
})();

// ---------- Wiring ----------
for (const root of [appEl, sheetEl]) {
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    ACT[el.dataset.act]?.(el, e);
  });
  root.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (el) CHANGE[el.dataset.change]?.(el, e);
  });
  root.addEventListener('input', (e) => {
    const el = e.target.closest('[data-input]');
    if (el) INPUT[el.dataset.input]?.(el, e);
  });
}

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (!SCREENS[V.name].full) SCREENS[V.name].mount?.(); }, 200);
});

// For the test page.
window.__ledger = { D, get W() { return W; }, go, ACT };

boot();
