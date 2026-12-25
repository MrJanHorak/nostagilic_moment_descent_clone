import twinValves from './documents/team-twin-valves.v18.json' with { type: 'json' };
import deepFreight from './documents/team-deep-freight.v18.json' with { type: 'json' };
import withBillboards from './LevelBillboards.js';
import compileLevelDocument from './document/compileLevelDocument.js';

/** Missions designed for a team (Phase 4): linked relays split the pilots up.
 * Built by scripts/build-team-missions.mjs. Solo pilots may fly them too: linked
 * windows are four times longer alone. */
export const teamDocuments = Object.freeze([twinValves, deepFreight].map(withBillboards));
const briefings = [
  'Team mission for 2–4 pilots. The pressure core opens only when the West and East valves turn within 12 seconds of each other, so split up, one wing each. Two destroyers hold the core: one pilot keeps a destroyer busy, the other gets behind it. Then split again, straight up and straight down, for the two bleed valves (10 seconds apart). Clear the Release chamber, pull Pressure release and get back to the drop in 50 seconds. Flying solo? You get four times as long between valves.',
  'Team mission for 2–4 pilots. Close the deep freight line Asset Protection came in on. The North and South cranes lower the freight shaft together (12 seconds apart); in the Cargo hold, the West and East rail switches open the freight lock together (8 seconds; the switch room floor is slag). Past the line destroyer is the Marshalling yard, and the Freight Hauler: a boss that can only look at one of you. Pull Line release and be back at the dock in 75 seconds. Solo windows are four times longer, but bring a friend for this one.',
];
export default function createTeamMissions() {
  return teamDocuments.map((document, index) => Object.freeze({ ...compileLevelDocument(document), team: true, briefing: briefings[index] }));
}
