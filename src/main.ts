import { PORTFOLIO_DATA, type DomainItem } from './portfolioData';
import {
  computeAspectCrop,
  cubicBezier,
  esc,
  filterProjects,
  hashStr,
  makeRng,
  normText,
  parseAsciiPortrait,
  poolGrid,
  type ProjectItem,
} from './portfolioLogic';

const DATA = PORTFOLIO_DATA;

const TRACK_COLORS = [
  DATA.tokens.blue,
  DATA.tokens.pink,
  DATA.tokens.lavender,
  DATA.tokens.green,
];

const TRAIL_COLORS = [
  DATA.tokens.blue,
  DATA.tokens.pink,
  DATA.tokens.green,
  DATA.tokens.lavender,
  DATA.tokens.coral,
  DATA.tokens.mint,
];

const BADGE_PALETTE = [
  { id: '0', name: 'ink', hex: DATA.tokens.ink },
  { id: '1', name: 'paper', hex: DATA.tokens.paper },
  { id: '2', name: 'sodium', hex: DATA.tokens.sodium },
  { id: '3', name: 'blue', hex: DATA.tokens.blue },
  { id: '4', name: 'pink', hex: DATA.tokens.pink },
  { id: '5', name: 'green', hex: DATA.tokens.green },
  { id: '6', name: 'lavender', hex: DATA.tokens.lavender },
  { id: '7', name: 'coral', hex: DATA.tokens.coral },
  { id: '8', name: 'mint', hex: DATA.tokens.mint },
];

const easeMorph = cubicBezier(0.7, 0, 0.3, 1);
const easeAssemble = cubicBezier(0.2, 0, 0, 1);

function storageGet<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function storageSet(key: string, val: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage errors
  }
}

// Application state
const prefersReduce =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const savedMotion = storageGet<boolean | null>('nik.motion', null);
const initialMotion = savedMotion === null ? !prefersReduce : Boolean(savedMotion);

function defaultSpriteGrid(): string {
  const g = new Array<string>(256).fill('1');
  const mark = [
    '..#..#....###...',
    '..##.#...#...#..',
    '..#.##...#...#..',
    '..#..#...#...#..',
    '..#..#....###...',
    '................',
    '..####...####...',
    '..#...#..#...#..',
    '..####...####...',
    '..#......#...#..',
    '..#......#...#..',
  ];
  for (let r = 0; r < mark.length; r++) {
    for (let c = 0; c < mark[r].length; c++) {
      if (mark[r][c] === '#') {
        g[(r + 2) * 16 + c] = '3';
      }
    }
  }
  return g.join('');
}

const state = {
  motionOn: initialMotion,
  projectFilter: {
    tags: [] as string[],
    query: '',
    view: 'cards' as 'cards' | 'table',
    sortCol: 'index' as 'index' | 'title',
    sortDir: 'asc' as 'asc' | 'desc',
    openId: null as string | null,
  },
  domainGroup: 'all' as 'all' | 'quant-math' | 'ai-bio' | 'sys-hw',
  domainView: 'list' as 'list' | 'schematic',
  selectedDomain: 'mathematics',
  sprite: Object.assign(
    { grid: defaultSpriteGrid(), name: 'Nik (Ousnik Pradhan)' },
    storageGet('nik.sprite', {})
  ),
  cleanup: [] as Array<() => void>,
};

// Shared rAF scheduler
const motion = (() => {
  const subs = new Set<(now: number) => void>();
  let rafId = 0;

  function tick(now: number) {
    rafId = 0;
    if (document.visibilityState === 'hidden' || subs.size === 0) return;
    for (const fn of Array.from(subs)) {
      try {
        fn(now);
      } catch {
        subs.delete(fn);
      }
    }
    if (subs.size > 0) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function ensure() {
    if (!rafId && subs.size > 0 && document.visibilityState !== 'hidden') {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      ensure();
    }
  });

  return {
    add(fn: (now: number) => void) {
      subs.add(fn);
      ensure();
    },
    remove(fn: (now: number) => void) {
      subs.delete(fn);
      if (subs.size === 0 && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
  };
})();

function setMotionState(on: boolean): void {
  state.motionOn = Boolean(on);
  storageSet('nik.motion', state.motionOn);
  document.documentElement.classList.toggle('motion-on', state.motionOn);
  const label = state.motionOn ? '(Motion: on)' : '(Motion: off)';
  const dBtn = document.getElementById('motion-toggle-desktop');
  const mBtn = document.getElementById('motion-toggle-mobile');
  [dBtn, mBtn].forEach((btn) => {
    if (btn) {
      btn.textContent = label;
      btn.setAttribute('aria-pressed', state.motionOn ? 'true' : 'false');
    }
  });
  window.dispatchEvent(new CustomEvent('raster:motionchange', { detail: { on: state.motionOn } }));
}

// Bitmap glyph helpers
function layoutGlyphLines(lines: string[], gapRows = 2, useBold = false) {
  const set = useBold ? DATA.glyphsBold : DATA.glyphs;
  let maxCols = 0;
  const cells: Array<{ x: number; y: number }> = [];
  let rowOffset = 0;
  for (let l = 0; l < lines.length; l++) {
    const str = lines[l];
    let colOffset = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const g = set[ch] || set[' '];
      const w = g[0].length;
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < w; c++) {
          if (g[r][c] === '#') {
            cells.push({ x: colOffset + c, y: rowOffset + r });
          }
        }
      }
      colOffset += w + (i < str.length - 1 ? 1 : 0);
    }
    if (colOffset > maxCols) maxCols = colOffset;
    rowOffset += 9 + (l < lines.length - 1 ? gapRows : 0);
  }
  return { cols: maxCols, rows: rowOffset, cells };
}

function svgBitmapText(
  str: string | string[],
  cellH: number,
  fill: string,
  opts?: { perCell?: boolean; fluid?: boolean; className?: string; ariaHidden?: boolean; bold?: boolean }
): string {
  const o = opts || {};
  const layout = layoutGlyphLines(Array.isArray(str) ? str : [str], 2, Boolean(o.bold));
  const vbW = layout.cols * 5;
  const vbH = layout.rows * 4;
  const color = fill || 'currentColor';
  let rects = '';
  if (o.perCell) {
    for (let i = 0; i < layout.cells.length; i++) {
      const cell = layout.cells[i];
      rects += `<rect x="${cell.x * 5}" y="${cell.y * 4}" width="5" height="4" data-gx="${cell.x}" data-gy="${cell.y}"/>`;
    }
  } else {
    const rowMap = new Map<number, number[]>();
    for (let i = 0; i < layout.cells.length; i++) {
      const cell = layout.cells[i];
      if (!rowMap.has(cell.y)) rowMap.set(cell.y, []);
      rowMap.get(cell.y)!.push(cell.x);
    }
    rowMap.forEach((xs, y) => {
      xs.sort((a, b) => a - b);
      let start = xs[0];
      let prev = xs[0];
      for (let k = 1; k <= xs.length; k++) {
        if (k < xs.length && xs[k] === prev + 1) {
          prev = xs[k];
        } else {
          const span = prev - start + 1;
          rects += `<rect x="${start * 5}" y="${y * 4}" width="${span * 5}" height="4.04"/>`;
          if (k < xs.length) {
            start = xs[k];
            prev = xs[k];
          }
        }
      }
    });
  }
  const wAttr = o.fluid
    ? `width="100%"`
    : `width="${layout.cols * cellH * 1.25}" height="${layout.rows * cellH}"`;
  const cls = o.className ? ` class="${esc(o.className)}"` : '';
  const aria = o.ariaHidden ? ` aria-hidden="true"` : '';
  return `<svg${cls} viewBox="0 0 ${vbW} ${vbH}" ${wAttr} shape-rendering="crispEdges" fill="${color}"${aria}>${rects}</svg>`;
}

function svgPixelIcon(name: string, size = 15): string {
  const grids: Record<string, string[]> = {
    plus: ['..#..', '..#..', '#####', '..#..', '..#..'],
    minus: ['.....', '.....', '#####', '.....', '.....'],
    check: ['....#', '...#.', '#.#..', '.#...', '.....'],
    'arrow-right': ['..#..', '...#.', '#####', '...#.', '..#..'],
    'tri-up': ['..#..', '.###.', '#####', '.....', '.....'],
    'tri-down': ['.....', '.....', '#####', '.###.', '..#..'],
  };
  const g = grids[name] || grids.plus;
  let rects = '';
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      if (g[y][x] === '#') {
        rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
      }
    }
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 5 5" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${rects}</svg>`;
}

// Tooltip controller
const tipEl = document.getElementById('tip') as HTMLDivElement;
let tipTimer = 0;

function positionTip(rect: DOMRect): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  tipEl.classList.add('is-visible');
  const tw = tipEl.offsetWidth;
  const th = tipEl.offsetHeight;
  let left = rect.right + 8;
  let top = rect.top - th - 8;
  if (left + tw > vw - 8) left = Math.max(8, rect.left - tw - 8);
  if (top < 8) top = Math.min(vh - th - 8, rect.bottom + 8);
  tipEl.style.left = `${Math.round(left)}px`;
  tipEl.style.top = `${Math.round(top)}px`;
}

function showTip(rect: DOMRect, text: string, immediate: boolean): void {
  window.clearTimeout(tipTimer);
  if (!text) return;
  const run = () => {
    tipEl.textContent = text;
    positionTip(rect);
  };
  if (immediate) run();
  else tipTimer = window.setTimeout(run, 120);
}

function hideTip(): void {
  window.clearTimeout(tipTimer);
  tipEl.classList.remove('is-visible');
}

// Pixel wipe overlay
const wipeCanvas = document.getElementById('wipe-canvas') as HTMLCanvasElement;
let wipeActive = false;

function playWipe(onFull?: () => void): void {
  if (!state.motionOn || wipeActive) {
    if (onFull) onFull();
    return;
  }
  const ctx = wipeCanvas.getContext('2d');
  if (!ctx) {
    if (onFull) onFull();
    return;
  }
  wipeActive = true;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  wipeCanvas.width = Math.round(w * dpr);
  wipeCanvas.height = Math.round(h * dpr);
  wipeCanvas.classList.add('is-active');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cell = w >= 768 ? 48 : 32;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const maxDiag = cols + rows - 2 || 1;
  const start = performance.now();
  let swapped = false;

  function step(now: number) {
    const elapsed = now - start;
    ctx!.clearRect(0, 0, w, h);
    if (elapsed < 260) {
      const prog = elapsed / 260;
      const limit = prog * (maxDiag + 1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (c + r <= limit) {
            ctx!.fillStyle = TRACK_COLORS[(c + r) % 4];
            ctx!.fillRect(c * cell, r * cell, cell, cell);
          }
        }
      }
    } else {
      if (!swapped) {
        swapped = true;
        if (onFull) onFull();
      }
      const prog = Math.min(1, (elapsed - 260) / 260);
      const limit = prog * (maxDiag + 1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (c + r > limit) {
            ctx!.fillStyle = TRACK_COLORS[(c + r) % 4];
            ctx!.fillRect(c * cell, r * cell, cell, cell);
          }
        }
      }
      if (prog >= 1) {
        wipeCanvas.classList.remove('is-active');
        wipeActive = false;
        motion.remove(step);
        return;
      }
    }
  }
  motion.add(step);
}

// Pixel cursor trail (pointer: fine, sodium & paper surfaces)
const trailCanvas = document.getElementById('trail-canvas') as HTMLCanvasElement;
let trailCells: Array<{ gx: number; gy: number; born: number; color: string }> = [];
let trailRunning = false;
let trailColorIdx = 0;
let lastTrailCellKey = '';

function sizeTrailCanvas(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  trailCanvas.width = Math.round(w * dpr);
  trailCanvas.height = Math.round(h * dpr);
  const ctx = trailCanvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function tickTrail(now: number): void {
  const ctx = trailCanvas.getContext('2d');
  if (!ctx) {
    trailRunning = false;
    motion.remove(tickTrail);
    return;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);
  if (!state.motionOn) {
    trailCells = [];
    trailRunning = false;
    motion.remove(tickTrail);
    return;
  }
  const alive: typeof trailCells = [];
  for (let i = 0; i < trailCells.length; i++) {
    const c = trailCells[i];
    const age = now - c.born;
    if (age >= 420) continue;
    alive.push(c);
    ctx.fillStyle = c.color;
    if (age < 140) {
      ctx.fillRect(c.gx * 16, c.gy * 16, 16, 16);
    } else if (age < 280) {
      ctx.fillRect(c.gx * 16 + 4, c.gy * 16 + 4, 8, 8);
    } else {
      ctx.fillRect(c.gx * 16 + 6, c.gy * 16 + 6, 4, 4);
    }
  }
  trailCells = alive;
  if (trailCells.length === 0) {
    trailRunning = false;
    motion.remove(tickTrail);
  }
}

function initTrail(): void {
  if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;
  sizeTrailCanvas();
  window.addEventListener('resize', sizeTrailCanvas, { passive: true });
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!state.motionOn || document.documentElement.classList.contains('menu-open')) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const surfEl = el && el.closest ? el.closest('[data-surface]') : null;
      const surf = surfEl ? surfEl.getAttribute('data-surface') : 'sodium';
      if (surf === 'ink') return;
      const gx = Math.floor(e.clientX / 16);
      const gy = Math.floor(e.clientY / 16);
      const key = `${gx},${gy}`;
      if (key === lastTrailCellKey) return;
      lastTrailCellKey = key;
      const color = TRAIL_COLORS[trailColorIdx % TRAIL_COLORS.length];
      trailColorIdx++;
      trailCells.push({ gx, gy, born: performance.now(), color });
      if (trailCells.length > 14) trailCells.shift();
      if (!trailRunning) {
        trailRunning = true;
        motion.add(tickTrail);
      }
    },
    { passive: true }
  );
}

// Smooth section scrolling helper
function scrollToSection(sectionId: string): void {
  const el = document.getElementById(sectionId);
  if (!el) return;
  el.scrollIntoView({ behavior: state.motionOn ? 'smooth' : 'auto' });
}

// Header, Footer & Menu setup
function initChrome(): void {
  const logoLink = document.getElementById('header-logo-link') as HTMLAnchorElement;
  logoLink.innerHTML = svgBitmapText(DATA.meta.brandMark, 3, 'currentColor', {
    perCell: true,
    className: 'logo-svg',
    ariaHidden: true,
  });

  // Logo jitter on hover (pointer: fine, motion on)
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    let jitterTimer = 0;
    logoLink.addEventListener('mouseenter', () => {
      if (!state.motionOn) return;
      const rects = Array.from(logoLink.querySelectorAll('rect'));
      const dirs = [
        [5, 0],
        [-5, 0],
        [0, 4],
        [0, -4],
        [5, 4],
        [-5, -4],
      ];
      const rng = makeRng(Date.now());
      let step = 0;
      window.clearInterval(jitterTimer);
      const apply = () => {
        step++;
        if (step > 3) {
          rects.forEach((r) => {
            r.setAttribute('x', String(Number(r.dataset.gx) * 5));
            r.setAttribute('y', String(Number(r.dataset.gy) * 4));
          });
          window.clearInterval(jitterTimer);
          return;
        }
        rects.forEach((r) => {
          const bx = Number(r.dataset.gx) * 5;
          const by = Number(r.dataset.gy) * 4;
          if (step === 3) {
            r.setAttribute('x', String(bx));
            r.setAttribute('y', String(by));
          } else {
            const d = dirs[Math.floor(rng() * dirs.length)];
            r.setAttribute('x', String(bx + d[0]));
            r.setAttribute('y', String(by + d[1]));
          }
        });
      };
      apply();
      jitterTimer = window.setInterval(apply, 60);
    });
  }

  logoLink.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: state.motionOn ? 'smooth' : 'auto' });
  });

  const headerNav = document.getElementById('header-nav') as HTMLElement;
  headerNav.innerHTML = DATA.nav
    .map(
      (n) =>
        `<a class="nav-link t-micro u-anim" href="${esc(n.href)}" data-nav-sec="${esc(n.sectionId)}">(${esc(n.label)})</a>`
    )
    .join('');

  const menuNav = document.getElementById('menu-nav') as HTMLElement;
  menuNav.innerHTML = DATA.nav
    .map(
      (n) =>
        `<a class="t-h1" href="${esc(n.href)}" data-nav-sec="${esc(n.sectionId)}">${esc(n.label)}</a>`
    )
    .join('');

  // Wire smooth section scroll on nav links
  document.querySelectorAll<HTMLAnchorElement>('#header-nav a, #menu-nav a').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = link.dataset.navSec;
      if (targetId) scrollToSection(targetId);
    });
  });

  const footer = document.getElementById('site-footer') as HTMLElement;
  const stairCells = 96;
  let stairRects = '';
  for (let i = 0; i < stairCells; i++) {
    const col = TRACK_COLORS[Math.floor(i / 4) % 4];
    stairRects += `<rect x="${i}" y="0" width="1" height="1" fill="${col}"/>`;
  }
  footer.innerHTML = `
    <div class="grid">
      <div class="col-full">
        ${svgBitmapText(DATA.meta.brandMark, 10, DATA.tokens.sodium, {
          fluid: true,
          className: 'footer-logo-svg',
          ariaHidden: true,
        })}
      </div>
    </div>
    <div class="grid footer-cols">
      <div class="footer-block">
        <p class="t-micro footer-block-head">(Base)</p>
        <p class="t-small">${esc(DATA.meta.name)}<br>${esc(DATA.meta.roleLine)}<br>${esc(DATA.meta.location)}</p>
      </div>
      <div class="footer-block">
        <p class="t-micro footer-block-head">(Navigation)</p>
        <ul class="footer-nav-list">
          ${DATA.nav
            .map(
              (n) =>
                `<li><a class="btn-text t-small u-anim" href="${esc(n.href)}" data-footer-sec="${esc(n.sectionId)}">(${esc(n.label)})</a></li>`
            )
            .join('')}
        </ul>
      </div>
      <div class="footer-block">
        <p class="t-micro footer-block-head">(Profiles)</p>
        <ul class="footer-nav-list">
          ${DATA.links
            .map(
              (l) =>
                `<li><a class="btn-text t-small u-anim" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} (${esc(l.handle)})</a></li>`
            )
            .join('')}
        </ul>
      </div>
      <div class="footer-block">
        <p class="t-micro footer-block-head">(Colophon)</p>
        <p class="t-small">Set in Inter Tight and a 7×9 bitmap grid drawn in SVG and Canvas. Static site with zero external trackers.</p>
        <div style="margin-top:12px;">
          <button type="button" class="btn-text t-micro u-anim" id="open-pixel-lab">(Open 16×16 pixel sprite lab)</button>
        </div>
      </div>
    </div>
    <div class="grid footer-bottom">
      <p class="footer-honesty t-small">${esc(DATA.disclaimer)}</p>
      <p class="footer-ver t-micro">${esc(DATA.meta.name)}</p>
    </div>
    <svg class="footer-staircase" viewBox="0 0 ${stairCells} 1" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${stairRects}</svg>
  `;

  footer.querySelectorAll<HTMLAnchorElement>('[data-footer-sec]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.dataset.footerSec) scrollToSection(a.dataset.footerSec);
    });
  });

  // Motion buttons
  document.getElementById('motion-toggle-desktop')?.addEventListener('click', () => setMotionState(!state.motionOn));
  document.getElementById('motion-toggle-mobile')?.addEventListener('click', () => setMotionState(!state.motionOn));
  setMotionState(state.motionOn);

  // Mobile menu
  const menuEl = document.getElementById('menu') as HTMLDivElement;
  const openBtn = document.getElementById('menu-open-btn') as HTMLButtonElement;
  const closeBtn = document.getElementById('menu-close-btn') as HTMLButtonElement;

  function closeMenu(returnFocus: boolean) {
    menuEl.classList.remove('is-open');
    document.documentElement.classList.remove('menu-open');
    openBtn.setAttribute('aria-expanded', 'false');
    if (returnFocus) openBtn.focus();
  }

  function openMenu() {
    const reveal = () => {
      menuEl.classList.add('is-open');
      document.documentElement.classList.add('menu-open');
      openBtn.setAttribute('aria-expanded', 'true');
      closeBtn.focus();
    };
    playWipe(reveal);
  }

  openBtn.addEventListener('click', openMenu);
  closeBtn.addEventListener('click', () => closeMenu(true));
  menuEl.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) closeMenu(false);
  });
  menuEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      const focusables = Array.from(menuEl.querySelectorAll<HTMLElement>('a, button')).filter(
        (el) => !el.hidden
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Top button
  const topBtn = document.getElementById('top-btn') as HTMLButtonElement;
  topBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: state.motionOn ? 'smooth' : 'auto' });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideTip();
  });
}

// Surface + Reveal + Active Nav Observers
let surfaceHeaderIO: IntersectionObserver | null = null;
let surfaceBottomIO: IntersectionObserver | null = null;
let revealIO: IntersectionObserver | null = null;

function setupObservers(): void {
  if (surfaceHeaderIO) surfaceHeaderIO.disconnect();
  if (surfaceBottomIO) surfaceBottomIO.disconnect();
  if (revealIO) revealIO.disconnect();

  const header = document.getElementById('site-header') as HTMLElement;
  const topBtn = document.getElementById('top-btn') as HTMLButtonElement;

  const surfaceEls = Array.from(document.querySelectorAll<HTMLElement>('[data-surface]')).filter(
    (el) => el.id !== 'site-header' && el.id !== 'menu' && el.id !== 'top-btn'
  );

  const setHeaderSurface = (surf: string | null) => {
    if (surf) header.setAttribute('data-surface', surf);
  };
  const setBottomSurface = (surf: string | null) => {
    if (surf) topBtn.setAttribute('data-surface', surf);
  };

  const navSections = DATA.nav
    .map((n) => document.getElementById(n.sectionId))
    .filter((el): el is HTMLElement => Boolean(el));

  const syncSurfacesAtScroll = () => {
    const hh = header.getBoundingClientRect().height || 64;
    const topY = hh + 4;
    const botY = window.innerHeight - 20;
    for (const el of surfaceEls) {
      const r = el.getBoundingClientRect();
      if (r.top <= topY && r.bottom >= topY) setHeaderSurface(el.getAttribute('data-surface'));
      if (r.top <= botY && r.bottom >= botY) setBottomSurface(el.getAttribute('data-surface'));
    }
    topBtn.classList.toggle('is-visible', window.scrollY >= window.innerHeight);

    // Update aria-current on nav link based on scroll position
    let activeId = '';
    for (const sec of navSections) {
      const r = sec.getBoundingClientRect();
      if (r.top <= hh + 120) activeId = sec.id;
    }
    document.querySelectorAll<HTMLAnchorElement>('#header-nav a, #menu-nav a').forEach((a) => {
      if (a.dataset.navSec === activeId) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  };

  surfaceHeaderIO = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          setHeaderSurface(entry.target.getAttribute('data-surface'));
        }
      }
    },
    { rootMargin: '-65px 0px -88% 0px' }
  );

  surfaceBottomIO = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          setBottomSurface(entry.target.getAttribute('data-surface'));
        }
      }
    },
    { rootMargin: '-95% 0px -1px 0px' }
  );

  surfaceEls.forEach((el) => {
    surfaceHeaderIO!.observe(el);
    surfaceBottomIO!.observe(el);
  });

  window.addEventListener('scroll', syncSurfacesAtScroll, { passive: true });
  state.cleanup.push(() => window.removeEventListener('scroll', syncSurfacesAtScroll));
  syncSurfacesAtScroll();

  // Stepped reveals
  const revealEls = Array.from(document.querySelectorAll<HTMLElement>('.reveal-text, .reveal-block'));
  if (!state.motionOn) {
    revealEls.forEach((el) => {
      el.classList.remove('is-pending');
      el.classList.add('is-shown');
    });
  } else {
    revealEls.forEach((el) => el.classList.add('is-pending'));
    revealIO = new IntersectionObserver(
      (entries) => {
        let batch = 0;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target as HTMLElement;
            const delay = Math.min(batch, 7) * 40;
            batch++;
            window.setTimeout(() => {
              el.classList.remove('is-pending');
              el.classList.add('is-shown');
            }, delay);
            revealIO!.unobserve(el);
          }
        }
      },
      { threshold: 0.1 }
    );
    revealEls.forEach((el) => revealIO!.observe(el));
  }
}

// Portrait Canvas Component (40x45 custom bitmap portrait at rest, diagonal wave reveal of real photo on hover/focus)
function initNikPortraitCanvas(
  canvas: HTMLCanvasElement,
  imgSrc: string,
  pal: [string, string, string, string],
  opts?: { blockSize?: number; onLoadStatus?: (loaded: boolean) => void }
) {
  const o = opts || {};
  const baseRows = parseAsciiPortrait(DATA.portraitAscii);
  const gridRows = baseRows.length || 45;
  const gridCols = baseRows[0]?.length || 40;
  const gridMaxDiag = Math.max(1, gridCols + gridRows - 2);

  let photoImg: HTMLImageElement | null = null;
  let photoReady = false;
  let photoCrop = { sx: 0, sy: 0, sw: 1, sh: 1 };
  // Averaged RGBA colors per grid cell for pooled block photo reveal
  let cellRgba: Uint8ClampedArray | null = null;

  let blockSize = o.blockSize || 1;
  let currentGrid = poolGrid(baseRows, blockSize);
  let prevGrid = currentGrid;
  let assembled = !state.motionOn;
  let assembleStart = 0;
  let waveStart = 0;
  let waveDir = 0; // 0 = idle, 1 = revealing photo, -1 = returning to blocks
  let swapped = false;
  let sweepActive = false;
  let sweepStart = 0;
  let animActive = false;
  let lastW = 0;
  let lastH = 0;

  let fgIndices: number[] = [];
  let orderRank = new Int16Array(gridRows * gridCols).fill(-1);

  function rebuildOrderRank(grid: string[]) {
    const rng = makeRng(hashStr('nik-portrait'));
    fgIndices = [];
    for (let y = 0; y < gridRows; y++) {
      for (let x = 0; x < gridCols; x++) {
        if (grid[y][x] !== '0') fgIndices.push(y * gridCols + x);
      }
    }
    for (let i = fgIndices.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = fgIndices[i];
      fgIndices[i] = fgIndices[j];
      fgIndices[j] = tmp;
    }
    orderRank = new Int16Array(gridRows * gridCols).fill(-1);
    fgIndices.forEach((pos, idx) => {
      orderRank[pos] = idx;
    });
  }

  rebuildOrderRank(currentGrid);

  function sizeCanvas(): boolean {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.round(rect.width);
    const cssH = Math.round(rect.height);
    if (cssW <= 0 || cssH <= 0) return false;
    if (cssW === lastW && cssH === lastH) return true;
    lastW = cssW;
    lastH = cssH;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function getPooledColor(bx: number, by: number, bSize: number): string {
    if (!cellRgba) return pal[1];
    let r = 0, g = 0, b = 0, count = 0;
    const startX = Math.floor(bx / bSize) * bSize;
    const startY = Math.floor(by / bSize) * bSize;
    const endX = Math.min(gridCols, startX + bSize);
    const endY = Math.min(gridRows, startY + bSize);
    for (let yy = startY; yy < endY; yy++) {
      for (let xx = startX; xx < endX; xx++) {
        const idx = (yy * gridCols + xx) * 4;
        r += cellRgba[idx];
        g += cellRgba[idx + 1];
        b += cellRgba[idx + 2];
        count++;
      }
    }
    return `rgb(${Math.round(r / count)},${Math.round(g / count)},${Math.round(b / count)})`;
  }

  function drawFrame(now: number): void {
    const ctx = canvas.getContext('2d');
    if (!ctx || lastW <= 0 || lastH <= 0) return;

    ctx.fillStyle = pal[0];
    ctx.fillRect(0, 0, lastW, lastH);

    let assembleLimit = fgIndices.length;
    if (!assembled) {
      const elapsed = now - assembleStart;
      const p = Math.min(1, Math.max(0, elapsed / 640));
      assembleLimit = Math.floor(p * fgIndices.length);
      if (p >= 1) assembled = true;
    }

    let waveElapsed = -1;
    let waveDone = true;
    if (waveDir !== 0) {
      waveElapsed = now - waveStart;
      if (waveElapsed < 360) waveDone = false;
      else {
        swapped = waveDir === 1;
        waveDir = 0;
      }
    }

    let sweepElapsed = -1;
    let sweepDone = true;
    if (sweepActive) {
      sweepElapsed = now - sweepStart;
      if (sweepElapsed < 200) sweepDone = false;
      else sweepActive = false;
    }

    for (let y = 0; y < gridRows; y++) {
      const y0 = Math.floor((y * lastH) / gridRows);
      const y1 = Math.floor(((y + 1) * lastH) / gridRows);
      const ch = y1 - y0;
      for (let x = 0; x < gridCols; x++) {
        const x0 = Math.floor((x * lastW) / gridCols);
        const x1 = Math.floor(((x + 1) * lastW) / gridCols);
        const cw = x1 - x0;

        const useOld = sweepActive && !sweepDone && ((x + y) / gridMaxDiag) * 200 > sweepElapsed;
        const srcGrid = useOld ? prevGrid : currentGrid;
        const raw = Number(srcGrid[y][x]) || 0;
        let idx = raw;
        if (!assembled && raw !== 0) {
          const rank = orderRank[y * gridCols + x];
          idx = rank < assembleLimit ? raw : 0;
        }

        let isSwapped = swapped;
        if (waveDir !== 0) {
          const threshold = ((x + y) / gridMaxDiag) * 360;
          if (waveDir === 1) isSwapped = waveElapsed >= threshold;
          else isSwapped = waveElapsed < threshold;
        }

        if (isSwapped && photoReady && photoImg) {
          if (blockSize <= 1) {
            const sx = photoCrop.sx + (x / gridCols) * photoCrop.sw;
            const sy = photoCrop.sy + (y / gridRows) * photoCrop.sh;
            const sw = photoCrop.sw / gridCols;
            const sh = photoCrop.sh / gridRows;
            ctx.drawImage(photoImg, sx, sy, sw, sh, x0, y0, cw, ch);
          } else {
            ctx.fillStyle = getPooledColor(x, y, blockSize);
            ctx.fillRect(x0, y0, cw, ch);
          }
        } else {
          if (isSwapped && (idx === 0 || idx === 1)) {
            idx = idx === 0 ? 1 : 0;
          }
          if (idx !== 0 || isSwapped) {
            ctx.fillStyle = pal[idx];
            ctx.fillRect(x0, y0, cw, ch);
          }
        }
      }
    }

    if (assembled && waveDone && sweepDone) {
      animActive = false;
      motion.remove(drawFrame);
    }
  }

  function startAnim(): void {
    if (!animActive) {
      animActive = true;
      motion.add(drawFrame);
    }
  }

  function renderImmediate(): void {
    if (sizeCanvas()) drawFrame(performance.now());
  }

  // Load real portrait photo for diagonal hover/focus reveal (keeping custom 40x45 portrait at rest)
  const img = new Image();
  img.onload = () => {
    photoImg = img;
    photoCrop = computeAspectCrop(img.naturalWidth, img.naturalHeight, gridCols / gridRows);
    const off = document.createElement('canvas');
    off.width = gridCols;
    off.height = gridRows;
    const octx = off.getContext('2d');
    if (octx) {
      octx.drawImage(
        img,
        photoCrop.sx,
        photoCrop.sy,
        photoCrop.sw,
        photoCrop.sh,
        0,
        0,
        gridCols,
        gridRows
      );
      cellRgba = octx.getImageData(0, 0, gridCols, gridRows).data;
      photoReady = true;
      if (o.onLoadStatus) o.onLoadStatus(true);
      renderImmediate();
    }
  };
  img.onerror = () => {
    if (o.onLoadStatus) o.onLoadStatus(false);
  };
  img.src = imgSrc;

  // Observe first view assemble
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          io.disconnect();
          sizeCanvas();
          if (!state.motionOn) {
            assembled = true;
            drawFrame(performance.now());
          } else {
            assembled = false;
            assembleStart = performance.now();
            startAnim();
          }
        }
      }
    },
    { threshold: 0.2 }
  );
  io.observe(canvas);

  let rTimer = 0;
  const ro = new ResizeObserver(() => {
    window.clearTimeout(rTimer);
    rTimer = window.setTimeout(() => {
      const prevW = lastW;
      const prevH = lastH;
      sizeCanvas();
      if (lastW !== prevW || lastH !== prevH) drawFrame(performance.now());
    }, 150);
  });
  ro.observe(canvas);

  const triggerSwap = (toSwapped: boolean) => {
    if (!state.motionOn) {
      swapped = toSwapped;
      waveDir = 0;
      drawFrame(performance.now());
      return;
    }
    waveDir = toSwapped ? 1 : -1;
    waveStart = performance.now();
    startAnim();
  };

  // Hover / focus swap + click toggle for touch & keyboard
  const hoverTarget = (canvas.closest('button, a') as HTMLElement) || canvas;
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    hoverTarget.addEventListener('mouseenter', () => triggerSwap(true));
    hoverTarget.addEventListener('mouseleave', () => triggerSwap(false));
  }
  hoverTarget.addEventListener('focusin', () => triggerSwap(true));
  hoverTarget.addEventListener('focusout', () => triggerSwap(false));
  hoverTarget.addEventListener('click', () => {
    const next = waveDir !== 0 ? waveDir !== 1 : !swapped;
    triggerSwap(next);
  });

  const onMotionChange = () => {
    if (!state.motionOn) {
      assembled = true;
      sweepActive = false;
      waveDir = 0;
      swapped = false;
      renderImmediate();
    }
  };
  window.addEventListener('raster:motionchange', onMotionChange);

  state.cleanup.push(() => {
    io.disconnect();
    ro.disconnect();
    window.clearTimeout(rTimer);
    motion.remove(drawFrame);
    window.removeEventListener('raster:motionchange', onMotionChange);
  });

  window.requestAnimationFrame(renderImmediate);

  return {
    setBlockSize(newSize: number) {
      if (newSize === blockSize) return;
      prevGrid = currentGrid;
      blockSize = newSize;
      currentGrid = poolGrid(baseRows, blockSize);
      if (!state.motionOn) {
        sweepActive = false;
        drawFrame(performance.now());
      } else {
        sweepActive = true;
        sweepStart = performance.now();
        startAnim();
      }
    },
  };
}

// Compact procedural pixel emblem for More Projects cards (keeps hover diagonal color wave)
function initProjectPixelCanvas(canvas: HTMLCanvasElement, projectId: string, pal: [string, string, string, string]) {
  const rng = makeRng(hashStr(projectId));
  const rows: string[] = [];
  for (let y = 0; y < 16; y++) {
    let row = '';
    for (let x = 0; x < 8; x++) {
      if (x <= 1 || y <= 1 || y >= 14) {
        row += '0';
      } else {
        const v = rng();
        row += v < 0.45 ? '0' : v < 0.72 ? '1' : v < 0.92 ? '2' : '3';
      }
    }
    const rev = row.split('').reverse().join('');
    rows.push(row + rev);
  }

  let swapped = false;
  let waveDir = 0;
  let waveStart = 0;
  let animActive = false;
  let lastSize = 0;

  function sizeCanvas(): boolean {
    const rect = canvas.getBoundingClientRect();
    const cssSize = Math.round(rect.width);
    if (cssSize <= 0 || cssSize === lastSize) return cssSize > 0;
    lastSize = cssSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function drawFrame(now: number) {
    const ctx = canvas.getContext('2d');
    if (!ctx || lastSize <= 0) return;
    const size = lastSize;
    const cell = Math.floor(size / 16);
    const gridPx = cell * 16;
    const ox = Math.floor((size - gridPx) / 2);
    const oy = Math.floor((size - gridPx) / 2);

    ctx.fillStyle = pal[0];
    ctx.fillRect(0, 0, size, size);

    let waveElapsed = -1;
    let waveDone = true;
    if (waveDir !== 0) {
      waveElapsed = now - waveStart;
      if (waveElapsed < 360) waveDone = false;
      else {
        swapped = waveDir === 1;
        waveDir = 0;
      }
    }

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        let idx = Number(rows[y][x]) || 0;
        let isSwapped = swapped;
        if (waveDir !== 0) {
          const threshold = ((x + y) / 30) * 360;
          if (waveDir === 1) isSwapped = waveElapsed >= threshold;
          else isSwapped = waveElapsed < threshold;
        }
        if (isSwapped && (idx === 0 || idx === 1)) {
          idx = idx === 0 ? 1 : 0;
        }
        if (idx !== 0 || isSwapped) {
          ctx.fillStyle = pal[idx];
          ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        }
      }
    }

    if (waveDone) {
      animActive = false;
      motion.remove(drawFrame);
    }
  }

  const startAnim = () => {
    if (!animActive) {
      animActive = true;
      motion.add(drawFrame);
    }
  };

  const renderImmediate = () => {
    if (sizeCanvas()) drawFrame(performance.now());
  };

  const card = canvas.closest('.speaker-card') || canvas;
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    const trigger = (toSwapped: boolean) => {
      if (!state.motionOn) {
        swapped = toSwapped;
        waveDir = 0;
        drawFrame(performance.now());
        return;
      }
      waveDir = toSwapped ? 1 : -1;
      waveStart = performance.now();
      startAnim();
    };
    card.addEventListener('mouseenter', () => trigger(true));
    card.addEventListener('mouseleave', () => trigger(false));
    card.addEventListener('focusin', () => trigger(true));
    card.addEventListener('focusout', () => trigger(false));
  }

  let rTimer = 0;
  const ro = new ResizeObserver(() => {
    window.clearTimeout(rTimer);
    rTimer = window.setTimeout(() => {
      const prev = lastSize;
      sizeCanvas();
      if (lastSize !== prev) drawFrame(performance.now());
    }, 150);
  });
  ro.observe(canvas);
  state.cleanup.push(() => {
    ro.disconnect();
    window.clearTimeout(rTimer);
    motion.remove(drawFrame);
  });
  window.requestAnimationFrame(renderImmediate);
}

// L1 Hero Particle Canvas
function initHeroCanvas(): void {
  const canvas = document.getElementById('hero-canvas') as HTMLCanvasElement | null;
  const captionEl = document.getElementById('hero-cycle-caption') as HTMLElement | null;
  if (!canvas || !captionEl) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let isMobile = window.innerWidth < 768;
  let cycleIdx = 0;
  let particles: Array<{
    sx: number;
    sy: number;
    tx: number;
    ty: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    delay: number;
    color: string;
    sparkle: boolean;
  }> = [];
  let morphStart = 0;
  let morphDuration = 1200;
  let isAssembling = true;
  let holdTimer = 0;
  let inView = true;
  let running = false;
  let pointerX = -9999;
  let pointerY = -9999;

  function getTargetLayout(idx: number) {
    const item = DATA.heroCycle[idx];
    const lines = isMobile ? item.mobile : [item.desktop];
    const layout = layoutGlyphLines(lines, 2, true);
    return {
      totalCols: Math.max(layout.cols, isMobile ? 28 : 46),
      totalRows: isMobile ? 20 : 9,
      cells: layout.cells,
    };
  }

  function sizeCanvas() {
    const rect = canvas!.getBoundingClientRect();
    isMobile = window.innerWidth < 768;
    cssW = rect.width;
    cssH = rect.height;
    if (cssW <= 0 || cssH <= 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas!.width = Math.round(cssW * dpr);
    canvas!.height = Math.round(cssH * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function buildParticlesForTarget(idx: number, assembleFromRandom: boolean) {
    const t = getTargetLayout(idx);
    const rng = makeRng(hashStr('hero-' + idx + '-' + Date.now()));
    const newParticles: typeof particles = [];
    const targetCells = t.cells;
    const oldParticles = particles;

    if (assembleFromRandom || oldParticles.length === 0) {
      for (let i = 0; i < targetCells.length; i++) {
        const tc = targetCells[i];
        newParticles.push({
          sx: assembleFromRandom ? rng() * t.totalCols : tc.x,
          sy: assembleFromRandom ? rng() * t.totalRows : tc.y,
          tx: tc.x,
          ty: tc.y,
          x: tc.x,
          y: tc.y,
          vx: 0,
          vy: 0,
          delay: assembleFromRandom ? rng() * 400 : 0,
          color: DATA.tokens.ink,
          sparkle: false,
        });
      }
      isAssembling = assembleFromRandom;
      morphDuration = 1200;
    } else {
      const count = Math.max(oldParticles.length, targetCells.length);
      for (let i = 0; i < count; i++) {
        const src = oldParticles[i % oldParticles.length];
        const dst = targetCells[i % targetCells.length];
        const isSparkle = rng() < 0.12;
        newParticles.push({
          sx: src.x,
          sy: src.y,
          tx: dst.x,
          ty: dst.y,
          x: src.x,
          y: src.y,
          vx: 0,
          vy: 0,
          delay: (dst.x / t.totalCols) * 300,
          color: isSparkle ? TRACK_COLORS[Math.floor(rng() * 4)] : DATA.tokens.ink,
          sparkle: isSparkle,
        });
      }
      isAssembling = false;
      morphDuration = 900;
    }
    particles = newParticles;
    morphStart = performance.now();
    captionEl!.textContent = DATA.heroCycle[idx].caption;
  }

  function drawStatic() {
    sizeCanvas();
    if (cssW <= 0) return;
    const t = getTargetLayout(0);
    const cellW = cssW / t.totalCols;
    const cellH = Math.min(cellW / 1.25, cssH / t.totalRows);
    ctx!.fillStyle = DATA.tokens.sodium;
    ctx!.fillRect(0, 0, cssW, cssH);
    ctx!.fillStyle = DATA.tokens.ink;
    for (let i = 0; i < t.cells.length; i++) {
      const c = t.cells[i];
      const x0 = Math.round(c.x * cellW * dpr) / dpr;
      const y0 = Math.round(c.y * cellH * dpr) / dpr;
      const x1 = Math.round((c.x + 1) * cellW * dpr) / dpr;
      const y1 = Math.round((c.y + 1) * cellH * dpr) / dpr;
      ctx!.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    captionEl!.textContent = DATA.heroCycle[0].caption;
  }

  function step(now: number) {
    if (!state.motionOn) {
      running = false;
      motion.remove(step);
      drawStatic();
      return;
    }
    if (cssW <= 0) sizeCanvas();
    if (cssW <= 0) return;

    const t = getTargetLayout(cycleIdx);
    const cellW = cssW / t.totalCols;
    const cellH = Math.min(cellW / 1.25, cssH / t.totalRows);
    const elapsed = now - morphStart;
    const easeFn = isAssembling ? easeAssemble : easeMorph;
    const repelRadius = cellW * 3;
    const maxDisp = 1.5;

    ctx!.fillStyle = DATA.tokens.sodium;
    ctx!.fillRect(0, 0, cssW, cssH);

    const buckets = new Map<string, typeof particles>();
    buckets.set(DATA.tokens.ink, []);
    let allSettled = pointerX < -5000;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const localT = Math.min(1, Math.max(0, (elapsed - p.delay) / morphDuration));
      const e = easeFn(localT);
      const baseX = p.sx + (p.tx - p.sx) * e;
      const baseY = p.sy + (p.ty - p.sy) * e;

      let targetDx = 0;
      let targetDy = 0;
      if (pointerX > -5000) {
        const px = (baseX + 0.5) * cellW;
        const py = (baseY + 0.5) * cellH;
        const dx = px - pointerX;
        const dy = py - pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.001 && dist < repelRadius) {
          const push = (1 - dist / repelRadius) * maxDisp;
          targetDx = (dx / dist) * push;
          targetDy = (dy / dist) * push;
        }
      }
      if (localT >= 1 && pointerX < -5000) {
        p.vx = 0;
        p.vy = 0;
        p.x = p.tx;
        p.y = p.ty;
      } else {
        allSettled = false;
        p.vx = (p.vx + (targetDx - (p.x - baseX)) * 0.12) * 0.8;
        p.vy = (p.vy + (targetDy - (p.y - baseY)) * 0.12) * 0.8;
        p.x = baseX + (p.x - baseX) + p.vx;
        p.y = baseY + (p.y - baseY) + p.vy;
      }

      const col = p.sparkle && elapsed < 400 ? p.color : DATA.tokens.ink;
      if (!buckets.has(col)) buckets.set(col, []);
      buckets.get(col)!.push(p);
    }

    if (allSettled && elapsed >= 400) {
      ctx!.fillStyle = DATA.tokens.ink;
      const rowMap = new Map<number, number[]>();
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!rowMap.has(p.ty)) rowMap.set(p.ty, []);
        rowMap.get(p.ty)!.push(p.tx);
      }
      rowMap.forEach((xs, y) => {
        xs.sort((a, b) => a - b);
        let start = xs[0];
        let prev = xs[0];
        const y0 = Math.round(y * cellH * dpr) / dpr;
        const y1 = Math.round((y + 1) * cellH * dpr) / dpr;
        for (let k = 1; k <= xs.length; k++) {
          if (k < xs.length && (xs[k] === prev + 1 || xs[k] === prev)) {
            prev = xs[k];
          } else {
            const x0 = Math.round(start * cellW * dpr) / dpr;
            const x1 = Math.round((prev + 1) * cellW * dpr) / dpr;
            ctx!.fillRect(x0, y0, x1 - x0, y1 - y0);
            if (k < xs.length) {
              start = xs[k];
              prev = xs[k];
            }
          }
        }
      });
    } else {
      buckets.forEach((list, col) => {
        ctx!.fillStyle = col;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const x0 = Math.round(p.x * cellW * dpr) / dpr;
          const y0 = Math.round(p.y * cellH * dpr) / dpr;
          const x1 = Math.round((p.x + 1) * cellW * dpr) / dpr;
          const y1 = Math.round((p.y + 1) * cellH * dpr) / dpr;
          ctx!.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      });
    }
  }

  function scheduleNext() {
    window.clearTimeout(holdTimer);
    if (!state.motionOn || !inView) return;
    holdTimer = window.setTimeout(() => {
      if (!state.motionOn || !inView || document.hidden) return;
      cycleIdx = (cycleIdx + 1) % DATA.heroCycle.length;
      buildParticlesForTarget(cycleIdx, false);
      scheduleNext();
    }, 3200 + morphDuration);
  }

  function startLoop() {
    if (!state.motionOn) {
      drawStatic();
      return;
    }
    if (!running) {
      running = true;
      motion.add(step);
    }
    scheduleNext();
  }

  function stopLoop() {
    window.clearTimeout(holdTimer);
    if (running) {
      running = false;
      motion.remove(step);
    }
  }

  sizeCanvas();
  if (state.motionOn) {
    buildParticlesForTarget(0, true);
    startLoop();
  } else {
    drawStatic();
  }

  canvas.addEventListener('click', () => {
    if (!state.motionOn) return;
    cycleIdx = (cycleIdx + 1) % DATA.heroCycle.length;
    buildParticlesForTarget(cycleIdx, false);
    scheduleNext();
  });

  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    canvas.addEventListener(
      'pointermove',
      (e) => {
        const r = canvas.getBoundingClientRect();
        pointerX = e.clientX - r.left;
        pointerY = e.clientY - r.top;
      },
      { passive: true }
    );
    canvas.addEventListener('pointerleave', () => {
      pointerX = -9999;
      pointerY = -9999;
    });
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        inView = entry.intersectionRatio >= 0.1;
        if (inView && state.motionOn) startLoop();
        else stopLoop();
      }
    },
    { threshold: [0, 0.1] }
  );
  io.observe(canvas);

  let rTimer = 0;
  const ro = new ResizeObserver(() => {
    window.clearTimeout(rTimer);
    rTimer = window.setTimeout(() => {
      const wasMob = isMobile;
      sizeCanvas();
      if (!state.motionOn) drawStatic();
      else if (wasMob !== isMobile) buildParticlesForTarget(cycleIdx, false);
    }, 150);
  });
  ro.observe(canvas);

  const onMotionChange = () => {
    if (state.motionOn) {
      cycleIdx = 0;
      buildParticlesForTarget(0, true);
      startLoop();
    } else {
      stopLoop();
      drawStatic();
    }
  };
  window.addEventListener('raster:motionchange', onMotionChange);

  state.cleanup.push(() => {
    stopLoop();
    io.disconnect();
    ro.disconnect();
    window.clearTimeout(rTimer);
    window.removeEventListener('raster:motionchange', onMotionChange);
  });
}

// L3a Counters + Live IST Bitmap Clock
function initStatsAndClock(): void {
  const statsWrap = document.getElementById('stats-items') as HTMLElement;
  statsWrap.innerHTML = DATA.counters
    .map(
      (s, idx) => `
      <div class="stat-item" data-sidx="${idx}">
        <div class="stat-glyph">${svgBitmapText(String(s.val).padStart(2, '0'), 10, DATA.tokens.sodium, {
          className: 'stat-svg',
          ariaHidden: true,
          bold: true,
        })}</div>
        <p class="t-small t-sodium stat-label">${esc(s.label)}</p>
      </div>
    `
    )
    .join('');

  if (state.motionOn) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            io.disconnect();
            DATA.counters.forEach((s, idx) => {
              const box = statsWrap.querySelector(`[data-sidx="${idx}"] .stat-glyph`);
              if (!box) return;
              window.setTimeout(() => {
                let step = 0;
                const timer = window.setInterval(() => {
                  step++;
                  const cur = step >= 12 ? s.val : Math.round((s.val * step) / 12);
                  box.innerHTML = svgBitmapText(String(cur).padStart(2, '0'), 10, DATA.tokens.sodium, {
                    className: 'stat-svg',
                    ariaHidden: true,
                    bold: true,
                  });
                  if (step >= 12) window.clearInterval(timer);
                }, 100);
              }, idx * 80);
            });
          }
        }
      },
      { threshold: 0.4 }
    );
    io.observe(statsWrap);
    state.cleanup.push(() => io.disconnect());
  }

  // Live Kolkata IST clock in responsive bitmap digits (reuses L3a countdown-wrap layout)
  const cdWrap = document.getElementById('countdown-wrap') as HTMLElement;
  const srEl = document.getElementById('countdown-sr') as HTMLElement;
  let cdTimer = 0;
  let lastMinuteText = '';

  function cdCellH(): number {
    const w = window.innerWidth;
    const avail = cdWrap.clientWidth || w - 48;
    let target = 5;
    if (w >= 1440) target = 12;
    else if (w >= 1024) target = 10;
    else if (w >= 768) target = 8;
    else if (w >= 390) target = 6;
    if (w >= 768) {
      const maxFit = Math.floor((avail / (64 * 1.25)) * 2) / 2;
      return Math.max(4, Math.min(target, maxFit));
    }
    return target;
  }

  function renderClock(): void {
    const now = new Date();
    const istMs = now.getTime() + 5.5 * 3600 * 1000;
    const ist = new Date(istMs);
    const hh = String(ist.getUTCHours()).padStart(2, '0');
    const mm = String(ist.getUTCMinutes()).padStart(2, '0');
    const ss = String(ist.getUTCSeconds()).padStart(2, '0');
    const ch = cdCellH();

    const parts = [
      { val: hh, label: 'hours' },
      { val: mm, label: 'minutes' },
      { val: ss, label: 'seconds' },
    ];

    cdWrap.innerHTML = `
      <div class="countdown-row">
        ${parts
          .map(
            (pt, i) => `
          <div class="cd-pair">
            <div class="cd-group">
              ${svgBitmapText(pt.val, ch, DATA.tokens.sodium, { ariaHidden: true, bold: true })}
              <span class="t-micro cd-group-label">${pt.label}</span>
            </div>
            ${
              i < 2
                ? `<div style="margin:0 ${Math.max(4, Math.floor(ch * 0.8))}px;">${svgBitmapText(':', ch, DATA.tokens.sodium, { ariaHidden: true, bold: true })}</div>`
                : ''
            }
          </div>
        `
          )
          .join('')}
      </div>
    `;

    const minText = `Kolkata time: ${hh}:${mm} IST`;
    if (minText !== lastMinuteText) {
      lastMinuteText = minText;
      srEl.textContent = minText;
    }

    const msToNext = 1000 - (Date.now() % 1000) + 10;
    cdTimer = window.setTimeout(renderClock, msToNext);
  }

  renderClock();
  const onResize = () => {
    window.clearTimeout(cdTimer);
    renderClock();
  };
  window.addEventListener('resize', onResize, { passive: true });
  state.cleanup.push(() => {
    window.clearTimeout(cdTimer);
    window.removeEventListener('resize', onResize);
  });
}

// L4 Research & Engineering Domains Weave Panels
function initDomainPanels(): void {
  const grid = document.getElementById('tracks-grid') as HTMLElement;

  const weavePlus = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 6;
    const py = (y + phase) % 6;
    const inA = (px === 1 && py <= 2) || (py === 1 && px <= 2);
    const inB = (px === 4 && py >= 3) || (py === 4 && px >= 3);
    return inA || inB ? 1 : 0;
  };

  const weaveCross = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 4;
    const py = (y + phase) % 4;
    return px === 1 || py === 1 ? 1 : 0;
  };

  const weaveTartan = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 4;
    const py = (y + phase) % 4;
    return (px < 2) !== (py < 2) || (px === 1 && py === 1) ? 1 : 0;
  };

  const weaveBasket = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 4;
    const py = (y + phase) % 4;
    const block = (Math.floor((x + phase) / 4) + Math.floor((y + phase) / 4)) % 2 === 0;
    return block ? (py % 2 === 0 ? 1 : 0) : px % 2 === 0 ? 1 : 0;
  };

  const WEAVES: Record<DomainItem['weaveType'], (x: number, y: number, p: number) => number> = {
    plus: weavePlus,
    cross: weaveCross,
    basket: weaveBasket,
    tartan: weaveTartan,
  };

  grid.innerHTML = DATA.domains
    .map(
      (d) => `
      <div class="track-fig">
        <button type="button" class="track-panel-btn" data-domain="${esc(d.id)}" style="--track-band:${d.colorBand}" aria-label="${esc(d.label)}: ${esc(d.desc)} Inspect domain matrix.">
          <svg class="track-panel-svg" viewBox="0 0 80 72" shape-rendering="crispEdges" aria-hidden="true"></svg>
          <div class="track-card-body">
            <div>
              <p class="track-card-title">${esc(d.label)}</p>
              <p class="t-small track-card-desc">${esc(d.topics.join(' · '))}</p>
            </div>
            <div class="track-card-foot">
              <span class="t-micro tnum">${esc(d.num)} / 08</span>
              <svg class="track-card-arrow" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2 12L12 2M12 2H4M12 2V10" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>
              </svg>
            </div>
          </div>
        </button>
      </div>
    `
    )
    .join('');

  const controllers: Array<() => void> = [];
  DATA.domains.forEach((d) => {
    const btn = grid.querySelector(`.track-panel-btn[data-domain="${d.id}"]`) as HTMLButtonElement;
    const svg = btn.querySelector('.track-panel-svg') as SVGSVGElement;
    const weaveFn = WEAVES[d.weaveType];
    const cell = 4;
    const cols = 20;
    const rows = 18;
    let busy = false;
    let animTimer = 0;

    function drawGrid(phase: number) {
      let out = `<rect x="0" y="0" width="${cols * cell}" height="${rows * cell}" fill="${d.colorPatternA}"/>`;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (weaveFn(x, y, phase) === 1) {
            out += `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${d.colorPatternB}"/>`;
          }
        }
      }
      svg.innerHTML = out;
    }

    drawGrid(0);

    function play() {
      if (!state.motionOn || busy) return;
      busy = true;
      let step = 0;
      animTimer = window.setInterval(() => {
        step++;
        drawGrid(step % 6);
        if (step >= 6) {
          window.clearInterval(animTimer);
          drawGrid(0);
          busy = false;
        }
      }, 90);
    }

    btn.addEventListener('mouseenter', play);
    btn.addEventListener('focus', play);
    btn.addEventListener('click', () => {
      state.selectedDomain = d.id;
      state.domainGroup = d.group;
      window.dispatchEvent(new CustomEvent('nik:selectdomain', { detail: { id: d.id, group: d.group } }));
      scrollToSection('research-matrix');
    });

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            io.disconnect();
            play();
          }
        }
      },
      { threshold: 0.4 }
    );
    io.observe(btn);

    state.cleanup.push(() => {
      io.disconnect();
      window.clearInterval(animTimer);
    });

    controllers.push(play);
  });

  const idleTimer = window.setInterval(() => {
    if (!state.motionOn || document.hidden) return;
    const fn = controllers[Math.floor(Math.random() * controllers.length)];
    if (fn) fn();
  }, 6000);
  state.cleanup.push(() => window.clearInterval(idleTimer));
}

// L5 + Venue Schematic: Interactive Domain Index & Systems Map
function initDomainMatrix(): void {
  const wrap = document.getElementById('domain-matrix-wrap') as HTMLElement;
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('#domain-group-tabs .day-tab'));
  const viewListBtn = document.getElementById('domain-view-list') as HTMLButtonElement;
  const viewSchemBtn = document.getElementById('domain-view-schematic') as HTMLButtonElement;

  const GROUPS: Array<{ id: 'quant-math' | 'ai-bio' | 'sys-hw'; num: string; title: string; subtitle: string }> = [
    { id: 'quant-math', num: '01', title: 'Quantitative & Math', subtitle: 'Models, calculus & backtesting' },
    { id: 'ai-bio', num: '02', title: 'AI & Comp Bio', subtitle: 'Vision, deep learning & pathology' },
    { id: 'sys-hw', num: '03', title: 'Security, Systems & HW', subtitle: 'Infrastructure, crypto & instrumentation' },
  ];

  function renderBody() {
    if (state.domainView === 'schematic') {
      wrap.innerHTML = `
        <div class="grid venue-grid" style="padding-inline:0;margin-top:24px;">
          <figure class="col-1-8">
            <svg class="venue-svg" id="domain-plan-svg" viewBox="0 0 40 24" shape-rendering="crispEdges" role="img" aria-label="Systems and research domains map"></svg>
            <figcaption class="t-micro" style="margin-top:8px;">(Fig. 2 — Research and engineering domains. Hover, focus or select a block to inspect topics.)</figcaption>
          </figure>
          <div class="col-9-12">
            <div class="venue-room-list" id="domain-schem-list">
              ${DATA.domains
                .map(
                  (d) => `<button type="button" class="venue-room-btn t-small" data-dom-id="${esc(d.id)}" aria-pressed="${state.selectedDomain === d.id ? 'true' : 'false'}">
                  <span>${esc(d.label)}</span>
                  <span class="t-micro tnum">${esc(d.num)}</span>
                </button>`
                )
                .join('')}
            </div>
            <div class="venue-details" id="domain-schem-details" aria-live="polite"></div>
          </div>
        </div>
      `;

      const svgEl = document.getElementById('domain-plan-svg') as unknown as SVGSVGElement;
      const listBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#domain-schem-list .venue-room-btn'));
      const detailsEl = document.getElementById('domain-schem-details') as HTMLElement;

      function updateSchematic(activeId: string) {
        state.selectedDomain = activeId;
        const shapes = DATA.domainSchematic
          .map((rp) => {
            const isSel = rp.id === activeId;
            const fill = isSel ? rp.fill : DATA.tokens.paper;
            const textCol = isSel ? rp.text : DATA.tokens.ink;
            const d = DATA.domains.find((x) => x.id === rp.id)!;
            return `<g class="venue-room-shape" data-dom-id="${esc(rp.id)}" tabindex="0" role="button" aria-label="${esc(d.label)}: ${esc(d.topics.join(', '))}">
              <rect x="${rp.x}" y="${rp.y}" width="${rp.w}" height="${rp.h}" fill="${fill}" stroke="${DATA.tokens.ink}" stroke-width="0.35"/>
              <text x="${rp.x + 0.8}" y="${rp.y + 1.9}" font-size="0.95" font-weight="600" fill="${textCol}">${esc(rp.label)}</text>
            </g>`;
          })
          .join('');

        svgEl.innerHTML = `<rect x="0" y="0" width="40" height="24" fill="${DATA.tokens.sodium}" stroke="${DATA.tokens.ink}" stroke-width="0.4"/>${shapes}`;

        svgEl.querySelectorAll<SVGGElement>('.venue-room-shape').forEach((g) => {
          const did = g.dataset.domId!;
          g.addEventListener('mouseenter', () => updateSchematic(did));
          g.addEventListener('focus', () => updateSchematic(did));
          g.addEventListener('click', () => updateSchematic(did));
          g.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              updateSchematic(did);
            }
          });
        });

        listBtns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.domId === activeId ? 'true' : 'false'));
        const dom = DATA.domains.find((x) => x.id === activeId) || DATA.domains[0];
        detailsEl.innerHTML = `
          <h3 class="t-lead">${esc(dom.num)} — ${esc(dom.label)}</h3>
          <ul class="access-list t-small" style="margin-top:12px;">
            ${dom.topics.map((t) => `<li>${esc(t)}</li>`).join('')}
          </ul>
        `;
      }

      listBtns.forEach((btn) => {
        const did = btn.dataset.domId!;
        btn.addEventListener('mouseenter', () => updateSchematic(did));
        btn.addEventListener('focus', () => updateSchematic(did));
        btn.addEventListener('click', () => updateSchematic(did));
      });
      updateSchematic(state.selectedDomain || 'mathematics');
      return;
    }

    const activeGroups =
      state.domainGroup === 'all' ? GROUPS : GROUPS.filter((g) => g.id === state.domainGroup);

    wrap.innerHTML = `
      <div class="grid days-cols" style="padding-inline:0;">
        ${activeGroups
          .map((grp) => {
            const list = DATA.domains.filter((d) => d.group === grp.id);
            return `
            <div class="day-col">
              ${svgBitmapText(grp.num, 8, DATA.tokens.ink, { className: 'day-num-svg', ariaHidden: true, bold: true })}
              <h3 class="t-lead">${esc(grp.title)}</h3>
              <p class="t-micro day-doors">${esc(grp.subtitle)}</p>
              <div class="day-session-list">
                ${list
                  .map(
                    (d) => `
                  <div class="day-session-row${state.selectedDomain === d.id ? ' is-selected-domain' : ''}" data-track="${esc(d.trackClass)}">
                    <div class="t-micro tnum">${esc(d.num)} · Domain</div>
                    <div class="t-small day-session-title">${esc(d.label)}</div>
                    <div class="t-micro day-session-meta">
                      ${d.topics.map((t) => `<span>${esc(t)}</span>`).join(' · ')}
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          `;
          })
          .join('')}
      </div>
    `;
  }

  function selectGroup(grp: typeof state.domainGroup, moveFocus: boolean) {
    state.domainGroup = grp;
    tabs.forEach((t) => {
      const active = t.dataset.group === grp;
      t.setAttribute('aria-selected', active ? 'true' : 'false');
      t.setAttribute('tabindex', active ? '0' : '-1');
      if (active && moveFocus) t.focus();
    });
    renderBody();
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () =>
      selectGroup(tab.dataset.group as typeof state.domainGroup, false)
    );
    tab.addEventListener('keydown', (e) => {
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        selectGroup(tabs[nextIdx].dataset.group as typeof state.domainGroup, true);
      }
    });
  });

  const setView = (v: 'list' | 'schematic') => {
    state.domainView = v;
    viewListBtn.setAttribute('aria-pressed', v === 'list' ? 'true' : 'false');
    viewSchemBtn.setAttribute('aria-pressed', v === 'schematic' ? 'true' : 'false');
    renderBody();
  };
  viewListBtn.addEventListener('click', () => setView('list'));
  viewSchemBtn.addEventListener('click', () => setView('schematic'));

  const onDomainSelect = (e: Event) => {
    const det = (e as CustomEvent<{ id: string; group: typeof state.domainGroup }>).detail;
    if (det) {
      state.selectedDomain = det.id;
      selectGroup(det.group, false);
    }
  };
  window.addEventListener('nik:selectdomain', onDomainSelect);
  state.cleanup.push(() => window.removeEventListener('nik:selectdomain', onDomainSelect));

  renderBody();
}

// L8 Portfolio Matrix Grid (preserves buildCapacityGrid 40/20-col rAF fill, hover tooltip, keyboard arrow ring)
function initPortfolioMatrix(): void {
  const container = document.getElementById('work-matrix-wrap') as HTMLElement;
  const allProjects = [
    ...DATA.featuredWork.map((w) => ({ title: w.title, group: 'featured', color: DATA.tokens.blue, label: 'Featured research' })),
    ...DATA.moreProjects.map((p) => {
      if (p.status === 'experimental' || p.status === 'in development') {
        return { title: p.title, group: 'experimental', color: DATA.tokens.pink, label: p.status };
      }
      if (p.status === 'concept') {
        return { title: p.title, group: 'concept', color: DATA.tokens.lavender, label: 'concept' };
      }
      return { title: p.title, group: 'built', color: DATA.tokens.green, label: 'applied system' };
    }),
  ];

  // 12 projects x 20 cells = 240 cells
  const cellsPerProj = 20;
  const total = allProjects.length * cellsPerProj; // 240
  const isMobile = window.innerWidth < 768;
  const cols = isMobile ? 20 : 40;
  const rows = Math.ceil(total / cols);
  const gap = window.innerWidth >= 1024 ? 2 : 1;
  const cell = 10;
  const step = cell + gap;
  const vbW = cols * step - gap;
  const vbH = rows * step - gap;

  const cellsMeta: Array<{ idx: number; color: string; label: string }> = [];
  for (let i = 0; i < total; i++) {
    const proj = allProjects[Math.floor(i / cellsPerProj)];
    cellsMeta.push({
      idx: i,
      color: proj.color,
      label: `${proj.title} · ${proj.label}`,
    });
  }

  let rects = '';
  for (let i = 0; i < total; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = c * step;
    const y = r * step;
    rects += `<rect data-ci="${i}" x="${x + 0.5}" y="${y + 0.5}" width="${cell - 1}" height="${cell - 1}" fill="${DATA.tokens.paper}" stroke="${DATA.tokens.ink}" stroke-width="1"/>`;
  }

  container.innerHTML = `
    <figure class="capacity-fig">
      <div class="capacity-svg-wrap" tabindex="0" role="img" aria-label="12 projects and research studies matrix: 240 cells, 20 per study. Use arrow keys to inspect cells.">
        <svg class="capacity-svg" viewBox="0 0 ${vbW} ${vbH}" shape-rendering="crispEdges" aria-hidden="true">${rects}<rect id="cap-focus-ring" x="0" y="0" width="${cell}" height="${cell}" fill="none" stroke="${DATA.tokens.ink}" stroke-width="2" visibility="hidden"/></svg>
      </div>
      <figcaption class="t-micro" style="margin-top:8px;">(Fig. 1 — Index of all 12 projects and research studies, 20 cells each.)</figcaption>
      <ul class="capacity-legend t-micro">
        <li class="legend-item"><span class="legend-swatch" style="background:${DATA.tokens.blue}"></span>Featured quantitative &amp; security research (3)</li>
        <li class="legend-item"><span class="legend-swatch" style="background:${DATA.tokens.green}"></span>Applied systems &amp; tools (5)</li>
        <li class="legend-item"><span class="legend-swatch" style="background:${DATA.tokens.pink}"></span>Experimental &amp; in development (3)</li>
        <li class="legend-item"><span class="legend-swatch" style="background:${DATA.tokens.lavender}"></span>Concept architecture (1)</li>
      </ul>
    </figure>
  `;

  const svg = container.querySelector('.capacity-svg') as SVGSVGElement;
  const wrap = container.querySelector('.capacity-svg-wrap') as HTMLDivElement;
  const focusRing = svg.querySelector('#cap-focus-ring') as SVGRectElement;
  const rectEls = Array.from(svg.querySelectorAll<SVGRectElement>('rect[data-ci]'));
  let filledCount = 0;

  function paintCell(i: number) {
    const m = cellsMeta[i];
    const el = rectEls[i];
    if (!el) return;
    if (i >= filledCount) {
      el.setAttribute('fill', DATA.tokens.paper);
      el.setAttribute('stroke', DATA.tokens.ink);
      el.setAttribute('stroke-width', '1');
    } else {
      el.setAttribute('fill', m.color);
      el.removeAttribute('stroke');
    }
  }

  function fillImmediate() {
    filledCount = total;
    for (let i = 0; i < total; i++) paintCell(i);
  }

  let fillAnimRunning = false;
  function tickFill() {
    const nextEnd = Math.min(total, filledCount + 6);
    for (let i = filledCount; i < nextEnd; i++) {
      filledCount = i + 1;
      paintCell(i);
    }
    if (filledCount >= total) {
      fillAnimRunning = false;
      motion.remove(tickFill);
    }
  }

  if (!state.motionOn) {
    fillImmediate();
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            io.disconnect();
            if (!state.motionOn) {
              fillImmediate();
            } else if (!fillAnimRunning) {
              fillAnimRunning = true;
              motion.add(tickFill);
            }
          }
        }
      },
      { threshold: 0.3 }
    );
    io.observe(svg);
    state.cleanup.push(() => {
      io.disconnect();
      motion.remove(tickFill);
    });
  }

  svg.addEventListener('pointermove', (e) => {
    const rectEl = (e.target as HTMLElement).closest('rect[data-ci]') as SVGRectElement | null;
    if (!rectEl) {
      hideTip();
      return;
    }
    const idx = Number(rectEl.dataset.ci);
    showTip(rectEl.getBoundingClientRect(), cellsMeta[idx].label, false);
  });
  svg.addEventListener('pointerleave', hideTip);

  let keyIdx = 0;
  const showKeyCell = () => {
    const c = keyIdx % cols;
    const r = Math.floor(keyIdx / cols);
    focusRing.setAttribute('x', String(c * step - 1));
    focusRing.setAttribute('y', String(r * step - 1));
    focusRing.setAttribute('width', String(cell + 2));
    focusRing.setAttribute('height', String(cell + 2));
    focusRing.setAttribute('visibility', 'visible');
    showTip(rectEls[keyIdx].getBoundingClientRect(), cellsMeta[keyIdx].label, true);
  };

  wrap.addEventListener('focus', showKeyCell);
  wrap.addEventListener('blur', () => {
    focusRing.setAttribute('visibility', 'hidden');
    hideTip();
  });
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') keyIdx = Math.min(total - 1, keyIdx + 1);
    else if (e.key === 'ArrowLeft') keyIdx = Math.max(0, keyIdx - 1);
    else if (e.key === 'ArrowDown') keyIdx = Math.min(total - 1, keyIdx + cols);
    else if (e.key === 'ArrowUp') keyIdx = Math.max(0, keyIdx - cols);
    else return;
    e.preventDefault();
    showKeyCell();
  });
}

// More Projects Grid + Search/Tag Filter + Table View
function initMoreProjects(): void {
  const tagsWrap = document.getElementById('projects-tag-toggles') as HTMLElement;
  const searchInput = document.getElementById('projects-search') as HTMLInputElement;
  const viewCardsBtn = document.getElementById('proj-view-cards') as HTMLButtonElement;
  const viewTableBtn = document.getElementById('proj-view-table') as HTMLButtonElement;
  const countEl = document.getElementById('projects-count') as HTMLElement;
  const bodyEl = document.getElementById('projects-grid-wrap') as HTMLElement;

  const uniqueTags = Array.from(new Set(DATA.moreProjects.flatMap((p) => p.tags)));

  tagsWrap.innerHTML = uniqueTags
    .map(
      (tag, idx) => `
      <button type="button" class="chip-toggle t-small" data-tag="${esc(tag)}" aria-pressed="false">
        <svg width="10" height="10" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true"><rect x="0" y="0" width="10" height="10" fill="${DATA.tokens.ink}"/><rect x="1" y="1" width="8" height="8" fill="${TRAIL_COLORS[idx % TRAIL_COLORS.length]}"/></svg>
        (${esc(tag)})
      </button>
    `
    )
    .join('');

  const tagBtns = Array.from(tagsWrap.querySelectorAll<HTMLButtonElement>('.chip-toggle'));

  function highlightText(text: string, query: string): string {
    if (!query) return esc(text);
    const normQ = normText(query.trim());
    if (!normQ) return esc(text);
    const rawChars = Array.from(text);
    const normChars = rawChars.map((c) => normText(c));
    const flatNorm = normChars.join('');
    let idx = flatNorm.indexOf(normQ);
    if (idx === -1) return esc(text);
    const mapStart: number[] = [];
    for (let i = 0; i < rawChars.length; i++) {
      for (let k = 0; k < normChars[i].length; k++) mapStart.push(i);
    }
    mapStart.push(rawChars.length);
    let out = '';
    let pos = 0;
    while (idx !== -1) {
      const rawS = mapStart[idx];
      const rawE = mapStart[idx + normQ.length];
      out += esc(rawChars.slice(pos, rawS).join(''));
      out += `<mark>${esc(rawChars.slice(rawS, rawE).join(''))}</mark>`;
      pos = rawE;
      idx = flatNorm.indexOf(normQ, idx + normQ.length);
    }
    out += esc(rawChars.slice(pos).join(''));
    return out;
  }

  function getPaletteForProject(idx: number): [string, string, string, string] {
    const sets: Array<[string, string, string, string]> = [
      ['#D873B3', '#2370E8', '#0A0A0A', '#FFFFFF'],
      ['#2BA676', '#2370E8', '#0A0A0A', '#FFFFFF'],
      ['#A98BF7', '#2370E8', '#0A0A0A', '#FFFFFF'],
      ['#22C98A', '#0A0A0A', '#2370E8', '#FFFFFF'],
      ['#FF5A5A', '#0A0A0A', '#A98BF7', '#FFFFFF'],
      ['#2370E8', '#2BA676', '#0A0A0A', '#FFFFFF'],
    ];
    return sets[idx % sets.length];
  }

  function renderProjects(skipFade: boolean) {
    let list: ProjectItem[] = filterProjects(
      DATA.moreProjects,
      state.projectFilter.tags,
      state.projectFilter.query
    );

    if (state.projectFilter.sortCol === 'title') {
      const dir = state.projectFilter.sortDir === 'asc' ? 1 : -1;
      list = list.slice().sort((a, b) => a.title.localeCompare(b.title) * dir);
    } else if (state.projectFilter.sortDir === 'desc') {
      list = list.slice().reverse();
    }

    countEl.textContent = `${list.length} of ${DATA.moreProjects.length} projects shown`;

    if (list.length === 0) {
      bodyEl.innerHTML = `
        <div class="schedule-empty">
          <p class="t-lead">No project matches current filter.</p>
          <button type="button" class="btn-text t-small u-anim" id="proj-clear-btn">(Clear filters)</button>
        </div>
      `;
      document.getElementById('proj-clear-btn')?.addEventListener('click', () => {
        state.projectFilter.tags = [];
        state.projectFilter.query = '';
        searchInput.value = '';
        tagBtns.forEach((b) => b.setAttribute('aria-pressed', 'false'));
        renderProjects(false);
      });
      return;
    }

    if (state.projectFilter.view === 'table') {
      const ariaSort = (col: 'index' | 'title') =>
        state.projectFilter.sortCol !== col
          ? 'none'
          : state.projectFilter.sortDir === 'asc'
          ? 'ascending'
          : 'descending';
      const triSvg = (col: 'index' | 'title') => {
        if (state.projectFilter.sortCol !== col) return '';
        return `<svg width="10" height="6" viewBox="0 0 5 3" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${
          state.projectFilter.sortDir === 'asc'
            ? `<rect x="2" y="0" width="1" height="1"/><rect x="1" y="1" width="3" height="1"/><rect x="0" y="2" width="5" height="1"/>`
            : `<rect x="0" y="0" width="5" height="1"/><rect x="1" y="1" width="3" height="1"/><rect x="2" y="2" width="1" height="1"/>`
        }</svg>`;
      };

      bodyEl.innerHTML = `
        <table class="data-table responsive-table talks-table">
          <caption class="t-micro">Additional engineering and research projects</caption>
          <thead>
            <tr>
              <th class="t-micro" aria-sort="${ariaSort('index')}"><button type="button" class="sort-btn t-micro" data-sort="index">№ ${triSvg('index')}</button></th>
              <th class="t-micro" aria-sort="${ariaSort('title')}"><button type="button" class="sort-btn t-micro" data-sort="title">Project ${triSvg('title')}</button></th>
              <th class="t-micro">Tags</th>
              <th class="t-micro">Stage</th>
              <th class="t-micro">Repository</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map((p, i) => {
                const isOpen = state.projectFilter.openId === p.id;
                const rowTrack = ['render', 'interface', 'craft', 'systems'][i % 4];
                return `
                <tr class="talk-row" data-track="${rowTrack}">
                  <td data-label="№" class="t-small tnum">${String(i + 1).padStart(2, '0')}</td>
                  <td data-label="Project" class="t-small fw-600">
                    <button type="button" class="btn-text t-small fw-600 u-anim" data-disc="${esc(p.id)}" aria-expanded="${isOpen ? 'true' : 'false'}" aria-controls="proj-exp-${esc(p.id)}">${highlightText(p.title, state.projectFilter.query)}</button>
                  </td>
                  <td data-label="Tags" class="t-small">${p.tags.map((t) => `<span class="track-chip track-chip-${rowTrack}">${esc(t)}</span>`).join(' ')}</td>
                  <td data-label="Stage" class="t-small">${esc(p.status || 'implemented')}</td>
                  <td data-label="Repository" class="t-small">${
                    p.link
                      ? `<a class="btn-text t-micro u-anim" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">(GitHub)</a>`
                      : '—'
                  }</td>
                </tr>
                ${
                  isOpen
                    ? `<tr class="talk-expand-row" id="proj-exp-${esc(p.id)}">
                        <td colspan="5">
                          <p class="t-body">${highlightText(p.description, state.projectFilter.query)}${
                            p.note ? ` <strong>${esc(p.note)}</strong>` : ''
                          }</p>
                        </td>
                      </tr>`
                    : ''
                }
              `;
              })
              .join('')}
          </tbody>
        </table>
      `;

      bodyEl.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const c = btn.dataset.sort as 'index' | 'title';
          if (state.projectFilter.sortCol === c) {
            state.projectFilter.sortDir = state.projectFilter.sortDir === 'asc' ? 'desc' : 'asc';
          } else {
            state.projectFilter.sortCol = c;
            state.projectFilter.sortDir = 'asc';
          }
          renderProjects(true);
        });
      });

      bodyEl.querySelectorAll<HTMLButtonElement>('[data-disc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.disc!;
          state.projectFilter.openId = state.projectFilter.openId === id ? null : id;
          renderProjects(true);
          const nextBtn = bodyEl.querySelector<HTMLButtonElement>(`[data-disc="${id}"]`);
          if (nextBtn) nextBtn.focus();
        });
      });
      return;
    }

    const doRenderCards = () => {
      bodyEl.innerHTML = `
        <div class="speakers-index-grid">
          ${list
            .map((p, idx) => {
              const badgeClass = ['render', 'interface', 'craft', 'systems'][idx % 4];
              return `
              <article class="speaker-card project-card" data-projcard="${esc(p.id)}">
                <canvas class="portrait-canvas project-emblem-canvas" data-pid="${esc(p.id)}" aria-hidden="true"></canvas>
                <div class="speaker-card-figcap">
                  <div class="project-tags-row">
                    ${p.tags.map((t) => `<span class="track-chip track-chip-${badgeClass} t-micro">${esc(t)}</span>`).join('')}
                    ${p.status ? `<span class="clash-chip t-micro">${esc(p.status)}</span>` : ''}
                  </div>
                  <h3 class="t-lead speaker-card-name">${highlightText(p.title, state.projectFilter.query)}</h3>
                  <p class="t-small speaker-card-role">${highlightText(p.description, state.projectFilter.query)}${
                    p.note ? ` <strong class="fw-600">${esc(p.note)}</strong>` : ''
                  }</p>
                  ${
                    p.link
                      ? `<div style="margin-top:8px;"><a class="btn-text t-micro u-anim" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">(View on GitHub)</a></div>`
                      : ''
                  }
                </div>
              </article>
            `;
            })
            .join('')}
        </div>
      `;

      list.forEach((p, idx) => {
        const canvas = bodyEl.querySelector<HTMLCanvasElement>(`canvas[data-pid="${p.id}"]`);
        if (canvas) initProjectPixelCanvas(canvas, p.id, getPaletteForProject(idx));
      });
    };

    const existing = Array.from(bodyEl.querySelectorAll<HTMLElement>('.speaker-card'));
    if (!skipFade && state.motionOn && existing.length > 0) {
      const keepIds = new Set(list.map((p) => p.id));
      const leaving = existing.filter((el) => !keepIds.has(el.dataset.projcard || ''));
      if (leaving.length > 0) {
        leaving.forEach((el) => el.classList.add('is-leaving'));
        window.setTimeout(doRenderCards, 160);
        return;
      }
    }
    doRenderCards();
  }

  tagBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.tag!;
      const i = state.projectFilter.tags.indexOf(tag);
      if (i === -1) state.projectFilter.tags.push(tag);
      else state.projectFilter.tags.splice(i, 1);
      btn.setAttribute('aria-pressed', i === -1 ? 'true' : 'false');
      renderProjects(false);
    });
  });

  searchInput.addEventListener('input', () => {
    state.projectFilter.query = searchInput.value;
    renderProjects(true);
  });

  const setProjView = (v: 'cards' | 'table') => {
    state.projectFilter.view = v;
    viewCardsBtn.setAttribute('aria-pressed', v === 'cards' ? 'true' : 'false');
    viewTableBtn.setAttribute('aria-pressed', v === 'table' ? 'true' : 'false');
    renderProjects(true);
  };
  viewCardsBtn.addEventListener('click', () => setProjView('cards'));
  viewTableBtn.addEventListener('click', () => setProjView('table'));

  renderProjects(true);
}

// L7 Poster Wall + Technology Stack Marquee
function initPosterWallAndStack(): void {
  const marqueeTrack = document.getElementById('stack-marquee-track') as HTMLElement;
  const marqueeItems = DATA.stack
    .map(
      (cat, idx) =>
        `<span class="marquee-group"><span class="track-chip track-chip-${['render', 'interface', 'craft', 'systems'][idx % 4]} t-micro">${esc(cat.label)}</span> <span class="t-small">${esc(cat.items.join(' · '))}</span></span>`
    )
    .join('<span class="marquee-sep" aria-hidden="true">/</span>');
  marqueeTrack.innerHTML = `<div class="marquee-seq">${marqueeItems}</div><div class="marquee-seq" aria-hidden="true">${marqueeItems}</div>`;

  const stackGrid = document.getElementById('stack-categories-grid') as HTMLElement;
  stackGrid.innerHTML = DATA.stack
    .map(
      (cat, idx) => `
      <div class="stack-cat-card">
        <p class="t-micro"><span class="track-chip track-chip-${['render', 'interface', 'craft', 'systems'][idx % 4]}">${esc(cat.label)}</span></p>
        <p class="t-small stack-cat-items">${esc(cat.items.join(', '))}</p>
      </div>
    `
    )
    .join('');

  const wall = document.getElementById('poster-wall') as HTMLElement;
  const CHIPS_LEFT = {
    tl: [
      { text: 'LANGUAGES (12)', indent: 0 },
      { text: 'Python, C++, Rust, OCaml', indent: 1 },
      { text: 'Java, Kotlin, JS, TS', indent: 0 },
      { text: 'SQL, HTML, CSS, Bash', indent: 2 },
    ],
    mr: [
      { text: 'SCIENTIFIC COMPUTING', indent: 1 },
      { text: 'NumPy, Pandas, SciPy', indent: 0 },
      { text: 'SymPy, Jupyter, Statsmodels', indent: 2 },
    ],
    bl: [
      { text: 'AI & COMPUTER VISION', indent: 1 },
      { text: 'PyTorch, TensorFlow', indent: 0 },
      { text: 'Scikit-learn, OpenCV', indent: 2 },
    ],
  };

  const CHIPS_RIGHT = {
    tl: [
      { text: 'BACKEND & DATA', indent: 0 },
      { text: 'Flask, FastAPI, Node.js', indent: 1 },
      { text: 'SQLite, PostgreSQL, MySQL', indent: 0 },
      { text: 'REST APIs & Storage', indent: 2 },
    ],
    mr: [
      { text: 'SYSTEMS & SECURITY', indent: 1 },
      { text: 'Linux, Git, Docker, Nginx', indent: 0 },
      { text: 'SSH, TCP/IP, DNS', indent: 2 },
      { text: 'OpenSSL, libsodium, PyCryptodome', indent: 1 },
    ],
    bl: [
      { text: 'HARDWARE & EMBEDDED', indent: 1 },
      { text: 'Arduino, ESP32', indent: 0 },
      { text: 'Embedded C/C++, IoT, Robotics', indent: 2 },
    ],
  };

  const chipsHTML = (data: typeof CHIPS_LEFT) => `
    <div class="poster-chips-layer" aria-hidden="true">
      <div class="chip-group chip-group-tl">
        ${data.tl.map((c) => `<span class="poster-chip-line t-small chip-indent-${c.indent}">${esc(c.text)}</span>`).join('')}
      </div>
      <div class="chip-group chip-group-mr">
        ${data.mr.map((c) => `<span class="poster-chip-line t-small chip-rindent-${c.indent}">${esc(c.text)}</span>`).join('')}
      </div>
      <div class="chip-group chip-group-bl">
        ${data.bl.map((c) => `<span class="poster-chip-line t-small chip-indent-${c.indent}">${esc(c.text)}</span>`).join('')}
      </div>
    </div>
  `;

  wall.innerHTML = `
    <div class="poster-stack poster-stack-left" id="poster-left">
      <button type="button" class="poster-mod" id="mod-m1" aria-label="Cycle pattern: Languages weave"></button>
      <button type="button" class="poster-mod" id="mod-m3" aria-label="Cycle pattern: Scientific weave"></button>
      <button type="button" class="poster-mod" id="mod-m4" aria-label="Cycle pattern: AI weave"></button>
      ${chipsHTML(CHIPS_LEFT)}
    </div>
    <div class="poster-stack poster-stack-right" id="poster-right">
      <button type="button" class="poster-mod" id="mod-m6" aria-label="Cycle pattern: Backend weave"></button>
      <button type="button" class="poster-mod" id="mod-m2" aria-label="Cycle pattern: Systems weave"></button>
      <button type="button" class="poster-mod" id="mod-m5" aria-label="Cycle pattern: Hardware weave"></button>
      ${chipsHTML(CHIPS_RIGHT)}
    </div>
  `;

  const syncU = () => {
    const left = document.getElementById('poster-left');
    if (left) {
      const w = left.getBoundingClientRect().width;
      wall.style.setProperty('--poster-u', `${Math.round(w / 8)}px`);
    }
  };
  syncU();
  window.addEventListener('resize', syncU, { passive: true });
  state.cleanup.push(() => window.removeEventListener('resize', syncU));

  const PALETTES = [
    ['#F3ACF0', '#FF5A36'],
    ['#2370E8', '#18B47E'],
    ['#F5B700', '#FF5A36'],
    ['#F3ACF0', '#2370E8'],
    ['#18B47E', '#F5B700'],
    ['#A98BF7', '#FF5A36'],
  ];

  const weaveCross = (x: number, y: number, phase: number) => ((x + phase) % 4 === 1 || (y + phase) % 4 === 1 ? 1 : 0);
  const weavePlus = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 6;
    const py = (y + phase) % 6;
    return (px === 1 && py <= 2) || (py === 1 && px <= 2) || (px === 4 && py >= 3) || (py === 4 && px >= 3) ? 1 : 0;
  };
  const weaveTartan = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 4;
    const py = (y + phase) % 4;
    return (px < 2) !== (py < 2) || (px === 1 && py === 1) ? 1 : 0;
  };
  const weaveBasket = (x: number, y: number, phase: number) => {
    const px = (x + phase) % 4;
    const py = (y + phase) % 4;
    const block = (Math.floor((x + phase) / 4) + Math.floor((y + phase) / 4)) % 2 === 0;
    return block ? (py % 2 === 0 ? 1 : 0) : px % 2 === 0 ? 1 : 0;
  };

  const MODULES = [
    { id: 'mod-m1', cols: 20, rows: 25, paletteIdx: 0, weave: weavePlus, solidMask: (_x: number, y: number) => (y < 7 ? 0 : -1) },
    { id: 'mod-m2', cols: 20, rows: 25, paletteIdx: 1, weave: weaveCross, solidMask: (x: number) => (x >= 13 ? 1 : -1) },
    { id: 'mod-m3', cols: 20, rows: 20, paletteIdx: 2, weave: weaveBasket, solidMask: (_x: number, y: number) => (y >= 13 ? 0 : -1) },
    { id: 'mod-m4', cols: 20, rows: 20, paletteIdx: 3, weave: weaveTartan, solidMask: (_x: number, y: number) => (y >= 16 ? 1 : -1) },
    { id: 'mod-m5', cols: 20, rows: 20, paletteIdx: 4, weave: weaveBasket, solidMask: (x: number) => (x < 4 ? 0 : -1) },
    { id: 'mod-m6', cols: 20, rows: 20, paletteIdx: 5, weave: weaveTartan, solidMask: (_x: number, y: number) => (y < 4 ? 0 : -1) },
  ];

  MODULES.forEach((mod) => {
    const btn = document.getElementById(mod.id) as HTMLButtonElement | null;
    if (!btn) return;
    const cell = 4;
    const w = mod.cols * cell;
    const h = mod.rows * cell;
    let palIdx = mod.paletteIdx;
    let phase = 0;
    let timer = 0;

    const draw = () => {
      const [colA, colB] = PALETTES[palIdx];
      let rects = `<rect x="0" y="0" width="${w}" height="${h}" fill="${colA}"/>`;
      for (let y = 0; y < mod.rows; y++) {
        for (let x = 0; x < mod.cols; x++) {
          const mask = mod.solidMask(x, y);
          const tone = mask !== -1 ? mask : mod.weave(x, y, phase);
          if (tone === 1) {
            rects += `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${colB}"/>`;
          }
        }
      }
      btn.innerHTML = `<svg viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
    };

    draw();

    btn.addEventListener('click', () => {
      palIdx = (palIdx + 1) % PALETTES.length;
      if (!state.motionOn) {
        phase = (phase + 1) % 6;
        draw();
        return;
      }
      window.clearInterval(timer);
      let steps = 0;
      draw();
      timer = window.setInterval(() => {
        phase = (phase + 1) % 6;
        draw();
        steps++;
        if (steps >= 4) window.clearInterval(timer);
      }, 70);
    });

    btn.addEventListener('mouseenter', () => {
      if (!state.motionOn) return;
      window.clearInterval(timer);
      let steps = 0;
      timer = window.setInterval(() => {
        phase = (phase + 1) % 6;
        draw();
        steps++;
        if (steps >= 3) window.clearInterval(timer);
      }, 85);
    });

    state.cleanup.push(() => window.clearInterval(timer));
  });
}

// Preserved 16x16 Pixel Sprite Lab Dialog (opened from footer colophon)
function initPixelLabDialog(): void {
  const openBtn = document.getElementById('open-pixel-lab') as HTMLButtonElement | null;
  const dialog = document.getElementById('pixel-lab-dialog') as HTMLDialogElement | null;
  const closeBtn = document.getElementById('pixel-lab-close') as HTMLButtonElement | null;
  if (!openBtn || !dialog || !closeBtn) return;

  let initialized = false;

  function setupEditor() {
    if (initialized) return;
    initialized = true;
    const canvas = document.getElementById('badge-canvas') as HTMLCanvasElement;
    const statusEl = document.getElementById('badge-status') as HTMLElement;
    const previewSvg = document.getElementById('badge-preview') as unknown as SVGSVGElement;
    const nameInput = document.getElementById('badge-name-input') as HTMLInputElement;
    const paletteBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#badge-palette .palette-swatch'));
    const toolBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#badge-tools [data-tool]'));

    let grid = (state.sprite.grid as string).split('');
    const history: string[] = [];
    let currentColor = '3';
    let mode: 'pen' | 'erase' | 'fill' = 'pen';
    let mirror = false;
    let keyR = 0;
    let keyC = 0;
    let canvasFocused = false;
    let painting = false;
    let paintModeOverride: string | null = null;

    const pushHistory = () => {
      history.push(grid.join(''));
      if (history.length > 20) history.shift();
    };
    const saveGrid = () => {
      state.sprite.grid = grid.join('');
      storageSet('nik.sprite', state.sprite);
    };

    function drawEditor() {
      const rect = canvas.getBoundingClientRect();
      const maxPx = Math.min(rect.width || 320, 480);
      const cell = Math.max(12, Math.floor(maxPx / 16));
      const size = cell * 16;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = DATA.tokens.ink;
      ctx.fillRect(0, 0, size, size);
      for (let r = 0; r < 16; r++) {
        for (let c = 0; c < 16; c++) {
          const palObj = BADGE_PALETTE[Number(grid[r * 16 + c])] || BADGE_PALETTE[1];
          ctx.fillStyle = palObj.hex;
          ctx.fillRect(c * cell + 1, r * cell + 1, cell - 1, cell - 1);
        }
      }
      if (canvasFocused) {
        ctx.strokeStyle = DATA.tokens.sodium;
        ctx.lineWidth = 2;
        ctx.strokeRect(keyC * cell + 2, keyR * cell + 2, cell - 4, cell - 4);
      }
    }

    function drawPreview() {
      const logoLayout = layoutGlyphLines([DATA.meta.brandMark], 2);
      let logoRects = '';
      const lCellH = 2.4;
      const lCellW = lCellH * 1.25;
      const lx0 = 16;
      const ly0 = Math.round((48 - 9 * lCellH) / 2);
      for (let i = 0; i < logoLayout.cells.length; i++) {
        const cell = logoLayout.cells[i];
        logoRects += `<rect x="${(lx0 + cell.x * lCellW).toFixed(2)}" y="${(ly0 + cell.y * lCellH).toFixed(2)}" width="${lCellW}" height="${lCellH}" fill="${DATA.tokens.sodium}"/>`;
      }
      const sx0 = (320 - 240) / 2;
      const sy0 = 68;
      let spriteRects = '';
      for (let r = 0; r < 16; r++) {
        for (let c = 0; c < 16; c++) {
          const palObj = BADGE_PALETTE[Number(grid[r * 16 + c])] || BADGE_PALETTE[1];
          spriteRects += `<rect x="${sx0 + c * 15}" y="${sy0 + r * 15}" width="15" height="15" fill="${palObj.hex}"/>`;
        }
      }
      let stripRects = '';
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 16; i++) {
          stripRects += `<rect x="${i * 20}" y="${432 + row * 24}" width="20" height="24" fill="${TRAIL_COLORS[(i + row * 3) % TRAIL_COLORS.length]}"/>`;
        }
      }
      const labelName = state.sprite.name || 'Nik (Ousnik Pradhan)';
      previewSvg.innerHTML = `
        <rect x="0" y="0" width="320" height="480" fill="${DATA.tokens.sodium}"/>
        <rect x="0" y="0" width="320" height="48" fill="${DATA.tokens.ink}"/>
        ${logoRects}
        ${spriteRects}
        <text x="16" y="356" font-family="Inter Tight, Helvetica Neue, Helvetica, Arial, sans-serif" font-size="22" font-weight="600" fill="${DATA.tokens.ink}">${esc(labelName)}</text>
        <text x="16" y="388" font-family="Inter Tight, Helvetica Neue, Helvetica, Arial, sans-serif" font-size="14" font-weight="500" fill="${DATA.tokens.ink}">Kolkata, India</text>
        ${stripRects}
      `;
    }

    const updateStatus = () => {
      const palObj = BADGE_PALETTE[Number(grid[keyR * 16 + keyC])] || BADGE_PALETTE[1];
      statusEl.textContent = `Row ${keyR + 1}, column ${keyC + 1}, ${palObj.name}.`;
    };

    const paintAt = (r: number, c: number, colorId: string) => {
      if (r < 0 || r >= 16 || c < 0 || c >= 16) return;
      grid[r * 16 + c] = colorId;
      if (mirror) grid[r * 16 + (15 - c)] = colorId;
    };

    const floodFill = (r: number, c: number, newCol: string) => {
      const target = grid[r * 16 + c];
      if (target === newCol) return;
      const queue = [[r, c]];
      const seen = new Set<number>();
      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        const k = cr * 16 + cc;
        if (cr < 0 || cr >= 16 || cc < 0 || cc >= 16 || seen.has(k) || grid[k] !== target) continue;
        seen.add(k);
        grid[k] = newCol;
        queue.push([cr - 1, cc], [cr + 1, cc], [cr, cc - 1], [cr, cc + 1]);
      }
    };

    const coordsFromEvent = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        c: Math.min(15, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * 16))),
        r: Math.min(15, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * 16))),
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.focus();
      const { r, c } = coordsFromEvent(e);
      keyR = r;
      keyC = c;
      pushHistory();
      if (mode === 'fill') {
        floodFill(r, c, currentColor);
      } else {
        painting = true;
        paintModeOverride = mode === 'erase' ? '1' : currentColor;
        paintAt(r, c, paintModeOverride);
      }
      saveGrid();
      drawEditor();
      drawPreview();
      updateStatus();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!painting || !paintModeOverride) return;
      const { r, c } = coordsFromEvent(e);
      keyR = r;
      keyC = c;
      paintAt(r, c, paintModeOverride);
      saveGrid();
      drawEditor();
      drawPreview();
      updateStatus();
    });

    const stopPaint = () => {
      painting = false;
      paintModeOverride = null;
    };
    canvas.addEventListener('pointerup', stopPaint);
    canvas.addEventListener('pointercancel', stopPaint);
    canvas.addEventListener('focus', () => {
      canvasFocused = true;
      drawEditor();
      updateStatus();
    });
    canvas.addEventListener('blur', () => {
      canvasFocused = false;
      drawEditor();
    });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') keyC = Math.min(15, keyC + 1);
      else if (e.key === 'ArrowLeft') keyC = Math.max(0, keyC - 1);
      else if (e.key === 'ArrowDown') keyR = Math.min(15, keyR + 1);
      else if (e.key === 'ArrowUp') keyR = Math.max(0, keyR - 1);
      else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        pushHistory();
        if (mode === 'fill') floodFill(keyR, keyC, currentColor);
        else paintAt(keyR, keyC, mode === 'erase' ? '1' : currentColor);
        saveGrid();
        drawPreview();
      } else return;
      e.preventDefault();
      drawEditor();
      updateStatus();
    });

    const selectColor = (colId: string) => {
      currentColor = colId;
      paletteBtns.forEach((b) => b.setAttribute('aria-checked', b.dataset.col === colId ? 'true' : 'false'));
    };
    paletteBtns.forEach((btn) => btn.addEventListener('click', () => selectColor(btn.dataset.col!)));
    toolBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tool!;
        if (t === 'mirror') {
          mirror = !mirror;
          btn.setAttribute('aria-pressed', mirror ? 'true' : 'false');
          return;
        }
        mode = t as 'pen' | 'erase' | 'fill';
        toolBtns.forEach((b) => {
          if (b.dataset.tool !== 'mirror') b.setAttribute('aria-pressed', b.dataset.tool === mode ? 'true' : 'false');
        });
      });
    });

    document.getElementById('badge-random')?.addEventListener('click', () => {
      pushHistory();
      const rng = makeRng(Date.now());
      const accent = String(3 + Math.floor(rng() * 6));
      const g = new Array<string>(256).fill('1');
      for (let r = 2; r <= 13; r++) {
        for (let c = 0; c < 8; c++) {
          if (rng() < 0.42) {
            g[r * 16 + c] = accent;
            g[r * 16 + (15 - c)] = accent;
          }
        }
      }
      grid = g;
      saveGrid();
      drawEditor();
      drawPreview();
    });

    document.getElementById('badge-clear')?.addEventListener('click', () => {
      pushHistory();
      grid = new Array<string>(256).fill('1');
      saveGrid();
      drawEditor();
      drawPreview();
    });

    document.getElementById('badge-undo')?.addEventListener('click', () => {
      if (history.length === 0) return;
      grid = history.pop()!.split('');
      saveGrid();
      drawEditor();
      drawPreview();
    });

    nameInput.addEventListener('input', () => {
      state.sprite.name = nameInput.value.slice(0, 22);
      storageSet('nik.sprite', state.sprite);
      drawPreview();
    });

    document.getElementById('badge-dl-btn')?.addEventListener('click', () => {
      const ser = new XMLSerializer();
      const clone = previewSvg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const svgText = `<?xml version="1.0" encoding="UTF-8"?>\n` + ser.serializeToString(clone);
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nik-pixel-card.svg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    drawEditor();
    drawPreview();
    updateStatus();
  }

  openBtn.addEventListener('click', () => {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    setupEditor();
    closeBtn.focus();
  });
  closeBtn.addEventListener('click', () => {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    openBtn.focus();
  });
}

// Render Portfolio Page
function renderPortfolio(): void {
  const main = document.getElementById('main') as HTMLElement;
  const resLabels = ['5 × 6', '10 × 12', '20 × 23', '40 × 45'];
  const resSizes = [8, 4, 2, 1];

  main.innerHTML = `
    <section class="hero-sec" id="hero" data-surface="sodium">
      <div class="grid" style="padding-inline:0;">
        <div class="hero-top-address t-lead reveal-text">
          <div class="fw-600">${esc(DATA.meta.name)}</div>
          <div class="t-small" style="margin-top:6px;">${esc(DATA.meta.roleLine)}</div>
        </div>
        <div class="hero-top-date t-micro tnum">${esc(DATA.meta.location)}</div>
      </div>

      <figure class="hero-display-wrap">
        <canvas class="hero-canvas" id="hero-canvas" aria-hidden="true"></canvas>
        <div class="grid hero-sub-row" style="padding-inline:0;">
          <figcaption class="hero-caption t-micro" id="hero-cycle-caption">${esc(DATA.heroCycle[0].caption)}</figcaption>
        </div>
      </figure>

      <div class="grid hero-main-row" style="padding-inline:0;">
        <div class="col-1-5 hero-portrait-col">
          <figure class="hero-portrait-figure">
            <button type="button" class="portrait-trigger-btn" id="hero-portrait-btn" aria-label="Nik (Ousnik Pradhan) pixel block portrait. Hover, focus or press to reveal the grid-aligned photograph.">
              <canvas class="portrait-canvas" id="hero-portrait" role="img" aria-label="Portrait of Nik (Ousnik Pradhan)"></canvas>
            </button>
            <div class="scrubber-wrap">
              <div class="scrubber-head">
                <label class="t-micro" for="res-scrubber">Grid resolution</label>
                <output class="t-micro tnum" id="res-output" for="res-scrubber">40 × 45</output>
              </div>
              <input class="scrubber-input" type="range" id="res-scrubber" min="0" max="3" step="1" value="3" aria-valuetext="40 × 45">
            </div>
            <figcaption class="t-micro" id="hero-portrait-caption" style="margin-top:8px;">(Hover, focus or press to reveal grid-aligned photo)</figcaption>
          </figure>
        </div>

        <div class="col-7-12 hero-copy-col">
          <h1 class="t-h1 reveal-text" tabindex="-1">${esc(DATA.meta.headline)}</h1>
          <p class="t-lead reveal-text" style="margin-top:20px;">${esc(DATA.meta.subline)}</p>

          <div class="hero-cta-row">
            <button type="button" class="btn-primary t-small" id="hero-see-work-btn"><span>See my work</span></button>
            <a class="btn-primary t-small" href="${esc(DATA.links[0].url)}" target="_blank" rel="noopener noreferrer"><span>GitHub</span></a>
          </div>

          <div class="hero-split-wrap t-small reveal-text" style="margin-top:32px;">
            ${DATA.heroSplit
              .map((line) => {
                const onlyR = !line.left && line.right ? ' only-right' : '';
                return `<div class="split-line${onlyR}"><span>${esc(line.left)}</span><span class="frag-right">${esc(line.right)}</span></div>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    </section>

    <section class="sec" id="numbers" data-surface="ink">
      <h2 class="visually-hidden">Portfolio counts and Kolkata time</h2>
      <div class="grid">
        <p class="col-1-3 t-micro">(Scope)</p>
      </div>
      <div class="grid stats-grid-row">
        <div class="stats-items" id="stats-items"></div>
        <p class="visually-hidden">12 projects and research studies, 12 programming languages, 8 research domains</p>
      </div>
      <div class="grid countdown-block">
        <div class="col-full">
          <p class="t-micro">(${esc(DATA.meta.location)} · IST · UTC+05:30)</p>
          <div id="countdown-wrap"></div>
          <p class="visually-hidden" id="countdown-sr" aria-live="off"></p>
        </div>
      </div>
    </section>

    <section class="sec" id="about" data-surface="sodium">
      <div class="grid">
        <div class="col-1-3">
          <p class="t-micro">(About)</p>
          <figure class="offduty-tile" tabindex="0">
            <div class="offduty-frame">
              <img class="offduty-img" src="${esc(DATA.meta.offdutySrc)}" alt="Nik (Ousnik Pradhan) off the clock">
            </div>
            <figcaption class="t-micro offduty-cap">Off the clock · hover for true colour</figcaption>
          </figure>
        </div>
        <div class="col-5-12">
          <h2 class="t-h2 reveal-text">${esc(DATA.about.motto)}</h2>
          <div class="grid about-paras" style="padding-inline:0;">
            <p class="about-para-1 t-body reveal-text" style="grid-column:1 / -1;">${esc(DATA.about.p1)}</p>
            <p class="about-para-2 t-body reveal-text" style="grid-column:1 / -1;margin-top:24px;">${esc(DATA.about.p2)}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="sec" id="work" data-surface="paper">
      <div class="grid">
        <p class="col-1-3 t-micro">(Featured work)</p>
        <h2 class="col-5-12 t-h2 reveal-text">Three systems with measured benchmarks, baselines and documented caveats.</h2>
      </div>

      <div class="grid featured-work-grid">
        ${DATA.featuredWork
          .map(
            (w) => `
          <article class="featured-card reveal-block" data-track="${esc(w.track)}">
            <div class="featured-card-head">
              <span class="t-micro tnum">${esc(w.code)} · ${esc(w.subtitle)}</span>
              <h3 class="t-lead fw-600" style="margin-top:8px;">${esc(w.title)}</h3>
              <p class="t-body" style="margin-top:12px;">${esc(w.description)}</p>
            </div>
            <div class="featured-card-metrics">
              <p class="t-micro fw-600">${esc(w.scope)}</p>
              <ul class="featured-metrics-list">
                ${w.metrics
                  .map(
                    (m) => `
                  <li class="featured-metric-row">
                    <span class="t-micro">${esc(m.label)}</span>
                    <span class="t-small fw-600 tnum">${esc(m.value)}${
                      m.benchmark ? ` <span class="metric-bench">(${esc(m.benchmark)})</span>` : ''
                    }</span>
                  </li>
                `
                  )
                  .join('')}
              </ul>
            </div>
            <div class="featured-card-foot">
              <p class="t-small featured-takeaway">${esc(w.takeaway)}</p>
              <div style="margin-top:16px;">
                <a class="btn-primary btn-sm t-small" href="${esc(w.link)}" target="_blank" rel="noopener noreferrer"><span>View repository</span></a>
              </div>
            </div>
          </article>
        `
          )
          .join('')}
      </div>

      <div class="grid" style="margin-top:48px;">
        <div class="col-full" id="work-matrix-wrap"></div>
      </div>
    </section>

    <section class="sec" id="more-projects" data-surface="sodium">
      <div class="grid">
        <p class="col-1-3 t-micro">(More projects)</p>
        <div class="col-5-12">
          <h2 class="t-h2 reveal-text">Nine additional systems across hardware, AI, networking and developer tooling.</h2>
        </div>
        <div class="col-full talks-controls">
          <div class="talks-search-row">
            <div class="field-group">
              <label class="t-micro" for="projects-search">Search projects</label>
              <input class="text-input" type="search" id="projects-search" placeholder="Try: Python, laser, vision">
            </div>
            <div class="seg-group" role="group" aria-label="Projects view">
              <button type="button" class="chip-toggle t-small" id="proj-view-cards" aria-pressed="true">(Cards)</button>
              <button type="button" class="chip-toggle t-small" id="proj-view-table" aria-pressed="false">(Table)</button>
            </div>
          </div>
          <div class="track-toggles-wrap" id="projects-tag-toggles" role="group" aria-label="Filter projects by tag"></div>
          <p class="t-micro" id="projects-count" aria-live="polite"></p>
        </div>
        <div class="col-full" id="projects-grid-wrap"></div>
      </div>
    </section>

    <section class="sec" id="research" data-surface="ink">
      <div class="grid">
        <p class="col-1-3 t-micro">(Research &amp; domains)</p>
        <h2 class="col-5-12 t-h2 t-paper reveal-text">Eight domains spanning mathematical foundations, software infrastructure and physical instrumentation.</h2>
      </div>
      <div class="grid tracks-grid" id="tracks-grid"></div>
    </section>

    <section class="sec" id="research-matrix" data-surface="paper">
      <div class="grid">
        <p class="col-1-3 t-micro">(Domain breakdown)</p>
        <div class="col-5-12">
          <h2 class="t-h2 reveal-text">Topics by discipline, or interactive domain map.</h2>
        </div>
        <div class="col-full schedule-controls-inner" style="margin-top:32px;">
          <div class="day-tabs" role="tablist" aria-label="Domain groups" id="domain-group-tabs">
            <button type="button" class="day-tab t-small" role="tab" aria-selected="true" tabindex="0" data-group="all">All (8)</button>
            <button type="button" class="day-tab t-small" role="tab" aria-selected="false" tabindex="-1" data-group="quant-math">Quant &amp; Math</button>
            <button type="button" class="day-tab t-small" role="tab" aria-selected="false" tabindex="-1" data-group="ai-bio">AI &amp; Bio</button>
            <button type="button" class="day-tab t-small" role="tab" aria-selected="false" tabindex="-1" data-group="sys-hw">Systems &amp; HW</button>
          </div>
          <div class="seg-group" role="group" aria-label="Domain display">
            <button type="button" class="chip-toggle t-small" id="domain-view-list" aria-pressed="true">(List)</button>
            <button type="button" class="chip-toggle t-small" id="domain-view-schematic" aria-pressed="false">(Schematic)</button>
          </div>
        </div>
        <div class="col-full" id="domain-matrix-wrap"></div>
      </div>
    </section>

    <section class="sec" id="stack" data-surface="paper" style="border-top:var(--rule);">
      <div class="grid">
        <div class="poster-head-left t-small">
          <div class="t-micro">(Technology stack)</div>
          <div style="margin-top:12px;">12 languages</div>
          <div>Scientific computing</div>
          <div>AI &amp; backend</div>
          <div>Systems, security, hardware</div>
        </div>
        <h2 class="poster-head-right t-h2 reveal-text">Tools and runtimes used across research, systems engineering and embedded hardware.</h2>
      </div>

      <div class="stack-marquee" aria-label="Technology stack ticker">
        <div class="stack-marquee-track" id="stack-marquee-track"></div>
      </div>

      <div class="grid" style="margin-top:48px;">
        <div class="col-full stack-categories-grid" id="stack-categories-grid"></div>
      </div>

      <div class="grid">
        <figure class="col-full">
          <div class="poster-wall-wrap" id="poster-wall"></div>
          <figcaption class="poster-caption t-micro">(Press any woven tile to cycle its palette and weave phase.)</figcaption>
        </figure>
      </div>
    </section>

    <section class="sec" id="principles" data-surface="sodium">
      <div class="grid">
        <p class="col-1-3 t-micro">(Principles)</p>
        <div class="col-5-12">
          <h2 class="t-h2 reveal-text">Engineering principles and honest limitations.</h2>
          <div class="faq-list">
            ${DATA.principles
              .map(
                (item, idx) => `
              <details class="faq-item"${idx === 5 ? ' open' : ''}>
                <summary class="faq-summary t-lead">
                  <span>${esc(item.q)}</span>
                  <span class="faq-icon-plus">${svgPixelIcon('plus', 16)}</span>
                  <span class="faq-icon-minus">${svgPixelIcon('minus', 16)}</span>
                </summary>
                <p class="faq-answer t-body">${esc(item.a)}</p>
              </details>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>

    <section class="sec" id="contact" data-surface="ink">
      <div class="grid">
        <p class="col-1-3 t-micro">(Contact)</p>
        <div class="col-5-12">
          <h2 class="t-h2 t-paper reveal-text">Check the code, inspect the logs, or connect directly.</h2>
          <div class="passes-cta-row">
            <a class="btn-primary t-small" href="${esc(DATA.links[0].url)}" target="_blank" rel="noopener noreferrer"><span>View GitHub</span></a>
            <a class="btn-primary t-small" href="${esc(DATA.links[1].url)}" target="_blank" rel="noopener noreferrer"><span>Connect on LinkedIn</span></a>
          </div>
          <ul class="contact-links-grid">
            ${DATA.links
              .map(
                (l) => `
              <li>
                <a class="contact-link-card" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">
                  <span class="t-micro">${esc(l.label)}</span>
                  <span class="t-small fw-600 u-anim">${esc(l.handle)}</span>
                </a>
              </li>
            `
              )
              .join('')}
          </ul>
        </div>
      </div>
    </section>

    <dialog class="raster-dialog" id="pixel-lab-dialog" aria-labelledby="pixel-lab-title" data-surface="ink">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
        <h2 class="t-lead t-sodium" id="pixel-lab-title">16 × 16 Pixel Sprite Lab</h2>
        <button type="button" class="btn-text t-micro u-anim t-sodium" id="pixel-lab-close">(Close)</button>
      </div>
      <div class="grid badge-layout" style="padding-inline:0;margin-top:24px;">
        <div class="col-1-6">
          <canvas class="badge-editor-canvas" id="badge-canvas" tabindex="0" role="img" aria-label="16 by 16 pixel editor"></canvas>
          <p class="t-micro badge-status t-sodium" id="badge-status" aria-live="polite"></p>
          <div class="palette-group" role="radiogroup" aria-label="Colour palette" id="badge-palette">
            ${BADGE_PALETTE.map(
              (c, idx) =>
                `<button type="button" class="palette-swatch" role="radio" aria-checked="${idx === 3 ? 'true' : 'false'}" aria-label="${idx + 1}: ${esc(c.name)}" data-col="${esc(c.id)}" style="background-color:${c.hex};"></button>`
            ).join('')}
          </div>
          <div class="badge-tools" id="badge-tools">
            <button type="button" class="chip-toggle t-small" data-tool="pen" aria-pressed="true">(Pen)</button>
            <button type="button" class="chip-toggle t-small" data-tool="erase" aria-pressed="false">(Erase)</button>
            <button type="button" class="chip-toggle t-small" data-tool="fill" aria-pressed="false">(Fill)</button>
            <button type="button" class="chip-toggle t-small" data-tool="mirror" aria-pressed="false">(Mirror)</button>
            <button type="button" class="chip-toggle t-small" id="badge-random">(Random)</button>
            <button type="button" class="chip-toggle t-small" id="badge-clear">(Clear)</button>
            <button type="button" class="chip-toggle t-small" id="badge-undo">(Undo)</button>
          </div>
        </div>
        <div class="col-7-12">
          <svg class="badge-preview-svg" id="badge-preview" viewBox="0 0 320 480" shape-rendering="crispEdges" role="img" aria-label="Printable SVG card preview"></svg>
          <div class="field-group badge-name-field">
            <label class="t-micro t-sodium" for="badge-name-input">Card label</label>
            <input class="text-input" type="text" id="badge-name-input" maxlength="22" value="${esc(state.sprite.name)}">
          </div>
          <div class="badge-dl-wrap">
            <button type="button" class="btn-primary t-small" id="badge-dl-btn"><span>(Download SVG)</span></button>
          </div>
        </div>
      </div>
    </dialog>
  `;

  // Wire hero buttons
  document.getElementById('hero-see-work-btn')?.addEventListener('click', () => scrollToSection('work'));

  // Init Hero Portrait (Rule 3)
  const heroPortraitCanvas = document.getElementById('hero-portrait') as HTMLCanvasElement;
  const heroPortraitCtrl = initNikPortraitCanvas(
    heroPortraitCanvas,
    DATA.meta.portraitSrc,
    ['#F3ACF0', '#2370E8', '#0A0A0A', '#FFFFFF'],
    {
      onLoadStatus: (loaded) => {
        const cap = document.getElementById('hero-portrait-caption');
        if (cap && !loaded) {
          cap.textContent = 'Portrait slot: nik-portrait_2657774c.jpg unavailable';
        }
      },
    }
  );

  const scrubber = document.getElementById('res-scrubber') as HTMLInputElement;
  const out = document.getElementById('res-output') as HTMLOutputElement;
  scrubber.addEventListener('input', () => {
    const v = Number(scrubber.value);
    const label = resLabels[v] || '40 × 45';
    out.textContent = label;
    scrubber.setAttribute('aria-valuetext', label);
    heroPortraitCtrl.setBlockSize(resSizes[v] || 1);
  });

  // Fit hero split lines
  const splitWrap = main.querySelector('.hero-split-wrap') as HTMLElement | null;
  const fitHeroSplitLines = () => {
    if (!splitWrap) return;
    const lines = Array.from(splitWrap.querySelectorAll<HTMLElement>('.split-line'));
    if (window.innerWidth < 768) {
      lines.forEach((ln) => ln.classList.remove('is-stacked'));
      return;
    }
    const wrapW = splitWrap.clientWidth;
    lines.forEach((ln) => {
      ln.classList.remove('is-stacked');
      const spans = ln.querySelectorAll('span');
      if (spans.length < 2) return;
      const lw = spans[0].textContent ? spans[0].getBoundingClientRect().width : 0;
      const rw = spans[1].textContent ? spans[1].getBoundingClientRect().width : 0;
      if (lw > 0 && rw > 0 && lw + rw + 24 > wrapW) {
        ln.classList.add('is-stacked');
      }
    });
  };
  fitHeroSplitLines();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fitHeroSplitLines);
  }
  const splitRo = new ResizeObserver(fitHeroSplitLines);
  if (splitWrap) splitRo.observe(splitWrap);
  state.cleanup.push(() => splitRo.disconnect());

  initHeroCanvas();
  initStatsAndClock();
  initPortfolioMatrix();
  initMoreProjects();
  initDomainPanels();
  initDomainMatrix();
  initPosterWallAndStack();
  initPixelLabDialog();
  setupObservers();
}

document.addEventListener('DOMContentLoaded', () => {
  initChrome();
  initTrail();
  renderPortfolio();
});
