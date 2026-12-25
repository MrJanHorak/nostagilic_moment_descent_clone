/** The mines' surfaces, painted in code: cut rock, worn plating, muddy decks, chipped
 * hazard paint, cracked lava and rippling water. No image files and nothing random, so
 * every player sees the same walls. Pixels are made once per page and shared by worlds.
 *
 * One tile covers TILE_METRES and repeats without a seam. The first pixel row is the
 * bottom of a wall, so stains run towards row 0. Colors multiply the wall's own color. */

/** @typedef {'rock' | 'panels' | 'grid' | 'hazard' | 'lava' | 'water'} Finish */
/** @typedef {{ color: Uint8Array, height: Uint8Array | null }} Pixels */

export const TILE_METRES = 8;
export const TEXTURE_SIZE = 512;
const N = TEXTURE_SIZE, METRE = N / TILE_METRES;

/** @param {number} x @param {number} y @param {number} seed 0..1 */
function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;
const clamp = (/** @type {number} */ v) => Math.min(1, Math.max(0, v));
const smooth = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ v) => { const t = clamp((v - from) / (to - from)); return t * t * (3 - 2 * t); };

/** Layered soft noise, 0..1, repeating with the tile. @param {number} cells across the tile @param {number} octaves @param {number} seed */
function clouds(cells, octaves, seed) {
  const field = new Float32Array(N * N); let total = 0;
  for (let octave = 0, strength = 1, count = cells; octave < octaves; octave++, strength /= 2, count *= 2) {
    total += strength;
    const lattice = new Float32Array(count * count);
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) lattice[y * count + x] = hash(x, y, seed + octave);
    for (let y = 0; y < N; y++) {
      const v = y * count / N, y0 = Math.floor(v), ty = (v - y0) ** 2 * (3 - 2 * (v - y0)), top = y0 * count, below = ((y0 + 1) % count) * count;
      for (let x = 0; x < N; x++) {
        const u = x * count / N, x0 = Math.floor(u), x1 = (x0 + 1) % count, tx = (u - x0) ** 2 * (3 - 2 * (u - x0));
        field[y * N + x] += strength * mix(mix(lattice[top + x0], lattice[top + x1], tx), mix(lattice[below + x0], lattice[below + x1], tx), ty);
      }
    }
  }
  for (let i = 0; i < field.length; i++) field[i] /= total;
  return field;
}

/** Broken ground: which piece each pixel is on, how far it is from the crack beside it
 * (in cells), and the tilted face of the piece. @param {number} cells @param {number} seed @param {Float32Array} warp */
function shards(cells, seed, warp) {
  const crack = new Float32Array(N * N), face = new Float32Array(N * N), tone = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, bend = (warp[i] - 0.5) * 0.9, u = x * cells / N + bend, v = y * cells / N - bend, cx = Math.floor(u), cy = Math.floor(v);
    let first = 9, second = 9, px = 0, py = 0, dx = 0, dy = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const gx = ((cx + ox) % cells + cells) % cells, gy = ((cy + oy) % cells + cells) % cells;
      const ex = cx + ox + hash(gx, gy, seed) - u, ey = cy + oy + hash(gx, gy, seed + 1) - v, distance = Math.hypot(ex, ey);
      if (distance < first) { second = first; first = distance; px = gx; py = gy; dx = ex; dy = ey; } else if (distance < second) second = distance;
    }
    crack[i] = second - first; tone[i] = hash(px, py, seed + 2);
    face[i] = 0.5 + dx * (hash(px, py, seed + 3) - 0.5) + dy * (hash(px, py, seed + 4) - 0.5) + (tone[i] - 0.5) * 0.3;
  }
  return { crack, face, tone };
}

/** Noise used by several finishes, made on first use. */
const shared = /** @type {{ broad?: Float32Array, fine?: Float32Array, rock?: { height: Float32Array, shade: Float32Array } }} */ ({});
const broad = () => (shared.broad ??= clouds(4, 5, 11));
const fine = () => (shared.fine ??= clouds(32, 3, 47));

/** Light from above on a height map, 1 for flat ground. @param {Float32Array} height @param {number} strength */
function relief(height, strength) {
  const light = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const up = height[((y + 1) % N) * N + x] - height[((y + N - 1) % N) * N + x], across = height[y * N + (x + 1) % N] - height[y * N + (x + N - 1) % N];
    light[y * N + x] = Math.min(1.35, Math.max(0.5, 1 - (up * 0.8 - across * 0.4) * strength));
  }
  return light;
}

/** Hewn rock: large facets broken into smaller ones, with dark cracks. */
function rock() {
  if (shared.rock) return shared.rock;
  const large = shards(5, 101, broad()), small = shards(13, 211, broad()), rough = fine(), height = new Float32Array(N * N), shade = new Float32Array(N * N);
  for (let i = 0; i < height.length; i++) {
    height[i] = clamp(large.face[i] * 0.62 + small.face[i] * 0.3 + rough[i] * 0.12 - 0.12 * (1 - smooth(0, 0.07, large.crack[i])) - 0.05 * (1 - smooth(0, 0.08, small.crack[i])));
  }
  const light = relief(height, 9);
  for (let i = 0; i < shade.length; i++) {
    shade[i] = 1.28 * light[i] * mix(0.66, 1, large.tone[i] * 0.4 + small.tone[i] * 0.25 + rough[i] * 0.35) * mix(0.5, 1, smooth(0, 0.06, large.crack[i])) * mix(0.78, 1, smooth(0, 0.07, small.crack[i]));
  }
  return (shared.rock = { height, shade });
}

/** Wall plates in metres: left, bottom, width, height. Together they fill the tile. `true` marks a plate that has come off. @type {[number, number, number, number, boolean?][]} */
const PLATES = [
  [0, 0, 3, 2], [3, 0, 2, 2], [5, 0, 3, 2], [0, 2, 2, 2], [2, 2, 3, 2, true], [5, 2, 3, 2],
  [0, 4, 4, 2], [4, 4, 2, 2], [6, 4, 2, 2], [0, 6, 2, 2], [2, 6, 3, 2], [5, 6, 3, 2],
];

/** @param {Finish} finish @returns {Pixels} */
function draw(finish) {
  const color = new Uint8Array(N * N * 4), height = new Float32Array(N * N), wide = broad(), rough = fine();
  /** @param {number} i @param {number} r @param {number} g @param {number} b 0..1 */
  const put = (i, r, g, b) => { color[i * 4] = clamp(r) * 255; color[i * 4 + 1] = clamp(g) * 255; color[i * 4 + 2] = clamp(b) * 255; color[i * 4 + 3] = 255; };
  /** A shade of grey stained with rust. @param {number} i @param {number} shade @param {number} rust */
  const metal = (i, shade, rust) => put(i, shade * mix(1, 1.08, rust), shade * mix(1, 0.62, rust), shade * mix(1, 0.36, rust));

  if (finish === 'rock') {
    const stone = rock();
    for (let i = 0; i < height.length; i++) {
      // Ore and iron stains wander through the stone.
      const stain = smooth(0.52, 0.68, wide[i]) * 0.55, shade = stone.shade[i]; height[i] = stone.height[i];
      put(i, shade * mix(0.97, 1.05, stain), shade * mix(0.95, 0.8, stain), shade * mix(0.93, 0.62, stain));
    }
  } else if (finish === 'panels') {
    const stone = rock();
    for (const [index, [left, bottom, width, tall, missing]] of PLATES.entries()) {
      const w = width * METRE, h = tall * METRE, tone = 0.84 + hash(index, 3, 7) * 0.16;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (bottom * METRE + y) * N + left * METRE + x;
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y), wear = wide[i], grain = rough[i];
        // A plate torn off leaves a ragged rim; elsewhere the metal is eaten through where it is weakest.
        const gone = missing ? edge - 4 - smooth(0.35, 0.65, wear) * 26 - grain * 8 : (wear * 0.7 + grain * 0.3 - 0.665) * 260;
        if (gone > 0) {
          // Bare rock behind, in the shadow of the metal round it.
          const depth = smooth(0, 9, gone);
          put(i, stone.shade[i] * mix(0.22, 0.94, depth), stone.shade[i] * mix(0.2, 0.86, depth), stone.shade[i] * mix(0.18, 0.78, depth)); height[i] = stone.height[i] * 0.4; continue;
        }
        let shade = tone + (grain - 0.5) * 0.16, level = 0.75, rust = smooth(0.56, 0.72, wear * 0.75 + grain * 0.25);
        // Rivets along the rim, each trailing a rusty streak.
        const alongX = ((x + 16) % 32) - 16, rivetX = Math.abs(alongX), rowY = Math.min(Math.abs(y - 9), Math.abs(y - (h - 10)));
        const rivet = Math.hypot(rivetX, rowY), column = Math.floor((x + 16) / 32), run = 10 + hash(column, index, 19) * 70, below = h - 10 - y;
        if (below > 0 && below < run && rivetX < 3) rust = Math.max(rust, (1 - below / run) * (1 - rivetX / 3) * 0.9);
        shade *= 1 - 0.32 * smooth(0.42, 0.7, wide[((bottom * METRE + y >> 2) * N + (left * METRE + x + 97) % N)]); // soot, stretched into long runs
        if (rivet < 3.2 && x > 5 && x < w - 5) { shade = rivet < 1.6 ? 0.95 : 0.42; level = 0.95; }
        if (edge < 2) { shade = 0.16; level = 0.1; } else if (edge < 4) { shade = Math.max(shade, 0.92) - rust * 0.3; level = 0.85; }
        // Long shallow scratches.
        if (grain > 0.62 && (x * 3 + y + index * 31) % 97 < 1.5 && edge > 10) shade += 0.16;
        metal(i, shade * mix(1, 0.8, rust), rust); height[i] = level + (grain - 0.5) * 0.1 - rust * 0.05;
      }
    }
  } else if (finish === 'grid') {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, mx = x % METRE, my = y % METRE, edge = Math.min(mx, my, METRE - 1 - mx, METRE - 1 - my), grain = rough[i];
      const plate = hash(Math.floor(x / METRE), Math.floor(y / METRE), 29), rust = smooth(0.6, 0.74, wide[(y * N + (x + 211) % N)]);
      // Raised tread: short bars, turned on every other cell.
      const cellX = Math.floor(x / 8), cellY = Math.floor(y / 8), lx = x % 8 - 3.5, ly = y % 8 - 3.5, turned = (cellX + cellY) % 2 ? lx + ly : lx - ly, across = (cellX + cellY) % 2 ? lx - ly : lx + ly;
      const tread = Math.abs(turned) < 1.5 && Math.abs(across) < 5 ? 1 : 0;
      let shade = 0.76 + plate * 0.16 + (grain - 0.5) * 0.14 + tread * 0.2, level = 0.55 + tread * 0.25;
      if (edge < 2) { shade = 0.14; level = 0.1; } else if (edge < 3.5) shade = 0.88;
      // Mud and rock dust, thickest in broad drifts; it fills the tread.
      const mud = smooth(0.47, 0.63, wide[i] + (grain - 0.5) * 0.25);
      metal(i, shade * mix(1, 0.78, rust), rust);
      const dirt = 0.5 + grain * 0.36;
      put(i, mix(color[i * 4] / 255, dirt * 1.12, mud * 0.85), mix(color[i * 4 + 1] / 255, dirt * 0.95, mud * 0.85), mix(color[i * 4 + 2] / 255, dirt * 0.76, mud * 0.85));
      height[i] = mix(level, 0.7 + grain * 0.2, mud * 0.85);
    }
  } else if (finish === 'hazard') {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, dark = (x + y) % (METRE * 2) < METRE * 0.875, grain = rough[i], chip = smooth(0.6, 0.66, wide[i] * 0.55 + grain * 0.45);
      const shade = (dark ? 0.2 : 0.97) + (grain - 0.5) * 0.12, grime = 1 - 0.3 * smooth(0.45, 0.7, wide[(y >> 2) * N + x]);
      metal(i, mix(shade, 0.46, chip) * grime, chip * 0.6); height[i] = mix(0.8, 0.45, chip) + grain * 0.1;
    }
  } else if (finish === 'lava') {
    const large = shards(6, 307, wide), small = shards(15, 401, wide);
    for (let i = 0; i < height.length; i++) {
      // Wide glowing seams between plates of crust, hair cracks across them, hot spots where the crust is thin.
      const seam = 1 - smooth(0.02, 0.3 * mix(0.4, 1.3, wide[i]), large.crack[i]), hair = (1 - smooth(0, 0.1, small.crack[i])) * 0.55, thin = smooth(0.62, 0.82, wide[i]) * 0.6;
      const heat = clamp(Math.max(seam, hair * smooth(0.36, 0.62, wide[i]), thin) + (rough[i] - 0.5) * 0.2), crust = 0.05 + small.tone[i] * 0.05 + rough[i] * 0.05;
      put(i, crust + smooth(0.05, 0.5, heat) * 0.95, crust * 0.7 + smooth(0.3, 1, heat) * 0.74, crust * 0.6 + smooth(0.75, 1.1, heat) * 0.5); height[i] = 1 - heat;
    }
  } else {
    const web = shards(9, 503, wide), ripple = shards(17, 601, wide);
    for (let i = 0; i < height.length; i++) {
      // Light gathered into a net of thin bright lines over deep water.
      const net = (1 - smooth(0, 0.22, web.crack[i])) ** 2 * 0.7 + (1 - smooth(0, 0.2, ripple.crack[i])) ** 2 * 0.28, deep = 0.2 + wide[i] * 0.34;
      put(i, deep * 0.55 + net * 0.8, deep * 0.95 + net * 0.95, deep * 1.1 + net); height[i] = clamp(web.crack[i] * 0.7 + rough[i] * 0.3);
    }
  }
  if (finish === 'lava' || finish === 'water') return { color, height: null };
  const bumps = new Uint8Array(N * N * 4);
  for (let i = 0; i < height.length; i++) { const v = clamp(height[i]) * 255; bumps[i * 4] = bumps[i * 4 + 1] = bumps[i * 4 + 2] = v; bumps[i * 4 + 3] = 255; }
  return { color, height: bumps };
}

/** @type {Map<Finish, Pixels>} */ const drawn = new Map();
/** @param {Finish} finish @returns {Pixels} */
export default function surfacePixels(finish) {
  let pixels = drawn.get(finish);
  if (!pixels) { pixels = draw(finish); drawn.set(finish, pixels); }
  return pixels;
}

/** Drawn patterns are painted at this size: 16 pixels to a cell. */
export const PAINT_SIZE = 256;
/** @type {Map<string, { color: Uint8Array, glow: Uint8Array | null }>} */ const paints = new Map();

/** An author's pattern as worn paint: the wall's colour shows through cell 0, the paint is
 * grimy and chipped like the mine's own hazard stripes, and glowing cells are lit from inside.
 * @param {import('../levelDocument.js').PatternDocument} pattern @param {number} wall the wall's own colour
 * @returns {{ color: Uint8Array, glow: Uint8Array | null }} */
export function paintPixels(pattern, wall) {
  const key = JSON.stringify([pattern.size, pattern.colors, pattern.glow, pattern.tile, wall]), known = paints.get(key); if (known) return known;
  const S = PAINT_SIZE, cells = pattern.tile.length, cell = S / cells, step = N / S, color = new Uint8Array(S * S * 4), lit = new Set(pattern.glow ?? []), glow = lit.size ? new Uint8Array(S * S * 4) : null;
  const wide = broad(), rough = fine(), palette = [wall, ...pattern.colors].map(hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255]);
  // The first pixel row is the bottom of the wall; the first row of the tile is its top.
  const at = (/** @type {number} */ x, /** @type {number} */ y) => Number(pattern.tile[cells - 1 - ((y % cells) + cells) % cells][((x % cells) + cells) % cells]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, n = y * step * N + x * step, cx = Math.floor(x / cell), cy = Math.floor(y / cell), index = at(cx, cy), px = x % cell, py = y % cell;
    // Paint stops a little raggedly where two colours meet.
    const beside = px < 1 && at(cx - 1, cy) !== index || px >= cell - 1 && at(cx + 1, cy) !== index || py < 1 && at(cx, cy - 1) !== index || py >= cell - 1 && at(cx, cy + 1) !== index;
    const grain = rough[n], glows = lit.has(index), chip = index && !glows ? smooth(0.655, 0.7, wide[n] * 0.55 + grain * 0.45) : 0;
    const shade = (0.94 + (grain - 0.5) * 0.24) * (1 - 0.24 * smooth(0.45, 0.72, wide[n])) * (beside && !glows ? 0.72 : 1), paint = palette[index], bare = palette[0];
    for (let c = 0; c < 3; c++) color[i + c] = Math.min(255, mix(paint[c], bare[c] * 0.62, chip) * (glows ? 1 : shade));
    color[i + 3] = 255;
    if (glow) { for (let c = 0; c < 3; c++) glow[i + c] = glows ? paint[c] * (beside ? 0.7 : 1) : 0; glow[i + 3] = 255; }
  }
  const pixels = { color, glow };
  if (paints.size >= 24) paints.delete(/** @type {string} */ (paints.keys().next().value));
  paints.set(key, pixels); return pixels;
}

/** Paint every finish ahead of time, one per turn so the page stays responsive;
 * otherwise the first mine to use one waits for it. */
export function warmSurfaces() {
  const waiting = /** @type {Finish[]} */ (['rock', 'panels', 'grid', 'hazard', 'lava', 'water']);
  const next = () => { const finish = waiting.shift(); if (!finish) return; surfacePixels(finish); setTimeout(next, 0); };
  setTimeout(next, 0);
}
