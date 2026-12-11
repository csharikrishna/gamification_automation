'use strict';
// Run on a native clean checkout. Output must be outside the repo or git-ignored.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const { CHECKS, sha256 } = require('./lib/marble-release-evidence');
const root = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
function verify(destination) {
  if (!destination) throw new Error('Usage: npm run verify:marble-lab-release -- ARTIFACTS_DIR');
  const output = path.resolve(destination);
  const logDir = path.join(output, 'test_results');
  const codeDir = path.join(output, 'code_review');
  const npm = process.env.npm_execpath;
  if (!npm || !fs.existsSync(npm)) throw new Error('Invoke via npm run verify:marble-lab-release');
  if (git('status', '--porcelain', '--untracked-files=normal')) throw new Error('Native verification requires a clean checkout');
  if (fs.existsSync(logDir) && fs.readdirSync(logDir).length) throw new Error('Refusing to overwrite existing native test evidence');
  const auditFile = path.join(codeDir, 'component-audit.json');
  if (fs.existsSync(auditFile)) throw new Error('Refusing to overwrite component audit');
  fs.mkdirSync(logDir, { recursive: true });
  fs.mkdirSync(codeDir, { recursive: true });
  const sourceCommit = git('rev-parse', 'HEAD');
  const sourceTree = git('rev-parse', 'HEAD^{tree}');
  const report = { schemaVersion: 1, sourceCommit, sourceTree, cleanStart: true,
    nodeVersion: process.version, platform: process.platform, startedAt: new Date().toISOString(), checks: [] };
  for (const [id, baseArgs] of CHECKS) {
    const args = id === 'component-audit' ? [...baseArgs, auditFile] : [...baseArgs];
    const log = id + '.log';
    const file = path.join(logDir, log);
    const fd = fs.openSync(file, 'wx');
    const start = Date.now();
    let result;
    try {
      fs.writeSync(fd, 'npm ' + JSON.stringify(args) + '\n');
      result = spawnSync(process.execPath, [npm, ...args], { cwd: root, stdio: ['ignore', fd, fd], env: process.env });
      fs.writeSync(fd, '\nExit code: ' + result.status + '\nSignal: ' + result.signal + '\n');
      if (result.error) fs.writeSync(fd, String(result.error) + '\n');
    } finally { fs.closeSync(fd); }
    const check = { id, args, log, sha256: sha256(file), durationMs: Date.now() - start,
      exitCode: result.status, signal: result.signal, error: result.error?.message || null };
    report.checks.push(check);
    console.log(id + ': ' + (check.exitCode === 0 && !check.signal && !check.error ? 'PASS' : 'FAIL'));
    if (id === 'install' && check.exitCode !== 0) break;
  }
  report.componentAuditSha256 = fs.existsSync(auditFile) && fs.statSync(auditFile).isFile() ? sha256(auditFile) : null;
  report.cleanEnd = git('rev-parse', 'HEAD') === sourceCommit &&
    git('rev-parse', 'HEAD^{tree}') === sourceTree && !git('status', '--porcelain', '--untracked-files=normal');
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(logDir, 'native-verification.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  return report.cleanEnd && !!report.componentAuditSha256 && report.checks.length === CHECKS.length &&
    report.checks.every(c => c.exitCode === 0 && !c.signal && !c.error);
}
if (require.main === module) {
  try { if (!verify(process.argv[2])) process.exitCode = 1; }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { verify };
