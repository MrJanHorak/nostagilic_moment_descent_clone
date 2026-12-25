import document from './documents/deep-relay.v18.json' with { type: 'json' };
import withBillboards from './LevelBillboards.js';
import compileLevelDocument from './document/compileLevelDocument.js';

export default function createDeepRelayLevel() { return compileLevelDocument(withBillboards(document)); }
