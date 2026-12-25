/** Which Asterion posters hang where in the campaign. They are kept apart from the mission files,
 * which the scripts/build-*.mjs scripts write afresh, and are added as the missions load.
 *
 * Act 1 is the Consortium as it likes to be seen, with Asset Protection first showing up in
 * Asterion Deepworks. From Act 2 on, Kestrel's own docks carry Kestrel's own sign. */

/** @typedef {import('../../levelDocument.js').BillboardDocument} BillboardDocument */
/** @typedef {[roomId: string, face: BillboardDocument['face'], u: number, v: number, width: BillboardDocument['width'], poster: BillboardDocument['poster']]} Hung */

/** @type {Readonly<Record<string, readonly Hung[]>>} */
const HUNG = {
  'signal-breach': [['arrival', 'negativeX', -5.5, 0, 6, 'safety'], ['signal-hall', 'negativeX', 0, 0.5, 8, 'consortium'], ['supply-bay', 'positiveX', 0, 0.5, 6, 'store'], ['drowned-hall', 'negativeZ', 0, 2, 12, 'air']],
  'vector-foundry': [['arrival', 'positiveX', 0, 0.5, 8, 'overtime'], ['lift-control', 'negativeX', 0, 0.5, 6, 'coffee'], ['casting-hall', 'positiveX', 0, 5, 12, 'safety']],
  'nightfall-reactor': [['arrival', 'negativeX', 0, 0.5, 8, 'air'], ['reactor', 'positiveX', 0, 1, 8, 'consortium'], ['upper-control', 'negativeX', 0, 1, 6, 'silence']],
  'asterion-deepworks': [['arrival-concourse', 'negativeZ', 0, 4, 12, 'consortium'], ['arrival-concourse', 'positiveX', -9.5, 1, 12, 'overtime'], ['security-control', 'positiveX', 0, 0.5, 6, 'security'], ['observation-deck', 'positiveZ', 0, 1, 8, 'silence']],
  'the-seal': [['kestrel-dock', 'positiveX', 0, 1, 8, 'kestrel'], ['shaft-gallery', 'negativeZ', 0, 0.5, 8, 'security'], ['lower-dorms', 'negativeZ', 0, 1, 12, 'housing']],
  witness: [['reception', 'negativeZ', 0, 0, 12, 'consortium'], ['records-hall', 'positiveZ', 0, 0.5, 8, 'silence'], ['security-wing', 'positiveX', 0, 0.5, 8, 'security'], ['dorm-annex', 'negativeX', 0, 0, 6, 'housing']],
  fabricator: [['kestrel-pad', 'negativeX', 0, 0.5, 8, 'kestrel'], ['assembly-west', 'positiveX', 0, 1, 12, 'overtime'], ['assembly-east', 'negativeX', 0, 1, 12, 'security']],
  'moving-day': [['service-ring', 'negativeZ', -6.5, 0.5, 6, 'coffee'], ['vault-head', 'negativeZ', 0, 0.5, 8, 'silence'], ['lift-top', 'positiveZ', 0, 0.5, 8, 'store']],
  'dead-signal': [['kestrel-quay', 'positiveZ', 0, 1, 12, 'kestrel'], ['concourse', 'negativeZ', -7.5, 0.5, 8, 'security'], ['west-pier', 'positiveZ', 0, 0.5, 8, 'air']],
  'breaker-yard': [['gatehouse', 'negativeZ', -6.5, 0.5, 6, 'store'], ['west-yard', 'negativeX', 0, 2, 12, 'consortium'], ['consortium-depot', 'negativeZ', 0, 0.5, 8, 'security']],
  'core-of-the-matter': [['kestrel-pad', 'positiveX', 0, 0.5, 8, 'kestrel'], ['descent-head', 'negativeZ', 0, 0.5, 8, 'silence'], ['deep-relay', 'negativeX', 0, 11, 12, 'consortium']],
};

/** A mission with its billboards up (level format 20). Missions without any come back unchanged.
 * @param {any} document an authored level document @returns {any} */
export default function withBillboards(document) {
  const hung = HUNG[document.id];
  return hung ? { ...document, formatVersion: 20, billboards: hung.map(([roomId, face, u, v, width, poster], index) => ({ id: `billboard-${index + 1}`, roomId, face, offset: [u, v], width, poster })) } : document;
}
