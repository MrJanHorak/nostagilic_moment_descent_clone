import { DailyRecords } from '../core/DailyChallenge.js';
import { formatMissionTime } from '../core/CampaignProgress.js';
import { DIFFICULTIES, DIFFICULTY_ORDER } from '../core/Difficulty.js';
import Hangar, { MAX_LEVEL, UPGRADES } from '../core/Hangar.js';
import { MEDAL_LABELS } from '../core/MissionRating.js';
import { HULLS, PARTS, SLOT_LABELS, SLOT_TYPES, hull, part, powerUsed } from '../core/ShipCatalog.js';

/** The pages behind the VR menu's first screen: mission select, your own levels and the hangar. They use
 * the same rules and saves as the desktop screens; only the drawing differs. */

/** @typedef {import('./VrMenu.js').VrMenuContent} VrMenuContent */
/** @typedef {import('./VrMenu.js').VrMenuItem} VrMenuItem */
/** @typedef {'missions' | 'hangar' | 'ships' | 'workshop' | 'parts' | 'upgrades' | 'comfort' | 'levels'} VrPage */
/** @typedef {import('../core/ShipCatalog.js').SlotType} SlotType */

const TITLE = '#46d8ee';
/** Where B goes from each page (null = the first screen). @type {Readonly<Record<VrPage, VrPage | null>>} */
const PARENT = Object.freeze({ missions: null, levels: 'missions', hangar: null, comfort: null, ships: 'hangar', workshop: 'hangar', upgrades: 'hangar', parts: 'workshop' });
const back = /** @type {const} */ ({ label: 'Back', action: 'back' });

export default class VrPages {
  /** @param {any} game */
  constructor(game) {
    this.game = game;
    /** @type {VrPage | null} */ this.page = null;
    /** The bay being filled on the parts page. @type {{ slot: SlotType, index: number }} */ this.bay = { slot: 'primary', index: 0 };
    /** A purchase waiting for its second press. */ this.armed = '';
    /** What the last choice did, or why it was refused. */ this.notice = '';
    this.changed = false;
    /** My Levels as read when its page opened: the menu is refreshed every frame. @type {VrMenuItem[]} */ this.own = [];
  }

  /** @returns {Hangar} */
  get hangar() { return (this.game.hangar ??= new Hangar()); }

  /** @param {VrPage | null} page */
  open(page) { this.page = page; this.armed = this.notice = ''; if (page === 'levels') this.own = this.readLevels(); if (!page) this.close(); }

  back() { this.open(this.page ? PARENT[this.page] : null); }

  /** Back in flight, or out of VR: hangar changes go to the pilot's account, if there is one. */
  close() {
    this.page = null; this.armed = this.notice = '';
    if (this.changed) { this.changed = false; void this.game.account?.syncNow?.(); }
  }

  /** @returns {VrMenuContent | null} null on the first screen */
  content() {
    if (this.page === 'missions') return this.missions();
    if (this.page === 'levels') return this.levels();
    if (this.page === 'hangar') return this.hangarHome();
    if (this.page === 'ships') return this.ships();
    if (this.page === 'workshop') return this.workshop();
    if (this.page === 'parts') return this.parts();
    if (this.page === 'upgrades') return this.upgrades();
    return null; // The comfort page is made of settings; VrMenu builds it.
  }

  /** @returns {VrMenuContent} */
  missions() {
    const { levelManager, importedLevelIndex, campaignProgress, settings } = this.game;
    const tier = DIFFICULTIES[/** @type {import('../core/Difficulty.js').DifficultyId} */ (settings.values.difficulty)];
    /** @type {{ level: any, index: number }[]} */
    const all = levelManager.levels.map((/** @type {any} */ level, /** @type {number} */ index) => ({ level, index }))
      .filter((/** @type {any} */ { level, index }) => index !== importedLevelIndex && level.mode !== 'anarchy');
    const campaign = all.filter(({ level }) => level.campaignOrder).sort((a, b) => a.level.campaignOrder - b.level.campaignOrder);
    const item = (/** @type {string} */ prefix) => (/** @type {{ level: any, index: number }} */ { level, index }) => {
      const record = level.campaignOrder && level.id ? campaignProgress?.get(level.id) : null;
      const number = level.campaignOrder ? `${String(level.campaignOrder).padStart(2, '0')}  ` : prefix;
      return { label: `${number}${level.name}`, action: /** @type {const} */ (`mission:${index}`), detail: level.briefing ?? '',
        value: record ? `${record.bestMedal ? MEDAL_LABELS[/** @type {'gold'} */ (record.bestMedal)] : 'Done'} · ${formatMissionTime(record.bestTimeMs)}` : '' };
    };
    return { title: 'SELECT MISSION', color: TITLE, lines: [], items: [
      ...campaign.map(item('')), ...this.dailyItem(),
      { label: 'My levels', action: 'page:levels', detail: 'Mines and campaigns you built or saved in this browser.' },
      { label: 'Difficulty', value: tier.label, action: 'difficulty', detail: tier.summary },
      ...all.filter(({ level }) => level.team).map(item('Team  ')),
      ...all.filter(({ level }) => !level.team && !level.campaignOrder).map(item('Practice  ')), back] };
  }

  /** @returns {VrMenuItem[]} */
  dailyItem() {
    const { game } = this, challenge = game.todaysChallenge?.();
    if (!challenge) return [];
    const best = (game.dailyRecords ??= new DailyRecords()).get(challenge.dayKey);
    return [{ label: 'Daily challenge', action: 'daily', value: best ? `Best ${formatMissionTime(best.timeMs)}` : challenge.modifier.label,
      detail: `${challenge.missionName} · ${challenge.modifier.summary}. Same for everyone today, in the stock Kestrel.` }];
  }

  /** Saved campaigns, each at its next mission, then every saved level. @returns {VrMenuItem[]} */
  readLevels() {
    const libraries = this.game.uiManager?.userLibraries?.();
    if (!libraries) return [];
    libraries.levels.sync(); libraries.campaigns.sync();
    const levels = libraries.levels.list(), byKey = new Map(levels.map((/** @type {any} */ entry) => [entry.key, entry.document]));
    /** @type {VrMenuItem[]} */ const items = [];
    for (const campaign of libraries.campaigns.list()) {
      if (!campaign.missions.length) continue;
      const open = campaign.missions.findIndex((/** @type {any} */ mission) => !campaign.completed.includes(mission.id)), index = Math.max(0, open), mission = campaign.missions[index];
      const document = byKey.get(mission.levelKey);
      items.push({ label: `Campaign  ${campaign.name}`, action: `own:campaign:${campaign.key}:${index}`, value: `${campaign.completed.length}/${campaign.missions.length} done`,
        detail: `${document ? `Mission ${index + 1}: ${document.name}.` : 'The next mission’s level was deleted.'} ${mission.briefing}`.trim() });
    }
    for (const { key, document } of levels) items.push({ label: document.name, action: `own:level:${key}`, value: `${document.rooms.length} room${document.rooms.length === 1 ? '' : 's'}`, detail: '' });
    return items;
  }

  /** @returns {VrMenuContent} */
  levels() {
    return { title: 'MY LEVELS', color: TITLE, lines: this.notice ? [this.notice] : this.own.length ? [] : ['Nothing saved in this browser yet.', 'Build a mine with the level builder, then save it.'], items: [...this.own, back] };
  }

  /** The mission to have in focus when the list opens: the next one to fly. */
  nextMissionAction() {
    const next = this.game.campaignProgress?.nextMission(this.game.campaignMissions());
    const index = next ? this.game.levelManager.levels.findIndex((/** @type {any} */ level, /** @type {number} */ i) => level.id === next.id && i !== this.game.importedLevelIndex) : -1;
    return index >= 0 ? `mission:${index}` : '';
  }

  /** @param {string} title @param {VrMenuItem[]} items @param {string} [line] @returns {VrMenuContent} */
  hangarPage(title, items, line = 'Changes count from your next mission or restart.') {
    return { title, color: TITLE, lines: [`${this.hangar.credits} credits`, this.notice || line], items: [...items, back] };
  }

  hangarHome() {
    const { hangar } = this, active = hangar.activeHull;
    const fit = hangar.ship(active).fit;
    return this.hangarPage('HANGAR', [
      { label: 'Ships', value: hangar.ship(active).look.name, action: 'page:ships', detail: 'Buy ships and choose the one you fly.' },
      { label: 'Workshop', value: `Power ${powerUsed(fit)}/${hull(active)?.power}`, action: 'page:workshop', detail: 'Fit weapons, shields and utility parts to your ship.' },
      { label: 'Upgrades', action: 'page:upgrades', detail: 'Engineering upgrades for every ship you own.' },
    ], 'Paint, names and selling are on the desktop screen.');
  }

  /** The value shown for something with a price. @param {string} action @param {number} price */
  priceTag(action, price) {
    return this.armed === action ? `Press again to buy · ${price}` : price > this.hangar.credits ? `${price} · not enough` : `Buy · ${price}`;
  }

  ships() {
    const { hangar } = this;
    return this.hangarPage('SHIPS', HULLS.map(item => {
      const action = /** @type {const} */ (`hull:${item.id}`);
      return { label: `${item.label} · ${item.role}`, action, detail: `${item.summary} Shields ${item.stats.shields} · speed ${Math.round(item.stats.speed * 100)}% · turning ${Math.round(item.stats.turn * 100)}%.`,
        value: hangar.activeHull === item.id ? 'Flying' : hangar.ownsHull(item.id) ? 'Fly this ship' : this.priceTag(action, item.price) };
    }));
  }

  workshop() {
    const { hangar } = this, id = hangar.activeHull, fit = hangar.ship(id).fit;
    /** @type {VrMenuItem[]} */ const items = [];
    for (const slot of SLOT_TYPES) fit[slot].forEach((partId, index) => items.push({
      label: fit[slot].length > 1 ? `${SLOT_LABELS[slot]} ${index + 1}` : SLOT_LABELS[slot], value: part(partId)?.label ?? 'Empty',
      action: `bay:${slot}:${index}`, detail: part(partId)?.summary ?? 'Nothing fitted here.' }));
    return this.hangarPage(`WORKSHOP · ${hull(id)?.label.toUpperCase()} · POWER ${powerUsed(fit)}/${hull(id)?.power}`, items);
  }

  parts() {
    const { hangar, bay } = this, fitted = hangar.ship(hangar.activeHull).fit[bay.slot]?.[bay.index] ?? null;
    /** @type {VrMenuItem[]} */ const items = PARTS.filter(item => item.slot === bay.slot).map(item => {
      const action = /** @type {const} */ (`part:${item.id}`);
      return { label: item.label, action, detail: `${item.summary} Uses ${item.power} power.`,
        value: fitted === item.id ? 'Fitted' : hangar.ownsPart(item.id) ? 'Fit' : this.priceTag(action, item.price) };
    });
    if (fitted && !part(fitted)?.stock) items.push({ label: 'Leave this bay empty', action: 'part:', detail: 'The part stays in your workshop.' });
    return this.hangarPage(SLOT_LABELS[bay.slot].toUpperCase(), items);
  }

  upgrades() {
    const { hangar } = this;
    return this.hangarPage('UPGRADES', UPGRADES.map(upgrade => {
      const action = /** @type {const} */ (`upgrade:${upgrade.id}`), price = hangar.price(upgrade.id);
      return { label: `${upgrade.label}  ${hangar.level(upgrade.id)}/${MAX_LEVEL}`, action, detail: `${upgrade.summary}. ${upgrade.perLevel} per level.`,
        value: price === null ? 'Top level' : this.priceTag(action, price) };
    }));
  }

  /** Buying takes two presses of the same item. @param {string} action @param {number} price @param {() => void} buy @param {string} done */
  purchase(action, price, buy, done) {
    if (price > this.hangar.credits) { this.armed = ''; this.notice = `Not enough credits: ${price} needed.`; return; }
    if (this.armed !== action) { this.armed = action; this.notice = ''; return; }
    this.armed = ''; buy(); this.changed = true; this.notice = done;
  }

  /** Forget a half-made purchase when the pilot moves on. */
  disarm() { this.armed = ''; }

  /** @param {string} action @returns {boolean} whether the action belonged to these pages */
  choose(action) {
    const [kind, id = '', index = ''] = action.split(':'), { hangar } = this;
    if (kind === 'back') { this.back(); return true; }
    if (kind === 'page') { this.open(/** @type {VrPage} */ (id)); return true; }
    if (kind === 'difficulty') {
      const { settings } = this.game;
      settings.update({ difficulty: DIFFICULTY_ORDER[(DIFFICULTY_ORDER.indexOf(settings.values.difficulty) + 1) % DIFFICULTY_ORDER.length] });
      return true;
    }
    if (!['hull', 'bay', 'part', 'upgrade'].includes(kind)) return false;
    try {
      if (kind === 'hull') {
        const item = hull(id);
        if (!item) return true;
        if (!hangar.ownsHull(item.id)) this.purchase(action, item.price, () => { hangar.buyHull(item.id); hangar.selectHull(item.id); }, `The ${item.label} is yours, and you fly it next.`);
        else if (hangar.activeHull !== item.id) { hangar.selectHull(item.id); this.changed = true; this.disarm(); this.notice = `You fly the ${item.label} next.`; }
      } else if (kind === 'bay') {
        this.bay = { slot: /** @type {SlotType} */ (id), index: Number(index) }; this.open('parts');
      } else if (kind === 'part') {
        const item = part(id);
        const fit = () => { hangar.fitPart(hangar.activeHull, this.bay.slot, this.bay.index, item?.id ?? null); this.changed = true; };
        if (item && !hangar.ownsPart(item.id)) this.purchase(action, item.price, () => hangar.buyPart(item.id), `${item.label} bought. Press again to fit it.`);
        else { this.disarm(); fit(); this.notice = item ? `${item.label} fitted.` : 'Bay emptied.'; }
      } else {
        const upgrade = UPGRADES.find(value => value.id === id), price = upgrade ? hangar.price(upgrade.id) : null;
        if (upgrade && price !== null) this.purchase(action, price, () => hangar.buy(upgrade.id), `${upgrade.label} upgraded.`);
      }
    } catch (error) { this.disarm(); this.notice = error instanceof Error ? error.message : String(error); } // The hangar says why, in plain words.
    return true;
  }
}
