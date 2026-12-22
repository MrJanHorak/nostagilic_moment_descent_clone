/** The game's shared look for menus: flight-deck console keys and panels.
 *
 * A key is a dark steel face with a lit status strip on its left edge. The strip's
 * colour says what the key does: amber for the screen's main action, cyan for the
 * rest, red for leaving or destroying something. Panels are quiet steel with a thin
 * edge, so the Kestrel Salvage wordmark stays the one loud thing.
 *
 * Older screens style their buttons inline (and restyle them on hover), so key rules
 * win with !important. Mark a button with `dk-btn` (plus `dk-primary`, `dk-danger`,
 * `dk-quiet`, `dk-sm`, `dk-block`), or put `dk-scope` on a panel to give every button
 * inside it the key look. */

/** Files and sizes: public/fonts/fonts.css. */
export const THEME_FONT = "Rajdhani, Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', system-ui, sans-serif";

export const HEADING_FONT = `'Black Ops One', ${THEME_FONT}`;

const CSS = `
:root {
  --dk-void: #0d0f12; --dk-panel: #14181e; --dk-edge: #475569;
  --dk-key: #171c23; --dk-key-hi: #252d38;
  --dk-cyan: #22d3ee; --dk-amber: #f59e0b; --dk-steel: #64748b; --dk-red: #ff5d55;
  --dk-ink: #eef2f6; --dk-dim: #a3b1c2;
  --dk-font: ${THEME_FONT}; --dk-heading: ${HEADING_FONT};
}
.dk-btn, .dk-scope button:not(.dk-plain) {
  --dk-strip: var(--dk-cyan);
  /* display is not forced: screens hide keys with style.display = 'none'. */
  position: relative !important; display: inline-flex; align-items: center; justify-content: flex-start; gap: 12px;
  box-sizing: border-box; min-height: 44px; margin: 0;
  padding: 10px 18px 10px 26px !important;
  font: 600 15px/1.2 var(--dk-font) !important; letter-spacing: 0.06em !important; text-align: left !important; text-decoration: none !important;
  color: var(--dk-ink) !important; text-shadow: none !important;
  background: linear-gradient(180deg, var(--dk-key-hi), var(--dk-key)) !important;
  border: 1px solid rgba(34, 211, 238, 0.38) !important; border-radius: 3px !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 2px 0 rgba(0, 0, 0, 0.5) !important;
  cursor: pointer; transform: none !important; overflow: hidden;
  transition: border-color 120ms, background 120ms, box-shadow 120ms;
}
/* The lit status strip. */
.dk-btn::before, .dk-scope button:not(.dk-plain)::before {
  content: ''; position: absolute; left: 10px; top: 10px; bottom: 10px; width: 3px; border-radius: 2px;
  background: var(--dk-strip); box-shadow: 0 0 6px var(--dk-strip); opacity: 0.7; transition: opacity 120ms, box-shadow 120ms;
}
.dk-btn:hover:not(:disabled), .dk-scope button:not(.dk-plain):hover:not(:disabled) {
  border-color: var(--dk-strip) !important;
  background: linear-gradient(180deg, #334155, #1f2833) !important;
}
.dk-btn:hover:not(:disabled)::before, .dk-scope button:not(.dk-plain):hover:not(:disabled)::before { opacity: 1; box-shadow: 0 0 10px var(--dk-strip), 0 0 2px #fff; }
.dk-btn:active:not(:disabled), .dk-scope button:not(.dk-plain):active:not(:disabled) {
  box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.6) !important; transform: translateY(1px) !important;
}
.dk-btn:focus-visible, .dk-scope button:not(.dk-plain):focus-visible { outline: 2px solid #fff !important; outline-offset: 3px; }
.dk-btn:disabled, .dk-scope button:not(.dk-plain):disabled { opacity: 0.45; cursor: default; }
[hidden].dk-btn, .dk-scope button[hidden] { display: none !important; }
/* Old shine animations inside legacy buttons. */
.dk-btn > div { display: none !important; }

.dk-btn.dk-primary, .dk-scope button.dk-primary {
  --dk-strip: var(--dk-amber); color: #ffe7c2 !important;
  background: linear-gradient(180deg, #33270f, #1d160a) !important; border-color: rgba(245, 158, 11, 0.55) !important;
}
.dk-btn.dk-primary:hover:not(:disabled), .dk-scope button.dk-primary:hover:not(:disabled) { background: linear-gradient(180deg, #47361a, #2a1f0d) !important; }
.dk-btn.dk-danger, .dk-scope button.dk-danger { --dk-strip: var(--dk-red); border-color: rgba(255, 93, 85, 0.45) !important; }
.dk-btn.dk-danger:hover:not(:disabled), .dk-scope button.dk-danger:hover:not(:disabled) { background: linear-gradient(180deg, #3a1b1b, #241111) !important; }
.dk-btn.dk-quiet, .dk-scope button.dk-quiet {
  background: transparent !important; border-color: transparent !important; box-shadow: none !important; color: var(--dk-dim) !important;
  padding-left: 12px !important; min-height: 36px;
}
.dk-btn.dk-quiet::before, .dk-scope button.dk-quiet::before { display: none; }
.dk-btn.dk-quiet:hover:not(:disabled), .dk-scope button.dk-quiet:hover:not(:disabled) {
  background: transparent !important; color: var(--dk-ink) !important; text-decoration: underline !important; text-underline-offset: 4px;
}
.dk-btn.dk-sm, .dk-scope button.dk-sm { min-height: 34px; padding: 6px 12px 6px 22px !important; font-size: 13px !important; }
.dk-btn.dk-sm::before, .dk-scope button.dk-sm::before { left: 9px; top: 8px; bottom: 8px; }
.dk-btn.dk-block, .dk-scope button.dk-block { width: 100%; }
/* A key can carry a quieter detail on its right: credits, a mode, a modifier. */
.dk-btn .dk-meta { margin-left: auto; padding-left: 14px; font-weight: 400; letter-spacing: 0.02em; font-size: 13px; color: var(--dk-dim); white-space: nowrap; }
.dk-btn.dk-primary .dk-meta { color: #e9c58c; }

.dk-panel {
  box-sizing: border-box; color: var(--dk-ink); font-family: var(--dk-font);
  background: linear-gradient(180deg, rgba(26, 31, 38, 0.96), rgba(13, 15, 18, 0.97));
  border: 1px solid var(--dk-edge); border-radius: 6px;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6), 0 24px 70px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(34, 211, 238, 0.18);
}
@media (prefers-reduced-motion: reduce) {
  .dk-btn, .dk-scope button, .dk-btn::before, .dk-scope button::before { transition: none !important; }
}
`;

/** Add the theme stylesheet once (safe to call from every screen). */
export function installTheme() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function' || !document.head) return;
  if (document.getElementById('kestrel-theme')) return;
  const style = document.createElement('style');
  style.id = 'kestrel-theme';
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** Give a button the key look. @param {HTMLElement} button @param {'primary' | 'danger' | 'quiet' | null} [variant]
 * @param {{small?: boolean, block?: boolean}} [options] @returns {HTMLElement} */
export function styleKey(button, variant = null, { small = false, block = false } = {}) {
  installTheme();
  button.classList.add('dk-btn');
  if (variant) button.classList.add(`dk-${variant}`);
  if (small) button.classList.add('dk-sm');
  if (block) button.classList.add('dk-block');
  return button;
}

/** A key with a label and an optional quieter detail on its right.
 * @param {string} label @param {{id?: string, meta?: string, variant?: 'primary' | 'danger' | 'quiet' | null, onClick?: () => void, small?: boolean, block?: boolean}} [options] */
export function createKey(label, { id, meta, variant = null, onClick, small, block } = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  if (id) button.id = id;
  setKeyLabel(button, label, meta);
  if (onClick) button.addEventListener('click', onClick);
  return /** @type {HTMLButtonElement} */ (styleKey(button, variant, { small, block }));
}

/** The label is the key's accessible name ("HANGAR"), so screen readers and tests find
 * it by that alone; the detail ("330 credits") is shown beside it and offered as the
 * tooltip, unless the key already has one.
 * @param {HTMLElement} button @param {string} label @param {string} [meta] */
export function setKeyLabel(button, label, meta) {
  const text = document.createElement('span'); text.className = 'dk-label'; text.textContent = label;
  const parts = [text];
  if (meta) {
    const detail = document.createElement('span'); detail.className = 'dk-meta'; detail.textContent = meta;
    detail.setAttribute('aria-hidden', 'true');
    parts.push(detail);
    if (!button.title || button.dataset.dkTitle === 'meta') { button.title = meta; button.dataset.dkTitle = 'meta'; }
  }
  button.replaceChildren(...parts);
}
