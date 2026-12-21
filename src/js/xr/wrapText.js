/** Word-wrap `text` into at most `lines` lines that fit `width`.
 * @param {CanvasRenderingContext2D} ctx @param {string} text @param {number} width @param {number} lines */
export function wrapText(ctx, text, width, lines) {
  /** @type {string[]} */ const out = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) { line = next; continue; }
    out.push(line); line = word;
    if (out.length === lines) break;
  }
  if (line && out.length < lines) out.push(line);
  else if (line && out.length === lines) out[lines - 1] = `${out[lines - 1].replace(/\s*\S*$/, '')} …`;
  return out;
}
