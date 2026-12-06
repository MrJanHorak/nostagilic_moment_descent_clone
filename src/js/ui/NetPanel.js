/** A small network panel for online play, toggled with F8. It shows what decides
 * whether ships fly smoothly: round trip, how hard the game server is working,
 * game time it had to drop, queued inputs, and how often this screen's ship was
 * snapped back into place. Rows turn amber or red past the limits below. */

export const NET_PANEL_KEY = 'F8';
const REFRESH_MS = 250;

/** One row's text and level. @typedef {{label: string, value: string, level: 'ok' | 'warn' | 'bad'}} NetRow */

/** The panel's rows for a report from OnlineMatch.netReport(); pure, for tests.
 * @param {ReturnType<import('../net/OnlineMatch.js').default['netReport']>} report @returns {NetRow[]} */
export function netRows(report) {
  const level = /** @param {number | null} value @param {number} warn @param {number} bad */ (value, warn, bad) =>
    value === null ? 'ok' : value >= bad ? 'bad' : value >= warn ? 'warn' : 'ok';
  const show = /** @param {number | null} value @param {string} unit */ (value, unit) => value === null ? '—' : `${value}${unit}`;
  return [
    { label: 'Round trip', value: show(report.rttMs, ' ms'), level: level(report.rttMs, 120, 250) },
    { label: 'Server busy', value: show(report.serverBusyPct, '%'), level: level(report.serverBusyPct, 50, 70) },
    { label: 'Game time dropped', value: show(report.serverDroppedMs, ' ms / 10 s'), level: level(report.serverDroppedMs, 1, 200) },
    { label: 'Server stalls', value: show(report.serverStalls, ' / 10 s'), level: level(report.serverStalls, 1, 5) },
    { label: 'Inputs queued', value: show(report.inputBacklog, ''), level: level(report.inputBacklog, 6, 20) },
    { label: 'Snapshot gap', value: show(report.worstSnapshotGapMs, ' ms worst'), level: level(report.worstSnapshotGapMs, 120, 250) },
    { label: 'Ship snapped back', value: `${report.snapsRecent} / 10 s`, level: level(report.snapsRecent, 1, 3) },
    { label: 'Last correction', value: `${report.lastErrorUnits} units`, level: level(report.lastErrorUnits, 1, 3) },
  ];
}

const COLOURS = { ok: '#9ce5ed', warn: '#f2c84b', bad: '#ff7755' };

export default class NetPanel {
  /** @param {() => any} getOnline returns the current OnlineMatch, or null offline */
  constructor(getOnline) {
    this.getOnline = getOnline; this.visible = false;
    /** @type {HTMLElement | null} */ this.element = null; this.timer = null;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    this.onKey = /** @param {KeyboardEvent} event */ event => {
      if (event.key !== NET_PANEL_KEY && event.code !== NET_PANEL_KEY) return;
      const target = /** @type {HTMLElement | null} */ (event.target);
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!this.getOnline()) return;
      event.preventDefault(); this.toggle();
    };
    document.addEventListener('keydown', this.onKey, true);
  }

  toggle() { this.visible ? this.hide() : this.show(); }

  show() {
    if (typeof document === 'undefined') return;
    if (!this.element) {
      const element = document.createElement('div');
      element.className = 'net-panel';
      element.setAttribute('aria-live', 'off');
      Object.assign(element.style, { position: 'fixed', top: '12px', right: '12px', zIndex: '40', padding: '8px 12px', minWidth: '220px',
        background: 'rgba(4, 14, 18, 0.82)', border: '1px solid #2f5f66', borderRadius: '4px', font: '12px/1.5 monospace', color: COLOURS.ok, pointerEvents: 'none' });
      document.body.appendChild(element);
      this.element = element;
    }
    this.visible = true; this.element.style.display = 'block';
    this.refresh();
    if (!this.timer) this.timer = setInterval(() => this.refresh(), REFRESH_MS);
  }

  hide() {
    this.visible = false;
    if (this.element) this.element.style.display = 'none';
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  refresh() {
    const online = this.getOnline();
    if (!online) { this.hide(); return; }
    if (!this.element) return;
    const report = online.netReport();
    const title = report.serverBusy ? `<b style="color:${COLOURS.bad}">NETWORK · SERVER BUSY</b>` : '<b>NETWORK</b>';
    this.element.innerHTML = `${title} <span style="opacity:.6">(${NET_PANEL_KEY} to close)</span><br>` +
      netRows(report).map(row => `<span style="color:${COLOURS[row.level]}">${row.label}: ${row.value}</span>`).join('<br>');
  }

  dispose() {
    this.hide();
    if (this.onKey && typeof document !== 'undefined') document.removeEventListener('keydown', this.onKey, true);
    this.element?.remove(); this.element = null;
  }
}
