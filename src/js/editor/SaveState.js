/** The editor's always-visible save line: where the work lives and how fresh the
 * last JSON export is. Browser storage can be cleared with site data, so a mine
 * that exists only in this browser says so, and the line turns amber once a backup
 * is overdue and red when the browser could not save at all. Pure. */

export const EXPORT_KEY = 'descended.designer.exports.v1';
/** An export older than this, with changes since, is "overdue". */
export const EXPORT_REMINDER_MS = 30 * 60_000;

/** @param {number} ms */
export function ago(ms) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

/** @param {{dirty: boolean, draftSaved: boolean, draftAvailable: boolean, lastExportAt: number | null, now: number}} state
 * @returns {{text: string, tone: 'ok' | 'warn' | 'danger'}} */
export function saveStateLabel({ dirty, draftSaved, draftAvailable, lastExportAt, now }) {
  const exported = lastExportAt ? `exported ${ago(now - lastExportAt)}` : 'never exported';
  if (dirty && (!draftAvailable || !draftSaved)) return { text: 'NOT SAVED · this browser could not keep your work · Export JSON now', tone: 'danger' };
  if (!dirty) return { text: lastExportAt ? `Backed up · ${exported}` : 'No unsaved changes', tone: 'ok' };
  if (!lastExportAt) return { text: 'Saved in this browser only · never exported · Export JSON for a backup', tone: 'warn' };
  const overdue = now - lastExportAt > EXPORT_REMINDER_MS;
  return { text: `Saved in this browser · ${exported}${overdue ? ' · time to export a backup' : ''}`, tone: overdue ? 'warn' : 'ok' };
}

/** Last export time per mine id, kept beside the draft. */
export class ExportLog {
  /** @param {() => Pick<Storage, 'getItem' | 'setItem'> | undefined} [provider] */
  constructor(provider = () => globalThis.localStorage) {
    this.provider = provider;
    /** @type {Record<string, number>} */ this.times = {};
    try { const saved = JSON.parse(provider()?.getItem(EXPORT_KEY) ?? '{}'); if (saved && typeof saved === 'object') this.times = saved; } catch { this.times = {}; }
  }
  /** @param {string} id */
  get(id) { return Number.isFinite(this.times[id]) ? this.times[id] : null; }
  /** @param {string} id @param {number} at */
  record(id, at) {
    this.times[id] = at;
    try { this.provider()?.setItem(EXPORT_KEY, JSON.stringify(this.times)); } catch { /* Kept for this visit. */ }
  }
}
