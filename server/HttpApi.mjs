// Kestrel Salvage game server: the HTTP side (Phase 5). Leaderboards for mission times
// and a shared library of player-made levels. Everything a client sends is checked:
// names are cleaned, numbers bounded, levels fully validated, and each address is
// rate limited. Data lives in DATA_DIR as JSON files (or in memory without one).
import { clientAddress } from './ClientAddress.mjs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { cleanName } from '../src/js/net/Protocol.js';
import { MAP_EDITION, isMedal } from '../src/js/core/MissionRating.js';
import { minimumTimeMs, rulesOf, sameRules } from '../src/js/core/LeaderboardRules.js';
import { isCurrentDailyId } from '../src/js/core/DailyChallenge.js';
import { validateLevelDocument } from '../src/js/core/levels/document/validateLevelDocument.js';
import { createAccountStore, createFirebaseVerifier } from './FirebaseAccounts.mjs';
import { parseProgress } from '../src/js/core/ProgressBackup.js';

export const API_LIMITS = Object.freeze({
  /** Entries kept per mission and ruleset (difficulty + ship), one per pilot name. */
  scoresKept: 20,
  /** Entries returned to clients. */
  scoresShown: 10,
  /** Shared levels kept in the library. */
  levels: 500,
  /** Largest request body (a level document). */
  bodyBytes: 600_000,
  /** Largest score submission: a score can carry its run's replay (mouse look adds
   * about 90 bytes per turning step, so a long mouse-flown run is a few megabytes). */
  scoreBodyBytes: 4_000_000,
  /** One score per address this often, one level upload this often. */
  scoreIntervalMs: 5_000,
  levelIntervalMs: 60_000,
  levelNameLength: 48,
  /** Uploads per address per UTC day, and for the whole server per day, so many
   * addresses together still cannot fill the library in one sitting. */
  levelsPerAddressPerDay: 5,
  levelsPerDay: 60,
  /** One report per address this often; distinct reporters that hide a level until reviewed. */
  reportIntervalMs: 10_000,
  reportsToHide: 3,
  reportReasonLength: 140,
});
const LEVEL_ID = /^[a-z0-9]{10}$/;

/** @param {{dataDir?: string | null, allowOrigins?: string[] | null, missionIds?: Iterable<string>, adminToken?: string | null,
 *   firebaseProjectId?: string | null, firebaseApiKey?: string | null, verifyAccount?: ((token: string) => Promise<string>) | null, now?: () => number}} options */
export async function createHttpApi({ dataDir = null, allowOrigins = null, missionIds = [], adminToken = null, firebaseProjectId = null, firebaseApiKey = null,
  verifyAccount: verifier = null, verifyReplay = null, now = () => Date.now() } = {}) {
  const missions = new Set(missionIds);
  // Accounts (cloud saves) need a place to store them and a way to check sign-in tokens.
  const verifyAccount = verifier ?? (firebaseProjectId ? createFirebaseVerifier(firebaseProjectId) : null);
  const accounts = dataDir && verifyAccount ? createAccountStore(dataDir) : null;
  /** mission id -> best entries @type {Record<string, {name: string, timeMs: number, score: number, medal: string | null, difficulty: string, ship?: string, at: string}[]>} */
  let scores = {};
  /** @type {{id: string, name: string, author: string, rooms: number, version: number, createdAt: string, downloads: number,
   *   reports?: {count: number, reasons: string[], reporters: string[]}, hidden?: boolean, reviewed?: boolean}[]} */
  let levels = [];
  /** The hand-picked featured mission: a shared level or an authored mission, with a note.
   * @type {{kind: 'shared' | 'mission', id: string, note: string, setAt: string} | null} */
  let featured = null;
  /** "day" or "day:address" -> uploads that UTC day @type {Map<string, number>} */
  const uploadsToday = new Map();
  /** id -> document text, when there is no data directory @type {Map<string, string>} */
  const memoryLevels = new Map();
  /** "kind:address" -> last time @type {Map<string, number>} */
  const recent = new Map();

  if (dataDir) {
    await mkdir(join(dataDir, 'levels'), { recursive: true });
    scores = await readJson(join(dataDir, 'scores.json'), {});
    // Times flown on an older edition of the maps are dropped, so rebuilt missions start with clean boards.
    for (const [mission, entries] of Object.entries(scores)) scores[mission] = Array.isArray(entries) ? entries.filter(entry => entry?.edition === MAP_EDITION) : [];
    levels = await readJson(join(dataDir, 'levels', 'index.json'), []);
    featured = await readJson(join(dataDir, 'featured.json'), null);
  }
  /** @param {string} path @param {any} fallback */
  async function readJson(path, fallback) {
    try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
  }
  /** Write atomically: a crash never leaves half a file. @param {string} path @param {string} text */
  async function save(path, text) {
    if (!dataDir) return;
    const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
    await writeFile(temp, text); await rename(temp, path);
  }

  /** @param {import('node:http').IncomingMessage} request */
  function corsOrigin(request) {
    const origin = request.headers.origin;
    if (!allowOrigins) return '*';
    return origin && allowOrigins.includes(origin) ? origin : null;
  }
  /** @param {import('node:http').ServerResponse} response @param {number} status @param {any} body @param {string | null} origin */
  function send(response, status, body, origin) {
    response.writeHead(status, { 'content-type': 'application/json', ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}) });
    response.end(JSON.stringify(body));
  }
  /** @param {import('node:http').IncomingMessage} request @param {number} [limit] @returns {Promise<any>} */
  function readBody(request, limit = API_LIMITS.bodyBytes) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      request.on('data', chunk => {
        size += chunk.length;
        if (size > limit) { reject(Object.assign(new Error('too-large'), { status: 413 })); request.destroy(); return; }
        chunks.push(chunk);
      });
      request.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Object.assign(new Error('bad-json'), { status: 400 })); } });
      request.on('error', reject);
    });
  }
  /** @param {string} kind @param {import('node:http').IncomingMessage} request @param {number} interval */
  function limited(kind, request, interval) {
    const address = clientAddress(request);
    const key = `${kind}:${address}`, at = now();
    if (at - (recent.get(key) ?? -Infinity) < interval) return true;
    recent.set(key, at);
    if (recent.size > 10_000) for (const [entry, time] of recent) if (at - time > 3_600_000) recent.delete(entry);
    return false;
  }

  /** Board for one mission and ruleset, best first: fastest time, then highest score.
   * Entries carry their own ruleset; one stored list per mission holds every ruleset.
   * @param {string} mission @param {{difficulty?: unknown, ship?: unknown}} rules */
  const board = (mission, rules) => (scores[mission] ?? []).filter(entry => sameRules(entry, rules)).slice(0, API_LIMITS.scoresShown);

  /** @param {any} body */
  function cleanScore(body) {
    const mission = typeof body?.mission === 'string' ? body.mission : '';
    // Daily boards are open from the day before to the day after (time zones).
    if (!missions.has(mission) && !isCurrentDailyId(mission, new Date(now()))) return { error: 'unknown-mission' };
    const timeMs = Math.round(Number(body.timeMs)), score = Math.round(Number(body.score));
    // Faster than a third of par is not a believable clear (see LeaderboardRules).
    if (!Number.isFinite(timeMs) || timeMs < minimumTimeMs(mission) || timeMs > 7_200_000) return { error: 'bad-time' };
    if (!Number.isFinite(score) || score < 0 || score > 10_000_000) return { error: 'bad-score' };
    const { difficulty, ship } = rulesOf(body);
    return { mission, entry: { name: cleanName(body.name), timeMs, score, medal: isMedal(body.medal) ? body.medal : null,
      difficulty, ship, edition: MAP_EDITION, at: new Date(now()).toISOString() } };
  }

  /** @param {import('node:http').IncomingMessage} request */
  const isAdmin = request => !!adminToken && request.headers.authorization === `Bearer ${adminToken}`;
  /** A level as players see it: no report details. @param {any} level */
  const publicLevel = ({ reports, hidden, reviewed, ...level }) => (void reports, void hidden, void reviewed, level);

  /** Reasons a replay was checked and found not to match its claim. */
  const MISMATCH = new Set(['not-completed', 'time-mismatch', 'score-mismatch', 'daily-mismatch']);
  /** @param {any} body @param {{timeMs: number, score: number, difficulty: string, ship?: string}} entry @param {string} mission
   * @returns {Promise<{verified: boolean, reject: boolean, reason: string | null}>} */
  async function checkReplay(body, entry, mission) {
    const replay = body?.replay;
    if (!replay || typeof replay !== 'object') return { verified: false, reject: false, reason: 'no-replay' };
    if (!verifyReplay) return { verified: false, reject: false, reason: 'verification-off' };
    // The replay must describe the run being submitted.
    const daily = /^daily-(\d{4}-\d{2}-\d{2})$/.exec(mission)?.[1] ?? null;
    if ((daily ? replay.daily !== daily : replay.missionId !== mission) || replay.ship !== entry.ship
      || replay.claim?.timeMs !== Number(body.timeMs) || replay.claim?.score !== Number(body.score) || (!daily && replay.difficulty !== entry.difficulty)) {
      return { verified: false, reject: true, reason: 'replay-header' };
    }
    const result = await verifyReplay(replay);
    return { verified: !!result.verified, reject: !result.verified && MISMATCH.has(String(result.reason)), reason: result.reason };
  }

  /** Handle an API request. Returns false for paths that are not the API's.
   * @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response */
  async function handle(request, response) {
    const url = new URL(request.url ?? '/', 'http://local');
    if (!url.pathname.startsWith('/scores') && !url.pathname.startsWith('/levels') && !url.pathname.startsWith('/account/') && !url.pathname.startsWith('/admin/')
      && url.pathname !== '/featured') return false;
    const origin = corsOrigin(request);
    if (request.method === 'OPTIONS') {
      response.writeHead(origin ? 204 : 403, origin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '86400', vary: 'Origin' } : {});
      response.end(); return true;
    }
    if (allowOrigins && request.headers.origin && !origin) { send(response, 403, { error: 'origin' }, null); return true; }
    try {
      // ── Accounts: the browser asks whether sign-in is offered, then reads and writes its save ──
      if (url.pathname === '/account/config' && request.method === 'GET') {
        send(response, 200, accounts && firebaseApiKey ? { enabled: true, apiKey: firebaseApiKey } : { enabled: false }, origin); return true;
      }
      if (url.pathname === '/account/progress' && ['GET', 'PUT', 'DELETE'].includes(request.method ?? '')) {
        if (!accounts || !verifyAccount) { send(response, 503, { error: 'accounts-unavailable' }, origin); return true; }
        const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.authorization ?? '');
        if (!bearer) { send(response, 401, { error: 'unauthorized' }, origin); return true; }
        let uid;
        try { uid = await verifyAccount(bearer[1]); }
        catch (error) { send(response, /** @type {Error} */ (error).message === 'unauthorized' ? 401 : 503, { error: 'authentication-failed' }, origin); return true; }
        if (request.method === 'GET') { send(response, 200, await accounts.read(uid), origin); return true; }
        if (request.method === 'DELETE') { await accounts.remove(uid); send(response, 200, { revision: 0 }, origin); return true; }
        const body = await readBody(request);
        if (!Number.isSafeInteger(body?.revision) || body.revision < 0) { send(response, 400, { error: 'bad-revision' }, origin); return true; }
        try { parseProgress(JSON.stringify(body.progress)); } catch { send(response, 400, { error: 'invalid-progress' }, origin); return true; }
        const saved = await accounts.write(uid, body.revision, body.progress);
        if ('conflict' in saved) { send(response, 409, { error: 'save-conflict', revision: saved.revision }, origin); return true; }
        send(response, 200, { revision: saved.revision }, origin); return true;
      }
      // ── Leaderboards ──
      if (url.pathname === '/scores' && request.method === 'GET') {
        const mission = url.searchParams.get('mission') ?? '';
        if (!missions.has(mission) && !/^daily-\d{4}-\d{2}-\d{2}$/.test(mission)) { send(response, 404, { error: 'unknown-mission' }, origin); return true; }
        const rules = rulesOf({ difficulty: url.searchParams.get('difficulty') ?? 'pilot', ship: url.searchParams.get('ship') ?? 'stock' });
        send(response, 200, { mission, ...rules, entries: board(mission, rules) }, origin); return true;
      }
      if (url.pathname === '/scores' && request.method === 'POST') {
        if (limited('score', request, API_LIMITS.scoreIntervalMs)) { send(response, 429, { error: 'slow-down' }, origin); return true; }
        const body = await readBody(request, API_LIMITS.scoreBodyBytes);
        const cleaned = cleanScore(body);
        if ('error' in cleaned) { send(response, 400, { error: cleaned.error }, origin); return true; }
        const { mission, entry } = cleaned;
        // Replay verification: fly the submitted inputs headless. A replay that flies to a
        // different result is evidence of an edited claim and is refused; one that cannot
        // be checked (hangar ship, busy, timeout) leaves the time on the board, unverified.
        const verification = await checkReplay(body, entry, mission);
        if (verification.reject) { send(response, 400, { error: 'replay-mismatch', reason: verification.reason }, origin); return true; }
        if (verification.verified) entry.verified = true;
        const all = scores[mission] ?? [];
        const others = all.filter(other => !sameRules(other, entry));
        const list = all.filter(other => sameRules(other, entry) && (other.name !== entry.name || other.timeMs <= entry.timeMs));
        const kept = list.some(other => other.name === entry.name) ? list : [...list, entry];
        kept.sort((a, b) => a.timeMs - b.timeMs || b.score - a.score);
        scores[mission] = [...others, ...kept.slice(0, API_LIMITS.scoresKept)].sort((a, b) => a.timeMs - b.timeMs || b.score - a.score);
        // Keep the last 30 daily boards.
        for (const old of Object.keys(scores).filter(key => key.startsWith('daily-')).sort().slice(0, -30)) delete scores[old];
        await save(join(dataDir ?? '', 'scores.json'), JSON.stringify(scores));
        const ranked = board(mission, entry), mine = scores[mission].filter(other => sameRules(other, entry));
        const rank = mine.findIndex(other => other.name === entry.name) + 1;
        send(response, 200, { mission, difficulty: entry.difficulty, ship: entry.ship, verified: !!entry.verified, verification: verification.reason, rank: rank || null,
          personalBest: mine.find(other => other.name === entry.name) ?? null, entries: ranked }, origin);
        return true;
      }
      // ── Shared levels ──
      if (url.pathname === '/levels' && request.method === 'GET') {
        // Levels hidden by reports stay out of the public list until an admin reviews them.
        send(response, 200, { levels: levels.filter(level => !level.hidden).slice(0, 100).map(publicLevel) }, origin); return true;
      }
      // ── Featured mission (set by hand with ADMIN_TOKEN) ──
      if (url.pathname === '/featured' && request.method === 'GET') {
        const level = featured?.kind === 'shared' ? levels.find(entry => entry.id === featured?.id && !entry.hidden) : null;
        const live = featured?.kind === 'mission' ? missions.has(featured.id) : !!level;
        send(response, 200, { featured: featured && live ? { ...featured, level: level ? publicLevel(level) : null } : null }, origin); return true;
      }
      if (url.pathname === '/admin/featured' && (request.method === 'PUT' || request.method === 'DELETE')) {
        if (!isAdmin(request)) { send(response, 401, { error: 'unauthorized' }, origin); return true; }
        if (request.method === 'DELETE') featured = null;
        else {
          const body = await readBody(request);
          const kind = body?.kind === 'mission' ? 'mission' : 'shared', id = String(body?.id ?? '');
          if (kind === 'shared' ? !levels.some(level => level.id === id) : !missions.has(id)) { send(response, 404, { error: 'not-found' }, origin); return true; }
          const note = typeof body.note === 'string' ? body.note.replace(/\p{Cc}/gu, ' ').trim().slice(0, 140) : '';
          featured = { kind, id, note, setAt: new Date(now()).toISOString() };
        }
        await save(join(dataDir ?? '', 'featured.json'), JSON.stringify(featured));
        send(response, 200, { featured }, origin); return true;
      }
      // ── Moderation (ADMIN_TOKEN) ──
      if (url.pathname === '/admin/reports' && request.method === 'GET') {
        if (!isAdmin(request)) { send(response, 401, { error: 'unauthorized' }, origin); return true; }
        const reported = levels.filter(level => level.reports?.count).sort((a, b) => Number(b.hidden ?? false) - Number(a.hidden ?? false) || (b.reports?.count ?? 0) - (a.reports?.count ?? 0));
        send(response, 200, { levels: reported.map(level => ({ ...publicLevel(level), hidden: !!level.hidden, reports: level.reports?.count ?? 0, reasons: level.reports?.reasons ?? [] })) }, origin);
        return true;
      }
      const restore = /^\/admin\/levels\/([a-z0-9]{10})\/restore$/.exec(url.pathname);
      if (restore && request.method === 'POST') {
        if (!isAdmin(request)) { send(response, 401, { error: 'unauthorized' }, origin); return true; }
        const entry = levels.find(level => level.id === restore[1]);
        if (!entry) { send(response, 404, { error: 'not-found' }, origin); return true; }
        // Reviewed and kept: clear the reports and show it again; later reports start a new count.
        delete entry.reports; delete entry.hidden; entry.reviewed = true;
        await save(join(dataDir ?? '', 'levels', 'index.json'), JSON.stringify(levels));
        send(response, 200, { restored: entry.id }, origin); return true;
      }
      const reportMatch = /^\/levels\/([a-z0-9]{10})\/report$/.exec(url.pathname);
      if (reportMatch && request.method === 'POST') {
        const entry = levels.find(level => level.id === reportMatch[1]);
        if (!entry) { send(response, 404, { error: 'not-found' }, origin); return true; }
        if (limited('report', request, API_LIMITS.reportIntervalMs)) { send(response, 429, { error: 'slow-down' }, origin); return true; }
        const body = await readBody(request);
        const reason = typeof body?.reason === 'string' ? body.reason.replace(/\p{Cc}/gu, ' ').trim().slice(0, API_LIMITS.reportReasonLength) : '';
        // Reporters are kept as short hashes, never raw addresses; one report per address per level.
        const reporter = createHash('sha256').update(`${entry.id}:${clientAddress(request)}`).digest('hex').slice(0, 16);
        const reports = entry.reports ??= { count: 0, reasons: [], reporters: [] };
        if (!reports.reporters.includes(reporter)) {
          reports.reporters.push(reporter); reports.count++;
          if (reason && reports.reasons.length < 20) reports.reasons.push(reason);
          if (reports.count >= API_LIMITS.reportsToHide) entry.hidden = true;
          await save(join(dataDir ?? '', 'levels', 'index.json'), JSON.stringify(levels));
        }
        send(response, 200, { reported: entry.id }, origin); return true;
      }
      if (url.pathname === '/levels' && request.method === 'POST') {
        if (limited('level', request, API_LIMITS.levelIntervalMs)) { send(response, 429, { error: 'slow-down' }, origin); return true; }
        const day = new Date(now()).toISOString().slice(0, 10), address = clientAddress(request);
        if ((uploadsToday.get(`${day}:${address}`) ?? 0) >= API_LIMITS.levelsPerAddressPerDay || (uploadsToday.get(day) ?? 0) >= API_LIMITS.levelsPerDay) {
          send(response, 429, { error: 'daily-limit' }, origin); return true;
        }
        const body = await readBody(request);
        const result = validateLevelDocument(typeof body?.document === 'string' ? JSON.parse(body.document) : body?.document);
        if (!result.valid) { send(response, 400, { error: 'invalid-level', details: result.errors.slice(0, 5).map(error => `${error.path}: ${error.message}`) }, origin); return true; }
        if (levels.length >= API_LIMITS.levels) { send(response, 507, { error: 'library-full' }, origin); return true; }
        const document = result.document, text = JSON.stringify(document);
        let id; do id = randomBytes(8).toString('hex').replace(/[^a-z0-9]/g, '').slice(0, 10).padEnd(10, '0'); while (levels.some(level => level.id === id));
        const name = (typeof body.name === 'string' && body.name.trim() ? body.name : document.name).replace(/\p{Cc}/gu, '').trim().slice(0, API_LIMITS.levelNameLength) || 'Untitled level';
        const entry = { id, name, author: cleanName(body.author), rooms: document.rooms.length, version: document.formatVersion, createdAt: new Date(now()).toISOString(), downloads: 0 };
        if (dataDir) await save(join(dataDir, 'levels', `${id}.json`), text); else memoryLevels.set(id, text);
        levels = [entry, ...levels];
        await save(join(dataDir ?? '', 'levels', 'index.json'), JSON.stringify(levels));
        for (const key of uploadsToday.keys()) if (!key.startsWith(day)) uploadsToday.delete(key);
        uploadsToday.set(day, (uploadsToday.get(day) ?? 0) + 1); uploadsToday.set(`${day}:${address}`, (uploadsToday.get(`${day}:${address}`) ?? 0) + 1);
        send(response, 201, { level: publicLevel(entry) }, origin); return true;
      }
      const match = /^\/levels\/([a-z0-9]{10})$/.exec(url.pathname);
      if (match && LEVEL_ID.test(match[1])) {
        const entry = levels.find(level => level.id === match[1]);
        if (!entry) { send(response, 404, { error: 'not-found' }, origin); return true; }
        if (request.method === 'GET') {
          if (entry.hidden && !isAdmin(request)) { send(response, 404, { error: 'not-found' }, origin); return true; }
          const text = dataDir ? await readFile(join(dataDir, 'levels', `${entry.id}.json`), 'utf8') : memoryLevels.get(entry.id);
          entry.downloads++;
          await save(join(dataDir ?? '', 'levels', 'index.json'), JSON.stringify(levels));
          send(response, 200, { level: publicLevel(entry), document: JSON.parse(text ?? 'null') }, origin); return true;
        }
        if (request.method === 'DELETE') {
          // Moderation: only with the server's ADMIN_TOKEN.
          if (!isAdmin(request)) { send(response, 401, { error: 'unauthorized' }, origin); return true; }
          levels = levels.filter(level => level.id !== entry.id); memoryLevels.delete(entry.id);
          await save(join(dataDir ?? '', 'levels', 'index.json'), JSON.stringify(levels));
          send(response, 200, { deleted: entry.id }, origin); return true;
        }
      }
      send(response, 404, { error: 'not-found' }, origin); return true;
    } catch (error) {
      const status = /** @type {any} */ (error).status ?? 500;
      send(response, status, { error: status === 500 ? 'server-error' : /** @type {Error} */ (error).message }, origin);
      return true;
    }
  }

  return { handle, scores: () => scores, levels: () => levels };
}
