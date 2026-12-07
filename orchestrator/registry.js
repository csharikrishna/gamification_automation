// Backward-compatibility re-export. The canonical registry lives in core/engine/registry.js
// and discovers games from games/*/manifest.js — no game is named here.
module.exports = require('../core/engine/registry');
