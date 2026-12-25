import { CAMPAIGN_LIMITS } from '../core/UserCampaignLibrary.js';

/** Put the mine being edited into a campaign, and write the words around it, without
 * leaving the builder. Campaigns are the same ones My Levels plays. */

/** @typedef {{ menu: import('./ViewportMenu.js').default, campaigns: import('../core/UserCampaignLibrary.js').default,
 *   levelKey: () => string | null, save: () => string | null, openRadio: () => void, notice: (message: string) => void }} CampaignDialogContext */

/** @param {string} label @param {HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement} control @param {string} value @param {string} [hint] */
function field(label, control, value, hint = '') {
  const wrap = document.createElement('label'); wrap.textContent = label; control.value = value;
  if ('placeholder' in control) control.placeholder = hint;
  wrap.append(control); return wrap;
}
/** @param {number} limit @param {number} rows */
function area(limit, rows) { const node = document.createElement('textarea'); node.maxLength = limit; node.rows = rows; return node; }

/** @param {CampaignDialogContext} context @param {string} [chosen] */
export default function campaignDialog(context, chosen = '') {
  const { menu, campaigns } = context;
  campaigns.sync();
  const key = context.levelKey(), list = campaigns.list();
  const home = list.find(campaign => campaign.key === chosen) ?? list.find(campaign => campaign.missions.some(mission => mission.levelKey === key)) ?? list.at(-1) ?? null;
  const fresh = chosen === 'new' || !home, campaign = fresh ? null : home;
  const index = campaign ? campaign.missions.findIndex(mission => mission.levelKey === key) : -1, mission = campaign?.missions[index] ?? null;
  const root = menu.panel('Campaign and story line', 'A campaign plays your mines in order and tells one story. Write it here: an opening, a briefing before each mission, and an ending. What is said during the mission is under Radio messages.', 'dialog');
  root.classList.add('story-dialog', 'campaign-dialog');
  const form = document.createElement('form');

  if (list.length) {
    const pick = document.createElement('select');
    for (const item of list) pick.add(new Option(`${item.name} (${item.missions.length} mission${item.missions.length === 1 ? '' : 's'})`, item.key));
    pick.add(new Option('New campaign…', 'new'));
    form.append(field('Campaign', pick, campaign?.key ?? 'new')); pick.onchange = () => campaignDialog(context, pick.value);
  }
  const name = document.createElement('input'); name.required = true; name.maxLength = CAMPAIGN_LIMITS.name;
  const opening = area(CAMPAIGN_LIMITS.story, 3), briefing = area(CAMPAIGN_LIMITS.briefing, 3), ending = area(CAMPAIGN_LIMITS.story, 3);
  const place = document.createElement('p'); place.className = 'story-trigger';
  const number = mission ? index + 1 : (campaign?.missions.length ?? 0) + 1;
  place.textContent = mission ? `This mine is mission ${number} of ${campaign?.missions.length}` : `This mine will be added as mission ${number}`;
  form.append(field('Campaign name', name, campaign?.name ?? '', 'The Long Way Down'),
    field('Opening: shown before mission 1', opening, campaign?.opening ?? '', 'Who is the pilot, and why are they here?'), place,
    field(`Briefing: shown before mission ${number}`, briefing, mission?.briefing ?? '', 'What has happened, and what must the pilot do?'),
    field('Ending: shown after the last mission', ending, campaign?.ending ?? '', 'What did it all mean?'));

  const buttons = document.createElement('div'); buttons.className = 'popover-buttons';
  /** @param {string} label @param {() => void} action */
  const button = (label, action) => { const node = document.createElement('button'); node.type = 'button'; node.textContent = label; node.onclick = action; buttons.append(node); };
  const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'primary'; submit.textContent = mission ? 'Save story line' : `Add as mission ${number}`; buttons.append(submit);
  button('Radio messages…', context.openRadio); button('Close', () => menu.close(true));
  if (campaign) { const link = document.createElement('a'); link.href = '/?my-levels'; link.textContent = 'See the whole campaign'; const line = document.createElement('p'); line.append(link); form.append(line); }
  form.append(buttons); root.append(form);
  form.onsubmit = event => {
    event.preventDefault();
    try {
      // The campaign holds the saved copy of this mine, so save it first.
      const levelKey = context.save(); if (!levelKey) return;
      const words = { name: name.value, opening: opening.value, ending: ending.value };
      const target = campaign ? campaigns.update(campaign.key, words) : campaigns.create(words.name, '', [], words);
      const place = target.missions.find(item => item.id === mission?.id);
      if (place) campaigns.setBriefing(target.key, place.id, briefing.value); else campaigns.addMission(target.key, levelKey, briefing.value);
      campaignDialog(context, target.key);
      context.notice(`${target.name}: mission ${number} saved. Play the campaign, or change the order, in My Levels. ${campaigns.persistent ? '' : campaigns.status}`.trim());
    } catch (error) { menu.error(error); }
  };
  menu.position();
  (campaign ? briefing : name).focus();
}
