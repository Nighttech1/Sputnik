const { createHash } = require('node:crypto');
const KEYS = ['spheres', 'habits', 'dreams', 'milestones', 'calendar_events'];
function sectionVersions(dump) {
  return Object.fromEntries(KEYS.map(key => [key,
    createHash('sha256').update(JSON.stringify(dump[key] ?? (key === 'milestones' ? {} : []))).digest('hex')
  ]));
}
function verifiedSections(dump, proofs) {
  const versions = sectionVersions(dump);
  return new Set(KEYS.filter(key => typeof proofs?.[key] === 'string' && proofs[key] === versions[key]));
}
module.exports = { sectionVersions, verifiedSections };
