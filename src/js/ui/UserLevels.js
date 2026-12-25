import UserLevelLibrary from '../core/UserLevelLibrary.js';
import UserCampaignLibrary, { CAMPAIGN_LIMITS, importCampaignBundle } from '../core/UserCampaignLibrary.js';
import campaignSection from './UserCampaigns.js';
import { LIMITS } from '../core/levels/document/LevelContent.js';
import { serializeLevelDocument } from '../core/levels/document/validateLevelDocument.js';
import { createGameServerApi, savedServer } from '../net/GameServerApi.js';
import { installTheme } from './Theme.js';

/** @param {(document: import('../levelDocument.js').LevelDocument) => void} play
 * @param {() => void} back @param {UserLevelLibrary} [library]
 * @param {{campaigns?: UserCampaignLibrary, playCampaign?: (campaignKey: string, index: number) => void, api?: ReturnType<typeof createGameServerApi>}} [options] */
export default function createUserLevels(play, back, library = new UserLevelLibrary(), options = {}) {
  library.sync();
  const campaigns = options.campaigns ?? new UserCampaignLibrary(); campaigns.sync();
  installTheme();
  const root = document.createElement('div'); root.className = 'user-level-library dk-scope'; root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'user-levels-title');
  const style = document.createElement('style');
  style.textContent = `
    .user-level-library { position:fixed; inset:0; z-index:5000; display:grid; place-items:center; overflow:auto; box-sizing:border-box; padding:20px; background:#040b11; color:#deedf4; font:16px/1.5 var(--dk-font, system-ui), sans-serif; }
    .user-level-library * { box-sizing:border-box; }
    .user-level-library > article { width:min(960px,100%); max-height:calc(100dvh - 40px); overflow:auto; padding:24px 28px; }
    .user-level-library h1 { margin:0; font:400 30px/1.1 var(--dk-heading, system-ui); letter-spacing:.06em; color:#e9fbff; }
    .user-level-library p { color:#a9c0ce; }
    .user-level-library a { display:inline-block; font:inherit; color:#dcf8ff; background:#24485c; border:1px solid #5e9cae; border-radius:5px; padding:8px 12px; cursor:pointer; text-decoration:none; }
    .user-level-library button { min-height:38px; }
    .user-level-library button:focus-visible,.user-level-library a:focus-visible,.user-level-library input:focus-visible { outline:2px solid #a4edf3; outline-offset:3px; }
    .user-level-library .level-actions { display:flex; flex-wrap:wrap; gap:8px; margin:12px 0; }
    .user-level-library section { border:1px solid #1f4a5c; border-radius:5px; background:#0b1d27; padding:16px; margin:14px 0; overflow-wrap:anywhere; }
    .user-level-library h2 { margin:0; font-size:21px; }
    .user-level-library input { font:inherit; max-width:100%; padding:7px; }
    .user-level-library [role=status] { color:#ffce86; }
    .user-level-library button:disabled { opacity:.45; cursor:default; }
    .user-level-library .group-title { font-size:15px; letter-spacing:.12em; color:#8fd0d6; margin:22px 0 4px; }
    .user-level-library .campaign-card { border-color:#5e8aa0; background:#18304a; }
    .user-level-library .campaign-progress { color:#bfe9c9; }
    .user-level-library .campaign-warning { color:#ffb9a8; }
    .user-level-library .campaign-missions { padding-left:20px; margin:8px 0; }
    .user-level-library .campaign-missions li { margin:10px 0; }
    .user-level-library .campaign-missions .level-actions { margin:6px 0; }
    .user-level-library .campaign-missions button { min-height:32px; padding:4px 10px 4px 20px !important; font-size:13px !important; }
    .user-level-library .campaign-briefing { margin:4px 0; white-space:pre-line; }
    .user-level-library .campaign-inside { margin:2px 0; font-size:13px; color:#8fd0d6; }
    .user-level-library .campaign-beat { margin:10px 0; padding-left:12px; border-left:2px solid #5e8aa0; }
    .user-level-library .campaign-briefing.empty { font-style:italic; color:#7f98a8; }
    .user-level-library textarea, .user-level-library select { font:inherit; width:100%; max-width:100%; padding:7px; background:#0d1a26; color:#deedf4; border:1px solid #45677b; border-radius:5px; }
    .user-level-library label { display:block; margin:8px 0; }
    .user-level-library .campaign-add label { flex:1 1 240px; margin:0; }
    .user-level-library textarea:focus-visible, .user-level-library select:focus-visible { outline:2px solid #a4edf3; outline-offset:3px; }
  `;
  const article = document.createElement('article');
  const title = document.createElement('h1'); title.id = 'user-levels-title'; title.textContent = 'MY LEVELS';
  const help = document.createElement('p'); help.textContent = 'Play your own mines, chain them into campaigns with briefings, or import shared files. Everything stays in this browser; export files to share or back them up.';
  const toolbar = document.createElement('div'); toolbar.className = 'level-actions';
  const importButton = document.createElement('button'); importButton.textContent = 'Import level JSON';
  const designer = document.createElement('a'); designer.href = '/editor.html'; designer.textContent = 'Create a level'; designer.className = 'dk-btn';
  const newCampaign = document.createElement('button'); newCampaign.textContent = 'New campaign';
  const importCampaign = document.createElement('button'); importCampaign.textContent = 'Import campaign';
  const campaignFile = document.createElement('input'); campaignFile.id = 'user-campaign-file'; campaignFile.type = 'file'; campaignFile.accept = '.json,application/json'; campaignFile.hidden = true;
  const campaignTitle = document.createElement('h2'); campaignTitle.className = 'group-title'; campaignTitle.textContent = 'CAMPAIGNS';
  const levelTitle = document.createElement('h2'); levelTitle.className = 'group-title'; levelTitle.textContent = 'LEVELS';
  /** @type {HTMLElement} */ let campaignList = document.createElement('div');
  const file = document.createElement('input'); file.id = 'user-level-file'; file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  const status = document.createElement('p'); status.setAttribute('role', 'status'); status.textContent = library.status;
  const list = document.createElement('div'); list.id = 'user-level-list';
  const returnButton = document.createElement('button'); returnButton.textContent = 'RETURN TO MAIN MENU'; returnButton.onclick = back;
  // Online sharing (Phase 5): levels uploaded to the game server everyone can browse.
  const api = options.api ?? createGameServerApi();
  const sharedButton = document.createElement('button'); sharedButton.textContent = 'Browse shared levels';
  const sharedTitle = document.createElement('h2'); sharedTitle.className = 'group-title'; sharedTitle.textContent = 'SHARED ONLINE'; sharedTitle.hidden = true;
  const sharedList = document.createElement('div'); sharedList.id = 'shared-level-list'; sharedList.hidden = true;
  if (!api.available) { sharedButton.disabled = true; sharedButton.title = 'Set a game server in Play Online first'; }
  toolbar.append(importButton, designer, newCampaign, importCampaign, sharedButton);
  article.append(title, help, toolbar, file, campaignFile, status, sharedTitle, sharedList, campaignTitle, campaignList, levelTitle, list, returnButton); root.append(style, article);

  sharedButton.onclick = async () => {
    sharedTitle.hidden = false; sharedList.hidden = false;
    sharedList.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Loading shared levels…' }));
    const result = await api.listLevels();
    sharedList.replaceChildren();
    if (!result || result.error) { sharedList.append(Object.assign(document.createElement('p'), { textContent: 'The game server could not be reached. Check the address in Play Online.' })); return; }
    if (!result.levels.length) { sharedList.append(Object.assign(document.createElement('p'), { textContent: 'Nothing shared yet. Use "Share online" on one of your levels.' })); return; }
    for (const shared of result.levels) {
      const card = document.createElement('section'); card.className = 'level-card'; card.dataset.sharedId = shared.id;
      const heading = document.createElement('h2'); heading.textContent = shared.name;
      const summary = document.createElement('p'); summary.textContent = `by ${shared.author} · ${shared.rooms} rooms · ${shared.downloads} downloads · ${new Date(shared.createdAt).toLocaleDateString()}`;
      const actions = document.createElement('div'); actions.className = 'level-actions';
      /** @param {boolean} keep */
      const fetchLevel = async keep => {
        const got = await api.getLevel(shared.id);
        if (!got?.document) { status.textContent = 'That level could not be downloaded.'; return; }
        if (!keep) { play(got.document); return; }
        run(() => { const entry = library.save(JSON.stringify(got.document)); status.textContent = `Saved ${entry.document.name} to My Levels. ${library.status}`; render(entry.key); });
      };
      const playButton = document.createElement('button'); playButton.textContent = 'Play'; playButton.onclick = () => fetchLevel(false);
      const keepButton = document.createElement('button'); keepButton.textContent = 'Save to My Levels'; keepButton.onclick = () => fetchLevel(true);
      // Reporting: a few reports hide the level until the server's moderator reviews it.
      const reportButton = document.createElement('button'); reportButton.textContent = 'Report'; reportButton.className = 'report-level';
      reportButton.title = 'Flag this level for the server moderator (spam, offensive or broken)';
      reportButton.onclick = async () => {
        const reason = window.prompt(`Report "${shared.name}" to the moderator? Say briefly what is wrong (optional).`, '');
        if (reason === null) return;
        const result = await api.reportLevel?.(shared.id, reason);
        status.textContent = result?.reported ? `Thanks. "${shared.name}" was reported to the moderator.`
          : result?.error === 'slow-down' ? 'You just sent a report. Try again in a few seconds.' : 'The report could not be sent.';
        if (result?.reported) { reportButton.disabled = true; reportButton.textContent = 'Reported'; }
      };
      actions.append(playButton, keepButton, reportButton); card.append(heading, summary, actions); sharedList.append(card);
    }
  };

  /** @param {unknown} error */
  const report = error => { status.textContent = `${error instanceof Error ? error.message : String(error)} ${library.status}`; };
  /** @param {() => void} action */
  function run(action) { try { action(); } catch (error) { report(error); } }
  /** @param {string | null} [focusKey] */
  function renderCampaigns(focusKey = null) {
    const next = campaignSection({ levels: library, campaigns, play: (key, index) => options.playCampaign?.(key, index),
      run, notify: message => { status.textContent = message; }, rerender: key => render(null, key ?? null) }, focusKey);
    campaignList.replaceWith(next); campaignList = next;
    if (focusKey) /** @type {HTMLElement | null} */ (next.querySelector(`[data-campaign-key="${CSS.escape(focusKey)}"] h2`))?.focus();
  }
  /** @param {string | null} [focusKey] @param {string | null} [campaignFocus] */
  function render(focusKey = null, campaignFocus = null) {
    renderCampaigns(campaignFocus);
    list.replaceChildren();
    const entries = library.list();
    if (!entries.length) { const empty = document.createElement('p'); empty.textContent = 'No saved levels yet. Import a JSON file or create a level in the designer.'; list.append(empty); }
    for (const entry of entries) {
      const card = document.createElement('section'); card.dataset.levelKey = entry.key; card.setAttribute('aria-label', entry.document.name);
      const heading = document.createElement('h2'); heading.textContent = entry.document.name;
      const count = entry.document.rooms.length, enemies = entry.document.entities.filter(entity => entity.kind === 'enemy').length;
      const summary = document.createElement('p'); summary.textContent = `${count} ${count === 1 ? 'space' : 'spaces'} · ${enemies} ${enemies === 1 ? 'enemy' : 'enemies'}`;
      const actions = document.createElement('div'); actions.className = 'level-actions';
      /** @param {string} label @param {() => void} action */
      const button = (label, action) => { const node = document.createElement('button'); node.textContent = label; node.onclick = () => run(action); actions.append(node); return node; };
      button('Play level', () => play(entry.document));
      if (library.persistent) { const edit = document.createElement('a'); edit.className = 'dk-btn'; edit.textContent = 'Open in editor'; edit.href = `/editor.html?level=${encodeURIComponent(entry.key)}`; actions.append(edit); }
      if (api.available) button('Share online', async () => {
        if (!window.confirm(`Share "${entry.document.name}" on ${api.base}? Anyone using that server can play and download it.`)) return;
        status.textContent = 'Uploading…';
        const result = await api.shareLevel(entry.document, { name: entry.document.name, author: savedServer().name || 'Anonymous' });
        status.textContent = result?.level ? `Shared ${result.level.name} online.` : result?.error === 'slow-down' ? 'You can share one level a minute. Try again shortly.'
          : result?.error === 'daily-limit' ? 'The daily sharing limit has been reached. Try again tomorrow.'
          : result?.error === 'library-full' ? 'The shared library is full right now.'
          : `Sharing failed: ${result?.details?.join('; ') ?? result?.error ?? 'server unreachable'}.`;
      });
      button('Export JSON', () => {
        const url = URL.createObjectURL(new Blob([serializeLevelDocument(entry.document)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = `${entry.document.id}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
      const rename = document.createElement('form'); rename.hidden = true;
      const label = document.createElement('label'); label.textContent = 'Level name ';
      const name = document.createElement('input'); name.value = entry.document.name; name.required = true; name.maxLength = 80; name.setAttribute('aria-label', 'Level name');
      const save = document.createElement('button'); save.textContent = 'Save name'; save.type = 'submit';
      const cancel = document.createElement('button'); cancel.textContent = 'Cancel rename'; cancel.type = 'button';
      const renameButton = button('Rename', () => { rename.hidden = false; name.focus(); name.select(); });
      cancel.onclick = () => { rename.hidden = true; renameButton.focus(); };
      rename.onkeydown = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); rename.hidden = true; renameButton.focus(); } };
      rename.onsubmit = event => { event.preventDefault(); run(() => { library.rename(entry.key, name.value); status.textContent = library.status; render(entry.key); }); };
      label.append(name); rename.append(label, save, cancel);
      button('Delete', () => {
        const used = campaigns.usage(entry.key);
        if (!window.confirm(`Delete "${entry.document.name}" from My Levels?${used.length ? ` It is a mission in: ${used.join(', ')}. Those campaigns will show it as missing.` : ''} Export JSON first if you want to keep a copy.`)) return;
        library.remove(entry.key); status.textContent = library.status; render(); importButton.focus();
      });
      card.append(heading, summary, actions, rename); list.append(card);
      if (entry.key === focusKey) actions.querySelector('button')?.focus();
    }
  }
  importButton.onclick = () => file.click();
  newCampaign.onclick = () => run(() => {
    const created = campaigns.create(`My campaign ${campaigns.campaigns.length + 1}`);
    status.textContent = `Created ${created.name}. Write its story line, then add missions from your levels. ${campaigns.status}`;
    render(null, created.key);
    const card = campaignList.querySelector(`[data-campaign-key="${CSS.escape(created.key)}"]`);
    /** @type {HTMLButtonElement | null | undefined} */ (card?.querySelector('[aria-label^="Edit the story line"]'))?.click();
  });
  importCampaign.onclick = () => campaignFile.click();
  campaignFile.onchange = async () => {
    const selected = campaignFile.files?.[0]; if (!selected) return;
    try {
      if (selected.size > CAMPAIGN_LIMITS.bundle) throw new Error('Campaign file exceeds its size limit.');
      const created = importCampaignBundle(await selected.text(), library, campaigns);
      status.textContent = `Imported campaign ${created.name} with ${created.missions.length} level(s). ${campaigns.status}`; render(null, created.key);
    } catch (error) { report(error); }
    finally { campaignFile.value = ''; }
  };
  file.onchange = async () => {
    const selected = file.files?.[0]; if (!selected) return;
    try {
      if (selected.size > LIMITS.text * 4) throw new Error('File exceeds the level size limit.');
      const entry = library.save(await selected.text());
      status.textContent = `${library.persistent ? 'Imported' : 'Opened temporarily'}: ${entry.document.name}. ${library.status}`; render(entry.key);
    } catch (error) { report(error); }
    finally { file.value = ''; }
  };
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); back(); }
    if (event.key !== 'Tab') return;
    const controls = [...root.querySelectorAll('button,a,input,select,textarea')].filter(node => node instanceof HTMLElement && node.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first && last instanceof HTMLElement) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last && first instanceof HTMLElement) { event.preventDefault(); first.focus(); }
  });
  render();
  return root;
}
