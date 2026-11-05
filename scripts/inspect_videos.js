const fs = require('fs');
const { execSync } = require('child_process');

const files = [
  'output/rc_01_dominant_dark.mp4',
  'output/rc_01_dominant_light.mp4',
  'output/rc_02_photofinish_dark.mp4',
  'output/rc_02_photofinish_light.mp4',
  'output/rc_03_underdog_dark.mp4',
  'output/rc_03_underdog_light.mp4',
  'output/rc_04_extended_marathon_dark.mp4',
  'output/rc_04_extended_marathon_light.mp4'
];

console.log('--- CANDIDATE VIDEO METRICS ---');
for (const f of files) {
  if (!fs.existsSync(f)) {
    console.log(`MISSING: ${f}`);
    continue;
  }
  const stat = fs.statSync(f);
  let info = '';
  try {
    execSync(`ffmpeg -i "${f}"`, { stdio: 'pipe' });
  } catch (e) {
    info = (e.stdout ? e.stdout.toString() : '') + (e.stderr ? e.stderr.toString() : '');
  }
  const durMatch = info.match(/Duration: ([0-9:.]+)/);
  const vidMatch = info.match(/Stream #0:0.*?Video: (.*)/);
  const audMatch = info.match(/Stream #0:1.*?Audio: (.*)/);

  console.log(`\nFile: ${f}`);
  console.log(`  Size: ${(stat.size / (1024 * 1024)).toFixed(2)} MB`);
  console.log(`  Duration: ${durMatch ? durMatch[1] : 'unknown'}`);
  console.log(`  Video: ${vidMatch ? vidMatch[1].trim() : 'unknown'}`);
  console.log(`  Audio: ${audMatch ? audMatch[1].trim() : 'unknown'}`);
}
