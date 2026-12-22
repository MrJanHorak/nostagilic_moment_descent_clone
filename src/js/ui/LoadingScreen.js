/** The title card in index.html: visible before any script runs, gone once the menu is
 * drawn behind it. It stays up briefly on a fast machine so it does not just flash by;
 * a click or key press skips that wait. Pages without the card (playtest) are unaffected. */

/** Shortest time on screen, counted from when the page opened. */
export const MIN_SHOWN_MS = 1600;
const FONTS = ["400 20px 'Black Ops One'", '500 20px Rajdhani', '600 20px Rajdhani', '700 20px Rajdhani'];
/** A slow font never holds the game up for longer than this. */
const FONT_WAIT_MS = 3000;

/** @param {number} ms */
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Canvas text (cockpit panel, VR menus) needs its fonts before it is first drawn. */
export async function loadFonts() {
  const fonts = globalThis.document?.fonts;
  if (!fonts) return;
  await Promise.race([Promise.allSettled(FONTS.map(font => fonts.load(font))), wait(FONT_WAIT_MS)]);
}

export default class LoadingScreen {
  constructor() {
    this.root = document.getElementById('loading-screen');
    /** @type {() => void} */ this.skip = () => {};
    this.skipped = new Promise(resolve => { this.skip = () => resolve(undefined); });
    this.root?.addEventListener('pointerdown', this.skip); window.addEventListener('keydown', this.skip);
  }

  /** @param {number} part 0..1 @param {string} label */
  step(part, label) {
    const bar = document.getElementById('loading-bar'), text = document.getElementById('loading-label');
    if (!this.root || !bar || !text) return;
    bar.style.transform = `scaleX(${part})`; bar.parentElement?.setAttribute('aria-valuenow', String(Math.round(part * 100)));
    text.textContent = label;
  }

  /** The game is drawn: uncover it. */
  async finish() {
    const { root } = this;
    if (!root) return;
    this.step(1, 'Ready');
    await Promise.race([wait(Math.max(0, MIN_SHOWN_MS - performance.now())), this.skipped]);
    window.removeEventListener('keydown', this.skip);
    root.classList.add('is-done');
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) root.remove();
    else root.addEventListener('transitionend', event => { if (event.target === root) root.remove(); });
  }

  /** Starting failed: say so instead of loading forever. */
  fail() {
    this.step(1, 'The game could not start. Reload the page, or try another browser.');
    this.root?.classList.add('is-failed'); window.removeEventListener('keydown', this.skip);
  }
}
