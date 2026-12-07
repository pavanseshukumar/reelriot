// Renders the ReelRiot app icons from simple shapes (no image editor needed).
// Run: npm run icons
//
// Design: a tilted coral clapperboard, clapper open, on the dark Night Show ground, with pastel
// confetti around it. Coordinates are on a 1024 × 1024 canvas and scaled to each output size.
// Every edge is anti-aliased from signed distances, so the PNGs stay crisp at any size.

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const OUT = path.resolve(process.env.ICON_OUT ?? 'assets/images');

const BG = '#0E0B14';
const GLOW = '#251B33';
const CORAL = '#FF6F59';
const CORAL_DEEP = '#E2543F';
const CREAM = '#FFF3E6';
const INK = '#2A2035';

/**
 * Board: centre and tilt on the canvas; the rest is in the board's own frame (origin at the
 * centre of the slate body, y down). The band is the striped stick fixed on top of the slate;
 * the arm is the hinged stick, opened by `open` degrees about the band's top-left corner.
 */
const B = { x: 520, y: 676, tilt: -8, w: 540, bodyH: 330, stickH: 84, gap: 12, open: 24, stripe: 124 };

/** Confetti: [kind, x, y, w, h, angle, colour]. Circles use w as the radius. */
const CONFETTI = [
  ['rect', 842, 250, 78, 30, 34, '#C9B8FF'],
  ['dot', 900, 476, 19, 0, 0, '#FFE79A'],
  ['rect', 170, 880, 70, 28, -26, '#A8EBC9'],
  ['dot', 122, 560, 17, 0, 0, '#A9D8FF'],
  ['rect', 868, 868, 54, 24, 62, '#FFB3D1'],
  ['dot', 190, 250, 13, 0, 0, '#FFB3D1'],
];

// ── geometry (signed distance: negative inside) ────────────────────────────

const circle = (px, py, cx, cy, r) => Math.hypot(px - cx, py - cy) - r;

function roundRect(px, py, cx, cy, w, h, r, deg = 0) {
  const a = (-deg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const x = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) - (w / 2 - r);
  const y = Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) - (h / 2 - r);
  return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - r;
}

/** Rotates (px, py) by -deg about (cx, cy): maps a canvas point into a rotated frame. */
function unrotate(px, py, cx, cy, deg) {
  const a = (-deg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** Diagonal stripes: negative on the cream stripes, positive on the ink ones. */
function stripes(x, y) {
  const n = (x + y * 0.75) / 1.25; // distance along the stripe normal
  const p = B.stripe;
  const m = (((n % p) + p) % p) - p / 2;
  return Math.abs(m) - p / 4;
}

/** The board's parts, as signed distances, for a canvas point. */
function board(px, py) {
  const [x, y] = unrotate(px, py, B.x, B.y, B.tilt).map((v, k) => v - (k ? B.y : B.x));
  const top = -B.bodyH / 2;
  const body = roundRect(x, y, 0, 0, B.w, B.bodyH, 34);
  const bandY = top - B.gap - B.stickH / 2;
  const band = roundRect(x, y, 0, bandY, B.w, B.stickH, 12);
  // the arm sits on the band when closed; open it about the hinge at the band's top-left
  const hx = -B.w / 2;
  const hy = bandY - B.stickH / 2;
  const [ax, ay] = unrotate(x, y, hx, hy, -B.open);
  const armY = hy - B.gap / 2 - B.stickH / 2;
  const arm = roundRect(ax, ay, 0, armY, B.w, B.stickH, 12);
  // slate fields: two ruled lines and a divider, cut into the body
  const lines = Math.min(
    roundRect(x, y, 0, -30, B.w - 90, 10, 5),
    roundRect(x, y, 0, 60, B.w - 90, 10, 5),
    roundRect(x, y, 10, 105, 10, 80, 5),
  );
  return {
    body,
    band,
    arm,
    bandStripe: stripes(x, y - bandY),
    armStripe: stripes(ax, ay - armY),
    lines,
    hinge: circle(x, y, hx + 34, hy - 2, 16),
  };
}

function confetti(px, py, [kind, x, y, w, h, deg]) {
  return kind === 'dot' ? circle(px, py, x, y, w) : roundRect(px, py, x, y, w, h, h / 2, deg);
}

// ── painting ───────────────────────────────────────────────────────────────

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** Coverage from a signed distance in canvas units; `soft` widens the edge (for shadows). */
const cover = (d, px1, soft = 0) => Math.min(1, Math.max(0, 0.5 - d / (px1 + soft)));

function over(dst, rgb, a) {
  for (let i = 0; i < 3; i++) dst[i] = dst[i] * (1 - a) + rgb[i] * a;
  dst[3] = dst[3] + a * (1 - dst[3]);
}

/** A striped stick: cream and ink stripes; in mono the ink stripes are cut out. */
function stick(c, shape, stripe, u, mono) {
  const a = cover(shape, u);
  if (!a) return;
  const cream = cover(stripe, u);
  if (mono) {
    over(c, [255, 255, 255], a * cream);
    return;
  }
  const ink = hex(INK);
  const cr = hex(CREAM);
  over(c, ink.map((v, k) => v + (cr[k] - v) * cream), a);
}

/**
 * Renders one image.
 * layers: 'full' (ground + art), 'art' (art only, transparent), 'ground' (ground only), 'mono' (white art).
 * fit scales the art about the centre (Android keeps it inside the adaptive-icon safe zone).
 */
function render(size, layers, fit = 1) {
  const png = new PNG({ width: size, height: size });
  const unit = 1024 / size; // canvas units per pixel
  const ground = layers === 'full' || layers === 'ground';
  const art = layers !== 'ground';
  const mono = layers === 'mono';
  const white = [255, 255, 255];

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      // pixel centre in canvas units, with the art scaled about the middle
      const cx = (i + 0.5) * unit;
      const cy = (j + 0.5) * unit;
      const px = 512 + (cx - 512) / fit;
      const py = 512 + (cy - 512) / fit;
      const u = unit / fit;
      const c = [0, 0, 0, 0];

      if (ground) {
        const t = Math.min(1, Math.hypot(cx - 512, cy - 470) / 640);
        const g = hex(GLOW);
        const b = hex(BG);
        over(c, g.map((v, k) => v + (b[k] - v) * t), 1);
      }

      if (art) {
        const p = board(px, py);
        if (!mono) {
          // soft shadow under the board
          const s = board(px - 14, py - 26);
          over(c, [0, 0, 0], 0.45 * cover(Math.min(s.body, s.band, s.arm), u, 60));
        }
        for (const piece of CONFETTI) {
          over(c, mono ? white : hex(piece[6]), cover(confetti(px, py, piece), u));
        }
        if (mono) {
          over(c, white, cover(Math.max(p.body, -p.lines), u));
        } else {
          over(c, hex(CORAL), cover(p.body, u));
          over(c, hex(CORAL_DEEP), cover(Math.max(p.lines, p.body), u));
        }
        stick(c, p.band, p.bandStripe, u, mono);
        stick(c, p.arm, p.armStripe, u, mono);
        over(c, mono ? white : hex(CORAL), cover(p.hinge, u));
      }

      const o = (j * size + i) * 4;
      const a = c[3];
      png.data[o] = Math.round(a ? c[0] : 0);
      png.data[o + 1] = Math.round(a ? c[1] : 0);
      png.data[o + 2] = Math.round(a ? c[2] : 0);
      png.data[o + 3] = Math.round(a * 255);
    }
  }
  return PNG.sync.write(png);
}

const outputs = [
  ['icon.png', 1024, 'full', 1],
  ['android-icon-foreground.png', 1024, 'art', 0.72],
  ['android-icon-background.png', 1024, 'ground', 1],
  ['android-icon-monochrome.png', 1024, 'mono', 0.72],
  ['favicon.png', 48, 'full', 1],
];

for (const [name, size, layers, fit] of outputs) {
  fs.writeFileSync(path.join(OUT, name), render(size, layers, fit));
  console.log(`wrote assets/images/${name} (${size}px)`);
}
