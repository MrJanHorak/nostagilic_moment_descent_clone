/// <reference types="vite/client" />
/** Pilot accounts: email sign-in through Firebase Authentication (Identity Platform)
 * and cloud saves on the game server. The game server says whether accounts are on
 * (GET /account/config) and supplies the web API key, so the website needs no extra
 * setting. Playing without an account keeps working exactly as before.
 *
 * Firebase is used through its REST endpoints, so the game ships no SDK. */
import ProgressSync from '../core/ProgressSync.js';
import { savedServer } from './GameServerApi.js';

export const ACCOUNT_KEY = 'descended.account.v1';
const IDENTITY = 'https://identitytoolkit.googleapis.com/v1/accounts';
const TOKENS = 'https://securetoken.googleapis.com/v1/token';
const TIMEOUT_MS = 8000;
const SYNC_EVERY_MS = 120_000;

/** Messages for Firebase's error codes. @type {Record<string, string>} */
const MESSAGES = {
  EMAIL_EXISTS: 'An account with this email already exists. Sign in instead.',
  EMAIL_NOT_FOUND: 'Wrong email or password.',
  INVALID_PASSWORD: 'Wrong email or password.',
  INVALID_LOGIN_CREDENTIALS: 'Wrong email or password.',
  INVALID_EMAIL: 'That email address does not look right.',
  MISSING_PASSWORD: 'Enter a password.',
  WEAK_PASSWORD: 'Choose a password of at least 6 characters.',
  USER_DISABLED: 'This account has been disabled.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Try again in a few minutes.',
  OPERATION_NOT_ALLOWED: 'Email sign-in is not switched on for this game yet.',
  TOKEN_EXPIRED: 'Please sign in again.',
  INVALID_REFRESH_TOKEN: 'Please sign in again.',
  USER_NOT_FOUND: 'Please sign in again.',
  CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'For safety, sign out and sign in again, then retry.',
};

/** @param {string} code */
export function accountMessage(code) {
  const key = String(code ?? '').split(' ')[0].split(':')[0].trim();
  return MESSAGES[key] ?? (key.startsWith('WEAK_PASSWORD') ? MESSAGES.WEAK_PASSWORD : 'Something went wrong. Check your connection and try again.');
}

/** @param {string} url @param {RequestInit} init @param {typeof fetch} fetchImpl */
async function call(url, init, fetchImpl) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const code = body?.error?.message ?? body?.error ?? `http-${response.status}`;
      throw Object.assign(new Error(typeof code === 'string' ? code : `http-${response.status}`), { status: response.status, code, body });
    }
    return body;
  } finally { clearTimeout(timer); }
}

/** @typedef {{uid: string, email: string, idToken: string, refreshToken: string, expiresAt: number, verified?: boolean}} Session */
/** @typedef {{signedIn: boolean, email: string | null, sync: import('../core/ProgressSync.js').SyncState, detail: string, enabled: boolean}} AccountStatus */

export default class Account {
  /** @param {{base?: string | null, storage?: Storage, fetchImpl?: typeof fetch, now?: () => number, onProgressChanged?: () => void}} [options] */
  constructor({ base = savedServer().base, storage = globalThis.localStorage, fetchImpl = globalThis.fetch?.bind(globalThis), now = () => Date.now(), onProgressChanged = () => {} } = {}) {
    this.base = base; this.storage = storage; this.fetchImpl = fetchImpl; this.now = now;
    /** @type {string | null} */ this.apiKey = null;
    this.enabled = false;
    /** @type {Session | null} */ this.session = null;
    try { const saved = JSON.parse(storage?.getItem(ACCOUNT_KEY) ?? 'null'); if (saved?.uid && saved.refreshToken) this.session = saved; } catch { /* signed out */ }
    /** @type {Set<(status: AccountStatus) => void>} */ this.listeners = new Set();
    this.sync = storage ? new ProgressSync({ storage, api: this.progressApi(), onApplied: onProgressChanged, onStatus: () => this.notify() }) : null;
    /** @type {Promise<boolean> | null} */ this.ready = null;
    /** @type {ReturnType<typeof setInterval> | null} */ this.timer = null;
    this.listening = false;
  }

  /** Ask the game server whether accounts are on; then sync if already signed in. */
  start() {
    if (this.ready) return this.ready;
    if (!this.base || !this.fetchImpl || !this.storage) return (this.ready = Promise.resolve(false));
    this.ready = call(`${this.base}/account/config`, {}, this.fetchImpl)
      .then(config => {
        this.enabled = !!config?.enabled && typeof config.apiKey === 'string';
        this.apiKey = this.enabled ? config.apiKey : null;
        this.notify();
        if (this.enabled && this.session) {
          void this.syncNow();
          this.watch();
        }
        return this.enabled;
      })
      .catch(() => {
        // Server unreachable: a signed-in pilot keeps playing on the local copy.
        this.enabled = !!this.session; this.notify();
        if (this.session) this.watch();
        return false;
      });
    return this.ready;
  }

  /** @returns {AccountStatus} */
  get status() {
    return { signedIn: !!this.session, email: this.session?.email ?? null, sync: this.sync?.status ?? 'signed-out', detail: this.sync?.detail ?? '', enabled: this.enabled };
  }

  /** @param {(status: AccountStatus) => void} listener */
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  notify() { for (const listener of this.listeners) { try { listener(this.status); } catch { /* a closed panel */ } } }

  /** @param {string} email @param {string} password */
  async signIn(email, password) {
    const body = await this.identity('signInWithPassword', { email: email.trim(), password, returnSecureToken: true });
    return this.begin(body);
  }

  /** Create an account; Firebase sends a verification email (optional to act on). @param {string} email @param {string} password */
  async signUp(email, password) {
    const body = await this.identity('signUp', { email: email.trim(), password, returnSecureToken: true });
    await this.identity('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: body.idToken }).catch(() => {});
    return this.begin(body);
  }

  /** @param {string} email */
  resetPassword(email) { return this.identity('sendOobCode', { requestType: 'PASSWORD_RESET', email: email.trim() }); }

  /** Sign out: the account's progress leaves this computer and what it had before signing in comes back. */
  signOut() {
    this.session = null;
    try { this.storage?.removeItem(ACCOUNT_KEY); } catch { /* storage unavailable */ }
    this.sync?.unlink();
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.notify();
  }

  /** Delete the cloud save and the account itself. */
  async deleteAccount() {
    const token = await this.token();
    await call(`${this.base}/account/progress`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } }, this.fetchImpl);
    await this.identity('delete', { idToken: token });
    this.signOut();
  }

  /** Sync now (after a mission, a hangar visit, coming back online). */
  syncNow() { return this.session && this.sync ? this.sync.sync() : Promise.resolve({ state: 'signed-out' }); }

  /** @private @param {any} body */
  async begin(body) {
    this.session = { uid: body.localId, email: body.email, idToken: body.idToken, refreshToken: body.refreshToken,
      expiresAt: this.now() + Number(body.expiresIn ?? 3600) * 1000, verified: !!body.emailVerified };
    this.saveSession();
    this.watch();
    this.notify();
    return this.sync?.link(this.session.uid);
  }

  /** @private Periodic and on-reconnect syncs while signed in. */
  watch() {
    if (this.timer || typeof setInterval !== 'function') return;
    this.timer = setInterval(() => { if (globalThis.document?.visibilityState !== 'hidden') void this.syncNow(); }, SYNC_EVERY_MS);
    if (this.listening) return;
    this.listening = true;
    globalThis.addEventListener?.('online', () => void this.syncNow());
    globalThis.document?.addEventListener?.('visibilitychange', () => { if (globalThis.document.visibilityState === 'visible') void this.syncNow(); });
  }

  /** A fresh ID token, refreshed a minute before it expires. */
  async token() {
    if (!this.session) throw Object.assign(new Error('unauthorized'), { status: 401 });
    if (this.session.expiresAt - 60_000 > this.now()) return this.session.idToken;
    if (!this.apiKey) throw new Error('offline');
    let body;
    try {
      body = await call(`${TOKENS}?key=${encodeURIComponent(this.apiKey)}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(this.session.refreshToken)}` }, this.fetchImpl);
    } catch (error) {
      // A revoked or deleted account: sign out rather than retrying forever.
      if (/** @type {any} */ (error).status === 400) { this.signOut(); throw Object.assign(new Error('unauthorized'), { status: 401 }); }
      throw error;
    }
    this.session = { ...this.session, idToken: body.id_token, refreshToken: body.refresh_token, expiresAt: this.now() + Number(body.expires_in ?? 3600) * 1000 };
    this.saveSession();
    return this.session.idToken;
  }

  /** @private The game server's progress endpoint, as ProgressSync expects it. */
  progressApi() {
    return {
      get: async () => call(`${this.base}/account/progress`, { headers: { authorization: `Bearer ${await this.token()}` } }, this.fetchImpl),
      /** @param {number} revision @param {any} progress */
      put: async (revision, progress) => {
        try {
          return await call(`${this.base}/account/progress`, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${await this.token()}` },
            body: JSON.stringify({ revision, progress }) }, this.fetchImpl);
        } catch (error) {
          if (/** @type {any} */ (error).status === 409) return { conflict: /** @type {true} */ (true), revision: /** @type {any} */ (error).body?.revision ?? -1 };
          throw error;
        }
      },
    };
  }

  /** @private @param {string} action @param {object} payload */
  identity(action, payload) {
    if (!this.apiKey) return Promise.reject(new Error('OPERATION_NOT_ALLOWED'));
    return call(`${IDENTITY}:${action}?key=${encodeURIComponent(this.apiKey)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }, this.fetchImpl);
  }

  /** @private */
  saveSession() { try { this.storage?.setItem(ACCOUNT_KEY, JSON.stringify(this.session)); } catch { /* signed in for this visit only */ } }
}
