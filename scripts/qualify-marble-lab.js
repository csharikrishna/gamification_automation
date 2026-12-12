'use strict';

// Cheap editorial qualification before spending time on video encoding.
// Usage: node scripts/qualify-marble-lab.js --mode giant_vs_swarm --seed 2002 --count 12 --profile QUICK
const fs = require('fs');
const path = require('path');
const { parseArgs, runMarbleLabRender } = require('./render-marble-lab');
const { qualifyCandidates, validateOptions } = require('../games/marble-lab/production/candidate-selector');

const DEFAULT_CANDIDATE_COUNT = 12;
const DISCOVERY_MODES=Object.freeze([
  ...['multiplication_vs_speed','giant_vs_swarm','gravity_vs_chaos','last_marble_standing',
    'comeback_machine','impossible_gate','split_vs_shield','one_life_challenge'].map(mode=>({mode,experience:'arena'})),
  {mode:'multiplication_vs_speed',experience:'factory_run'}
]);

function parseQualificationArgs(argv) {
  const renderArgs = [];
  let count = DEFAULT_CANDIDATE_COUNT, allModes=false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--all-modes') allModes=true;
    else if (argv[i] === '--count') {
      const value = argv[++i];
      if (!value || !/^\d+$/.test(value)) throw new Error('--count requires an integer');
      count = Number(value);
    } else {
      renderArgs.push(argv[i]);
    }
  }
  const options = { ...parseArgs(renderArgs), count, allModes };
  validateOptions(options);
  if(allModes&&options.arenaRevision!==4)throw Error('--all-modes requires arena revision 4');
  return options;
}

async function main(argv = process.argv.slice(2)) {
  const options = parseQualificationArgs(argv);
  if(options.allModes){
    if(fs.existsSync(path.join(options.out,'cross-mode-qualification.json')))throw Error('Discovery output already exists; use a fresh --out directory');
    const reports=[];
    for(const fixture of DISCOVERY_MODES){
      const out=path.join(options.out,fixture.mode+'_'+fixture.experience);
      const report=await qualifyCandidates({...options,...fixture,out},runMarbleLabRender);
      fs.mkdirSync(out,{recursive:true});
      fs.writeFileSync(path.join(out,'qualification.json'),JSON.stringify(report,null,2)+'\n');
      reports.push({...fixture,requested:report.requested,passedCount:report.passedCount,
        recommendedSeed:report.recommendedSeed,top:report.candidates.filter(c=>c.passed).slice(0,3).map(c=>({seed:c.seed,passed:c.passed,score:c.heuristicScore,story:c.metrics?.story})),
        lowestQualified:report.candidates.filter(c=>c.passed).at(-1)?.seed??null,
        failures:report.candidates.filter(c=>!c.passed).map(c=>({seed:c.seed,issues:c.issues}))});
    }
    const summary={schemaVersion:1,seed:options.seed,countPerMode:options.count,profile:options.profile,
      workloads:reports,disclaimer:'Cross-mode dry-run discovery only; inspect top and lower ranked footage. Scores are not comparable retention predictions.'};
    fs.writeFileSync(path.join(options.out,'cross-mode-qualification.json'),JSON.stringify(summary,null,2)+'\n');
    if(reports.some(r=>r.recommendedSeed===null))process.exitCode=2;
    return summary;
  }
  const report = await qualifyCandidates(options, runMarbleLabRender);
  fs.mkdirSync(options.out, { recursive: true });
  const output = path.join(options.out, 'qualification_' + options.mode + '_' + (options.experience || 'arena') + '_' + options.seed + '_' + options.count + '.json');
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log('Qualification: ' + report.passedCount + '/' + report.requested + ' passed');
  console.log('Report: ' + output);
  if (report.recommendedSeed === null) {
    console.error('No candidate passed. Revise gameplay or try a different seed range.');
    process.exitCode = 2;
    return report;
  }
  console.log('Recommended seed: ' + report.recommendedSeed);
  console.log('Render this seed with --strict-quality, then inspect the video before publishing.');
  return report;
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { parseQualificationArgs, main, DISCOVERY_MODES };
