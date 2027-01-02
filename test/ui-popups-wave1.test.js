// Wave 1 UI/popup/tooltip/state-stickiness pins:
// - n-1219-121612: choosing a trajectory in Play's dialog centres and starts it at once
// - n-1220-112505: opening any floating dialog dismisses every other floating dialog (Principle 0)
// - n-1220-114027: tabs are named "2D view" and "3D view" (no Poincaré disc in the tab tooltip)
// - n-1219-153741: print switches (including Quotient) never turn off the debug bar (Principle 5)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPathPop } from '../src/path-pop.js';
import { pageSrc, uiSrc, tcSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

function makeEl(tag = 'div', id = '', cls = '') {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    id,
    className: cls,
    hidden: false,
    disabled: false,
    value: '0',
    min: '-1',
    max: '2',
    textContent: '',
    dataset: {},
    style: { setProperty() {}, removeProperty() {} },
    children: [],
    parentElement: null,
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    append(...ns) { for (const n of ns) { el.children.push(n); if (n && typeof n === 'object') n.parentElement = el; } },
    appendChild(n) { el.children.push(n); if (n && typeof n === 'object') n.parentElement = el; return n; },
    removeChild(n) { const i = el.children.indexOf(n); if (i >= 0) el.children.splice(i, 1); },
    querySelector(sel) {
      if (sel.startsWith('#')) {
        const want = sel.slice(1);
        const walk = (node) => {
          for (const c of node.children || []) {
            if (c.id === want) return c;
            const hit = walk(c);
            if (hit) return hit;
          }
          return null;
        };
        return walk(el);
      }
      return null;
    },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) { const a = listeners.get(type); if (a) listeners.set(type, a.filter((x) => x !== fn)); },
    getBoundingClientRect: () => ({ left: 100, top: 100, right: 200, bottom: 140, width: 100, height: 40 }),
    focus() {},
    closest() { return null; },
    contains(n) { return n === el || el.children.some((c) => c === n || (c.contains && c.contains(n))); },
  };
  return el;
}

test('n-1219-121612: wayChosen centres on the chosen trajectory and starts Play when off', () => {
  const js = pageSrc();
  const at = js.indexOf('function wayChosen() {');
  assert.ok(at > 0, 'wayChosen exists in page.js');
  const body = js.slice(at, js.indexOf('\n}', at));
  assert.match(body, /centreOnWay\(\);/, 'centres on the chosen way');
  assert.match(body, /if \(!play\.isOn\(\)\) play\.toggleByHand\(\);/, 'starts Play only when not already running');
  assert.ok(body.indexOf('centreOnWay()') < body.indexOf('play.toggleByHand()'), 'centres before starting Play');
});

test('n-1220-112505: closePopups covers every floating popup/menu and every opener routes through it', () => {
  const js = pageSrc();
  const at = js.indexOf('function closePopups(');
  assert.ok(at > 0, 'closePopups exists in page.js');
  const body = js.slice(at, js.indexOf('\n}', at));
  for (const key of ['path', 'centre', 'tc', 'print', 'views', 'sv', 'cost']) {
    assert.match(body, new RegExp(`keep !== '${key}'`), `closePopups handles '${key}'`);
  }
  assert.match(js, /onBeforeOpen:\s*\(\)\s*=>\s*closePopups\('tc'\)/, 'tcDialog closes conflicting dialogs before opening');
  assert.match(js, /installPathPop\(\{[^}]*onOpen:\s*\(\)\s*=>\s*closePopups\('path'\)/, 'pathPop closes conflicting dialogs');
  assert.match(js, /installCentrePop\(\{[\s\S]*?closeOthers:\s*\(\)\s*=>\s*closePopups\('centre'\)/, 'centrePop closes conflicting dialogs');
  assert.match(js, /onViewsNoteChange:\s*\(open, all\)\s*=>\s*\{\s*if \(open\) closePopups\('views'\)/, 'viewsNote closes conflicting dialogs');
  assert.match(js, /createSurfaceViews\(\{[\s\S]*?closeOthers:\s*\(\)\s*=>\s*closePopups\('sv'\)/, 'surfaceViews closes conflicting dialogs');
  assert.match(uiSrc(), /createSigCost\(\{[^}]*closeOthers:\s*\(\)\s*=>\s*parts\.popups\.closePopups\('cost'\)/, 'the card at the price closes conflicting dialogs before a tap opens it');
  assert.match(uiSrc(), /makeWay = \(\) => popups\.closePopups\('print'\);[\s\S]*?key\.addEventListener\('click', makeWay, true\);/, 'print-pick closes conflicting dialogs before opening');
});

test('each key that opens one of them says which it is: by that the card at the price knows what is open beside it', () => {
  const html = read('page.template.html');
  for (const id of ['path-pop', 'centre-pop', 'tc-pop', 'print-menu', 'views-note', 'sv-board']) assert.match(html, new RegExp(`<button[^>]* aria-expanded="false"[^>]* aria-controls="${id}"`), id);
});

test('n-1220-112505: createPathPop calls onOpen before exposing the dialog', () => {
  const prev = { document: globalThis.document, window: globalThis.window, Element: globalThis.Element, requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame };
  const win = { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 1280, innerHeight: 860 };
  const doc = { defaultView: win, hidden: false, body: makeEl('body'), documentElement: makeEl('html'), createElement: (t) => makeEl(t), createElementNS: (_, t) => makeEl(t), addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const pop = makeEl('div', 'path-pop', 'path-pop');
  pop.ownerDocument = doc; pop.hidden = true;
  const rate = makeEl('input', 'path-rate'), out = makeEl('output', 'path-rate-out'), dirRow = makeEl('div', 'path-dir-row'), dial = makeEl('svg', 'path-dial');
  const label = makeEl('label'); label.append(rate, out);
  pop.append(label, dirRow); dirRow.append(dial);
  Object.assign(globalThis, {
    document: doc,
    window: win,
    Element: Object,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  try {
    let hiddenDuringOnOpen = null;
    const ctrl = createPathPop({
      pop, key: makeEl('button', 'go2'),
      getPath: () => ({ rate: 1, dir: null }),
      setPath() {},
      can: () => ({ rate: true, reverse: true, dir: false }),
      ticks: () => [],
      ownDir: () => null,
      onOpen: () => { hiddenDuringOnOpen = pop.hidden; },
    });
    ctrl.open();
    assert.equal(hiddenDuringOnOpen, true, 'onOpen runs before #path-pop becomes visible');
    assert.equal(pop.hidden, false);
    ctrl.close(false);
  } finally {
    Object.assign(globalThis, prev);
  }
});

test('n-1220-112505: createTcDialog calls onBeforeOpen before exposing #tc-pop', () => {
  const tc = tcSrc();
  const at = tc.indexOf('function openPop(which) {');
  assert.ok(at > 0);
  const body = tc.slice(at, tc.indexOf('const outside =', at));
  const before = body.indexOf('if (deps.onBeforeOpen) deps.onBeforeOpen();');
  const show = body.indexOf('open = true; pop.hidden = false;');
  assert.ok(before > 0 && show > before, 'onBeforeOpen runs before #tc-pop is shown');
});

test('n-1220-114027: tabs are labelled 2D view and 3D view without mentioning Poincaré disc', () => {
  const tpl = read('page.template.html');
  assert.match(tpl, /id="tab-pattern"[^>]*aria-label="2D view" title="2D view"/);
  assert.match(tpl, /id="tab-surface"[^>]*aria-label="3D view" title="3D view"/);
  assert.doesNotMatch(tpl, /id="tab-pattern"[^>]*Poincar/);
  const pv = read('page-views.js');
  const at = pv.indexOf('const tabP = deps.getTabPatternEl();');
  assert.ok(at > 0);
  const block = pv.slice(at, pv.indexOf('}', at) + 1);
  assert.match(block, /'2D view'/);
  assert.doesNotMatch(block, /CHART_NEXT|Poincar|stereographic|Peirce|projective|equal-area|globe/i);
});

test('n-1219-153741: print switches (including Quotient) and skip-log never mutate topline state', () => {
  const pageJs = pageSrc();
  const setPrint = pageJs.slice(pageJs.indexOf('function setPrint('), pageJs.indexOf('\n}\n', pageJs.indexOf('function setPrint(')));
  assert.doesNotMatch(setPrint, /setTopline|no-topline|TOPLINE_KEY|toplineOff/);
  const inputJs = uiSrc();
  const applyPrint = inputJs.slice(inputJs.indexOf('function applyPrint('), inputJs.indexOf('\n  }\n', inputJs.indexOf('function applyPrint(')));
  assert.doesNotMatch(applyPrint, /setTopline|no-topline|TOPLINE_KEY|toplineOff/);
  for (const f of ['skip-log.js', 'skip-log-capture.js', 'episode-fields.js', 'ring-cursor.js']) assert.doesNotMatch(read(f), /setTopline|no-topline|TOPLINE_KEY|orbiflow-topline/, f);
});
