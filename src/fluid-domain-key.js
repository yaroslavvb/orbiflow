// fluid-domain-key.js — what tells one piece of surface from another: its key, and the assignment that is on for the surface
// ("Time + Color") as the key and the address say it.

import { keyOf } from './tree.js';
import { tcGet, tcText, tcIsPlain, tcLive, tcUid } from './tc-store.js';
import { sigText } from './model.js';

/**
 * The surface a colouring and a timing belong to (tc-store.js: "Time + Color"): its kind and its signature. An
 * assignment made on one surface is not looked at on another.
 */
export function tcSigOf(model) {
  if (!model || model.kind === 'B' || !model.st) return '';
  const st = model.st;
  if (model.kind === 'S') return 'S|' + (st.key || '');
  if (model.kind === 'E') return model.euclid ? 'E|' + (st.key || '') : 'E|2222:' + (Array.isArray(st.pair) ? st.pair.join(',') : '');
  return 'H|' + sigText(model);
}

/**
 * What the assignment that is on adds to a domain's key ('' if none is on for this surface): a change of it is a
 * change of the fluid's piece. Its number, not its text: when a slider reshapes the surface the same assignment is
 * said in other generators (tc-kernel.js), and the fluid's piece is still the same one, reshaped.
 */
export function tcKeySuffix(model) {
  const a = tcGet();
  return tcLive() && a.sig && !tcIsPlain(a) && a.sig === tcSigOf(model) ? '#tc' + tcUid() : '';
}
/** A piece's key with that number left out: the surface and its shape alone. */
export const shapeOfKey = (key) => String(key).replace(/#tc\d+/, '');
/** The assignment that is on for this surface as the address says it (tc-store.js, tcText), or ''. */
export function tcAddressText(model) {
  const a = tcGet();
  return tcLive() && a.sig && !tcIsPlain(a) && a.sig === tcSigOf(model) ? tcText(a) : '';
}

/**
 * Intrinsic shape key independent of `st.view` and `st.root`.
 */
export function domainShapeKey(model) {
  const st = model.st;
  if (model.kind === 'B') return 'B|' + (st.key || '');
  const tcs = tcKeySuffix(model);
  if (model.kind === 'S') return 'S|' + (st.key || '') + tcs;
  if (model.kind === 'E') {
    if (model.euclid) return 'E|' + st.key + tcs + '|' + Number(st.len || 0).toFixed(6) + '|' + Number(st.tw || 0).toFixed(6);
    return 'E|' + st.len.toFixed(6) + '|' + st.tw.toFixed(6) + '|' + st.pair.join(',') + tcs;
  }
  if (st.elementary) return `H|${sigText(model)}${tcs}|elem|${Number(st.cuts[1].len).toFixed(6)}`;
  const pantsKey = st.pants.map((pp) => pp.map(keyOf).join(',')).join(';');
  const cutsKey = Object.keys(st.cuts)
    .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
    .map((id) => {
      const c = st.cuts[id];
      return `${id}:${Number(c.len).toFixed(6)}:${Number(c.tw).toFixed(6)}:${c.vis ? 1 : 0}`;
    })
    .join('|');
  return `H|${sigText(model)}${tcs}|${pantsKey}|${cutsKey}`;
}
