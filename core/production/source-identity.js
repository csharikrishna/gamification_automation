'use strict';
const { execFileSync } = require('node:child_process');

function sourceIdentity(root) {
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  return { commit: git(['rev-parse', 'HEAD']), tree: git(['rev-parse', 'HEAD^{tree}']),
    dirty: git(['status', '--porcelain', '--untracked-files=normal']).length > 0 };
}

module.exports = { sourceIdentity };
