import surfacePixels, { PAINT_SIZE, TEXTURE_SIZE, TILE_METRES, paintPixels } from '../core/SurfaceTextures.js';

/** Small pictures of wall finishes, made from the same pixels the game puts on its walls. */

/** @param {HTMLCanvasElement} canvas @param {Uint8Array} pixels bottom row first @param {number} size pixels across the source tile @param {number} tileMetres
 * @param {number} metresWide across the picture @param {number} [tint] multiplies the pixels */
function picture(canvas, pixels, size, tileMetres, metresWide, tint = 0xffffff) {
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  const { width, height } = canvas, image = ctx.createImageData(width, height), step = metresWide / tileMetres * size / width, color = [tint >> 16 & 255, tint >> 8 & 255, tint & 255];
  // Whole tiles start at the edge, as on a wall; a closer look is centred on one.
  const whole = metresWide % tileMetres === 0, inset = whole ? 0 : size / 2 - width * step / 2, rise = whole ? 0 : size / 2 - height * step / 2;
  const wrap = (/** @type {number} */ value) => ((Math.floor(value) % size) + size) % size;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (wrap(rise + (height - 1 - y) * step) * size + wrap(inset + x * step)) * 4, to = (y * width + x) * 4;
    // A lift stands in for the mine's lamps, so dark walls still read on the page.
    for (let c = 0; c < 3; c++) image.data[to + c] = Math.min(255, pixels[from + c] * color[c] / 255 * 1.25 + 8);
    image.data[to + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

/** @param {HTMLCanvasElement} canvas @param {import('../levelDocument.js').BuiltInPattern} pattern @param {number} color */
export function builtInPicture(canvas, pattern, color) { picture(canvas, surfacePixels(pattern === 'plain' ? 'rock' : pattern).color, TEXTURE_SIZE, TILE_METRES, 6, color); }

/** @param {HTMLCanvasElement} canvas @param {import('./PatternShelf.js').Drawing} drawing @param {number} wall @param {number} [metresWide] */
export function drawnPicture(canvas, drawing, wall, metresWide = drawing.size) {
  picture(canvas, paintPixels(/** @type {any} */ (drawing), wall).color, PAINT_SIZE, drawing.size, metresWide);
}
