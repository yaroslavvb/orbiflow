#!/usr/bin/env node
// with-phone.mjs — Run a command on one of his phones, told by its short name: adb is put on the command's PATH and the
// phone's serial into ANDROID_SERIAL.
//
// It runs on the machine that reaches the phone (AGENTS.md, "His devices, through the Intel"):
//   node tools/perf/with-phone.mjs pixel9 node tools/sync-android.mjs --do swipe --seconds 8
//   node tools/perf/with-phone.mjs pixel9 node tools/perf/bench-android.mjs --serial {serial} --filter jets
//
// The phone is taken from the USB. With none there, adb connects to it over its own wireless debugging, by the name that
// stands for it in that machine's private file (~/.config/jerk-daily.json, devices.pixel9.adbSerial). A phone that file
// does not name is never connected to: he attaches it. A phone with a port set belongs to another run and is refused; a
// locked one is refused by the tool it runs. Nothing on the phone is changed, and no serial is printed.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAdbDevices } from './bench-android.mjs';
import { FIND_ADB, targetPattern } from './preflight.mjs';

const PRIVATE_FILE = path.join(os.homedir(), '.config', 'jerk-daily.json');

/** The name a phone answers to over wireless debugging, from the private file, or null when the file has none. */
export function wirelessName(name, file = PRIVATE_FILE) {
  try {
    const serial = JSON.parse(fs.readFileSync(file, 'utf8')).devices[name].adbSerial;
    return /\._adb-tls-connect\./.test(serial) ? serial : null;
  } catch {
    return null;
  }
}

/** { adb, serial, usb } of the phone a short name means. Throws with what to do when it cannot be had.
 *  `run(cmd, args)` gives what a command printed, '' when it failed. */
export function findPhone(name, { run, file } = {}) {
  const wanted = targetPattern(name);
  if (!wanted) throw new Error('name one phone, as pixel9');
  const adb = run('/bin/sh', ['-c', FIND_ADB]).trim().split('\n')[0];
  if (!adb) throw new Error('no adb on this machine');
  const usb = (d) => /\busb:/.test(d.raw);
  const attached = () => parseAdbDevices(run(adb, ['devices', '-l']))
    .filter((d) => d.state === 'device' && wanted.test(d.raw))
    .sort((a, b) => usb(b) - usb(a));
  let [phone] = attached();
  if (!phone) {
    const wireless = wirelessName(name, file);
    if (!wireless) throw new Error(`${name} is not on the USB here, and the private file has no wireless name for it: he attaches it`);
    run(adb, ['connect', wireless]);
    [phone] = attached();
    if (!phone) throw new Error(`${name} is not on the USB here and does not answer over wireless debugging: he attaches it, or switches that on`);
  }
  const { serial } = phone;
  const ports = [
    ...run(adb, ['forward', '--list']).split('\n').filter((l) => l.startsWith(`${serial} `)),
    ...run(adb, ['-s', serial, 'reverse', '--list']).split('\n').filter((l) => l.trim()),
  ];
  if (ports.length) throw new Error(`another run holds ${name} (${ports.length} port${ports.length > 1 ? 's' : ''} set): one run at a time`);
  return { adb, serial, usb: usb(phone) };
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const [name, ...command] = process.argv.slice(2);
  if (!command.length) {
    console.error('Usage: node tools/perf/with-phone.mjs <pixel9|pixel10> <command> [its arguments; {serial} becomes the serial]');
    process.exit(2);
  }
  const run = (cmd, args) => {
    try {
      return execFileSync(cmd, args, { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return '';
    }
  };
  let phone;
  try {
    phone = findPhone(name, { run });
  } catch (err) {
    console.error(`with-phone: ${err.message}`);
    process.exit(3);
  }
  console.error(`with-phone: ${name} over ${phone.usb ? 'USB' : 'wireless debugging'}`);
  const env = {
    ...process.env, ADB: phone.adb, ANDROID_SERIAL: phone.serial, PATH: `${path.dirname(phone.adb)}:${process.env.PATH}`,
  };
  // (no standard input: an `adb shell` in the command would read the rest of a script that ssh was given)
  const done = spawnSync(command[0], command.slice(1).map((a) => (a === '{serial}' ? phone.serial : a)), {
    env, stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (done.error) console.error(`with-phone: ${done.error.message}`);
  process.exit(done.status ?? 1);
}
