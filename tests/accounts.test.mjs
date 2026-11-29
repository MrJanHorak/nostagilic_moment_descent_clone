import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startGameServer } from '../server/GameServer.mjs';
import { createFirebaseVerifier } from '../server/FirebaseAccounts.mjs';
import { mergeProgress, firstLinkProgress, snapshotProgress, applySnapshot, PROGRESS_KEYS } from '../src/js/core/ProgressSync.js';
import ProgressSync from '../src/js/core/ProgressSync.js';

const PROGRESS = {
  format: 'descended-progress', version: 1, records: {
    'descended.campaign.v1': { version: 1, missions: { 'signal-breach': { completions: 1, bestScore: 100, bestTimeMs: 90_000 } } },
    'descended.hangar.v1': { version: 1, credits: 200, earned: 200, levels: {}, cleared: ['signal-breach'] },
    'descended.daily.v1': null,
  },
};

async function accountServer(t, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'descended-accounts-'));
  const verifyAccount = async token => { if (!token.startsWith('good-')) throw new Error('unauthorized'); return `uid-${token.slice(5)}`; };
  const running = await startGameServer({ port: 0, host: '127.0.0.1', log: () => {}, dataDir, verifyAccount, firebaseApiKey: 'web-key', ...options });
  t.after(() => running.close());
  const base = `http://127.0.0.1:${running.port}`;
  const call = (method, token, body) => fetch(`${base}/account/progress`, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { base, call };
}

test('account config tells the browser whether sign-in is offered', async t => {
  const on = await accountServer(t);
  assert.deepEqual(await (await fetch(`${on.base}/account/config`)).json(), { enabled: true, apiKey: 'web-key' });
  const off = await startGameServer({ port: 0, host: '127.0.0.1', log: () => {} });
  t.after(() => off.close());
  assert.deepEqual(await (await fetch(`http://127.0.0.1:${off.port}/account/config`)).json(), { enabled: false });
  assert.equal((await fetch(`http://127.0.0.1:${off.port}/account/progress`)).status, 503);
});

test('cloud saves need a valid sign-in, use revisions to refuse stale writes, and can be deleted', async t => {
  const { call } = await accountServer(t);
  assert.equal((await call('GET')).status, 401);
  assert.equal((await call('GET', 'bad-token')).status, 401);
  assert.deepEqual(await (await call('GET', 'good-a')).json(), { revision: 0, progress: null });
  assert.deepEqual(await (await call('PUT', 'good-a', { revision: 0, progress: PROGRESS })).json(), { revision: 1 });
  const stale = await call('PUT', 'good-a', { revision: 0, progress: PROGRESS });
  assert.equal(stale.status, 409); assert.equal((await stale.json()).revision, 1);
  assert.equal((await call('PUT', 'good-a', { revision: 1, progress: { format: 'nope' } })).status, 400);
  assert.equal((await call('PUT', 'good-a', { revision: -1, progress: PROGRESS })).status, 400);
  assert.deepEqual((await (await call('GET', 'good-a')).json()).progress, PROGRESS);
  assert.deepEqual(await (await call('GET', 'good-b')).json(), { revision: 0, progress: null }, 'accounts are separate');
  assert.equal((await call('DELETE', 'good-a')).status, 200);
  assert.deepEqual(await (await call('GET', 'good-a')).json(), { revision: 0, progress: null });
});

test('the Firebase verifier checks signature, audience, issuer and expiry', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = publicKey.export({ type: 'spki', format: 'pem' });
  const now = 1_800_000_000_000, seconds = now / 1000;
  const fetchImpl = async () => ({ ok: true, json: async () => ({ k1: pem }), headers: new Map([['cache-control', 'max-age=3600']]) });
  const verify = createFirebaseVerifier('descended-test', { fetchImpl: /** @type {any} */ (fetchImpl), now: () => now });
  const token = (claims, kid = 'k1') => {
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const body = `${part({ alg: 'RS256', kid })}.${part({ aud: 'descended-test', iss: 'https://securetoken.google.com/descended-test', sub: 'pilot-1',
      iat: seconds - 10, auth_time: seconds - 10, exp: seconds + 3600, ...claims })}`;
    return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
  };
  assert.equal(await verify(token({})), 'pilot-1');
  await assert.rejects(verify(token({ aud: 'someone-else' })), /unauthorized/);
  await assert.rejects(verify(token({ exp: seconds - 1 })), /unauthorized/);
  await assert.rejects(verify(token({}, 'unknown')), /unauthorized/);
  const good = token({}), tampered = `${good.slice(0, -4)}AAAA`;
  await assert.rejects(verify(tampered), /unauthorized/);
});

const campaign = missions => ({ version: 1, missions });
const hangar = (credits, levels = {}, cleared = [], earned = credits) => ({ version: 1, credits, earned, levels, cleared });

test('merging keeps the best of each mission and day, and carries offline credit changes onto the cloud total', () => {
  const base = { 'descended.campaign.v1': campaign({ a: { completions: 1, bestScore: 10, bestTimeMs: 100, logIds: ['x'] } }),
    'descended.hangar.v1': hangar(100, {}, ['a']), 'descended.daily.v1': { version: 1, days: {} } };
  // Offline on this computer: mission b cleared (+150), bought a 120 upgrade.
  const local = { 'descended.campaign.v1': campaign({ a: base['descended.campaign.v1'].missions.a, b: { completions: 1, bestScore: 5, bestTimeMs: 300 } }),
    'descended.hangar.v1': hangar(130, { racks: 1 }, ['a', 'b'], 250), 'descended.daily.v1': { version: 1, days: { '2026-11-27': { timeMs: 500, medal: null, runs: 1 } } } };
  // Meanwhile on another computer: mission a replayed faster (+40).
  const cloud = { 'descended.campaign.v1': campaign({ a: { completions: 2, bestScore: 20, bestTimeMs: 80, logIds: ['y'] } }),
    'descended.hangar.v1': hangar(140, {}, ['a'], 140), 'descended.daily.v1': { version: 1, days: { '2026-11-27': { timeMs: 400, medal: 'gold', runs: 1 } } } };
  const merged = mergeProgress(base, local, cloud);
  const a = merged['descended.campaign.v1'].missions.a;
  assert.equal(a.completions, 2); assert.equal(a.bestTimeMs, 80); assert.equal(a.bestScore, 20); assert.deepEqual([...a.logIds].sort(), ['x', 'y']);
  assert.ok(merged['descended.campaign.v1'].missions.b);
  assert.equal(merged['descended.hangar.v1'].credits, 170, 'cloud 140 + local change 30');
  assert.equal(merged['descended.hangar.v1'].earned, 290);
  assert.deepEqual(merged['descended.hangar.v1'].levels, { racks: 1 });
  assert.deepEqual(merged['descended.hangar.v1'].cleared.sort(), ['a', 'b']);
  assert.deepEqual(merged['descended.daily.v1'].days['2026-11-27'], { timeMs: 400, medal: 'gold', runs: 2 });
});

test('first sign-in on a computer: an empty account takes this computer’s progress; an existing account keeps its hangar', () => {
  const guest = { 'descended.campaign.v1': campaign({ b: { completions: 1, bestScore: 5, bestTimeMs: 300 } }), 'descended.hangar.v1': hangar(999), 'descended.daily.v1': null };
  assert.deepEqual(firstLinkProgress(guest, null), guest);
  const cloud = { 'descended.campaign.v1': campaign({ a: { completions: 1, bestScore: 1, bestTimeMs: 1 } }), 'descended.hangar.v1': hangar(50), 'descended.daily.v1': null };
  const linked = firstLinkProgress(guest, cloud);
  assert.deepEqual(Object.keys(linked['descended.campaign.v1'].missions).sort(), ['a', 'b'], 'mission records are kept');
  assert.equal(linked['descended.hangar.v1'].credits, 50, 'credits are not added twice');
});

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key), values };
}

test('sync: signing in uploads, offline play is pushed later, other computers’ changes arrive, and signing out restores the guest save', async () => {
  let cloud = { revision: 0, progress: null }, online = true;
  const api = {
    get: async () => { if (!online) throw new Error('offline'); return structuredClone(cloud); },
    put: async (revision, progress) => {
      if (!online) throw new Error('offline');
      if (revision !== cloud.revision) return { conflict: true, revision: cloud.revision };
      cloud = { revision: cloud.revision + 1, progress: structuredClone(progress) }; return { revision: cloud.revision };
    },
  };
  const storage = memoryStorage({ 'descended.hangar.v1': JSON.stringify(hangar(80)) });
  let applied = 0;
  const sync = new ProgressSync({ storage, api, onApplied: () => applied++ });
  assert.equal((await sync.link('uid-1')).state, 'synced');
  assert.equal(cloud.progress.records['descended.hangar.v1'].credits, 80);
  // Offline: earn credits locally.
  online = false;
  storage.setItem('descended.hangar.v1', JSON.stringify(hangar(130, {}, [], 130)));
  assert.equal((await sync.sync()).state, 'offline');
  assert.equal(sync.dirty, true);
  // Another computer adds 20 in the meantime, then this one comes back online.
  cloud = { revision: 2, progress: { ...cloud.progress, records: { ...cloud.progress.records, 'descended.hangar.v1': hangar(100, {}, [], 100) } } };
  online = true;
  assert.equal((await sync.sync()).state, 'synced');
  assert.equal(cloud.progress.records['descended.hangar.v1'].credits, 150, '100 in the cloud + 50 earned offline');
  assert.equal(JSON.parse(storage.getItem('descended.hangar.v1')).credits, 150);
  assert.ok(applied >= 1, 'the game is told to reload its progress');
  // Signing out puts back what this computer had before signing in.
  sync.unlink();
  assert.equal(JSON.parse(storage.getItem('descended.hangar.v1')).credits, 80);
  assert.equal(snapshotProgress(storage)['descended.campaign.v1'], null);
  applySnapshot(storage, Object.fromEntries(PROGRESS_KEYS.map(key => [key, null])));
  assert.equal(storage.getItem('descended.hangar.v1'), null);
});

test('browser account: config from the game server, email sign-in, token refresh and cloud save calls', async () => {
  const { default: Account, accountMessage } = await import('../src/js/net/Account.js');
  let now = 1_000_000, cloud = { revision: 0, progress: null };
  const calls = [];
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  const fetchImpl = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${url.replace(/\?key=.*/, '')}`);
    if (url.endsWith('/account/config')) return reply(200, { enabled: true, apiKey: 'web-key' });
    if (url.includes('accounts:signInWithPassword')) {
      const body = JSON.parse(init.body);
      return body.password === 'right' ? reply(200, { localId: 'uid-7', email: body.email, idToken: 'id-1', refreshToken: 'r-1', expiresIn: '3600' })
        : reply(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
    }
    if (url.includes('securetoken')) return reply(200, { id_token: 'id-2', refresh_token: 'r-2', expires_in: '3600' });
    if (url.endsWith('/account/progress')) {
      assert.match(init.headers.authorization, /^Bearer id-/);
      if ((init.method ?? 'GET') === 'GET') return reply(200, cloud);
      const body = JSON.parse(init.body);
      if (body.revision !== cloud.revision) return reply(409, { error: 'save-conflict', revision: cloud.revision });
      cloud = { revision: cloud.revision + 1, progress: body.progress }; return reply(200, { revision: cloud.revision });
    }
    throw new Error(`unexpected ${url}`);
  };
  const storage = memoryStorage({ 'descended.hangar.v1': JSON.stringify(hangar(40)) });
  const account = new Account({ base: 'https://game.example', storage, fetchImpl, now: () => now });
  account.watch = () => {}; // no timers in tests
  assert.equal(await account.start(), true);
  assert.equal(account.status.enabled, true);
  await assert.rejects(account.signIn('pilot@example.com', 'wrong'), error => accountMessage(error.message) === 'Wrong email or password.');
  assert.equal((await account.signIn('pilot@example.com', 'right')).state, 'synced');
  assert.equal(cloud.progress.records['descended.hangar.v1'].credits, 40);
  assert.equal(account.status.email, 'pilot@example.com');
  // An hour later the ID token is refreshed before use.
  now += 3_600_000;
  storage.setItem('descended.hangar.v1', JSON.stringify(hangar(90)));
  assert.equal((await account.syncNow()).state, 'synced');
  assert.ok(calls.some(call => call.includes('securetoken')));
  assert.equal(cloud.progress.records['descended.hangar.v1'].credits, 90);
  // A new browser session restores the sign-in from storage.
  assert.equal(new Account({ base: 'https://game.example', storage, fetchImpl }).status.signedIn, true);
  account.signOut();
  assert.equal(account.status.signedIn, false);
  assert.equal(JSON.parse(storage.getItem('descended.hangar.v1')).credits, 40, 'the guest save comes back');
  // No game server configured: accounts stay off and nothing is fetched.
  assert.equal(await new Account({ base: null, storage, fetchImpl }).start(), false);
});
