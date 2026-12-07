// Content policy: loads config/content-policy.json (re-read on every call, so edits apply without a
// restart) and screens ideas. Gemini is told the rules up front; this is the hard check afterwards.

const fs = require('fs');
const path = require('path');

const POLICY_FILE = process.env.CONTENT_POLICY_FILE || path.resolve(__dirname, '../../config/content-policy.json');

function loadPolicy(file = POLICY_FILE) {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    allowRealPeople: p.allowRealPeople !== false,
    realPeopleRules: p.realPeopleRules || [],
    blockedTopics: p.blockedTopics || [],
    blockedTerms: (p.blockedTerms || []).map(t => String(t).toLowerCase().trim()).filter(Boolean),
    disclaimerRealPeople: p.disclaimerRealPeople || '',
    disclaimerAlways: p.disclaimerAlways || ''
  };
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Returns { ok, reasons[] }. `texts` is every string of the idea.
function screen(texts, { realPeople = false } = {}, policy = loadPolicy()) {
  const reasons = [];
  const hay = ' ' + texts.filter(Boolean).join(' \n ').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '') + ' ';
  for (const term of policy.blockedTerms) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(term)}([^a-z0-9]|$)`, 'i');
    if (re.test(hay)) reasons.push(`blocked term "${term}"`);
  }
  if (realPeople && !policy.allowRealPeople) reasons.push('real people are switched off in content-policy.json');
  return { ok: reasons.length === 0, reasons };
}

module.exports = { loadPolicy, screen, POLICY_FILE };
