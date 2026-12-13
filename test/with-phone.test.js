import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { findPhone, wirelessName } from '../tools/perf/with-phone.mjs';

// adb as a table: what is attached, what a connect brings, which ports are set. No host's own adb is asked.
const NINE = { usb: 'TESTSERIAL9', air: 'adb-TESTSERIAL9-aBcDeF._adb-tls-connect._tcp', is: 'product:komodo model:Pixel_9_Pro_XL device:komodo' };
const TEN = { usb: 'TESTSERIAL10', air: 'adb-TESTSERIAL10-gHiJkL._adb-tls-connect._tcp', is: 'product:mustang model:Pixel_10_Pro_XL device:mustang' };
const usb = (p, state = 'device') => `${p.usb} ${state} usb:336592896X ${p.is} transport_id:1`;
const air = (p) => `${p.air} device ${p.is} transport_id:2`;

function fakeAdb({ attached = [], answers = true, forwards = [], reverses = [], adb = '/sdk/platform-tools/adb' }) {
  const connects = [], rows = [...attached];
  const run = (cmd, args) => {
    if (cmd === '/bin/sh') return adb ? `${adb}\n` : '';
    assert.equal(cmd, adb);
    const line = args.join(' ');
    if (line === 'devices -l') return `List of devices attached\n${rows.join('\n')}\n`;
    if (args[0] === 'connect') {
      connects.push(args[1]);
      const p = [NINE, TEN].find((q) => q.air === args[1]);
      if (answers && p) rows.push(air(p));
      return '';
    }
    if (line === 'forward --list') return `${forwards.join('\n')}\n`;
    if (/^-s \S+ reverse --list$/.test(line)) return `${reverses.join('\n')}\n`;
    throw new Error(`not expected: adb ${line}`);
  };
  return { run, connects };
}

test('with-phone takes the phone by its short name: the USB first, then its own wireless debugging, never another phone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-phone-'));
  try {
    const file = path.join(dir, 'private.json');
    fs.writeFileSync(file, JSON.stringify({ devices: { pixel9: { adbSerial: NINE.air }, cabled: { adbSerial: 'TESTSERIAL7' } } }));
    assert.equal(wirelessName('pixel9', file), NINE.air);
    for (const name of ['pixel10', 'cabled']) assert.equal(wirelessName(name, file), null, name);
    assert.equal(wirelessName('pixel9', path.join(dir, 'none.json')), null, 'no private file');

    const cases = [
      // what is attached,                          the phone taken,  what adb connects to
      ['on the USB', [usb(NINE)], NINE.usb, []],
      ['on the USB and over the air', [air(NINE), usb(NINE)], NINE.usb, []],
      ['connected over the air already', [air(NINE)], NINE.air, []],
      ['beside another phone', [usb(TEN), usb(NINE)], NINE.usb, []],
      ['nothing attached', [], NINE.air, [NINE.air]],
      ['only another phone attached', [usb(TEN)], NINE.air, [NINE.air]],
      ['on the USB, not allowed there', [usb(NINE, 'unauthorized')], NINE.air, [NINE.air]],
    ];
    for (const [what, attached, serial, connected] of cases) {
      const { run, connects } = fakeAdb({ attached });
      const got = findPhone('pixel9', { run, file });
      assert.equal(got.serial, serial, what);
      assert.equal(got.usb, serial === NINE.usb, what);
      assert.deepEqual(connects, connected, what);
    }

    // a phone the private file does not name is never connected to, whatever else is there
    for (const attached of [[], [usb(NINE)]]) {
      const { run, connects } = fakeAdb({ attached });
      assert.throws(() => findPhone('pixel10', { run, file }), /pixel10 is not on the USB here.*he attaches it/);
      assert.deepEqual(connects, []);
    }
    assert.equal(findPhone('pixel10', { run: fakeAdb({ attached: [usb(TEN)] }).run, file }).serial, TEN.usb);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('with-phone refuses a phone another run holds, and says what to do without naming a serial', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-phone-'));
  try {
    const file = path.join(dir, 'private.json');
    fs.writeFileSync(file, JSON.stringify({ devices: { pixel9: { adbSerial: NINE.air } } }));
    const refusals = [
      ['a forward of its own', { attached: [usb(NINE)], forwards: [`${NINE.usb} tcp:9333 localabstract:chrome_devtools_remote`] }, /another run holds pixel9 \(1 port set\)/],
      ['a reverse', { attached: [usb(NINE)], reverses: ['UsbFfs tcp:8769 tcp:8769', 'UsbFfs tcp:8770 tcp:8770'] }, /another run holds pixel9 \(2 ports set\)/],
      ['no answer over the air', { answers: false }, /does not answer over wireless debugging/],
      ['no adb', { adb: '' }, /no adb on this machine/],
    ];
    for (const [what, state, says] of refusals) {
      assert.throws(() => findPhone('pixel9', { run: fakeAdb(state).run, file }), (err) => {
        assert.match(err.message, says, what);
        assert.doesNotMatch(err.message, /TESTSERIAL/, what);
        return true;
      });
    }
    // another phone's forward is not this one's
    assert.equal(findPhone('pixel9', { run: fakeAdb({ attached: [usb(NINE)], forwards: [`${TEN.usb} tcp:9333 x`] }).run, file }).serial, NINE.usb);
    for (const name of ['android', '']) assert.throws(() => findPhone(name, { run: fakeAdb({ attached: [usb(NINE)] }).run, file }), /name one phone/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
