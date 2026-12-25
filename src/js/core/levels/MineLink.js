import document from './documents/mine-link.v18.json' with { type: 'json' };
import withBillboards from './LevelBillboards.js';
import compileLevelDocument from './document/compileLevelDocument.js';

export default function createMineLinkLevel() { return compileLevelDocument(withBillboards(document)); }
