import { STARTER_WORLDS, worldPicture, worldSummary } from './StarterWorlds.js';
import { createDocument } from './EditorDocument.js';

/** The first thing a level author sees: continue, take a starter world, or start empty. */

/** @typedef {{ name: string, detail: string, document: import('../levelDocument.js').LevelDocument }} Draft */
/** @typedef {{ draft: () => Draft | null, saved: () => { key: string, name: string }[],
 *   resume: () => void, starter: (world: import('./StarterWorlds.js').StarterWorld) => void, blank: () => void,
 *   example: (key: 'sample' | 'deepworks') => void, importFile: () => void, open: (key: string) => void }} StartActions */

/** @param {string} tag @param {string} className @param {string} [text] */
function node(tag, className, text = '') { const value = document.createElement(tag); value.className = className; value.textContent = text; return value; }

export default class StartScreen {
  /** @param {StartActions} actions */
  constructor(actions) {
    this.actions = actions;
    this.root = document.createElement('dialog'); this.root.id = 'start-screen'; this.root.setAttribute('aria-labelledby', 'start-title');
    document.body.append(this.root);
  }
  get open() { return this.root.open; }
  close() { if (this.root.open) this.root.close(); }

  show() {
    const { actions } = this;
    const run = (/** @type {() => void} */ action) => () => { this.close(); action(); };
    /** @param {string} name @param {string} facts @param {string} about @param {import('../levelDocument.js').LevelDocument} picture @param {() => void} action @param {string} [className] */
    const card = (name, facts, about, picture, action, className = '') => {
      const button = document.createElement('button'); button.type = 'button'; button.className = `start-card ${className}`; button.setAttribute('aria-label', name);
      const art = node('span', 'start-art'); art.innerHTML = worldPicture(picture); // Drawn from numbers only; no text of the level's enters it.
      button.append(art, node('strong', '', name), node('span', 'start-facts', facts), node('span', 'start-about', about)); button.onclick = run(action); return button;
    };
    const head = node('header', 'start-head'), title = node('h2', '', 'Build a mine'); title.id = 'start-title';
    const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close'; close.onclick = () => this.close();
    const words = node('div', ''); words.append(title, node('p', '', 'Pick a starter world. Each one already works, so you can fly it first and then change or add whatever you like.')); head.append(words, close);

    const grid = node('div', 'start-grid'), draft = actions.draft();
    if (draft) grid.append(card(`Continue: ${draft.name}`, draft.detail, 'Your unfinished mine, just as you left it.', draft.document, actions.resume, 'start-continue'));
    for (const world of STARTER_WORLDS) grid.append(card(world.name, worldSummary(world.document), world.about, world.document, () => actions.starter(world)));
    grid.append(card('Empty room', worldSummary(createDocument()), 'Start from scratch with one room, a start and an exit.', createDocument(), actions.blank));

    const more = node('div', 'start-more');
    /** @param {string} label @param {[string, () => void][]} entries */
    const row = (label, entries) => { const line = node('p', ''); line.append(node('span', '', label)); for (const [text, action] of entries) { const button = document.createElement('button'); button.type = 'button'; button.textContent = text; button.onclick = run(action); line.append(button); } more.append(line); };
    const saved = actions.saved();
    if (saved.length) row('My Levels', saved.map(level => [level.name, () => actions.open(level.key)]));
    row('Look inside a mission', [['Signal Breach', () => actions.example('sample')], ['Asterion Deepworks', () => actions.example('deepworks')]]);
    row('From a file', [['Import JSON', actions.importFile]]);
    const key = node('p', 'start-key'); key.append(node('i', 'pin-start'), 'start', node('i', 'pin-exit'), 'exit');
    this.root.replaceChildren(head, grid, key, more);
    if (!this.root.open) this.root.showModal();
    const first = grid.querySelector('button'); if (first) first.focus();
  }
}
