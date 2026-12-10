/** Centre-screen notices ("Door opening", "NO AMMO", ...). They used to be placed
 * independently at the same spot, so two at once (for example the doors hint and
 * the mouse-capture prompt at mission start) drew on top of each other. This keeps
 * them in one column instead: newest at the bottom, a repeated text refreshes the
 * existing line rather than adding another, and only a few show at once.
 *
 * The bookkeeping is plain data so it can be tested without a DOM; the UI layer
 * renders `visible()` whenever `onChange` fires. Presentation only. */

export const MESSAGE_STACK_LIMIT = 3;
const FADE_MS = 500;

export class MessageStack {
  /** @param {{ schedule: (callback: () => void, delay: number) => unknown, onChange?: () => void, limit?: number }} options */
  constructor({ schedule, onChange = () => {}, limit = MESSAGE_STACK_LIMIT }) {
    this.schedule = schedule; this.onChange = onChange; this.limit = limit;
    /** @type {{ id: number, text: string, color: string, fading: boolean, token: number }[]} */
    this.items = [];
    this.nextId = 1;
  }

  /** @param {string} text @param {number} duration @param {string} color */
  push(text, duration, color) {
    let item = this.items.find(entry => entry.text === text);
    if (item) {
      // Same notice again: move it to the newest slot and restart its timer.
      this.items.splice(this.items.indexOf(item), 1);
      Object.assign(item, { color, fading: false, token: item.token + 1 });
    } else item = { id: this.nextId++, text, color, fading: false, token: 0 };
    this.items.push(item);
    while (this.items.length > this.limit) this.items.shift();
    const { id, token } = item;
    this.schedule(() => this.fade(id, token), duration);
    this.onChange();
    return id;
  }

  /** @private @param {number} id @param {number} token */
  fade(id, token) {
    const item = this.items.find(entry => entry.id === id);
    if (!item || item.token !== token) return; // Removed, or refreshed since.
    item.fading = true; this.onChange();
    this.schedule(() => {
      const current = this.items.find(entry => entry.id === id);
      if (!current || current.token !== token) return;
      this.items.splice(this.items.indexOf(current), 1); this.onChange();
    }, FADE_MS);
  }

  visible() { return this.items.slice(); }

  clear() { this.items = []; this.onChange(); }
}
