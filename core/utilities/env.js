// Minimal .env loader (no dependencies).
// - Tolerates "KEY = value", quotes, comments and CRLF.
// - Never overrides variables already set in the real environment (server config wins).
// - Accepts GEMINI_API as an alias for GEMINI_API_KEY.

const fs = require('fs');
const path = require('path');

const ALIASES = { GEMINI_API: 'GEMINI_API_KEY' };

function parse(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out[key] = val;
  }
  return out;
}

function loadEnv(file = path.resolve(__dirname, '../../.env')) {
  let values = {};
  if (fs.existsSync(file)) values = parse(fs.readFileSync(file, 'utf8'));
  for (const [k, v] of Object.entries(values)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
  for (const [alias, canonical] of Object.entries(ALIASES)) {
    if (!process.env[canonical] && process.env[alias]) process.env[canonical] = process.env[alias];
  }
  return Object.keys(values);
}

module.exports = { loadEnv, parse };
