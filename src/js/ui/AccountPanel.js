/** The account screen: sign in or create an account with email, see sync status,
 * sign out. Opens on top of the main menu and closes back to it. */
import { accountMessage } from '../net/Account.js';

const SYNC_LABELS = /** @type {const} */ ({
  'signed-out': 'Not signed in',
  syncing: 'Syncing…',
  synced: 'Progress saved to your account',
  offline: 'Offline · progress is kept on this computer and syncs when you reconnect',
  error: 'Sign-in expired · sign in again to keep syncing',
});

/** Short main-menu label for the account button. @param {import('../net/Account.js').AccountStatus} status */
export function accountButtonLabel(status) {
  if (!status.signedIn) return 'SIGN IN · SAVE PROGRESS TO AN ACCOUNT';
  const state = status.sync === 'synced' ? 'SYNCED' : status.sync === 'syncing' ? 'SYNCING' : status.sync === 'error' ? 'SIGN IN AGAIN' : 'OFFLINE';
  return `ACCOUNT · ${status.email ?? 'PILOT'} · ${state}`;
}

/** @param {import('../net/Account.js').default} account @param {{onClose?: () => void}} [options] @returns {HTMLElement} */
export default function openAccount(account, { onClose = () => {} } = {}) {
  document.getElementById('account-panel')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'account-panel'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-label', 'Pilot account');
  Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '2600', background: 'rgba(0, 8, 20, 0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#cafaff', font: '16px system-ui, sans-serif' });
  const panel = document.createElement('div');
  Object.assign(panel.style, { width: 'min(460px, 94vw)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto', padding: '20px 24px', boxSizing: 'border-box',
    border: '1px solid #38d0f0', borderRadius: '10px', background: 'linear-gradient(rgba(0,0,0,0.7), rgba(0,18,30,0.9))', display: 'grid', gap: '12px' });
  overlay.append(panel);
  let busy = false;
  const unsubscribe = account.subscribe(() => { if (!busy) render(); });
  const close = () => { unsubscribe(); overlay.remove(); document.removeEventListener('keydown', onKey, true); onClose(); };
  /** @param {KeyboardEvent} event */
  const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('keydown', event => event.stopPropagation()); // typing must not fly the ship

  const button = (/** @type {string} */ id, /** @type {string} */ text, primary = false) => {
    const element = document.createElement('button'); element.id = id; element.textContent = text; element.type = 'button';
    Object.assign(element.style, { padding: '10px 16px', font: `${primary ? 'bold ' : ''}15px system-ui`, cursor: 'pointer', borderRadius: '5px',
      color: primary ? '#001018' : '#dcf8ff', background: primary ? '#38d0f0' : '#24485c', border: `1px solid ${primary ? '#8be8f0' : '#5e9cae'}` });
    return element;
  };
  const input = (/** @type {string} */ id, /** @type {string} */ label, /** @type {string} */ type, /** @type {AutoFill} */ autocomplete) => {
    const wrap = document.createElement('label'); Object.assign(wrap.style, { display: 'grid', gap: '4px', fontSize: '14px', color: '#9fd8ea' });
    const field = document.createElement('input'); field.id = id; field.type = type; field.autocomplete = autocomplete; field.required = true;
    Object.assign(field.style, { padding: '9px 10px', font: '15px system-ui', color: '#eaffff', background: '#0b2230', border: '1px solid #4b91a9', borderRadius: '5px' });
    wrap.append(label, field);
    return { wrap, field };
  };

  /** @param {string} [message] @param {boolean} [error] */
  function render(message = '', error = false) {
    panel.replaceChildren();
    const status = account.status;
    const heading = document.createElement('h2'); heading.textContent = 'PILOT ACCOUNT';
    Object.assign(heading.style, { margin: '0', color: '#fff', letterSpacing: '2px', textShadow: '0 0 8px #00aaff' });
    panel.append(heading);
    const note = document.createElement('p'); note.id = 'account-message'; note.setAttribute('role', 'status'); note.textContent = message;
    Object.assign(note.style, { margin: '0', minHeight: '1.2em', fontSize: '14px', color: error ? '#ff9c7a' : '#bdeafa' });
    const actions = document.createElement('div'); Object.assign(actions.style, { display: 'flex', gap: '10px', flexWrap: 'wrap' });
    const back = button('account-close', 'BACK'); back.onclick = close;

    if (!status.signedIn) {
      const help = document.createElement('p');
      help.textContent = 'Sign in to keep your campaign, hangar and daily records on every computer. You can always play without an account; progress then stays in this browser.';
      Object.assign(help.style, { margin: '0', color: '#9fd8ea', fontSize: '14px' });
      const form = document.createElement('form'); Object.assign(form.style, { display: 'grid', gap: '10px' });
      const email = input('account-email', 'Email', 'email', 'email'), password = input('account-password', 'Password', 'password', 'current-password');
      const signIn = button('account-sign-in', 'SIGN IN', true); signIn.type = 'submit';
      const create = button('account-create', 'CREATE ACCOUNT');
      const forgot = button('account-forgot', 'FORGOT PASSWORD');
      Object.assign(forgot.style, { background: 'none', border: 'none', color: '#8bdeef', textDecoration: 'underline', padding: '4px 0' });
      /** @param {() => Promise<any>} task @param {string} done */
      const run = async (task, done) => {
        if (!email.field.value.trim()) { render('Enter your email address.', true); return; }
        busy = true; for (const element of [signIn, create, forgot]) element.disabled = true;
        note.textContent = 'Working…'; note.style.color = '#bdeafa';
        try { await task(); busy = false; render(done); }
        catch (failure) { busy = false; const value = email.field.value; render(accountMessage(/** @type {Error} */ (failure).message), true); /** @type {HTMLInputElement} */ (panel.querySelector('#account-email')).value = value; }
      };
      form.onsubmit = event => { event.preventDefault(); void run(() => account.signIn(email.field.value, password.field.value), 'Signed in. Your progress now follows you.'); };
      create.onclick = () => {
        password.field.autocomplete = 'new-password';
        void run(() => account.signUp(email.field.value, password.field.value), 'Account created. Your progress on this computer was saved to it. A confirmation email is on its way.');
      };
      forgot.onclick = () => void run(() => account.resetPassword(email.field.value), 'If that email has an account, a reset link is on its way.');
      form.append(email.wrap, password.wrap, signIn);
      actions.append(create, back);
      panel.append(help, form, forgot, note, actions);
      /** @type {HTMLElement} */ (email.field).focus();
      return;
    }

    const who = document.createElement('p'); who.id = 'account-email-label'; who.textContent = `Signed in as ${status.email}`;
    Object.assign(who.style, { margin: '0', color: '#fff', fontWeight: 'bold' });
    const sync = document.createElement('p'); sync.id = 'account-sync-status';
    sync.textContent = SYNC_LABELS[status.sync];
    Object.assign(sync.style, { margin: '0', color: status.sync === 'error' ? '#ff9c7a' : '#9fd8ea', fontSize: '14px' });
    const explain = document.createElement('p');
    explain.textContent = 'Campaign progress, hangar credits and upgrades, and daily records are saved to your account. Signing out returns this browser to the progress it had before you signed in.';
    Object.assign(explain.style, { margin: '0', color: '#86b9c8', fontSize: '13px' });
    const syncNow = button('account-sync-now', 'SYNC NOW', true);
    syncNow.onclick = async () => { busy = true; syncNow.disabled = true; await account.syncNow(); busy = false; render(); };
    const signOut = button('account-sign-out', 'SIGN OUT');
    signOut.onclick = () => { account.signOut(); render('Signed out. This browser is back to its own progress.'); };
    const remove = button('account-delete', 'DELETE ACCOUNT');
    Object.assign(remove.style, { background: '#4a1c1c', border: '1px solid #b55' });
    remove.onclick = async () => {
      if (!globalThis.confirm('Delete your account and the progress saved to it? This browser goes back to the progress it had before you signed in. This cannot be undone.')) return;
      busy = true;
      try { await account.deleteAccount(); busy = false; render('Account deleted.'); }
      catch (failure) { busy = false; render(accountMessage(/** @type {Error} */ (failure).message), true); }
    };
    actions.append(syncNow, signOut, back);
    panel.append(who, sync, explain, note, actions, remove);
    syncNow.focus();
  }
  document.body.append(overlay);
  render();
  return overlay;
}
