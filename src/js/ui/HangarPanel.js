/** The hangar screen: SHIPS (buy and choose hulls), WORKSHOP (buy and fit parts),
 * PAINT (name and paint each ship) and ENGINEERING (upgrades for every ship). A
 * turntable preview shows the ship being looked at. Opens on top of the current
 * screen and closes back to it. */
import * as THREE from 'three';
import { MAX_LEVEL, UPGRADES } from '../core/Hangar.js';
import { CANOPIES, EMBLEMS, HULLS, PAINTS, PARTS, PATTERNS, SLOT_LABELS, SLOT_TYPES, TRAILS, cleanLook, fitProblems, hull, part, powerUsed, shipStats } from '../core/ShipCatalog.js';
import { buildHull } from '../entities/meshBuilders/HullMeshBuilder.js';
import disposeObject from '../utils/disposeObject.js';
import { installTheme } from './Theme.js';

/** @typedef {import('../core/ShipCatalog.js').HullId} HullId */
/** @typedef {import('../core/ShipCatalog.js').Fit} Fit */
/** @typedef {import('../core/ShipCatalog.js').Look} Look */
/** @typedef {'ships' | 'workshop' | 'paint' | 'engineering'} Tab */

const TABS = /** @type {const} */ ([['ships', 'SHIPS'], ['workshop', 'WORKSHOP'], ['paint', 'PAINT'], ['engineering', 'ENGINEERING']]);
const STATS = /** @type {const} */ ([['shields', 'Shields', 200], ['speed', 'Top speed', 1.4], ['acceleration', 'Acceleration', 1.5], ['turn', 'Turn rate', 1.4], ['firepower', 'Firepower', 2]]);

const STYLE = `
#hangar-panel { position: fixed; inset: 0; z-index: 2600; background: rgba(2, 6, 10, 0.94); display: flex; align-items: center; justify-content: center; color: #cafaff; font: 15px var(--dk-font, system-ui), sans-serif; }
#hangar-panel .gp-panel { width: min(1120px, 96vw); max-height: calc(100dvh - 20px); overflow-y: auto; padding: 16px 22px; box-sizing: border-box; border: 1px solid #ffcf5a; border-radius: 10px; background: linear-gradient(rgba(0,0,0,0.7), rgba(20,12,0,0.85)); display: grid; gap: 12px; }
#hangar-panel h2 { margin: 0; color: #fff; font: 400 26px/1.1 var(--dk-heading, system-ui); letter-spacing: 0.08em; text-shadow: 0 0 8px #ffaa00; }
#hangar-panel .gp-list[aria-label="Ships"] { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
#hangar-panel .gp-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; }
#hangar-panel .gp-credits { color: #ffe08a; font-weight: bold; }
#hangar-panel .gp-tabs { display: flex; gap: 6px; flex-wrap: wrap; border-bottom: 1px solid #4b5f6b; }
#hangar-panel .gp-tabs button { padding: 8px 14px; font: 600 14px var(--dk-font, system-ui); letter-spacing: 1px; color: #9fd8ea; background: transparent; border: 1px solid transparent; border-bottom: none; border-radius: 6px 6px 0 0; cursor: pointer; }
#hangar-panel .gp-tabs button[aria-selected="true"] { color: #1a1000; background: #ffcf5a; }
#hangar-panel .gp-body { display: grid; grid-template-columns: minmax(260px, 340px) 1fr; gap: 16px; align-items: start; }
@media (max-width: 760px) { #hangar-panel .gp-body { grid-template-columns: 1fr; } }
#hangar-panel .gp-preview { display: grid; gap: 8px; }
#hangar-panel .gp-stage { width: 100%; aspect-ratio: 4 / 3; border: 1px solid #4b5f6b; border-radius: 8px; background: radial-gradient(circle at 50% 60%, #1b3240, #050b12 70%); position: relative; overflow: hidden; }
#hangar-panel .gp-stage canvas { width: 100%; height: 100%; display: block; }
#hangar-panel .gp-stage .gp-nogl { position: absolute; inset: 0; display: grid; place-items: center; color: #6f8f9c; font-size: 13px; padding: 12px; text-align: center; }
#hangar-panel .gp-shipname { margin: 0; color: #fff; font-size: 18px; font-weight: bold; }
#hangar-panel .gp-muted { color: #9fd8ea; font-size: 13px; margin: 0; }
#hangar-panel .gp-stat { display: grid; grid-template-columns: 96px 1fr 44px; gap: 8px; align-items: center; font-size: 13px; }
#hangar-panel .gp-bar { height: 8px; background: #16252e; border-radius: 4px; position: relative; overflow: hidden; }
#hangar-panel .gp-bar span { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 4px; }
#hangar-panel .gp-bar .now { background: #38d0f0; }
#hangar-panel .gp-bar .up { background: #6cff8a; opacity: 0.85; }
#hangar-panel .gp-bar .down { background: #ff6b6b; opacity: 0.85; }
#hangar-panel .gp-delta-up { color: #6cff8a; } #hangar-panel .gp-delta-down { color: #ff8a8a; }
#hangar-panel .gp-list { display: grid; gap: 8px; }
#hangar-panel .gp-card { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; align-items: center; padding: 8px 12px; border: 1px solid #4b5f6b; border-radius: 6px; background: rgba(10,25,35,0.7); color: inherit; font: inherit; text-align: left; }
#hangar-panel button.gp-card { cursor: pointer; }
#hangar-panel .gp-card[aria-pressed="true"], #hangar-panel .gp-card.gp-selected { border-color: #ffcf5a; box-shadow: 0 0 0 1px #ffcf5a inset; }
#hangar-panel .gp-card strong { color: #fff; }
#hangar-panel .gp-badge { font-size: 12px; font-weight: bold; letter-spacing: 1px; color: #ffe08a; }
#hangar-panel .gp-actions { display: flex; gap: 8px; flex-wrap: wrap; }
#hangar-panel .gp-buy, #hangar-panel .gp-btn { padding: 7px 13px; font: bold 13px system-ui; border-radius: 5px; cursor: pointer; }
#hangar-panel .gp-buy { color: #1a1000; background: #ffcf5a; border: 1px solid #ffe7a8; }
#hangar-panel .gp-btn { color: #dcf8ff; background: #24485c; border: 1px solid #5e9cae; }
#hangar-panel button:disabled { cursor: default; opacity: 0.55; }
#hangar-panel .gp-bays { display: grid; gap: 6px; }
#hangar-panel .gp-swatches { display: flex; gap: 6px; flex-wrap: wrap; }
#hangar-panel .gp-swatch { width: 28px; height: 28px; border-radius: 50%; border: 2px solid #0a141a; cursor: pointer; padding: 0; }
#hangar-panel .gp-swatch[aria-pressed="true"] { outline: 2px solid #ffcf5a; outline-offset: 2px; }
#hangar-panel .gp-field { display: grid; gap: 6px; }
#hangar-panel .gp-field > span { font-size: 13px; color: #9fd8ea; }
#hangar-panel input[type="text"] { padding: 7px 9px; font: 15px var(--dk-font, system-ui); color: #fff; background: #0c1c25; border: 1px solid #5e9cae; border-radius: 5px; max-width: 260px; }
#hangar-panel .gp-status { margin: 0; min-height: 1.2em; color: #ffe08a; }
#hangar-panel .gp-foot { display: flex; gap: 10px; flex-wrap: wrap; justify-content: space-between; align-items: center; }
`;

/** @param {string} tag @param {Record<string, any>} [props] @param {(Node | string | null | false | undefined)[]} [children] */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) /** @type {any} */ (node)[key] = value;
    else if (key in node && typeof value !== 'string') /** @type {any} */ (node)[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

/** A small three.js turntable. Falls back to a note where WebGL is unavailable. */
class Turntable {
  /** @param {HTMLElement} stage */
  constructor(stage) {
    this.stage = stage;
    /** @type {THREE.Group | null} */ this.model = null;
    this.key = '';
    this.angle = 0.6; this.last = 0;
    /** @type {number | undefined} */ this.frame = undefined;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
      stage.append(this.renderer.domElement);
    } catch {
      this.renderer = null;
      stage.append(el('div', { class: 'gp-nogl', text: '3D preview unavailable in this browser.' }));
      return;
    }
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 4 / 3, 0.1, 50);
    this.camera.position.set(0, 1.4, 3.4); this.camera.lookAt(0, -0.12, 0);
    this.scene.add(new THREE.HemisphereLight(0xdff4ff, 0x2a2010, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3, 2); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x66ccff, 1.2); rim.position.set(-2, 1, -3); this.scene.add(rim);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.06, 48), new THREE.MeshStandardMaterial({ color: 0x1b2a33, metalness: 0.6, roughness: 0.5 }));
    pad.position.y = -0.42; this.scene.add(pad);
    this.last = performance.now();
    const loop = () => {
      if (!this.renderer) return;
      this.frame = requestAnimationFrame(loop);
      const now = performance.now(); this.angle += Math.min(0.1, (now - this.last) / 1000) * 0.5; this.last = now;
      if (this.model) this.model.rotation.y = this.angle;
      this.resize();
      this.renderer.render(/** @type {THREE.Scene} */ (this.scene), /** @type {THREE.PerspectiveCamera} */ (this.camera));
    };
    loop();
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const width = this.stage.clientWidth || 320, height = this.stage.clientHeight || 240;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== width || size.y !== height) { this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); }
  }

  /** @param {HullId} id @param {Look} look */
  show(id, look) {
    if (!this.scene) return;
    const key = JSON.stringify([id, look]);
    if (key === this.key) return;
    this.key = key;
    disposeObject(this.model);
    this.model = buildHull(id, look);
    this.model.scale.setScalar(1);
    this.model.rotation.y = this.angle;
    this.scene.add(this.model);
  }

  dispose() {
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.scene) this.scene.traverse(object => { const mesh = /** @type {any} */ (object); mesh.geometry?.dispose?.(); (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(/** @param {any} m */ m => { m?.map?.dispose?.(); m?.dispose?.(); }); });
    this.renderer?.dispose(); this.renderer?.forceContextLoss?.(); this.renderer = null;
  }
}

/** @param {import('../core/Hangar.js').default} hangar @param {{onClose?: () => void, tab?: Tab}} [options] @returns {HTMLElement} */
export default function openHangar(hangar, { onClose = () => {}, tab = 'ships' } = {}) {
  installTheme();
  document.getElementById('hangar-panel')?.remove();
  if (!document.getElementById('hangar-panel-style')) document.head.append(el('style', { id: 'hangar-panel-style', text: STYLE }));
  const overlay = el('div', { id: 'hangar-panel', role: 'dialog', 'aria-label': 'Hangar', 'aria-modal': 'true' });
  const panel = el('div', { class: 'gp-panel' });
  overlay.append(panel);

  /** Panel state: which tab, which ship we're looking at, which bay is chosen, and a
   * part being considered (its stats are previewed). Unowned ships can be painted as a
   * preview that is not saved. */
  const state = {
    tab: /** @type {Tab} */ (tab), viewing: /** @type {HullId} */ (hangar.activeHull),
    bay: /** @type {{slot: import('../core/ShipCatalog.js').SlotType, index: number} | null} */ (null),
    trying: /** @type {Fit | null} */ (null),
    previewLooks: /** @type {Partial<Record<HullId, Look>>} */ ({}),
    message: '',
  };
  const lookOf = /** @param {HullId} id */ id => (hangar.ownsHull(id) ? hangar.ship(id).look : state.previewLooks[id] ?? hangar.ship(id).look);

  // Static frame: heading, tabs, preview column, content column, footer.
  const credits = el('p', { id: 'hangar-credits', class: 'gp-credits' });
  const tabs = el('div', { class: 'gp-tabs', role: 'tablist' });
  const stage = el('div', { class: 'gp-stage' });
  const shipName = el('p', { class: 'gp-shipname', id: 'garage-ship-name' });
  const shipRole = el('p', { class: 'gp-muted' });
  const stats = el('div', { class: 'gp-list', id: 'garage-stats' });
  const content = el('div', { class: 'gp-list', id: 'garage-content', role: 'tabpanel' });
  const status = el('p', { class: 'gp-status', role: 'status' });
  const back = el('button', { id: 'hangar-close', class: 'gp-btn dk-btn dk-sm', text: 'BACK' });
  panel.append(
    el('div', { class: 'gp-head' }, [el('h2', { text: 'KESTREL HANGAR' }), credits]),
    el('p', { class: 'gp-muted', text: 'Credits come from finished missions: robots, rescued miners, data logs, hidden passages and medals all pay, and so do scrap from wrecks and ore shot out of the rock. Replays pay half. The first daily challenge finish each day adds a bonus that grows with your streak. Everything sells back for its full price. The ship you fly, its parts and engineering upgrades apply in single-player missions. The daily challenge and online matches use the stock Kestrel (in your Kestrel’s paint) until loadouts come online.' }),
    tabs,
    el('div', { class: 'gp-body' }, [el('div', { class: 'gp-preview' }, [stage, shipName, shipRole, stats]), content]),
    el('div', { class: 'gp-foot' }, [status, back]),
  );
  const turntable = new Turntable(stage);

  const close = () => { turntable.dispose(); overlay.remove(); document.removeEventListener('keydown', onKey, true); onClose(); };
  /** @param {KeyboardEvent} event */
  const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  back.onclick = close;

  /** Run a purchase or change; show its message or its error. @param {() => string | void} action @param {string} [focusId] */
  const act = (action, focusId) => {
    try { state.message = action() || ''; } catch (error) { state.message = error instanceof Error ? error.message : String(error); }
    render(focusId);
  };

  const renderStats = () => {
    const id = state.viewing, fit = hangar.ship(id).fit;
    const now = shipStats(id, fit, hangar.effects), next = state.trying ? shipStats(id, state.trying, hangar.effects) : null;
    const value = /** @param {ReturnType<typeof shipStats>} s @param {string} key */ (s, key) => (key === 'firepower' ? s.damage * (s.twin ? 1.2 : 1) : /** @type {any} */ (s)[key]);
    stats.replaceChildren();
    for (const [key, label, max] of STATS) {
      const a = value(now, key), b = next ? value(next, key) : a;
      const pct = /** @param {number} v */ v => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
      const bar = el('div', { class: 'gp-bar' });
      if (b > a + 1e-9) bar.append(el('span', { class: 'up', style: `width: ${pct(b)}` }));
      bar.append(el('span', { class: 'now', style: `width: ${pct(Math.min(a, b))}` }));
      if (b < a - 1e-9) bar.append(Object.assign(el('span', { class: 'down', style: `left: ${pct(b)}; width: calc(${pct(a)} - ${pct(b)})` })));
      const shown = key === 'shields' ? String(Math.round(b)) : `${Math.round(b * 100)}%`;
      const delta = Math.abs(b - a) > 1e-9 ? el('span', { class: b > a ? 'gp-delta-up' : 'gp-delta-down', text: shown }) : el('span', { text: shown });
      stats.append(el('div', { class: 'gp-stat', 'data-stat': key }, [el('span', { text: label }), bar, delta]));
    }
    const ship = /** @type {import('../core/ShipCatalog.js').Hull} */ (hull(id));
    const used = powerUsed(state.trying ?? fit);
    const extras = [ship.perk, now.size < 1 ? `Small target (${Math.round(now.size * 100)}% size)` : now.size > 1 ? `Big target (${Math.round(now.size * 100)}% size)` : '',
      now.twin ? 'Twin pulse' : '', now.regen ? `Shield recharge ${now.regen}/s` : '', now.splash < 1 ? 'Half splash damage' : '', now.pickupRadius > 1 ? 'Salvage magnet' : '',
      ...now.starts.map(start => `Starts with ${start.ammo} ${start.homing ? 'homing ' : ''}${start.weapon}${start.weapon === 'missile' ? 's' : ' rounds'}`)].filter(Boolean);
    stats.append(el('div', { class: 'gp-stat', 'data-stat': 'power' }, [el('span', { text: 'Reactor' }),
      el('div', { class: 'gp-bar' }, [el('span', { class: used > ship.power ? 'down' : 'now', style: `width: ${Math.min(100, (used / ship.power) * 100)}%; background: ${used > ship.power ? '' : '#ffcf5a'}` })]),
      el('span', { text: `${used}/${ship.power}` })]));
    if (extras.length) stats.append(el('p', { class: 'gp-muted', text: extras.join(' · ') }));
  };

  const shipsTab = () => {
    const list = el('div', { class: 'gp-list', role: 'listbox', 'aria-label': 'Ships' });
    for (const item of HULLS) {
      const owned = hangar.ownsHull(item.id), active = hangar.activeHull === item.id;
      list.append(el('button', { class: 'gp-card', id: `garage-hull-${item.id}`, 'aria-pressed': String(state.viewing === item.id), onclick: () => { state.viewing = item.id; state.message = ''; render(`garage-hull-${item.id}`); } }, [
        el('strong', { text: owned ? `${hangar.ship(item.id).look.name}${hangar.ship(item.id).look.name !== item.label ? ` (${item.label})` : ''}` : item.label }),
        el('span', { class: 'gp-badge', text: active ? 'FLYING' : owned ? 'IN HANGAR' : `${item.price} CR` }),
        el('span', { class: 'gp-muted', text: item.role }),
      ]));
    }
    const ship = /** @type {import('../core/ShipCatalog.js').Hull} */ (hull(state.viewing));
    const owned = hangar.ownsHull(ship.id), active = hangar.activeHull === ship.id;
    const bays = SLOT_TYPES.filter(type => ship.slots[type]).map(type => `${ship.slots[type]} ${SLOT_LABELS[type].toLowerCase()}${ship.slots[type] > 1 ? ' bays' : ''}`).join(' · ');
    const actions = el('div', { class: 'gp-actions' });
    if (!owned) actions.append(el('button', { class: 'gp-buy dk-btn dk-primary dk-sm', id: 'garage-buy-hull', text: `BUY ${ship.label.toUpperCase()} · ${ship.price}`, disabled: ship.price > hangar.credits,
      onclick: () => act(() => { hangar.buyHull(ship.id); return `The ${ship.label} is in your hangar. Fit it out in the WORKSHOP.`; }, 'garage-fly-hull') }));
    else if (!active) actions.append(el('button', { class: 'gp-buy dk-btn dk-primary dk-sm', id: 'garage-fly-hull', text: 'FLY THIS SHIP', onclick: () => act(() => { hangar.selectHull(ship.id); return `You'll fly the ${hangar.ship(ship.id).look.name} in single player.`; }, 'garage-hull-' + ship.id) }));
    if (owned) actions.append(el('button', { class: 'gp-btn dk-btn dk-sm', text: 'WORKSHOP', onclick: () => { state.tab = 'workshop'; render(); } }), el('button', { class: 'gp-btn dk-btn dk-sm', text: 'PAINT', onclick: () => { state.tab = 'paint'; render(); } }));
    if (owned && ship.id !== 'kestrel') actions.append(el('button', { class: 'gp-btn dk-btn dk-sm', id: 'garage-sell-hull', text: `SELL · ${ship.price}`,
      onclick: () => { if (globalThis.confirm(`Sell the ${ship.label} for ${ship.price} credits? Its paint and fit are lost; parts stay in your workshop.`)) act(() => { hangar.sellHull(ship.id); return `${ship.label} sold.`; }); } }));
    return [list, el('div', { class: 'gp-card gp-selected' }, [el('div', {}, [
      el('strong', { text: `${ship.label} · ${ship.role}` }), el('p', { class: 'gp-muted', text: ship.summary }), el('p', { class: 'gp-muted', text: `${bays} · reactor ${ship.power}` })]), null]), actions];
  };

  const workshopTab = () => {
    const id = state.viewing, owned = hangar.ownsHull(id), fit = hangar.ship(id).fit, ship = /** @type {import('../core/ShipCatalog.js').Hull} */ (hull(id));
    /** @type {HTMLElement[]} */ const out = [];
    if (!owned) out.push(el('p', { class: 'gp-muted', text: `Buy the ${ship.label} in SHIPS to fit it out. Parts you buy here fit on every ship you own.` }));
    if (owned && (!state.bay || !(state.bay.index < ship.slots[state.bay.slot]))) state.bay = { slot: SLOT_TYPES.find(type => ship.slots[type]) ?? 'primary', index: 0 };
    if (owned) {
      const bays = el('div', { class: 'gp-bays', role: 'listbox', 'aria-label': 'Bays' });
      for (const type of SLOT_TYPES) fit[type].forEach((partId, index) => {
        const selected = state.bay?.slot === type && state.bay.index === index;
        bays.append(el('button', { class: 'gp-card', id: `garage-bay-${type}-${index}`, 'aria-pressed': String(selected), onclick: () => { state.bay = { slot: type, index }; state.trying = null; render(`garage-bay-${type}-${index}`); } }, [
          el('strong', { text: partId ? part(partId)?.label ?? partId : 'Empty' }),
          el('span', { class: 'gp-badge', text: partId ? `${part(partId)?.power ?? 0} PWR` : '' }),
          el('span', { class: 'gp-muted', text: `${SLOT_LABELS[type]}${fit[type].length > 1 ? ` ${index + 1}` : ''}` }),
        ]));
      });
      out.push(bays);
    }
    const slot = owned ? state.bay?.slot : undefined;
    const choices = el('div', { class: 'gp-list', 'aria-label': 'Parts' });
    const shown = PARTS.filter(item => (slot ? item.slot === slot : !item.stock));
    if (owned && slot && slot !== 'primary' && slot !== 'shield') shown.unshift(/** @type {any} */ ({ id: null, slot, label: 'Leave empty', summary: 'Free up the bay and its power.', price: 0, power: 0 }));
    for (const item of shown) {
      const own = item.id === null || hangar.ownsPart(item.id);
      const current = owned && state.bay ? fit[state.bay.slot][state.bay.index] : undefined;
      const fitted = owned && current === item.id;
      /** @type {Fit | null} */ let tryFit = null;
      if (owned && state.bay && !fitted) {
        tryFit = JSON.parse(JSON.stringify(fit));
        const t = /** @type {Fit} */ (tryFit);
        if (item.id && !item.stock) for (const type of SLOT_TYPES) t[type] = t[type].map(value => (value === item.id ? null : value));
        t[state.bay.slot][state.bay.index] = item.id;
      }
      const problems = tryFit ? fitProblems(id, tryFit, partId => hangar.ownsPart(partId)).filter(problem => !problem.startsWith('You don')) : [];
      const button = !own
        ? el('button', { class: 'gp-buy dk-btn dk-primary dk-sm', id: `garage-buy-part-${item.id}`, text: `BUY · ${item.price}`, disabled: item.price > hangar.credits,
          onclick: () => act(() => { hangar.buyPart(item.id); return `${item.label} bought. It fits on every ship you own.`; }, `garage-fit-part-${item.id}`) })
        : fitted ? el('span', { class: 'gp-badge', text: 'FITTED' })
          : owned && state.bay ? el('button', { class: 'gp-btn dk-btn dk-sm', id: `garage-fit-part-${item.id ?? 'empty'}`, text: item.id ? 'FIT' : 'EMPTY', disabled: problems.length > 0, title: problems[0],
            onclick: () => act(() => { const bay = /** @type {{slot: any, index: number}} */ (state.bay); hangar.fitPart(id, bay.slot, bay.index, item.id); state.trying = null; return item.id ? `${item.label} fitted.` : 'Bay emptied.'; }, `garage-bay-${state.bay?.slot}-${state.bay?.index}`) })
            : el('span', { class: 'gp-badge', text: 'OWNED' });
      const card = el('div', { class: 'gp-card', 'data-part': item.id ?? 'empty' }, [
        el('strong', { text: item.label }), button,
        el('span', { class: 'gp-muted', text: `${item.summary}${item.power ? ` · ${item.power} power` : ''}${problems.length ? ` · ${problems[0]}` : ''}` }),
      ]);
      if (own && item.id && !item.stock) card.append(el('button', { class: 'gp-btn dk-btn dk-sm', text: `SELL · ${item.price}`, style: 'justify-self: start; padding: 3px 9px; font-size: 12px',
        onclick: () => { if (globalThis.confirm(`Sell the ${item.label} for ${item.price} credits? It comes off every ship.`)) act(() => { hangar.sellPart(item.id); return `${item.label} sold.`; }); } }));
      if (tryFit) {
        const preview = () => { state.trying = tryFit; renderStats(); };
        card.onmouseenter = preview; card.addEventListener('focusin', preview);
        card.onmouseleave = () => { state.trying = null; renderStats(); };
      }
      choices.append(card);
    }
    out.push(el('p', { class: 'gp-muted', text: slot ? `Parts for the ${SLOT_LABELS[slot].toLowerCase()} bay. Hover or focus a part to compare.` : 'Workshop parts' }), choices);
    return out;
  };

  const paintTab = () => {
    const id = state.viewing, owned = hangar.ownsHull(id), look = lookOf(id);
    /** @param {Partial<Look>} changes */
    const change = changes => {
      if (owned) act(() => { hangar.setLook(id, changes); });
      else { state.previewLooks[id] = cleanLook(id, { ...look, ...changes }); state.message = `Preview only: buy the ${hull(id)?.label} to keep this paint.`; render(); }
    };
    /** @param {string} label @param {'primary' | 'secondary' | 'trail' | 'canopy'} key @param {readonly string[]} colours */
    const swatches = (label, key, colours) => el('div', { class: 'gp-field' }, [el('span', { text: label }), el('div', { class: 'gp-swatches', role: 'group', 'aria-label': label },
      colours.map(colour => el('button', { class: 'gp-swatch', style: `background: ${colour}`, title: colour, 'aria-label': `${label} ${colour}`, 'aria-pressed': String(look[key] === colour), 'data-colour': colour, onclick: () => change({ [key]: colour }) })))]);
    /** @param {string} label @param {'pattern' | 'emblem'} kind @param {readonly import('../core/ShipCatalog.js').Cosmetic[]} items */
    const designs = (label, kind, items) => el('div', { class: 'gp-field' }, [el('span', { text: label }), el('div', { class: 'gp-actions' }, items.map(item => {
      const key = `${kind}:${item.id}`, own = hangar.ownsCosmetic(key), chosen = look[kind] === item.id;
      return own
        ? el('button', { class: 'gp-btn dk-btn dk-sm', id: `garage-${kind}-${item.id}`, text: item.label, 'aria-pressed': String(chosen), style: chosen ? 'border-color: #ffcf5a; color: #ffe08a' : '', onclick: () => change({ [kind]: item.id }) })
        : el('button', { class: 'gp-buy dk-btn dk-primary dk-sm', id: `garage-buy-${kind}-${item.id}`, text: `${item.label} · ${item.price}`, disabled: item.price > hangar.credits,
          onclick: () => act(() => { hangar.buyCosmetic(key); if (owned) hangar.setLook(id, { [kind]: item.id }); return `${item.label} bought. Use it on any ship.`; }, `garage-${kind}-${item.id}`) });
    }))]);
    const name = /** @type {HTMLInputElement} */ (el('input', { type: 'text', id: 'garage-ship-name-input', value: look.name, maxLength: 20, disabled: !owned, 'aria-label': 'Ship name' }));
    name.onchange = () => change({ name: name.value });
    return [
      owned ? null : el('p', { class: 'gp-muted', text: `You're previewing paint on a ship you don't own. Buy the ${hull(id)?.label} in SHIPS to keep it.` }),
      el('label', { class: 'gp-field' }, [el('span', { text: 'Ship name (shown to other pilots online)' }), name]),
      swatches('Hull colour', 'primary', PAINTS), swatches('Trim colour', 'secondary', PAINTS),
      designs('Pattern', 'pattern', PATTERNS), designs('Emblem', 'emblem', EMBLEMS),
      swatches('Engine glow', 'trail', TRAILS), swatches('Canopy tint', 'canopy', CANOPIES),
    ].filter(/** @returns {node is HTMLElement} */ node => !!node);
  };

  const engineeringTab = () => {
    /** @type {HTMLElement[]} */ const out = [el('p', { class: 'gp-muted', text: 'Engineering upgrades apply to every ship you own.' })];
    for (const upgrade of UPGRADES) {
      const level = hangar.level(upgrade.id), price = hangar.price(upgrade.id);
      out.push(el('section', { class: 'gp-card', 'data-upgrade': upgrade.id }, [
        el('strong', { text: `${upgrade.label} ${'■'.repeat(level)}${'□'.repeat(MAX_LEVEL - level)}` }),
        el('button', { class: 'gp-buy dk-btn dk-primary dk-sm', id: `buy-${upgrade.id}`, text: price === null ? 'MAXED' : `BUY · ${price}`, disabled: price === null || price > hangar.credits, style: 'grid-row: span 2',
          onclick: () => act(() => `${upgrade.label} upgraded to level ${hangar.buy(upgrade.id)}.`, `buy-${upgrade.id}`) }),
        el('span', { class: 'gp-muted', text: `${upgrade.summary} · ${upgrade.perLevel} per level` }),
      ]));
    }
    out.push(el('div', { class: 'gp-actions' }, [el('button', { class: 'gp-btn dk-btn dk-sm', id: 'hangar-refund', text: 'SELL ALL UPGRADES', disabled: UPGRADES.every(upgrade => hangar.level(upgrade.id) === 0),
      onclick: () => { if (globalThis.confirm('Sell every engineering upgrade back for its full price?')) act(() => { hangar.refund(); return 'All upgrades sold.'; }); } })]));
    return out;
  };

  /** @param {string | null} [focusId] */
  function render(focusId = null) {
    credits.textContent = `${hangar.credits} credits · ${hangar.earned} earned in total`;
    tabs.replaceChildren(...TABS.map(([id, label]) => el('button', { id: `garage-tab-${id}`, role: 'tab', text: label, 'aria-selected': String(state.tab === id),
      onclick: () => { state.tab = id; state.trying = null; state.message = ''; render(`garage-tab-${id}`); } })));
    const look = lookOf(state.viewing), ship = hull(state.viewing);
    shipName.textContent = look.name;
    shipRole.textContent = `${ship?.label} · ${ship?.role}${hangar.activeHull === state.viewing ? ' · FLYING' : hangar.ownsHull(state.viewing) ? '' : ' · not owned'}`;
    turntable.show(state.viewing, look);
    state.trying = null; renderStats();
    content.replaceChildren(...(state.tab === 'ships' ? shipsTab() : state.tab === 'workshop' ? workshopTab() : state.tab === 'paint' ? paintTab() : engineeringTab()));
    status.textContent = state.message;
    /** @type {HTMLElement | null} */ (focusId ? panel.querySelector(`#${CSS.escape(focusId)}`) : null)?.focus();
  }

  document.body.append(overlay);
  render();
  /** @type {HTMLElement | null} */ (panel.querySelector(`#garage-tab-${state.tab}`))?.focus();
  return overlay;
}
