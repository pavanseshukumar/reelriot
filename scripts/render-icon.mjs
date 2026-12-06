// Renders the ReelRiot app icons from simple shapes (no image editor needed).
// Run: npm run icons
//
// Design: a tilted coral film reel on the dark Night Show ground, with pastel confetti around it.
// Coordinates are on a 1024 × 1024 canvas and scaled to each output size. Every edge is
// anti-aliased from signed distances, so the PNGs stay crisp at any size.

import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const OUT = path.resolve(process.env.ICON_OUT ?? 'assets/images');

const BG = '#0E0B14';
const GLOW = '#251B33';
const CORAL = '#FF6F59';
const CORAL_DEEP = '#E2543F';

/** Reel: centre, radius, hole layout, tilt. */
const REEL = { x: 512, y: 520, r: 300, holeAt: 168, holeR: 74, hubR: 36, tilt: -14 };

/** Confetti: [kind, x, y, w, h, angle, colour]. Circles use w as the radius. */
const CONFETTI = [
  ['rect', 812, 214, 78, 30, 34, '#C9B8FF'],
  ['dot', 884, 400, 19, 0, 0, '#FFE79A'],
  ['rect', 206, 828, 70, 28, -26, '#A8EBC9'],
  ['dot', 150, 618, 17, 0, 0, '#A9D8FF'],
  ['rect', 786, 846, 54, 24, 62, '#FFB3D1'],
  ['dot', 236, 214, 13, 0, 0, '#FFB3D1'],
];

// ── geometry (signed distance: negative inside) ────────────────────────────

const circle = (px, py, cx, cy, r) => Math.hypot(px - cx, py - cy) - r;

function roundRect(px, py, cx, cy, w, h, r, deg) {
  const a = (-deg * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const x = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) - (w / 2 - r);
  const y = Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) - (h / 2 - r);
  return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - r;
}

/** The reel: a disc with five holes and a hub punched out. */
function reel(px, py, { x, y, r, holeAt, holeR, hubR, tilt }) {
  let d = circle(px, py, x, y, r);
  for (let i = 0; i < 5; i++) {
    const a = ((tilt + i * 72 - 90) * Math.PI) / 180;
    d = Math.max(d, -circle(px, py, x + Math.cos(a) * holeAt, y + Math.sin(a) * holeAt, holeR));
  }
  return Math.max(d, -circle(px, py, x, y, hubR));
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
        if (!mono) {
          // soft shadow under the reel
          over(c, [0, 0, 0], 0.45 * cover(circle(px, py, REEL.x + 14, REEL.y + 26, REEL.r), u, 60));
        }
        for (const piece of CONFETTI) {
          over(c, mono ? [255, 255, 255] : hex(piece[6]), cover(confetti(px, py, piece), u));
        }
        const d = reel(px, py, REEL);
        over(c, mono ? [255, 255, 255] : hex(CORAL), cover(d, u));
        if (!mono) {
          // a thin inner rim, so the reel reads as a flanged spool rather than a flat disc
          const rim = Math.max(Math.abs(circle(px, py, REEL.x, REEL.y, REEL.r - 30)) - 4, d);
          over(c, hex(CORAL_DEEP), cover(rim, u));
        }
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
