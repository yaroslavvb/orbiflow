// The iPad to work with: the one on a cable, and without a cable the one that this Mac has
// reached over the network. No id of it stands in this folder.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const here = import.meta.dirname;
// What a command answers. When it fails, the error has what it said, without any id.
export function run(command, ...args) {
  const options = { cwd: here, encoding: 'utf8', maxBuffer: 5e8, stdio: ['ignore', 'pipe', 'pipe'] };
  try {
    return execFileSync(command, args, options);
  } catch ({ code, status, stdout, stderr }) {
    const said = `${command} ended with ${status ?? code}\n${stdout ?? ''}${stderr ?? ''}`;
    const ids = args.map((arg) => arg.split('=').at(-1)).filter((arg) => /^[\dA-Z-]{10,}$/.test(arg));
    throw Error(ids.reduce((text, id) => text.replaceAll(id, '...'), said));
  }
}

export function attached() {
  const folder = mkdtempSync(join(tmpdir(), 'ipad-'));
  const file = join(folder, 'devices.json');
  run('xcrun', 'devicectl', 'list', 'devices', '--json-output', file);
  const { devices } = JSON.parse(readFileSync(file, 'utf8')).result;
  rmSync(folder, { recursive: true });
  const all = devices.filter(({ hardwareProperties: h }) => h.deviceType === 'iPad' && h.reality === 'physical');
  const wired = all.filter(({ connectionProperties: c }) => c.transportType === 'wired');
  const ipads = wired.length ? wired : all.filter(({ connectionProperties: c }) => c.tunnelState === 'connected');
  if (ipads.length !== 1) throw Error(`${ipads.length} iPads answer, not one. Put one on a cable`);
  const { udid, marketingName: model } = ipads[0].hardwareProperties;
  console.error(`On the ${model}`);
  return { udid, model };
}
