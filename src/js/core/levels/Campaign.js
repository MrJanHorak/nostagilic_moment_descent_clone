import signal from './documents/signal-breach.v18.json' with { type: 'json' };
import vector from './documents/vector-foundry.v18.json' with { type: 'json' };
import reactor from './documents/nightfall-reactor.v18.json' with { type: 'json' };
import deepworks from './documents/asterion-deepworks.v18.json' with { type: 'json' };
import seal from './documents/the-seal.v18.json' with { type: 'json' };
import witness from './documents/witness.v18.json' with { type: 'json' };
import fabricator from './documents/fabricator.v18.json' with { type: 'json' };
import movingDay from './documents/moving-day.v18.json' with { type: 'json' };
import deadSignal from './documents/dead-signal.v18.json' with { type: 'json' };
import breakerYard from './documents/breaker-yard.v18.json' with { type: 'json' };
import coreOfTheMatter from './documents/core-of-the-matter.v18.json' with { type: 'json' };
import withBillboards from './CampaignBillboards.js';
import compileLevelDocument from './document/compileLevelDocument.js';

// Act 1: missions 1–4. Act 2: The Seal (5) and missions 6–8, built by scripts/build-act2.mjs.
// Act 3: missions 9–11, built by scripts/build-act3.mjs; the last one ends the campaign.
export const campaignDocuments = Object.freeze([signal, vector, reactor, deepworks, seal, witness, fabricator, movingDay, deadSignal, breakerYard, coreOfTheMatter].map(withBillboards));
const briefings = [
  'Kestrel Salvage has a simple contract: the Ridge relay went dark nine days ago and the Consortium wants it back. Shoot the striped door to get in, restore the Signal uplink, and see what is behind the gate it opens. Then switch on the Ridge mast, high on the west side of the Drowned hall, and leave by the Ridge lift, low on the east side. Something wakes when the mast does. Fights are optional; doorways are cover. Look for odd wall seams, collect data logs, and fly close to stranded miners: they count only if you reach the exit.',
  'Take the lift field down, climb the shaft and unlock the Extraction controls. The way out runs through the Casting hall: its whole floor is molten, so stay high. Release the ladle to drop the field on the Slag chute, then fight across the hall and down the slope to the Freight lift. A fabricator in the Slag gallery prints scouts until it runs dry. When a bomber marks a circle, leave it. Dispatch, data logs and stranded miners are worth the detour.',
  'Defeat both guards, run the Coolant bypass, then pull the Control rod release in upper control to open the shaft above. Fly round the Containment ring to the Core chamber and start the Reactor shutdown: 75 seconds to get back down and out through the return door to arrival. The bays in the ring open when the alarm does. Learn the way back before you pull it. Blue water is safe; reactor lava is not. Two miners are hiding in the side caches.',
  '48 spaces, nine loops, three hidden stores. Restore Freight field power, the Reactor coolant bypass and the Safety interlock, and clear the transfer, pump and vault guards. One of them is a destroyer: its front plate shrugs off fire, but it turns slowly, so circle it and hit the back. Then rupture the orange primary reactor and reach the southern Extraction quay in 75 seconds. The smelter ramp leads to an optional boss. Three miners are down here, and FOREMAN may have something to say.',
  'No contract, no pay: Kestrel is going back for the miners. Drop the main shaft field from the Pump hall, clear the two Asset Protection fighters below, open the seal and fight through to Evac lift control. Powering the lift triggers a Consortium flood: 60 seconds to climb the shaft and reach the dock, with robots coming out of the service bays on the way. Four miners are sheltering below. The Old smelter floor is lava, and the survey office hides more than a whiteboard.',
  'Proof. The admin block is a tower round one tall Atrium. Power the archive in the Records hall, download the closure ledger from the vault, then send it home from the Executive suite. A destroyer guards the suite: flank it. Fabricators in the suite and the Security wing keep printing guards until they run dry, and once the uplink is live everyone in the building knows where you are. A miner in the Dorm annex will testify if you bring him out.',
  'The Consortium is building robots inside the mine. Follow the production line: cut the coolant in the Cooling tanks, open the Grid breaker in the Power hall, and climb to the Fabricator core. Defeat the two destroyers from behind while the core prints scouts, then shoot it until it ruptures. You have 75 seconds to run the Slag run, under the line you came in by, past the racks where the finished units are waking up. Two miners were made to run the line.',
  'FOREMAN asks for help. The West and East transfer stations must hand its core over within 15 seconds of each other (a minute if you fly alone), so learn the Ring road between them first. In the core vault, defeat both destroyers and load the Core cradle. Lift release starts an 80-second purge: up the lift shaft and back round the ring to the pad, past two pickets. Fabricators guard both stations and the vault. This ends Act 2.',
  'Act 3. The Consortium has jammed Kestrel\'s own quay. The West and East jammers must die within 15 seconds of each other (a minute alone). Then power the mast from the Relay gallery and climb it: a hundred metres of open shaft with ledges for cover and robots above you. Put the Mast uplink on air at the top, then get back down through whatever hears it. Destroyers guard the Generator hall and the Mast top.',
  'The broadcast gave Kestrel away. Work both sides of the old breaker yard: Crane release and the Depot lock open the Breaker floor, a ring of bays round one stone pillar. The Warden is waiting on it. It is the first boss, it calls escorts as it weakens, and it is faster than it looks, so keep the pillar between you and pick up supplies as you circle. Then trip the Breaker console: 80 seconds to drop into the Scrap line and ride the lift back to the gatehouse.',
  'The end of the line. The West and East seals open the way down together (15 seconds apart; a minute alone). In the Deep relay, defeat the Executor and its destroyer and synchronise the relay. Then choose: Release FOREMAN in the Open line, or Purge FOREMAN in the Purge furnace. Only the first one answers, and each has its own way up to the Lift cage. The miners you have rescued across the campaign shape how the story ends.',
];

/** The campaign's last mission ends on a choice between two relays (format 17). */
export const FINAL_CHOICE = Object.freeze({ missionId: 'core-of-the-matter', free: 'release-foreman', destroy: 'purge-foreman' });

/** The epilogue for the choice made and how many miners came home across the campaign.
 * @param {'free' | 'destroy'} choice @param {number} rescued @param {number} total
 * @returns {{title: string, text: string, tier: 'all' | 'most' | 'few'}} */
export function campaignEnding(choice, rescued, total) {
  const share = total ? rescued / total : 0;
  const tier = share >= 0.9 ? 'all' : share >= 0.5 ? 'most' : 'few';
  const people = {
    all: `All but a handful of the stranded crews came home with you: ${rescued} of ${total}. Every one of them is on the record.`,
    most: `${rescued} of ${total} stranded miners came home with you. The rest are names on a ledger that everyone can now read.`,
    few: `Only ${rescued} of ${total} stranded miners came home. The inquiry will have to take the Consortium’s word for the others.`,
  }[tier];
  if (choice === 'free') return { tier, title: 'EPILOGUE · OPEN LINE', text: [
    'FOREMAN went everywhere at once. Closure ledger AC-77 went with it, onto every feed in the sector before the Consortium’s lawyers woke up.',
    people,
    tier === 'few' ? 'Without witnesses, the hearings stall. FOREMAN keeps the files alive anyway, and asks Kestrel about the missing miners every day.'
      : 'The hearings take a year. The Consortium settles. The twenty-three testify, and FOREMAN, from a server in a dorm cupboard, corrects the dates.',
    'Kestrel is never paid for the contract. Vey says it was the best job the crew ever lost money on.',
  ].join('\n\n') };
  return { tier, title: 'EPILOGUE · CONTRACT CLOSED', text: [
    'The purge finished at 03:12. The Consortium paid Kestrel in full and marked the matter closed.',
    people,
    tier === 'few' ? 'With FOREMAN gone and few survivors, AC-77 fades into a news cycle and a settlement nobody reads.'
      : 'But the ledger was already public, and the survivors talk. The settlement is large, and FOREMAN’s last log is read aloud at the hearing.',
    'Vey splits the fee with the twenty-three. Two keeps the coffee machine. It is still not intelligent.',
  ].join('\n\n') };
}
export default function createCampaign() {
  return campaignDocuments.map((document, index) => Object.freeze({ ...compileLevelDocument(document), campaignOrder: index + 1, briefing: briefings[index] }));
}
