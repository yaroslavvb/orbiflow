#!/usr/bin/env node
// Build Orbiflow Mini into the app, sign it, install it on the attached iPad and open it.
//
//   node ipad.mjs                         build, install and open
//   node ipad.mjs --probe probes/rate.js  then run a script in the page and print what it says
//     --link 'k=3333&print=jets'          the view that the probe opens
//     --keep                              use the app that is on the iPad
//     --seconds 60                        how long a probe may take
//
// The iPad needs its cable, developer mode and an unlocked screen. The signing team is that
// of Xcode's account, or TEAM in the environment. No id of a device or a team stands here.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const here = import.meta.dirname;
const bundle = 'com.yaroslavvb.orbiflow-mini';
const { values: say } = parseArgs({
  options: {
    probe: { type: 'string' },
    link: { type: 'string', default: '' },
    keep: { type: 'boolean' },
    seconds: { type: 'string', default: '60' },
  },
});
const run = (command, ...args) =>
  execFileSync(command, args, { cwd: here, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'inherit'] });

function attached() {
  const file = join(mkdtempSync(join(tmpdir(), 'ipad-')), 'devices.json');
  run('xcrun', 'devicectl', 'list', 'devices', '--json-output', file);
  const { devices } = JSON.parse(readFileSync(file, 'utf8')).result;
  const ipads = devices.filter(
    ({ hardwareProperties: h, connectionProperties: c }) => h.deviceType === 'iPad' && c.transportType === 'wired',
  );
  if (ipads.length !== 1) throw Error(`${ipads.length} iPads on a cable, not one`);
  return { udid: ipads[0].hardwareProperties.udid, model: ipads[0].hardwareProperties.marketingName };
}
function team() {
  if (process.env.TEAM) return process.env.TEAM;
  const known = run('defaults', 'read', 'com.apple.dt.Xcode', 'IDEProvisioningTeamByIdentifier');
  return /teamID = (\w+)/.exec(known)[1];
}
function build(udid) {
  const changed = run('git', 'status', '--porcelain', '--', '../mini', '.').trim();
  const revision = run('git', 'rev-parse', '--short=8', 'HEAD').trim() + (changed ? '@dirty' : '');
  run('node', '../mini/build.mjs', '--out=App/index.html', '--build=' + revision);
  run(
    'xcodebuild', '-quiet', '-project', 'OrbiflowMini.xcodeproj', '-scheme', 'OrbiflowMini',
    '-configuration', 'Release', '-destination', 'id=' + udid, '-derivedDataPath', 'build',
    '-allowProvisioningUpdates', 'DEVELOPMENT_TEAM=' + team(), 'build',
  );
  return revision;
}

const { udid, model } = attached();
if (!say.keep) {
  const revision = build(udid);
  run('xcrun', 'devicectl', 'device', 'install', 'app', '--device', udid, 'build/Build/Products/Release-iphoneos/OrbiflowMini.app');
  console.log(`Orbiflow Mini ${revision} is on the ${model}`);
}
const launch = ['devicectl', 'device', 'process', 'launch', '--device', udid, '--terminate-existing'];
if (!say.probe) run('xcrun', ...launch, bundle);
else {
  const environment = { MINI_PROBE: readFileSync(say.probe, 'utf8'), MINI_LINK: say.link };
  const app = spawn(
    'xcrun',
    [...launch, '--console', '--environment-variables', JSON.stringify(environment), bundle],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const stop = (code) => (app.kill('SIGINT'), (process.exitCode = code));
  const late = setTimeout(() => (console.error('The probe did not end in time'), stop(1)), 1000 * say.seconds);
  let text = '';
  app.stdout.setEncoding('utf8').on('data', (chunk) => {
    const lines = (text += chunk).split('\n');
    text = lines.pop();
    for (const line of lines) {
      if (line.trim() === 'PROBE "done"') return clearTimeout(late), stop(0);
      console.log(line.replace(/^PROBE /, ''));
    }
  });
}
