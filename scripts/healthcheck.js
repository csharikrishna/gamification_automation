// Container healthcheck: healthy while the worker's heartbeat is recent.
const fs = require('fs');
const path = require('path');
const file = path.join(process.env.DATA_DIR || path.resolve(__dirname, '../data'), 'heartbeat.json');
const maxAgeMin = parseFloat(process.env.HEALTH_MAX_AGE_MIN) || 30;
try {
  const hb = JSON.parse(fs.readFileSync(file, 'utf8'));
  const ageMin = (Date.now() - Date.parse(hb.at)) / 60000;
  if (ageMin > maxAgeMin) { console.error(`stale heartbeat: ${ageMin.toFixed(1)} min (stage ${hb.stage})`); process.exit(1); }
  console.log(`ok: ${hb.stage}, ${ageMin.toFixed(1)} min ago`);
} catch (e) {
  console.error(`no heartbeat: ${e.message}`);
  process.exit(1);
}
