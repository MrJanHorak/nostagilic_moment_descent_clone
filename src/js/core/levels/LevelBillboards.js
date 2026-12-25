/** Which posters hang where in the game's own levels. They are kept apart from the level files,
 * which the scripts/build-*.mjs scripts write afresh, and are added as the levels load.
 *
 * No level shows the same poster twice. Act 1 is the Consortium as it likes to be seen, with Asset
 * Protection first showing up in Asterion Deepworks. From Act 2 on, Kestrel's own docks carry
 * Kestrel's own sign. */

/** @typedef {import('../../levelDocument.js').BillboardDocument} BillboardDocument */
/** @typedef {[roomId: string, face: BillboardDocument['face'], u: number, v: number, width: BillboardDocument['width'], poster: BillboardDocument['poster']]} Hung */

/** @type {Readonly<Record<string, readonly Hung[]>>} */
const HUNG = {
  // The campaign.
  'signal-breach': [['arrival', 'negativeX', -5.5, 0, 6, 'safety'], ['signal-hall', 'negativeX', 0, 0.5, 8, 'consortium'], ['supply-bay', 'positiveX', 0, 0.5, 6, 'store'], ['extraction', 'positiveX', 0, 0.5, 8, 'foreman'], ['drowned-hall', 'negativeZ', 0, 2, 12, 'vacant']],
  'vector-foundry': [['arrival', 'positiveX', 0, 0.5, 8, 'overtime'], ['lift-control', 'negativeX', 0, 0.5, 6, 'coffee'], ['casting-hall', 'positiveX', 0, 5, 12, 'boots'], ['freight-lift', 'negativeX', 0, 0.5, 8, 'ration']],
  'nightfall-reactor': [['arrival', 'negativeX', 0, 0.5, 8, 'air'], ['reactor', 'positiveX', 0, 1, 8, 'insurance'], ['ring-s', 'negativeZ', 0, 0.5, 8, 'employee'], ['upper-control', 'negativeX', 0, 1, 6, 'silence']],
  'asterion-deepworks': [['arrival-concourse', 'negativeZ', 0, 4, 12, 'consortium'], ['arrival-concourse', 'positiveX', -9.5, 1, 12, 'credit'], ['security-control', 'positiveX', 0, 0.5, 6, 'security'], ['observation-deck', 'positiveZ', 0, 1, 8, 'surface']],
  'the-seal': [['kestrel-dock', 'positiveX', 0, 1, 8, 'kestrel'], ['shaft-gallery', 'negativeZ', 0, 0.5, 8, 'security'], ['survey-office', 'negativeX', 0, 0.5, 6, 'letters'], ['lower-dorms', 'negativeZ', 0, 1, 12, 'housing']],
  witness: [['reception', 'negativeZ', 0, 0, 12, 'consortium'], ['records-hall', 'positiveZ', 0, 0.5, 8, 'silence'], ['security-wing', 'positiveX', 0, 0.5, 8, 'meetings'], ['executive-suite', 'negativeZ', 0, 1, 12, 'credit'], ['dorm-annex', 'negativeX', 0, 0, 6, 'housing']],
  fabricator: [['kestrel-pad', 'negativeX', 0, 0.5, 8, 'kestrel'], ['assembly-west', 'positiveX', 0, 1, 12, 'employee'], ['assembly-east', 'negativeX', 0, 1, 12, 'overtime'], ['core-gallery', 'negativeX', 0, 0.5, 8, 'safety']],
  'moving-day': [['kestrel-pad', 'positiveX', 0, 0.5, 8, 'kestrel'], ['service-ring', 'negativeZ', -6.5, 0.5, 6, 'coffee'], ['vault-head', 'negativeZ', 0, 0.5, 8, 'foreman'], ['lift-top', 'positiveZ', 0, 0.5, 8, 'store']],
  'dead-signal': [['kestrel-quay', 'positiveZ', 0, 1, 12, 'kestrel'], ['concourse', 'negativeZ', -7.5, 0.5, 8, 'security'], ['west-pier', 'positiveZ', 0, 0.5, 8, 'air'], ['relay-gallery', 'negativeX', 0, 0.5, 8, 'letters']],
  'breaker-yard': [['kestrel-pad', 'positiveX', 0, 0.5, 8, 'kestrel'], ['gatehouse', 'negativeZ', -6.5, 0.5, 6, 'ration'], ['west-yard', 'negativeX', 0, 2, 12, 'vacant'], ['consortium-depot', 'negativeZ', 0, 0.5, 8, 'meetings']],
  'core-of-the-matter': [['kestrel-pad', 'positiveX', 0, 0.5, 8, 'kestrel'], ['antechamber', 'negativeZ', -6.5, 0.5, 6, 'silence'], ['descent-head', 'negativeZ', 0, 0.5, 8, 'insurance'], ['deep-relay', 'negativeX', 0, 11, 12, 'consortium']],
  // Team missions.
  'team-twin-valves': [['kestrel-drop', 'positiveZ', 0, 0.5, 8, 'kestrel'], ['west-pumphouse', 'positiveZ', 0, 1, 8, 'air'], ['east-pumphouse', 'positiveZ', 0, 1, 8, 'safety'], ['release-chamber', 'negativeX', 0, 1, 12, 'surface']],
  'team-deep-freight': [['freight-dock', 'negativeX', 0, 1, 12, 'store'], ['rail-control', 'negativeX', 0, 0.5, 6, 'boots'], ['switch-room', 'positiveX', 0, 0.5, 6, 'employee'], ['cargo-hold', 'positiveZ', 0, 1, 12, 'security'], ['line-yard', 'negativeX', 0, 8, 12, 'overtime']],
  // Anarchy.
  'foundry-ring': [['north-bay', 'negativeZ', 0, 0.5, 8, 'overtime'], ['south-bay', 'positiveZ', 0, 0.5, 8, 'coffee'], ['east-bay', 'positiveX', 0, 0.5, 8, 'ration'], ['west-bay', 'negativeX', 0, 0.5, 8, 'vacant'], ['north-gantry', 'negativeZ', 0, 0.5, 8, 'consortium'], ['slag-pit', 'positiveZ', 0, 0.5, 8, 'insurance']],
  // Practice.
  'bomber-drill': [['sparring-floor', 'negativeX', 0, 0.5, 8, 'boots'], ['north-bay', 'negativeZ', 0, 0.5, 8, 'insurance']],
  'fighter-proving-ground': [['sparring-floor', 'positiveZ', 0, 0.5, 8, 'employee'], ['north-bay', 'negativeZ', 0, 0.5, 8, 'safety']],
  'crossfire-relay': [['arrival', 'negativeX', 0, 0.5, 8, 'security'], ['crossfire-hall', 'negativeZ', 0, 0.5, 8, 'vacant']],
  'deep-relay': [['docking-bay', 'positiveZ', 0, 0.5, 8, 'air'], ['ore-works', 'negativeZ', 0, 0.5, 8, 'overtime'], ['relay-control', 'negativeZ', 0, 1, 8, 'letters']],
  'mine-link': [['bay', 'positiveZ', 0, 0.5, 8, 'consortium'], ['upper', 'positiveZ', 0, 0.5, 8, 'credit']],
  'relay-gate': [['bay', 'positiveZ', 0, 0.5, 8, 'foreman'], ['upper', 'negativeZ', 0, 0.5, 8, 'ration']],
};

/** A level with its billboards up (level format 20). Levels without any come back unchanged.
 * @param {any} document an authored level document @returns {any} */
export default function withBillboards(document) {
  const hung = HUNG[document.id];
  return hung ? { ...document, formatVersion: 20, billboards: hung.map(([roomId, face, u, v, width, poster], index) => ({ id: `billboard-${index + 1}`, roomId, face, offset: [u, v], width, poster })) } : document;
}
