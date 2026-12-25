import document from './documents/fighter-proving-ground.v18.json' with { type: 'json' };
import withBillboards from './LevelBillboards.js';
import compileLevelDocument from './document/compileLevelDocument.js';

export default function createFighterDrill() {
  return Object.freeze({ ...compileLevelDocument(withBillboards(document)),
    briefing: 'Two fighters, four connected spaces and a flank route. Track their sideways and vertical movement; amber means charging, blue marks recovery. Use walls for cover and change height. Clear both guards, then return to the green exit in the blue sparring room. Eight pulse hits defeat a fighter here; fly into cyan salvage to unlock or reload the piercing laser (2 to select). Ammunition and repairs are in the eastern loop.',
  });
}
