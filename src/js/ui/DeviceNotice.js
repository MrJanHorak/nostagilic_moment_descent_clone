import { STANDALONE_BROWSER } from '../xr/standaloneBrowser.js';

export const DEVICE_NOTICE = 'Kestrel Salvage needs a keyboard and mouse, or a game controller. There are no touch controls yet, so open it on a computer to fly.';

/** Whether this device seems to have touch only: no mouse or trackpad, no controller, and
 * not a VR headset (its hand controllers fly the ship). @param {any} [scope] the browser window */
export function touchOnly(scope = globalThis) {
  if (typeof scope.matchMedia !== 'function' || STANDALONE_BROWSER.test(scope.navigator?.userAgent ?? '')) return false;
  if (!scope.matchMedia('(any-pointer: coarse)').matches || scope.matchMedia('(any-pointer: fine)').matches) return false;
  try { return ![...(scope.navigator?.getGamepads?.() ?? [])].some(pad => pad?.connected); } catch { return true; }
}

/** The title screen's note for phones and tablets, gone once a controller is connected.
 * Nothing is blocked: a keyboard cannot be detected. @returns {HTMLElement | null} */
export function createDeviceNotice() {
  if (!touchOnly()) return null;
  const note = document.createElement('p');
  note.id = 'device-notice'; note.className = 'dk-device-note'; note.setAttribute('role', 'note'); note.textContent = DEVICE_NOTICE;
  globalThis.addEventListener('gamepadconnected', () => note.remove(), { once: true });
  return note;
}
