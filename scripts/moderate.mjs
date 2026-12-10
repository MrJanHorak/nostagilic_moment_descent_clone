// Review reported shared levels on a DESCENDED game server.
//   DESCENDED_SERVER=https://host ADMIN_TOKEN=... node scripts/moderate.mjs            list reported levels
//   ... node scripts/moderate.mjs keep <id>     clear its reports and show it again
//   ... node scripts/moderate.mjs delete <id>   remove it from the library
//   ... node scripts/moderate.mjs show <id>     download its document to <id>.json to look at
import { writeFile } from 'node:fs/promises';

const base = (process.env.DESCENDED_SERVER ?? 'http://127.0.0.1:8787').replace(/\/+$/, '');
const token = process.env.ADMIN_TOKEN;
if (!token) { console.error('Set ADMIN_TOKEN (on the VM: sudo cat /etc/descended/env).'); process.exit(1); }
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
const [command = 'list', id] = process.argv.slice(2);

/** @param {string} path @param {RequestInit} [init] */
async function call(path, init = {}) {
  const response = await fetch(base + path, { ...init, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { console.error(`${response.status} ${body.error ?? ''}`); process.exit(1); }
  return body;
}

if (command === 'list') {
  const { levels } = await call('/admin/reports');
  if (!levels.length) console.log('No reported levels.');
  for (const level of levels) {
    console.log(`${level.hidden ? 'HIDDEN ' : '       '}${level.id}  ${level.reports} report(s)  "${level.name}" by ${level.author}  (${level.downloads} downloads, ${level.createdAt.slice(0, 10)})`);
    for (const reason of level.reasons) console.log(`          - ${reason}`);
  }
} else if (command === 'keep' && id) {
  await call(`/admin/levels/${id}/restore`, { method: 'POST' }); console.log(`Kept ${id}; it is listed again.`);
} else if (command === 'delete' && id) {
  await call(`/levels/${id}`, { method: 'DELETE' }); console.log(`Deleted ${id}.`);
} else if (command === 'show' && id) {
  const { level, document } = await call(`/levels/${id}`);
  await writeFile(`${id}.json`, JSON.stringify(document, null, 2)); console.log(`Saved "${level.name}" to ${id}.json (open it in the level designer).`);
} else {
  console.error('Usage: node scripts/moderate.mjs [list | keep <id> | delete <id> | show <id>]'); process.exit(1);
}
