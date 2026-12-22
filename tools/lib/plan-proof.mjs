// plan-proof.mjs — what proves that a plan function is the old lines it was cut from: the cut from git, the grid of
// devices by a lever's edges, and the watch on what a function reads. And what tools/plan-space.mjs and
// tools/plan-mutate.mjs work out apart from running: a plan module's rules, its levers' values, its spoilings.
//
// Why (docs/reports/skips-ghosts-refactors, sections 3 to 5, request r7; his word, Sun 13 Dec 2026: "The 706 places to
// decide how to draw frame is too much. It needs to be centralized"): a decision by device leaves its engine and
// becomes a pure function in src/plan-<lane>.js, word for word, so that a tool can list every decision and a change of
// one can be proven without a browser. The move itself may change nothing, and this file is how a lane shows it.
//
// ====================================================================================================================
// HOW A LANE MOVES ONE RUN OF DECISION LINES. Follow it in order; every command is run from the repository's root.
// The fixture is one lane done whole, to read beside this: test/fixtures/plan/src/plan-fixture.js (the plan),
// test/fixtures/plan/test/legacy/plan-fixture.mjs (the old lines), test/fixtures/plan/test/plan-fixture.test.js.
//
// 0. WHAT YOU HOLD. Your engine files; src/plan-<lane>.js; test/plan-<lane>.test.js; test/legacy/plan-<lane>.mjs.
//    Nothing else. BASE is 'df5c945': every `from` is a line number of that commit (git show df5c945:src/<file>),
//    whatever the file looks like today.
//
// 1. CHOOSE THE RUN. One run of consecutive decision lines is one lever: the lines that decide (a comparison of a
//    class's name, a flag of the device, a number that picks a quality) with the lines between them. An effect ends a
//    run: a `++`, a GL call, a push, the line that stores a latch, the read of something that changes by being read.
//    Those stay in the engine, in their order. What the lines read, they read as the lever's inputs.
//
// 2. CUT THE OLD LINES, by the command and never by hand:
//        node tools/lib/plan-proof.mjs cut src/fluid-gl.js:1934
//        node tools/lib/plan-proof.mjs cut src/fluid-gl.js:1990-2001          (a range of lines)
//        node tools/lib/plan-proof.mjs cut src/fluid-gl.js:846-849,856        (two ranges: two blocks, one lever)
//    It prints the lines of BASE between two marks. Paste marks and lines whole into test/legacy/plan-<lane>.mjs,
//    inside an exported function of the lever's name, and write around them only what makes them a function of the
//    names they left free: one parameter, destructured; a `let` for a name the lines assign; the `return`.
//        export function shutterTapCap({ rawTapCap, isPhone, fastTouchShut }) {
//          //<<< src/fluid-gl.js:1934
//                const tapCap = Math.min(rawTapCap, isPhone ? 4 : (fastTouchShut ? 6 : 8));
//          //>>>
//          return tapCap;
//        }
//    Between the marks nothing is yours: the proof sets each block against git's lines, byte for byte, and refuses a
//    `return` that stands before the last block ends. After an edit of the `from`, fill the blocks again with
//        node tools/lib/plan-proof.mjs recut test/legacy/plan-<lane>.mjs
//
// 3. WRITE THE LEVER in src/plan-<lane>.js: `export function <name>(dev, s)`. The body is the old text: a preamble
//    that binds the names and nothing else (`const { isPhone, isTouch } = dev, gpuClassNow = dev.gpuClass;` and
//    `const { rawTapCap, fastTouchShut } = s;`), then the lines in their order with their comments, then the return.
//    No operator, literal or parenthesis changes; nothing is merged, mended or dropped; a dead arm or a contradiction
//    moves as it is and is told in `odd`. One change a line may see: where the old line calls for something that is
//    no plain fact (`flag('perf.governor')`, `readKnob('fluid.displayFilter')`, `cuspGL.count()`), the plan's line
//    has a name of `s` in the call's place (`perfGovernor`), and the engine puts the call's answer there. In the
//    legacy file the line stands as it was, and `free` (step 5) gives the call its answer from the cell: the
//    fixture's gridDisplayFilter does both. What was read in one arm only is then read at every call: if reading it
//    does anything, the run ends before it.
//      dev   the view whose class the old text read, as that name stood at the moment the old text read it. By file:
//              src/fluid-gl.js         `gpuClass`: devView, the engine's variable (ctx.dev gives the same object).
//                                      `glGpuClass`: ctx.devGl.
//                                      `gpuClassNow`, in render: a view you make once, on the line after
//                                      `const gpuClassNow = args.gpuClass || gpuClass;` (BASE's line 1837, 1848 at
//                                      step 0), as `const devNow = withClass(devView, args.gpuClass);` (withClass is
//                                      of './device-profile.js'). It is the very object the frame's record gets.
//                                      NEVER renderFrame.devNow in render: render fills its record after its own
//                                      decisions (BASE's line 2026, 2038 at step 0), so where they stand the record
//                                      holds the last render's view, and nothing before the first render. A lever
//                                      handed it throws at the first frame; one handed `renderFrame.devNow || devView`
//                                      passes every unit test of the engine, and decides a frame that names a class of
//                                      its own by the class of the frame before.
//                                      The head of createFluidGL, before all of these: BASE's lines 89-96 (lane A's
//                                      levers at load: baseSimRes, baseDyeRes, sphereSimFaceRes, sphereDyeFaceRes,
//                                      pressureIters, maxFoldSteps) stand before `ctx` and `devView` are made (BASE's
//                                      line 133; 187 at step 0), where the engine holds the detector's two flags and
//                                      no class. Hand them the view of the flags alone, made once on the line after
//                                      `const { isPhone, isTouch } = detectDevice();` (BASE's line 87, 88 at step 0),
//                                      as `const devHead = deviceView({ isPhone, isTouch });`: no class is held there,
//                                      so its gpuClass is undefined, and those lines read none. (The census counts the
//                                      two names; `deviceView(<the detector's answer>)`, the answer kept in a name of
//                                      its own, is the same object and names neither.) NEVER devView, ctx.dev or a view
//                                      of `gpuClass` there: each is made further down, and a lever handed one throws as
//                                      the engine is made ("Cannot access 'devView' before initialization": 61 of the
//                                      71 tests of test/fluid-gl.test.js and test/plan-rules.test.js).
//              src/fluid-gl-render.js  `frame.gpuClassNow`: frame.devNow. Every part that reads it is called after
//                                      render has filled the record.
//              src/fluid-gl-step.js    `gpuClassS`, and its `gpuClassNow`: withClass(ctx.devGl, stepOpts &&
//                                      stepOpts.gpuClass).
//              any other engine        (the factories of lanes D and E, the loop, the governor) has no view made for
//                                      it. Make one of what the engine holds where the lever stands, as it holds it:
//                                      deviceView(<its flags>, <its class name>), once, where the last of them is set;
//                                      and withClass(<that view>, <the call's own name>) where a call names a class of
//                                      its own. A flag the engine is not given is left out of the call (it is false in
//                                      the view), and so is a class name it does not hold (undefined in the view): a
//                                      factory that has no isTouch throws "isTouch is not defined" where
//                                      `deviceView({ isPhone, isTouch })` is written. A lever that stands before the
//                                      name is set takes the view of the flags alone, made on the factory's first line
//                                      (a view of the name there throws "Cannot access … before initialization"). By
//                                      factory (their lines are the same at BASE and at step 0):
//                                        createSphereFluidGL (src/fluid-sphere-gl.js): BASE's lines 100 and 102, the
//                                        sizes of a face, stand before glGpuClass is set (107): deviceView({ isPhone,
//                                        isTouch }). From 107 on, deviceView({ isPhone, isTouch }, glGpuClass). Both
//                                        with the flags as the factory was given them: it hands the classifier
//                                        `isTouch || isPhone` and keeps its own isTouch. Its step's `gpuClassNow =
//                                        gpuClass || glGpuClass` is withClass(<the factory's view>, gpuClass).
//                                        createFluidCuspGL, createFluidHypZoomGL, createFluidZoomGL,
//                                        createFluidSphereZoomGL, createFluidBloomPass: the view they are given, `dev`.
//            The proof cannot see which view the engine hands (each cell is one view): this list is the rule, and
//            test/plan-rules.test.js holds the views of src/fluid-gl.js to the names they stand for at every moment. A
//            run that reads the two flags alone may take any view the engine holds where the run stands (each carries
//            the same two flags): take the first, `dev` (devView in src/fluid-gl.js), and where the engine holds none
//            yet, the view of the flags alone (above). Never a view whose name is declared further down: a `const` or a
//            `let` cannot be read before its line. Of a view a lever reads isPhone, isTouch and gpuClass, and no more
//            (the named forms, `tablet` and the others, are for the wave after); of s.devGl too. A second class comes
//            as s.devGl, a view.
//      s     plain facts under the names the old text had: numbers, booleans, strings, a record of them (`domain`);
//            nothing with a method. A flag's or a knob's value comes in through s, and so does whether it is forced.
//            A rule with memory reads its last answer in s and returns the new one (its name ends in Next); the
//            engine stores it where it stored it before.
//      out   a lever of several values takes a third parameter, fills every field of it at every call, and returns
//            it (write it plainly, `(dev, s, out)`: a parameter with a default is not counted, and the lever would be
//            taken for one of a single value). In a frame the engine keeps one `s` and one `out` and fills them: the
//            move adds no allocation.
//    The module imports './device-profile.js' and './plan-*.js' and nothing else, and names no window, document,
//    navigator, clock, random, GL, `flag(` or `knob(`, none of the browser's other globals (`innerWidth`,
//    `matchMedia(`, `console`, …: NOT_NAMED, below), and none of device-profile.js's five readers of the browser and of
//    a GL context (detectDevice, detectGovernorDevice, deviceProfile, readGlRenderer, readMaxTexSize). Comments and
//    strings may say any of these; the code inside a template's `${…}` may not (rulesOf, below;
//    test/plan-rules.test.js asks it of every src/plan-*.js).
//
// 4. DECLARE IT in the module's LEVERS:
//        shutterTapCap: { from: 'src/fluid-gl.js:1934', dev: 'dev', when: 'frame',
//          reads: ['rawTapCap', 'fastTouchShut'], edges: { rawTapCap: [0, 2, 4, 8], fastTouchShut: [false, true] }, odd: '' },
//      from    the lines at BASE, as the cut names them
//      dev     'dev' | 'devGl' | 'devNow': which class the view it is handed is of (the engine's, its GL context's, a
//              frame's or a step's: step 3 says, by file, where each view is made); 'none': it reads nothing of one
//      when    'load' | 'view' | 'frame' | 'event': how often the engine asks
//      reads   every name the function reads of s. A record and its fields are each listed: 'domain',
//              'domain.kind'. The second view is 'devGl' and 'devGl.gpuClass'. An array is one name.
//      edges   for each first name of `reads` (but devGl, which is tried under all six class names by itself): the
//              values to try. For a number the text compares with: the number, one unit of its last written digit
//              below, and one above (0.39, 0.40, 0.41: these are what tools/plan-mutate.mjs moves a number by), and
//              where the two arms give the same value at the number itself (a ramp that begins there), a value
//              between (0.395); both booleans; each chart and kind the text names and one it does not; tiers 0 to
//              3; for a record, whole records that differ in the fields the text reads, and null where the text
//              allows it.
//      odd     the reader's words for a contradiction or a dead arm; '' where there is none
//
// 5. PROVE IT in test/plan-<lane>.test.js:
//        import test from 'node:test';
//        import * as plan from '../src/plan-<lane>.js';
//        import * as legacy from './legacy/plan-<lane>.mjs';
//        import { proveLevers } from '../tools/lib/plan-proof.mjs';
//        export const CHANGES_NOTHING = {};
//        proveLevers(test, { plan, legacy, planFile: new URL('../src/plan-<lane>.js', import.meta.url),
//          legacyFile: new URL('./legacy/plan-<lane>.mjs', import.meta.url), free: {} });
//    For each lever it tests three things. THE CUT: each block of the legacy function is git's lines of BASE at the
//    lever's `from` (skipped, and said in the test's own words, where git does not have the commit: say so in your
//    commit then). THE GRID: the legacy function and the plan function give the same value (Object.is; a record field
//    by field, a Map or a Set entry by entry, and only of the same prototype; the same error where both throw) on
//    every cell: all eighteen DEVICE_ROWS (a lever of dev 'none': one row, or one of each pair of flags where it reads
//    s.devGl, which carries them), under all six class names for s.devGl where the lever reads it, by the product of
//    the edges. Up to two million cells every one is tried;
//    beyond, two million are drawn by a seeded generator, and the test says the seed, the count, and how often the
//    rarest value and the rarest pair of values were drawn. THE WATCH: the plan function is handed `dev` and `s`
//    behind a watch, and over the grid it must read every name of `reads` and no other (a question of a field's own
//    presence, `Object.hasOwn(s, 'x')`, is a read of it), of `dev` and of s.devGl only the three facts, and write
//    nothing but `out`; a lever of several values writes the same fields at every call.
//    How a cell fills the legacy function's parameter: the cell's facts under the old names, which is isPhone and
//    isTouch, the view's class under gpuClass, glGpuClass, gpuClassNow and gpuClassS alike, every field of s, and
//    s.devGl's class under glGpuClass. Where the old lines left other names free (`ctx.SIM_RES`, `stepOpts`), say how
//    in `free`: { <lever>: (dev, s) => ({ ctx: { SIM_RES: s.SIM_RES }, isPhone: dev.isPhone }) }.
//        node --test test/plan-<lane>.test.js          (here, seconds; PLAN_PROOF_SEED=<n> draws other cells)
//
// 6. SPOIL IT:
//        node tools/plan-mutate.mjs src/plan-<lane>.js          (on the M5; --jobs <n>; --list shows them unrun)
//    Each literal, comparison, `&&`, `||`, `!`, Math.min and Math.max, and each branch of the plan file is spoiled in
//    turn in a scratch copy of the tree, and your test must fail on each. One that passes is a hole in your edges
//    (add the value that tells the two apart) or changes nothing: then list it in the test's CHANGES_NOTHING by its
//    id, with the reason a reader can check ("a phone is a touch device in every row"; "rawTapCap is at most 8: the
//    line before this run caps it"). A spoiling that changes nothing is often an oddity of the old lines (an arm that
//    names what the next arm gives anyway, a floor under a ramp's end): say it in the lever's `odd` too. Any other
//    survivor, and any id listed that the tool does not make or that the test does fail on, ends the command with 1.
//
// 7. CALL IT FROM THE ENGINE, where the lines were: the same names are assigned from the lever's value, in the same
//    place, and every effect stays where it was. Hand it the view step 3 names for your file, made at that moment (in
//    src/fluid-gl.js's render, the devNow made beside gpuClassNow; at its head, the devHead made on the line after the
//    detector's; in a factory, the view of what it holds there), and an `s` and an `out` the engine keeps: records
//    made once beside renderFrame and renderOut (or stepStateScratch), filled before each call, so that a frame
//    allocates nothing. Then the whole unit suite, and the frames: your tree against the commit your branch began at,
//    by its name (your task names it, or `git merge-base HEAD main`; never `main` itself, which on another machine may
//    be days old), in each of the five classes, desktop, tablet, phone, phone-mid and phone-low:
//        node tools/golden-frames.mjs --against <that commit> --class <class> --full --out tmp/golden/<lane>-<class>
//        node tools/golden-frames.mjs --against <that commit> --class <class> --out tmp/golden/<lane>-<class>-extra \
//          --cells <the 24 below>
//    each with --jobs <n>: as many browsers as the machine takes (8 where it has the cores, 2 where it is shared and
//    busy; the tool's head says how long a class takes). Each builds both pages itself, plays the same cells on both,
//    and ends 1 where they differ. --full is every print each surface offers, in the chart it opens in and the next,
//    under each motion of the sample (382 cells and 25,488 frames at step 0). The second line plays the lanes' extra
//    cells, which no set holds: on each of the six surfaces (3333, 632, star532, 22i, 5dot, 23i) the four cells
//    <surface>-any-jets-dragfast, <surface>-any-jets-zoom8, <surface>-any-jets-play16 and <surface>-any-fluid-drag,
//    joined by commas (24 cells, 1800 frames). Each run must end "The same." (no frame differs, every frame has the
//    same pixels, no fact differs: its tolerance of 0, the facts counted). Give each run a folder of its own (--out):
//    without one, every class writes over the one before. Never compare with a record kept from before the evening of
//    Sun 13 Dec 2026, when the tool began to draw the page's 2D canvases in software (step 0's own records among them):
//    records of the two drawings are not made alike, so play both sides each time. A lane that changes how a 2D canvas
//    is made runs the same with --card-2d as well. Last: node tools/by-case.mjs --why <file> for each engine file, and
//    node tools/plan-space.mjs --lever <name> to read what you moved. The commit's Checks: line carries each count:
//    levers, cells, the seed where cells were drawn, spoilings made, failed, listed and not parsed, and each class's
//    cells and frames.
//
// WHAT THIS PROOF DOES NOT SEE. Whether the engine fills `s` with what the old lines read, at the moment they read
// it, and uses the value as they did: that is the frames', the tape's and the engine's own unit tests'. Whether what
// you wrote around the marked blocks of the legacy file is right: a legacy function and a plan function that are wrong
// in the same way agree on every cell. A draw (a lever of more than two million cells) reaches every value and every
// pair of values, and says how often; three inputs that must meet at particular values may never meet in it: keep a
// lever's edges few enough for a whole grid where you can, and cut a long run in two where you cannot. And a phone
// with no touch: no row is one, since no detector makes one, but a unit test that dresses a factory by hand does
// (`createSphereFluidGL(gl, { isPhone: true })`): a lane whose factory is dressed so adds
// `rows: [...DEVICE_ROWS, ...DRESSED_ROWS]` to proveLevers.
// ====================================================================================================================
//
// HOW THE TEXT IS READ (regionsOf, below), for the rules and for the spoilings. With no parser beyond what Node has:
// the text is walked once, and each stretch is code, a comment, a string, a template or a regular expression. A
// string ends at its quote or at the line's end; a template at its backtick, with `${ }` followed through nested
// braces, strings and templates; a `/` begins a regular expression where no value can stand before it (after an
// operator, an opening bracket, a comma, `return` and its like, or at the start), and a division elsewhere. Only code
// is searched for operators and names; a string literal is spoiled as a whole; nothing inside a comment, a template
// or a regular expression is touched.
// Where it can be wrong: a regular expression straight after `)` or `]` (`if (x) /re/.test(y)`) is read as a
// division, and its body as code; a `}` that ends an object literal and is followed by a division is read as the
// start of a regular expression, and so is a division straight after a postfix `++` or `--` (`i++ / 2 / 3`: the 2 is
// then never spoiled). A ternary's branches are found by counting brackets, `?` and `:`, so an arrow
// function or an object literal written bare in a branch may be cut short: such a spoiling does not parse, and one
// that does not parse is told apart from one the test failed on ("not valid") and counts as a fault of the tool, not
// as a spoiling that failed (a number moved below zero as the key of a table, `{ 0: 1 }`, is one). Not reached by the
// spoilings: numbers in hex, octal or binary, with separators (`1_000`) and BigInts; what is inside a template (the
// rules of purity do read the code of its `${…}`); arithmetic operators; a `switch`. The LEVERS table, BASE, and the
// lines that import or export from another module are left as they are: they are not decisions.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEVICE_ROWS, GPU_CLASSES, UNKNOWN_CLASS, deviceView } from '../../src/device-profile.js';

/** How many cells a lever is tried on at most: every one up to this, and this many drawn beyond. */
export const MAX_CELLS = 2000000;
/** The seed of the draw, where a lever has more cells than MAX_CELLS (PLAN_PROOF_SEED in the environment says another). */
export const SEED = 20261213;
/** The commit the lanes' levers are cut from: the inventories' (docs/reports/skips-ghosts-refactors). */
export const LEVERS_BASE = 'df5c945';
export const DEV_KINDS = Object.freeze(['dev', 'devGl', 'devNow', 'none']);
export const WHENS = Object.freeze(['load', 'view', 'frame', 'event']);
/** What a lever may read of a view in this wave: its three facts. */
export const DEV_FACTS = Object.freeze(['isPhone', 'isTouch', 'gpuClass']);
/** The six names a class is tried under: the five, and one no rule knows. */
export const CLASS_NAMES = Object.freeze([...GPU_CLASSES, UNKNOWN_CLASS]);
/** A phone with no touch, under the six names: what only a test that dresses a factory by hand makes. No row is one. */
export const DRESSED_ROWS = Object.freeze(CLASS_NAMES.map((gpuClass) => Object.freeze({
  id: `phone-no-touch:${gpuClass}`, view: deviceView({ isPhone: true, isTouch: false }, gpuClass), can: false, renderer: null, powerVrD: null, tiers: null,
})));

// ---------------------------------------------------------------------------------------------- reading the text

const BEFORE_A_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const isWordChar = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$';

function endOfString(text, i) {
  const q = text[i], n = text.length;
  let j = i + 1;
  while (j < n && text[j] !== q && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
  return Math.min(n, j + 1);
}
function endOfTemplate(text, i) {
  const n = text.length;
  let j = i + 1;
  while (j < n) {
    const c = text[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '`') return j + 1;
    if (c === '$' && text[j + 1] === '{') {
      let depth = 1;
      j += 2;
      while (j < n && depth > 0) {
        const d = text[j];
        if (d === '\'' || d === '"') { j = endOfString(text, j); continue; }
        if (d === '`') { j = endOfTemplate(text, j); continue; }
        if (d === '/' && text[j + 1] === '/') { const e = text.indexOf('\n', j); j = e < 0 ? n : e; continue; }
        if (d === '/' && text[j + 1] === '*') { const e = text.indexOf('*/', j + 2); j = e < 0 ? n : e + 2; continue; }
        if (d === '{') depth++;
        else if (d === '}') depth--;
        j++;
      }
      continue;
    }
    j++;
  }
  return n;
}
/** Where a regular expression that begins at i ends, its flags included; -1 where the line ends first. */
function endOfRegex(text, i) {
  const n = text.length;
  let j = i + 1, inClass = false;
  while (j < n) {
    const c = text[j];
    if (c === '\n') return -1;
    if (c === '\\') { j += 2; continue; }
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) { j++; while (j < n && isWordChar(text[j])) j++; return j; }
    j++;
  }
  return -1;
}

/**
 * The stretches of a text, in order and without a gap: [{ kind, from, to }], kind 'code', 'comment', 'string',
 * 'template' or 'regex'. How, and where it can be wrong: the head of this file.
 */
export function regionsOf(text) {
  const out = [], n = text.length;
  let i = 0, codeFrom = 0, prev = '', word = '', wordEnd = -1;
  const push = (kind, from, to) => { if (to > from) out.push({ kind, from, to }); };
  const leave = (kind, to) => { push('code', codeFrom, i); push(kind, i, to); i = codeFrom = to; };
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '/' && d === '/') { const e = text.indexOf('\n', i); leave('comment', e < 0 ? n : e); continue; }
    if (c === '/' && d === '*') { const e = text.indexOf('*/', i + 2); leave('comment', e < 0 ? n : e + 2); continue; }
    if (c === '\'' || c === '"') { leave('string', endOfString(text, i)); prev = 'x'; word = ''; continue; }
    if (c === '`') { leave('template', endOfTemplate(text, i)); prev = 'x'; word = ''; continue; }
    if (c === '/' && (word ? BEFORE_A_REGEX.has(word) : (prev === '' || '(,=:[!&|?{};+-*%<>~^}'.includes(prev)))) {
      const e = endOfRegex(text, i);
      if (e > 0) { leave('regex', e); prev = 'x'; word = ''; continue; }
    }
    if (isWordChar(c)) { word = wordEnd === i ? word + c : c; wordEnd = i + 1; prev = c; }
    else if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') { word = ''; prev = c; }
    i++;
  }
  push('code', codeFrom, n);
  return out;
}

/**
 * The text with everything that is no code blanked, sign for sign and line for line: a comment is blanks, a string its
 * two quotes around blanks, a template its two backticks, a regular expression its first slash. What is left is
 * searched for names and operators.
 */
export function codeOf(text, regions = regionsOf(text)) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  let out = '';
  for (const r of regions) {
    const s = text.slice(r.from, r.to);
    if (r.kind === 'code') out += s;
    else if (r.kind === 'comment') out += blank(s);
    else if (r.kind === 'regex') out += `/${blank(s.slice(1))}`;
    else out += s.length >= 2 && s[s.length - 1] === s[0] ? `${s[0]}${blank(s.slice(1, -1))}${s[0]}` : `${s[0]}${blank(s.slice(1))}`;
  }
  return out;
}

/** The line and the column of a place in a text, both from 1. */
export function placeOf(text, at) {
  let line = 1, from = 0;
  for (let i = text.indexOf('\n'); i >= 0 && i < at; i = text.indexOf('\n', i + 1)) { line++; from = i + 1; }
  return { line, col: at - from + 1 };
}

const OPEN = '([{', CLOSE = ')]}';
/** Where the bracket that opens at `at` closes, in blanked code; -1 where it does not. */
function closeOf(code, at) {
  let depth = 0;
  for (let i = at; i < code.length; i++) {
    if (OPEN.includes(code[i])) depth++;
    else if (CLOSE.includes(code[i]) && --depth === 0) return i;
  }
  return -1;
}

/**
 * The statements at the top of a module: [{ from, to, name, exported, kind }], kind 'function', 'binding', 'import',
 * 'export-from', 'export-list' or 'other'. A function or a class ends at the brace that closes it, anything else at
 * its semicolon.
 */
export function statementsOf(text, code = codeOf(text)) {
  const out = [], n = code.length;
  let i = 0;
  while (i < n) {
    while (i < n && /\s/.test(code[i])) i++;
    if (i >= n) break;
    const from = i, head = code.slice(i, i + 240);
    const fn = /^(export\s+)?(?:default\s+)?(?:async\s+)?function\b\s*\*?\s*([\w$]*)/.exec(head) || /^(export\s+)?(?:default\s+)?class\b\s*([\w$]*)/.exec(head);
    let depth = 0, end = -1;
    for (let j = i; j < n; j++) {
      const c = code[j];
      if (OPEN.includes(c)) depth++;
      else if (CLOSE.includes(c)) { depth--; if (depth === 0 && c === '}' && fn) { end = j + 1; break; } }
      else if (c === ';' && depth === 0) { end = j + 1; break; }
    }
    if (end < 0) end = n;
    const bind = /^(export\s+)?(?:const|let|var)\s+([\w$]+)/.exec(head);
    const s = { from, to: end, name: '', exported: false, kind: 'other' };
    if (fn) Object.assign(s, { name: fn[2], exported: !!fn[1], kind: 'function' });
    else if (bind) Object.assign(s, { name: bind[2], exported: !!bind[1], kind: 'binding' });
    else if (/^import\b/.test(head)) s.kind = 'import';
    else if (/^export\b/.test(head)) { s.exported = true; s.kind = /\bfrom\s*['"]/.test(code.slice(from, end)) ? 'export-from' : 'export-list'; }
    out.push(s);
    i = end;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- a plan module's rules

const MAY_IMPORT = /^\.\/(?:device-profile|plan-[^/]+)\.js$/;
// What a pure module does not name, outside comments and strings (and inside a template's `${…}`, which is code).
// `gl` is the word alone: glGpuClass is no GL. The browser's other globals are refused where they stand bare
// (`innerWidth`, `matchMedia(`; `s.innerWidth` is a fact the engine handed in), but for those the engines use as names
// of their own (`top`, `parent`, `frames`, `location`): a lever's old text would be refused for them.
// ./device-profile.js may be imported, but not its five readers of the browser and of a GL context.
const NOT_NAMED = [
  [/\b(window|document|navigator|screen|globalThis|performance|Date|localStorage|requestAnimationFrame|setTimeout|setInterval|fetch|process)\b/g, (m) => `names ${m[1]}`],
  [/(?<![\w$.])(self|sessionStorage|indexedDB|cancelAnimationFrame|requestIdleCallback|queueMicrotask|clearTimeout|clearInterval|XMLHttpRequest|WebSocket|Worker|postMessage|addEventListener|console|crypto|devicePixelRatio|innerWidth|innerHeight|outerWidth|outerHeight|visualViewport|matchMedia|getComputedStyle)(?![\w$])/g, (m) => `names ${m[1]}`],
  [/\b(detectDevice|detectGovernorDevice|deviceProfile|readGlRenderer|readMaxTexSize)\b/g, (m) => `names ${m[1]}, which reads the browser or a GL context when called: a plan is handed what it found, through dev and s`],
  [/\bgl\b/g, () => 'names gl'],
  [/\bMath\s*\.\s*random\b/g, () => 'names Math.random'],
  [/\b(flag|knob)\s*\(/g, (m) => `calls ${m[1]}(`],
  [/\brequire\s*\(/g, () => 'calls require('],
  [/\beval\b(\s*\()?/g, (m) => (m[1] ? 'calls eval(' : 'names eval')],
  [/\b(?:new\s+)?Function\b/g, () => 'makes a function from text'],
  [/\bimport\s*\(/g, () => 'imports when it runs: import('],
  [/\bimport\s*\.\s*meta\b/g, () => 'names import.meta'],
];

/** The places of a template's `${…}` that begins at `i`: [[from, to]], what stands between `${` and its `}`. */
function holesOf(text, i) {
  const n = text.length, out = [];
  let j = i + 1;
  while (j < n) {
    const c = text[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '`') break;
    if (c === '$' && text[j + 1] === '{') {
      let depth = 1;
      const from = j + 2;
      j = from;
      while (j < n && depth > 0) {
        const d = text[j];
        if (d === '\'' || d === '"') { j = endOfString(text, j); continue; }
        if (d === '`') { j = endOfTemplate(text, j); continue; }
        if (d === '/' && text[j + 1] === '/') { const e = text.indexOf('\n', j); j = e < 0 ? n : e; continue; }
        if (d === '/' && text[j + 1] === '*') { const e = text.indexOf('*/', j + 2); j = e < 0 ? n : e + 2; continue; }
        if (d === '{') depth++;
        else if (d === '}') depth--;
        j++;
      }
      out.push([from, depth === 0 ? j - 1 : j]);
      continue;
    }
    j++;
  }
  return out;
}

/**
 * What a plan module's text breaks of the rule "pure": a list of words, each with its line; empty where it is pure.
 * It imports './device-profile.js' and './plan-*.js' only (an `export … from` is an import too), and names no window,
 * document, navigator, screen, clock, random, GL, flag( or knob( outside comments and strings; the code inside a
 * template's `${…}` is read too (`offset`: where `text` stands in the module, for the lines).
 */
export function purityFaults(text, { whole = text, offset = 0 } = {}) {
  const regions = regionsOf(text), code = codeOf(text, regions), faults = [];
  const at = (i) => `line ${placeOf(whole, offset + i).line}`;
  const stringAt = (i) => { const r = regions.find((x) => x.kind === 'string' && x.from === i); return r ? text.slice(r.from + 1, r.to - 1) : null; };
  for (const m of code.matchAll(/\b(?:import|export)\b[^;'"`]*?\bfrom\s*(?=['"])|\bimport\s*(?=['"])/g)) {
    const spec = stringAt(m.index + m[0].length);
    if (spec === null || !MAY_IMPORT.test(spec)) faults.push(`${at(m.index)}: imports ${spec === null ? 'something that is no plain name' : `'${spec}'`}: a plan module imports './device-profile.js' and './plan-*.js' only`);
  }
  for (const [re, say] of NOT_NAMED) for (const m of code.matchAll(re)) faults.push(`${at(m.index)}: ${say(m)}`);
  for (const r of regions) if (r.kind === 'template') for (const [from, to] of holesOf(text, r.from)) faults.push(...purityFaults(text.slice(from, to), { whole, offset: offset + from }));
  return faults;
}

const FROM_RE = /^(src\/[\w.-]+\.js):(\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*)$/;
/** A lever's `from`, read: { file, ranges: [[a, b]] }, lines from 1; null where it does not read. */
export function fromOf(from) {
  const m = typeof from === 'string' ? FROM_RE.exec(from) : null;
  if (!m) return null;
  const ranges = m[2].split(',').map((r) => { const [a, b = a] = r.split('-').map(Number); return [a, b]; });
  return ranges.every(([a, b], i) => a >= 1 && b >= a && (i === 0 || a > ranges[i - 1][1])) ? { file: m[1], ranges } : null;
}

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** What one entry of LEVERS lacks: a list of words; empty where it is whole. `fn` is the function of that name. */
export function leverFaults(name, entry, fn) {
  const f = [];
  if (typeof fn !== 'function') return [`${name} is in LEVERS and the module exports no function of that name`];
  if (!isRecord(entry)) return [`${name}: its entry of LEVERS is no record`];
  if (!fromOf(entry.from)) f.push(`${name}: from ${inspect(entry.from)} is no 'src/<file>.js:<line>' or '<line>-<line>' (several: a,b-c, rising)`);
  if (!DEV_KINDS.includes(entry.dev)) f.push(`${name}: dev ${inspect(entry.dev)} is none of ${DEV_KINDS.join(', ')}`);
  if (!WHENS.includes(entry.when)) f.push(`${name}: when ${inspect(entry.when)} is none of ${WHENS.join(', ')}`);
  if (entry.odd !== undefined && typeof entry.odd !== 'string') f.push(`${name}: odd is words, or '' where there is nothing odd`);
  if (fn.length < 1 || fn.length > 3) f.push(`${name}: a lever is (dev, s) or (dev, s, out), not ${fn.length} parameters`);
  const reads = entry.reads;
  if (!Array.isArray(reads) || reads.some((r) => typeof r !== 'string' || !/^[\w$]+(?:\.(?:[\w$]+|\*))*$/.test(r)) || new Set(reads).size !== reads.length) {
    f.push(`${name}: reads is a list of names, each once ('tier', 'domain', 'domain.kind')`);
    return f;
  }
  for (const r of reads) { const up = r.split('.').slice(0, -1).join('.'); if (up && !reads.includes(up)) f.push(`${name}: reads has ${r} and not ${up}: a record and its fields are each listed`); }
  if (!isRecord(entry.edges)) { f.push(`${name}: it has no edges`); return f; }
  const first = [...new Set(reads.map((r) => r.split('.')[0]))].filter((r) => r !== 'devGl');
  for (const r of first) {
    const e = entry.edges[r];
    if (!Array.isArray(e) || !e.length) f.push(`${name}: it reads ${r} and has no edge for it`);
    else if (e.some((v, i) => e.findIndex((w) => Object.is(v, w)) !== i)) f.push(`${name}: the edge of ${r} has a value twice`);
  }
  for (const k of Object.keys(entry.edges)) {
    if (k === 'devGl') f.push(`${name}: devGl has no edge of its own: it is tried under all six class names`);
    else if (!first.includes(k)) f.push(`${name}: it has an edge for ${k}, which reads does not name`);
  }
  return f;
}

/**
 * What a loaded plan module breaks of the rules, by its text and by what it exports: a list of words. Pure
 * (purityFaults). And where it has LEVERS: BASE is a commit's name (`base`: that very one); LEVERS is frozen; every
 * key is an exported function with its from, dev, when, reads and edges (leverFaults); and every function it exports
 * is a lever, or is named somewhere in the module's code outside its own declaration: a helper a lever calls.
 */
export function rulesOf({ text, module, base = '' }) {
  const faults = purityFaults(text);
  if (!module || !('LEVERS' in module)) return faults;
  const { LEVERS, BASE } = module;
  if (typeof BASE !== 'string' || !/^[0-9a-f]{7,40}$/.test(BASE)) faults.push(`BASE ${inspect(BASE)} is no commit's name`);
  else if (base && BASE !== base) faults.push(`BASE is ${BASE}: the levers are cut from ${base}`);
  if (!isRecord(LEVERS)) return [...faults, 'LEVERS is no record'];
  if (!Object.isFrozen(LEVERS)) faults.push('LEVERS is not frozen');
  for (const [name, entry] of Object.entries(LEVERS)) faults.push(...leverFaults(name, entry, module[name]));
  const code = codeOf(text), statements = statementsOf(text, code);
  for (const [name, value] of Object.entries(module)) {
    if (typeof value !== 'function' || name in LEVERS) continue;
    const own = statements.find((s) => s.name === name && (s.kind === 'function' || s.kind === 'binding'));
    const rest = own ? `${code.slice(0, own.from)}${code.slice(own.to)}` : code;
    // (the table itself and an export list are no call)
    const table = statements.find((s) => s.name === 'LEVERS'), lists = statements.filter((s) => s.kind === 'export-list' || s.kind === 'export-from');
    let where = rest;
    for (const s of [table, ...lists].filter(Boolean)) where = where.replace(code.slice(s.from, s.to), '');
    if (!new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(where)) faults.push(`${name} is exported, is no lever of LEVERS, and no lever calls it`);
  }
  return faults;
}

// ---------------------------------------------------------------------------------------------- the cut from git

const MARK_OPEN = /^[ \t]*\/\/<<< (\S+)[ \t]*$/, MARK_CLOSE = /^[ \t]*\/\/>>>[ \t]*$/;

/** The repository a file stands in, or '' where git knows none (a scratch copy of the tree). */
export function repoOf(fileOrDir) {
  let dir = fileOrDir;
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  const r = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout.trim() : '';
}

const gitOut = (repo, args) => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', env, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout : null;
};

/** Whether a repository has a commit. */
export const hasCommit = (repo, commit) => !!repo && gitOut(repo, ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]) !== null;

/**
 * The lines of a file at a commit, as git has them: for each range of `from` its lines joined by line ends, with none
 * after the last. Null where git has no such commit or file; throws where the file is shorter than a range.
 */
export function cutOf(repo, commit, from) {
  const f = fromOf(from);
  if (!f) throw new Error(`${inspect(from)} is no 'src/<file>.js:<lines>'`);
  const text = repo ? gitOut(repo, ['show', `${commit}:${f.file}`]) : null;
  if (text === null) return null;
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return f.ranges.map(([a, b]) => {
    if (b > lines.length) throw new Error(`${f.file} has ${lines.length} lines at ${commit}: ${from} is beyond its end`);
    return lines.slice(a - 1, b).join('\n');
  });
}

/**
 * The marked blocks of a legacy file: [{ name, spec, text, from, to, markAt }] in order. `name` is the exported
 * function (or exported arrow) the block stands in ('' where it stands in none), `spec` what its opening mark says ('src/x.js:10-12'),
 * `text` the lines between the marks, `markAt` the line of the opening mark. Throws on a mark that is not closed, on
 * one inside another, and on marks that are no code (inside a block comment, a template).
 */
export function blocksOf(text) {
  const regions = regionsOf(text), code = codeOf(text, regions), statements = statementsOf(text, code);
  const lines = text.split('\n'), out = [];
  let at = 0, open = null;
  lines.forEach((line, i) => {
    const o = MARK_OPEN.exec(line), c = MARK_CLOSE.test(line), here = at + line.indexOf('//');
    if (o || c) {
      const r = regions.find((x) => here >= x.from && here < x.to);
      if (!r || r.kind !== 'comment' || r.from !== here) throw new Error(`line ${i + 1}: a mark that is no comment of its own (inside a block comment, a string or a template)`);
    }
    if (o) {
      if (open) throw new Error(`line ${i + 1}: a block opens inside the block of line ${open.markAt}`);
      open = { spec: o[1], markAt: i + 1, from: at + line.length + 1 };
    } else if (c) {
      if (!open) throw new Error(`line ${i + 1}: a block closes that was not opened`);
      const s = statements.find((x) => (x.kind === 'function' || x.kind === 'binding') && x.exported && open.from > x.from && at <= x.to);
      out.push({ name: s ? s.name : '', spec: open.spec, text: text.slice(open.from, Math.max(open.from, at - 1)), from: open.from, to: at, markAt: open.markAt });
      open = null;
    }
    at += line.length + 1;
  });
  if (open) throw new Error(`line ${open.markAt}: a block is opened and not closed`);
  return out;
}

/**
 * The legacy file set against git: for every lever of `levers` (name -> { from }), the blocks of the exported function
 * of that name are git's lines of `base` at the lever's `from`, byte for byte, one block a range and in order; no
 * `return` stands in the function before its last block ends; and no block belongs to no lever.
 * Returns { faults, compared, skipped }: `skipped` says why nothing was set against git (no repository here, or it
 * lacks the commit); the shape of the blocks is judged all the same.
 */
export function cutFaults({ legacyText, levers, base, repo }) {
  const faults = [];
  let blocks;
  try { blocks = blocksOf(legacyText); } catch (e) { return { faults: [`the legacy file: ${e.message}`], compared: 0, skipped: '' }; }
  const skipped = !repo ? 'no git repository around this tree' : (!hasCommit(repo, base) ? `git has no commit ${base} here` : '');
  const code = codeOf(legacyText), statements = statementsOf(legacyText, code);
  let compared = 0;
  for (const b of blocks) if (!b.name) faults.push(`line ${b.markAt}: a block that stands in no exported function`); else if (!(b.name in levers)) faults.push(`line ${b.markAt}: a block in ${b.name}, which is no lever`);
  for (const [name, entry] of Object.entries(levers)) {
    const f = fromOf(entry.from), mine = blocks.filter((b) => b.name === name);
    if (!f) { faults.push(`${name}: its from does not read`); continue; }
    if (!mine.length) { faults.push(`${name}: the legacy file has no block for it (an exported function ${name} with //<<< ${entry.from} … //>>>)`); continue; }
    const spec = `${f.file}:${f.ranges.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(',')}`;
    const said = mine.map((b) => b.spec), whole = mine.length === 1 ? said[0] : `${f.file}:${said.map((x) => x.slice(x.indexOf(':') + 1)).join(',')}`;
    const eachOfFile = said.every((x) => x.startsWith(`${f.file}:`));
    if (!eachOfFile || fromOf(whole) === null || whole !== spec || mine.length !== f.ranges.length) {
      faults.push(`${name}: its blocks say ${said.join(' and ')}, and LEVERS says ${entry.from} (one block a range, in order)`);
      continue;
    }
    const s = statements.find((x) => (x.kind === 'function' || x.kind === 'binding') && x.exported && x.name === name), last = mine[mine.length - 1];
    let glue = code.slice(s.from, last.to);
    for (const b of [...mine].reverse()) glue = `${glue.slice(0, b.from - s.from)}${glue.slice(b.to - s.from)}`;
    if (/(?<![\w$.])return(?![\w$])/.test(glue)) faults.push(`${name}: a return stands before its last block ends: the old lines after it would not run`);
    if (skipped) continue;
    let git;
    try { git = cutOf(repo, base, entry.from); } catch (e) { faults.push(`${name}: ${e.message}`); continue; }
    if (git === null) { faults.push(`${name}: git has no ${f.file} at ${base}`); continue; }
    mine.forEach((b, i) => {
      compared++;
      if (b.text === git[i]) return;
      const a = b.text.split('\n'), g = git[i].split('\n'), k = a.findIndex((l, j) => l !== g[j]);
      const j = k < 0 ? Math.min(a.length, g.length) : k;
      faults.push(`${name}: the block of line ${b.markAt} is not git's ${f.file}:${f.ranges[i][0] === f.ranges[i][1] ? f.ranges[i][0] : f.ranges[i].join('-')} at ${base}. Line ${f.ranges[i][0] + j}:\n    here: ${inspect(a[j])}\n    git:  ${inspect(g[j])}`);
    });
  }
  return { faults, compared, skipped };
}

/** The old lines between their marks, as the cut prints them and a legacy file keeps them. */
export function cutText(repo, commit, from, indent = '  ') {
  const f = fromOf(from), blocks = cutOf(repo, commit, from);
  if (blocks === null) return null;
  return blocks.map((b, i) => `${indent}//<<< ${f.file}:${f.ranges[i][0] === f.ranges[i][1] ? f.ranges[i][0] : f.ranges[i].join('-')}\n${b}\n${indent}//>>>`).join('\n');
}

/** A legacy file's text with every block filled again from git: { text, filled }; throws where git lacks a block. */
export function recut(legacyText, repo, commit) {
  const blocks = blocksOf(legacyText);
  let out = legacyText, filled = 0;
  for (const b of [...blocks].reverse()) {
    const git = cutOf(repo, commit, b.spec);
    if (git === null || git.length !== 1) throw new Error(`line ${b.markAt}: git gives no one block for ${b.spec} at ${commit}`);
    if (git[0] !== b.text) filled++;
    out = `${out.slice(0, b.from)}${git[0]}\n${out.slice(b.to)}`;
  }
  return { text: out, filled, blocks: blocks.length };
}

// ---------------------------------------------------------------------------------------------- values

/**
 * The same value: Object.is; two records or two lists, field by field and item by item. Two objects are the same only
 * with the same prototype (a list is no record, a Float32Array no Float64Array); two Maps or two Sets by their entries
 * in order, each by this rule; any other object by its own fields.
 */
export function sameValue(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Map || a instanceof Set) {
    if (a.size !== b.size) return false;
    const ea = [...a], eb = [...b];
    return ea.every((x, i) => (a instanceof Map ? sameValue(x[0], eb[i][0]) && sameValue(x[1], eb[i][1]) : sameValue(x, eb[i])));
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !sameValue(a[k], b[k])) return false;
  return true;
}

/** A value on one line, for a table and for a message. */
export const show = (v) => inspect(v, { depth: 6, breakLength: Infinity, compact: true, maxArrayLength: 40 });

function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v)) deepFreeze(v[k]); }
  return v;
}

/** What a function gives, or how it fails: { value } or { error }. */
function outcome(fn) {
  try { return { value: fn() }; } catch (e) { return { error: e }; }
}
const sameOutcome = (a, b) => (a.error || b.error
  ? !!(a.error && b.error && a.error.constructor === b.error.constructor && a.error.message === b.error.message)
  : sameValue(a.value, b.value));
const showOutcome = (o) => (o.error ? `throws ${o.error.constructor.name}: ${o.error.message}` : show(o.value));

// ---------------------------------------------------------------------------------------------- the watch

/**
 * A record behind a watch: every name read of it is told to `read` (a record's field as 'record.field', a membership
 * test, a question of its own fields (Object.hasOwn, hasOwnProperty, Object.getOwnPropertyDescriptor) and a missing
 * name too; a listing of its names as 'record.*', and each name a listing goes on to ask of), a record inside it is
 * watched in its turn, and a write throws. An array, a view of bytes and anything with a prototype of its own is
 * handed out as it is: one name.
 */
export function watched(record, read, prefix = '') {
  const no = () => { throw new TypeError(`a plan function writes nothing but out: it wrote to ${prefix || 'a record'}`); };
  const inner = new Map();
  return new Proxy({}, {
    get(_, key) {
      if (typeof key === 'symbol') return record[key];
      const name = `${prefix}${key}`;
      read(name);
      const v = record[key];
      if (!isRecord(v)) return v;
      if (!inner.has(key)) inner.set(key, watched(v, read, `${name}.`));
      return inner.get(key);
    },
    has(_, key) { if (typeof key !== 'symbol') read(`${prefix}${key}`); return key in record; },
    ownKeys() { read(`${prefix}*`); return Reflect.ownKeys(record); },
    getOwnPropertyDescriptor(_, key) {
      if (typeof key !== 'symbol') read(`${prefix}${key}`);
      if (!Object.prototype.hasOwnProperty.call(record, key)) return undefined;
      return { value: record[key], writable: false, enumerable: true, configurable: true };
    },
    set: no, defineProperty: no, deleteProperty: no, setPrototypeOf: no,
  });
}

// ---------------------------------------------------------------------------------------------- the grid

/** A generator of numbers from 0 up to 1, the same for the same seed (mulberry32). */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first row of each pair of flags among `rows`: the devices a lever that takes no view of its own may still meet through s.devGl. */
const rowsOfEachFlags = (rows) => rows.filter((r, i) => rows.findIndex((x) => x.view.isPhone === r.view.isPhone && x.view.isTouch === r.view.isTouch) === i);

/**
 * The grid of a lever: what it is tried on.
 *   dims    [{ name, values }]: 'row' (the rows; where the lever takes no device, one row, or where it reads s.devGl
 *           the first row of each pair of flags, since the second view carries the device's flags), then 'devGl' (the
 *           six class names, where the lever reads s.devGl), then each first name of its reads with its edge, in order
 *   total   how many cells: the product
 *   full    whether every cell is tried (total is at most `max`); else `count` cells are drawn by `seed`
 * `quick`: that many cells at most, drawn (tools/plan-mutate.mjs, its first pass): the first cells of the draw a
 * whole proof makes, and cells of the whole grid in any case, so what fails on them fails the whole proof.
 */
export function gridOf(entry, { rows = DEVICE_ROWS, max = MAX_CELLS, seed = SEED, quick = 0 } = {}) {
  const reads = entry.reads || [], first = [...new Set(reads.map((r) => r.split('.')[0]))];
  const dims = [{ name: 'row', values: entry.dev === 'none' ? (first.includes('devGl') ? rowsOfEachFlags(rows) : rows.slice(0, 1)) : [...rows] }];
  if (first.includes('devGl')) dims.push({ name: 'devGl', values: [...CLASS_NAMES] });
  for (const name of first) if (name !== 'devGl') dims.push({ name, values: (entry.edges && entry.edges[name]) || [] });
  for (const d of dims.slice(1)) for (const v of d.values) deepFreeze(v);
  const total = dims.reduce((n, d) => n * d.values.length, 1), most = quick || max;
  const full = total <= most;
  return { dims, total, full, count: full ? total : most, seed };
}

/** A cell of a grid, by the place of its value in each dimension: { row, dev, s }. `s` is a new plain record. */
export function cellAt(grid, at) {
  const row = grid.dims[0].values[at[0]], s = {};
  for (let i = 1; i < grid.dims.length; i++) {
    const d = grid.dims[i], v = d.values[at[i]];
    s[d.name] = d.name === 'devGl' ? deviceView(row.view, v) : v;
  }
  return { row, dev: row.view, s };
}

/**
 * Every cell of a grid in turn, or the cells of its draw: `each(at, n)` is given the places of the cell's values (one
 * list, used again for the next cell) and the cell's number. Returns { cells, rarest: { value, pair } }: in a draw,
 * how often the value drawn least and the pair of two dimensions' values drawn least came up (null in a full grid,
 * where each comes up by the product of the others).
 */
export function walk(grid, each) {
  const k = grid.dims.length, sizes = grid.dims.map((d) => d.values.length), at = new Array(k).fill(0);
  if (!grid.total) return { cells: 0, rarest: null };
  if (grid.full) {
    let n = 0;
    for (;;) {
      each(at, n++);
      let i = k - 1;
      while (i >= 0 && ++at[i] === sizes[i]) at[i--] = 0;
      if (i < 0) break;
    }
    return { cells: n, rarest: null };
  }
  const next = seeded(grid.seed), one = sizes.map((z) => new Int32Array(z)), two = [];
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) two.push({ i, j, n: new Int32Array(sizes[i] * sizes[j]) });
  for (let n = 0; n < grid.count; n++) {
    for (let i = 0; i < k; i++) { at[i] = Math.floor(next() * sizes[i]); one[i][at[i]]++; }
    for (const p of two) p.n[at[p.i] * sizes[p.j] + at[p.j]]++;
    each(at, n);
  }
  let value = Infinity, pair = Infinity, least = '';
  one.forEach((c) => c.forEach((x) => { if (x < value) value = x; }));
  for (const p of two) p.n.forEach((x, q) => { if (x < pair) { pair = x; least = `${grid.dims[p.i].name} #${Math.floor(q / sizes[p.j])} with ${grid.dims[p.j].name} #${q % sizes[p.j]}`; } });
  return { cells: grid.count, rarest: { value, pair: two.length ? pair : value, least } };
}

/** The class of a view under each name the old text had for it, with the two flags: what the old lines left free of the device. */
const deviceNames = (dev) => ({ isPhone: dev.isPhone, isTouch: dev.isTouch, gpuClass: dev.gpuClass, glGpuClass: dev.gpuClass, gpuClassNow: dev.gpuClass, gpuClassS: dev.gpuClass });

/**
 * How a cell fills the names the old lines left free, where a lane says nothing else: the two flags; the view's class
 * under each of its old names; every field of s; and the second view's class under glGpuClass.
 */
export function freeOf(dev, s) {
  const out = { ...deviceNames(dev), ...s };
  if (s.devGl) out.glGpuClass = s.devGl.gpuClass;
  return out;
}

/**
 * One lever proven: the legacy function and the plan function give the same on every cell of the grid, and over the
 * grid the plan function reads every name of `reads` and no other, of `dev` only what it may, and writes nothing but
 * `out`. Throws an AssertionError that names the first cells where they differ, with their inputs.
 * Returns { name, cells, total, full, seed, rarest, reads, devReads }.
 */
export function proveLever({ name, entry, plan, legacy, free = freeOf, rows, max, seed, quick = 0, forms = false }) {
  const faults = leverFaults(name, entry, plan);
  assert.equal(faults.length, 0, faults.join('\n'));
  assert.equal(typeof legacy, 'function', `${name}: the legacy module exports no function of that name`);
  const grid = gridOf(entry, { rows, max, seed, quick }), takesOut = plan.length >= 3;
  assert.ok(grid.total > 0, `${name}: its grid is empty`);
  const sRead = new Set(), devRead = new Set(), differ = [], part = !!quick && !grid.full;   // (a part: what only a whole grid can say is left out)
  let differs = 0;
  const readS = (r) => sRead.add(r), readDev = (r) => devRead.add(r);
  const views = new Map();
  const watchedView = (view) => { if (!views.has(view)) views.set(view, watched(view, readDev)); return views.get(view); };
  const cellSaid = (row, s) => `${row.id}${Object.keys(s).length ? `, ${show(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'devGl' ? v.gpuClass : v])))}` : ''}`;
  // (a lever of several values: the plan's lists of fields, each with the first cell that gave it, which must be one
  // list, whatever the order of the cells; and what the plan gave on the cell before, as the engine's record would
  // hold it from the frame before)
  const fieldLists = new Map();
  let lastOut = null;
  const { cells, rarest } = walk(grid, (at) => {
    const { row, dev, s } = cellAt(grid, at);
    const then = outcome(() => legacy(free(dev, s)));
    // (the second view is watched as a field of s: 'devGl.gpuClass')
    const now = outcome(() => (takesOut ? plan(watchedView(dev), watched(s, readS), {}) : plan(watchedView(dev), watched(s, readS))));
    let same = sameOutcome(then, now), why = '';
    if (same && takesOut && !now.error) {
      // every field is written at every call, and none is read: a record kept from another call gives the same. Its
      // fields are this call's (that every call writes the same fields is asked below, of all of them): the cell
      // before's value where it gave one, else a marker no plan computes.
      const kept = {};
      for (const k of Object.keys(now.value || {})) kept[k] = lastOut && Object.prototype.hasOwnProperty.call(lastOut, k) ? lastOut[k] : { stale: true };
      lastOut = now.value !== null && typeof now.value === 'object' ? { ...now.value } : null;
      const again = outcome(() => plan(dev, s, kept));
      if (!sameOutcome(now, again)) { same = false; why = ` (with a record kept from another call it gives ${showOutcome(again)}: a field is not written at every call, or out is read)`; }
      const list = Object.keys(now.value || {}).sort().join(', ');
      if (!fieldLists.has(list)) fieldLists.set(list, cellSaid(row, s));
    }
    if (!same) { differs++; if (differ.length < 5) differ.push(`  ${cellSaid(row, s)}\n      the old lines: ${showOutcome(then)}\n      the plan:      ${showOutcome(now)}${why}`); }
  });
  const say = `${name} (${entry.from}): ${cells} cell${cells === 1 ? '' : 's'}${grid.full ? '' : ` drawn of ${grid.total} by seed ${grid.seed}`}`;
  if (differs) assert.fail(`${say}; the plan is not the old lines on ${differs} of them. The first:\n${differ.join('\n')}`);
  if (fieldLists.size > 1) assert.fail(`${say}; a field is not written at every call: the plan writes ${[...fieldLists].map(([list, cell]) => `{ ${list} } (first at ${cell})`).join(' and ')}. A lever of several values writes every field at every call`);
  if (rarest && !part) assert.ok(rarest.value > 0 && rarest.pair > 0, `${say}; the draw never reached ${rarest.value > 0 ? `the pair ${rarest.least}` : 'one of the values'}: fewer values in the edges, or more cells`);
  // the watch
  const declared = new Set(entry.reads), undeclared = [...sRead].filter((r) => !declared.has(r)), unread = [...declared].filter((r) => !sRead.has(r));
  assert.equal(undeclared.length, 0, `${say}; it reads ${undeclared.map((r) => `s.${r}`).join(', ')}, which reads does not name`);
  if (!part) assert.equal(unread.length, 0, `${say}; reads names ${unread.join(', ')}, which no cell of the grid made it read`);
  const glMore = [...sRead].filter((r) => r.startsWith('devGl.') && !DEV_FACTS.includes(r.slice('devGl.'.length))).sort();
  if (!forms) assert.equal(glMore.length, 0, `${say}; it reads s.${glMore.join(', s.')}: of a view a lever reads ${DEV_FACTS.join(', ')} and no more in this wave, of s.devGl too`);
  const devReads = [...devRead].sort();
  if (entry.dev === 'none') assert.equal(devReads.length, 0, `${say}; its dev is 'none' and it reads dev.${devReads.join(', dev.')}`);
  else {
    const more = devReads.filter((r) => !DEV_FACTS.includes(r));
    if (!forms) assert.equal(more.length, 0, `${say}; it reads dev.${more.join(', dev.')}: of a view a lever reads ${DEV_FACTS.join(', ')} and no more in this wave`);
    if (!part) assert.ok(devReads.length > 0, `${say}; its dev is '${entry.dev}' and it reads nothing of the device: say 'none'`);
  }
  return { name, from: entry.from, cells, total: grid.total, full: grid.full, part, seed: grid.seed, rarest, reads: [...sRead].sort(), devReads };
}

const fileOf = (f) => (f instanceof URL || /^file:/.test(String(f)) ? fileURLToPath(f) : String(f));

/**
 * A lane's whole proof, as tests of node:test (`test` is its function): the module's rules; the cut from git; and for
 * each lever the grid and the watch. See the head of this file, step 5.
 *   plan, legacy          the two modules, loaded
 *   planFile, legacyFile  where they are (a path or a URL): their text is read for the rules and the cut
 *   free                  { <lever>: (dev, s) => the legacy function's parameter } where freeOf is not it
 *   rows, max, seed       other rows than DEVICE_ROWS, another most than MAX_CELLS, another seed than SEED
 *   base                  the commit BASE must be (default LEVERS_BASE; '' : any)
 *   forms                 a lever may read the named forms of a view (the wave after)
 * The environment, for tools/plan-mutate.mjs: PLAN_PROOF_ONLY=<lever,lever> proves those alone; PLAN_PROOF_QUICK=<n>
 * draws n cells a lever and leaves out what only a whole grid can say; PLAN_PROOF_SEED=<n> is the seed.
 */
export function proveLevers(test, { plan, legacy, planFile, legacyFile, free = {}, rows, max, seed, base = LEVERS_BASE, forms = false }) {
  const pf = fileOf(planFile), lf = fileOf(legacyFile), label = path.basename(pf);
  const only = (process.env.PLAN_PROOF_ONLY || '').split(',').filter(Boolean), quick = Math.max(0, Math.floor(Number(process.env.PLAN_PROOF_QUICK)) || 0);
  const theSeed = Number.isFinite(Number(process.env.PLAN_PROOF_SEED)) && process.env.PLAN_PROOF_SEED !== undefined && process.env.PLAN_PROOF_SEED !== '' ? Number(process.env.PLAN_PROOF_SEED) : seed;
  const levers = isRecord(plan.LEVERS) ? plan.LEVERS : {};

  test(`${label}: a plan module is pure, and its LEVERS are whole`, () => {
    const faults = rulesOf({ text: fs.readFileSync(pf, 'utf8'), module: plan, base });
    assert.equal(faults.length, 0, `${pf}:\n  ${faults.join('\n  ')}`);
    assert.ok(Object.keys(levers).length > 0, `${pf} has no LEVERS`);
    for (const name of Object.keys(free)) assert.ok(name in levers, `free names ${name}, which is no lever`);
  });

  test(`${label}: the old lines of every lever are git's at ${plan.BASE}`, (t) => {
    const repo = process.env.PLAN_PROOF_NO_GIT ? '' : repoOf(lf);
    const r = cutFaults({ legacyText: fs.readFileSync(lf, 'utf8'), levers, base: plan.BASE, repo });
    assert.equal(r.faults.length, 0, `${lf}:\n  ${r.faults.join('\n  ')}`);
    t.diagnostic(r.skipped ? `THE CUT WAS NOT SET AGAINST GIT: ${r.skipped}. The blocks' shape alone was judged.` : `${r.compared} block${r.compared === 1 ? '' : 's'} of ${Object.keys(levers).length} levers, each git's lines at ${plan.BASE} byte for byte`);
  });

  for (const [name, entry] of Object.entries(levers)) {
    test(`${label}: ${name} is its old lines on every cell, and reads what it says`, { skip: only.length && !only.includes(name) ? 'PLAN_PROOF_ONLY names other levers' : false }, (t) => {
      const r = proveLever({ name, entry, plan: plan[name], legacy: legacy[name], free: free[name] || freeOf, rows, max, seed: theSeed, quick, forms });
      t.diagnostic(`${r.cells} cells${r.full ? ', every one' : ` drawn of ${r.total} by seed ${r.seed}${r.rarest ? `; the rarest value ${r.rarest.value} times, the rarest pair ${r.rarest.pair}` : ''}`}${r.part ? ' (PLAN_PROOF_QUICK: a part of the grid)' : ''}; reads ${r.reads.join(', ') || 'nothing of s'}; of the device ${r.devReads.join(', ') || 'nothing'}`);
    });
  }
}

// ---------------------------------------------------------------------------------------------- a lever's values (plan-space)

/** The value of a lever on a cell. A lever of several values is handed a new record. */
export const valueOn = (fn, dev, s) => outcome(() => (fn.length >= 3 ? fn(dev, s, {}) : fn(dev, s)));

/** A value as a key: the same key for the same value (sameValue), another for another. */
export const keyOf = (o) => (o.error ? `throws ${o.error.constructor.name}: ${o.error.message}` : inspect(o.value, { depth: 8, breakLength: Infinity, sorted: true, maxArrayLength: Infinity, maxStringLength: Infinity }));

/**
 * A value a plan module exports, as text (tools/plan-space.mjs --diff, for what no cell compares): two values have the
 * same text only where nothing that walks them can tell them apart. Stricter than sameValue, which is for a lever's
 * value: here a record's keys count in their order and a Map's or a Set's entries in theirs (a walk over a table takes
 * the first that matches), and a function is its source text (a rule inside a table). A string is JSON's, a number
 * keeps the sign of zero, an array its holes, a regular expression its source and flags, a record its prototype where
 * that is not Object's; a value met again inside itself is '[Circular]'. Not seen: what a function closes over (a
 * constant of the module that it reads: a lever that reads the table sees that in its cells), a key that is a symbol
 * or not enumerable, what another built-in object holds apart from its own fields (a Date), two symbols of one
 * description.
 */
export function exportText(v, seen = new Set()) {
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'bigint') return `${v}n`;
  if (typeof v === 'symbol' || typeof v === 'boolean' || v === undefined || v === null) return String(v);
  if (typeof v === 'function') return `[function ${v.name || '(anonymous)'}] ${Function.prototype.toString.call(v)}`;
  if (seen.has(v)) return '[Circular]';
  seen.add(v);
  try {
    const of = (x) => exportText(x, seen), proto = Object.getPrototypeOf(v);
    const keys = Object.keys(v), fields = (ks) => ks.map((k) => `${JSON.stringify(k)}: ${of(v[k])}`);
    let body;
    if (Array.isArray(v)) {
      body = `[${Array.from({ length: v.length }, (_, i) => (Object.prototype.hasOwnProperty.call(v, i) ? of(v[i]) : '<hole>')).join(', ')}]`;
      const more = keys.filter((k) => !(String(k >>> 0) === k && (k >>> 0) < v.length));
      return more.length ? `${body} & { ${fields(more).join(', ')} }` : body;
    }
    if (v instanceof Map) body = `{ ${[...v].map(([k, x]) => `${of(k)} => ${of(x)}`).join(', ')} }`;
    else if (v instanceof Set) body = `{ ${[...v].map(of).join(', ')} }`;
    else if (v instanceof RegExp) body = `${String(v)} lastIndex ${v.lastIndex}`;
    const name = proto === Object.prototype ? '' : `${proto === null ? '[null prototype]' : ((proto.constructor && proto.constructor.name) || '[an object of its own]')} `;
    if (body !== undefined) return `${name}${body}${keys.length ? ` & { ${fields(keys).join(', ')} }` : ''}`;
    return `${name}{ ${fields(keys).join(', ')} }`;
  } finally { seen.delete(v); }
}

/** The name of the dimension that is the level, where a lever has one: tier, tierNow, tierR, lastRenderTier. */
export const levelOf = (grid) => { const d = grid.dims.find((x) => /^(?:tier\w*|\w*Tier)$/.test(x.name)); return d ? d.name : ''; };

const edgeLabel = (d, i) => (d.name === 'row' ? d.values[i].id : (d.name === 'devGl' ? d.values[i] : show(d.values[i])));

/**
 * A lever's values over its grid, folded: lines of text. The rows that give the same table stand together; in a table
 * the dimensions are taken in their order, one that changes nothing is left out, and neighbouring values of one that
 * lead to the same are one line. `most`: a table with more cells a row than this is given as the set of its values.
 */
export function foldedValues(fn, entry, { rows = DEVICE_ROWS, most = 60000 } = {}) {
  const grid = gridOf(entry, { rows, max: Infinity }), dims = grid.dims, perRow = grid.total / Math.max(1, dims[0].values.length);
  const lines = [];
  if (!grid.total) return ['  (an empty grid: an edge has no value)'];
  const tableOf = (ri) => {
    // the keys of one row's cells, the last dimension fastest
    const keys = [], at = new Array(dims.length).fill(0);
    at[0] = ri;
    for (;;) {
      const { dev, s } = cellAt(grid, at);
      keys.push(keyOf(valueOn(fn, dev, s)));
      let i = dims.length - 1;
      while (i >= 1 && ++at[i] === dims[i].values.length) at[i--] = 0;
      if (i < 1) break;
    }
    return keys;
  };
  const fold = (keys, d, indent) => {
    if (keys.every((k) => k === keys[0])) { lines.push(`${indent}-> ${keys[0]}`); return; }
    const size = dims[d].values.length, part = keys.length / size, parts = [];
    for (let v = 0; v < size; v++) parts.push(keys.slice(v * part, (v + 1) * part));
    const sig = parts.map((p) => p.join('\u0001'));
    if (sig.every((x) => x === sig[0])) { fold(parts[0], d + 1, indent); return; }
    for (let v = 0; v < size;) {
      let w = v;
      while (w + 1 < size && sig[w + 1] === sig[v]) w++;
      const label = `${dims[d].name} ${Array.from({ length: w - v + 1 }, (_, q) => edgeLabel(dims[d], v + q)).join(' | ')}`;
      if (parts[v].every((k) => k === parts[v][0])) lines.push(`${indent}${label} -> ${parts[v][0]}`);
      else { lines.push(`${indent}${label}`); fold(parts[v], d + 1, `${indent}  `); }
      v = w + 1;
    }
  };
  const byTable = new Map();
  dims[0].values.forEach((row, ri) => {
    const keys = perRow > most ? [[...new Set(tableOf(ri))].sort().join(' , ')] : tableOf(ri);
    const sig = keys.join('\u0001');
    if (!byTable.has(sig)) byTable.set(sig, { rows: [], keys });
    byTable.get(sig).rows.push(row.id);
  });
  for (const { rows: ids, keys } of byTable.values()) {
    lines.push(`  ${ids.join(', ')}`);
    if (perRow > most) lines.push(`    one of: ${keys[0]}   (${perRow} cells a row: too many to fold)`);
    else if (dims.length === 1) lines.push(`    -> ${keys[0]}`);
    else fold(keys, 1, '    ');
  }
  return lines;
}

/**
 * A lever on one row: [{ level, values }] where it has a level (one entry a level, `values` the keys of the values it
 * takes there, sorted), else one entry with level null. `fixed`: the device and the level fix it everywhere.
 */
export function onRow(fn, entry, row) {
  const grid = gridOf(entry, { rows: [row], max: Infinity }), level = levelOf(grid), li = grid.dims.findIndex((d) => d.name === level);
  const by = new Map(), at = new Array(grid.dims.length).fill(0);
  if (grid.total) for (;;) {
    const { dev, s } = cellAt(grid, at), l = li < 0 ? null : grid.dims[li].values[at[li]];
    if (!by.has(l)) by.set(l, new Set());
    by.get(l).add(keyOf(valueOn(fn, dev, s)));
    let i = grid.dims.length - 1;
    while (i >= 1 && ++at[i] === grid.dims[i].values.length) at[i--] = 0;
    if (i < 1) break;
  }
  const levels = [...by].map(([l, set]) => ({ level: l, values: [...set].sort() }));
  return { level, levels, fixed: levels.every((x) => x.values.length === 1), cells: grid.total };
}

/**
 * The cells of a lever that nothing reaches by itself: in a row that cannot be (only a test or a tool names such a
 * class to an engine), or at a level outside the tiers of the row's class. { cells, dressed, level, rows, levels }.
 */
export function unreachableOf(entry, { rows = DEVICE_ROWS } = {}) {
  const grid = gridOf(entry, { rows, max: Infinity }), level = levelOf(grid), ld = grid.dims.find((d) => d.name === level);
  const perRow = grid.total / Math.max(1, grid.dims[0].values.length), out = { cells: grid.total, dressed: 0, level: 0, rows: [], levels: [], levelName: level };
  if (entry.dev === 'none') return out;
  for (const row of grid.dims[0].values) {
    if (!row.can) { out.dressed += perRow; out.rows.push(row.id); continue; }
    if (!ld || !row.tiers) continue;
    const outside = ld.values.filter((v) => typeof v === 'number' && (v < row.tiers.floor || v > row.tiers.extreme));
    if (outside.length) { out.level += (perRow / ld.values.length) * outside.length; out.levels.push(`${row.id}: ${level} ${outside.join(', ')} (its class goes from ${row.tiers.floor} to ${row.tiers.extreme})`); }
  }
  return out;
}

/** The plan modules of a folder, by their names: plan-*.js, in order. */
export const planFilesOf = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^plan-[^/]+\.js$/.test(f)).sort().map((f) => path.join(dir, f)) : []);

/** A plan module loaded and read: { file, name, text, module, levers, faults, exports }. */
export async function loadPlan(file) {
  const text = fs.readFileSync(file, 'utf8'), module = await import(pathToFileURL(file).href);
  const levers = isRecord(module.LEVERS) ? module.LEVERS : null;
  return {
    file, name: path.basename(file), text, module, levers,
    exports: Object.keys(module).map((k) => ({ name: k, kind: typeof module[k] === 'function' ? 'function' : 'value' })),
  };
}

/**
 * Two versions of one lever set against each other: every cell of the grid made of both versions' edges (a value of
 * either side is tried on both) where the two give other values. { cells, differ: [{ row, s, before, after }], count,
 * drawn }. A grid of more than `max` cells is drawn by `seed`.
 */
export function diffLever(before, after, { rows = DEVICE_ROWS, max = MAX_CELLS, seed = SEED, list = 40 } = {}) {
  const names = [...new Set([...(before.entry.reads || []), ...(after.entry.reads || [])])], edges = {};
  for (const n of new Set(names.map((r) => r.split('.')[0]))) {
    if (n === 'devGl') continue;
    const seen = new Map();
    for (const v of [...((before.entry.edges || {})[n] || []), ...((after.entry.edges || {})[n] || [])]) { const k = keyOf({ value: v }); if (!seen.has(k)) seen.set(k, v); }
    edges[n] = [...seen.values()];
  }
  const dev = before.entry.dev === 'none' && after.entry.dev === 'none' ? 'none' : 'dev';
  const grid = gridOf({ reads: names, edges, dev }, { rows, max, seed }), differ = [];
  let count = 0;
  const { cells } = walk(grid, (at) => {
    const { row, dev: view, s } = cellAt(grid, at);
    const a = valueOn(before.fn, view, s), b = valueOn(after.fn, view, s);
    if (sameOutcome(a, b)) return;
    count++;
    if (differ.length < list) differ.push({ row: row.id, s: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'devGl' ? v.gpuClass : v])), before: showOutcome(a), after: showOutcome(b) });
  });
  return { cells, total: grid.total, drawn: !grid.full, seed: grid.seed, count, differ };
}

// ---------------------------------------------------------------------------------------------- the spoilings (plan-mutate)

const RELATIONS = { '<': ['<=', '>'], '<=': ['<', '>='], '>': ['>=', '<'], '>=': ['>', '<='], '===': ['!=='], '!==': ['==='], '==': ['!='], '!=': ['=='] };

/** Whether the `||` at `at` has no other `||`, `&&` or `??` beside it in its own bracket, up to a comma, a `;`, a `?`, a `:` or an assignment. */
function aloneInItsGroup(code, at) {
  const logic = (i) => (code[i] === '&' && code[i + 1] === '&') || (code[i] === '|' && code[i + 1] === '|') || (code[i] === '?' && code[i + 1] === '?');
  const ends = (i) => {
    const c = code[i];
    if (c === ',' || c === ';' || c === ':') return true;
    if (c === '?') return code[i + 1] !== '?' && code[i - 1] !== '?' && code[i + 1] !== '.';
    if (c === '=') return !'=!<>'.includes(code[i - 1]) && code[i + 1] !== '=' && code[i - 1] !== undefined;
    return false;
  };
  let depth = 0;
  for (let i = at + 2; i < code.length; i++) {
    const c = code[i];
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) { if (depth === 0) break; depth--; }
    else if (depth === 0) { if (logic(i)) return false; if (ends(i)) break; }
  }
  depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    const c = code[i];
    if (CLOSE.includes(c)) depth++;
    else if (OPEN.includes(c)) { if (depth === 0) break; depth--; }
    else if (depth === 0) { if (i > 0 && logic(i - 1)) return false; if (ends(i)) break; }
  }
  return true;
}

/** A number's text moved by one unit of its last written digit, up and down: ['0.41', '0.39'] of '0.40'. */
export function movedNumbers(lit) {
  const m = /^(\d*)(?:\.(\d*))?(?:([eE][+-]?\d+))?$/.exec(lit);
  if (!m || (!m[1] && !m[2])) return [];
  const decimals = (m[2] || '').length, exp = m[3] || '', mantissa = Number(`${m[1] || '0'}.${m[2] || '0'}`), unit = 10 ** -decimals;
  return [mantissa + unit, mantissa - unit].map((v) => { const t = `${v.toFixed(decimals)}${exp}`; return v < 0 ? `(${t})` : t; });
}

/**
 * Every spoiling of a plan module's text: [{ id, kind, fn, from, to, text, line, col, was }], in the order they stand.
 * `text` takes the place of the signs from `from` up to `to`. `fn` is the top statement it stands in (a lever, a
 * helper, a constant). The id is the lever's or helper's name, what is changed into what, and which of several alike
 * in that function it is: 'shutterTapCap: 4 -> 5 #1'.
 * Left alone: LEVERS, BASE, imports and exports from other modules, and what is no code (the head of this file).
 */
export function spoilingsOf(text) {
  const regions = regionsOf(text), code = codeOf(text, regions), out = [];
  const statements = statementsOf(text, code).filter((s) => !(s.kind === 'import' || s.kind === 'export-from' || s.kind === 'export-list' || s.name === 'LEVERS' || s.name === 'BASE'));
  const inside = (i) => statements.find((s) => i >= s.from && i < s.to);
  const add = (kind, from, to, replacement, what) => {
    const s = inside(from);
    if (!s) return;
    out.push({ kind, fn: s.name || '(top)', from, to, text: replacement, what, was: text.slice(from, to) });
  };
  // numbers
  for (const m of code.matchAll(/(?<![\w$.])(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?![\w$.])/g)) {
    if (/^0[xXbBoO]/.test(code.slice(m.index, m.index + 2)) || /^0\d/.test(m[0])) continue;
    for (const moved of movedNumbers(m[0])) add('number', m.index, m.index + m[0].length, moved, `${m[0]} -> ${moved}`);
  }
  // strings, whole
  for (const r of regions) {
    if (r.kind !== 'string' || r.to - r.from < 2) continue;
    const s = text.slice(r.from, r.to);
    add('string', r.from, r.to, `${s.slice(0, -1)}~${s.slice(-1)}`, `${s} -> ${s.slice(0, -1)}~${s.slice(-1)}`);
  }
  // true and false
  for (const m of code.matchAll(/(?<![\w$.])(true|false)(?![\w$])/g)) add('boolean', m.index, m.index + m[0].length, m[1] === 'true' ? 'false' : 'true', `${m[1]} -> ${m[1] === 'true' ? 'false' : 'true'}`);
  // comparisons (an arrow, a shift and an assignment are none)
  for (const m of code.matchAll(/=>|>>>=?|<<=?|>>=?|===|!==|==|!=|<=|>=|<|>/g)) {
    if (!RELATIONS[m[0]]) continue;
    for (const to of RELATIONS[m[0]]) add('comparison', m.index, m.index + m[0].length, to, `${m[0]} -> ${to}`);
  }
  // && and ||, and ?? (an assignment that ends in = is none). `||` becomes `??` too where it stands alone in its
  // group: beside another `||` or `&&` that does not parse.
  for (const m of code.matchAll(/&&=?|\|\|=?|\?\?=?/g)) {
    if (m[0].endsWith('=')) continue;
    const others = m[0] === '&&' ? ['||'] : (m[0] === '||' ? (aloneInItsGroup(code, m.index) ? ['&&', '??'] : ['&&']) : ['||']);
    for (const to of others) add('logic', m.index, m.index + 2, to, `${m[0]} -> ${to}`);
  }
  // a `!` that is no part of != or !==
  for (const m of code.matchAll(/!(?!=)/g)) add('not', m.index, m.index + 1, '', '! dropped');
  // Math.min and Math.max
  for (const m of code.matchAll(/\bMath\s*\.\s*(min|max)\b/g)) { const to = m[1] === 'min' ? 'max' : 'min'; add('min-max', m.index, m.index + m[0].length, `Math.${to}`, `Math.${m[1]} -> Math.${to}`); }
  // if (…): its condition turned round
  for (const m of code.matchAll(/(?<![\w$.])if\s*\(/g)) {
    const open = m.index + m[0].length - 1, close = closeOf(code, open);
    if (close > 0) add('branch', open, close + 1, `(!(${text.slice(open + 1, close)}))`, 'if turned round');
  }
  // a ? b : c: its two branches changed over
  for (let q = code.indexOf('?'); q >= 0; q = code.indexOf('?', q + 1)) {
    if (code[q + 1] === '?' || code[q - 1] === '?' || (code[q + 1] === '.' && !/\d/.test(code[q + 2] || ''))) continue;
    let depth = 0, nested = 0, colon = -1, end = -1;
    for (let i = q + 1; i < code.length; i++) {
      const c = code[i];
      if (OPEN.includes(c)) depth++;
      else if (CLOSE.includes(c)) { if (depth === 0) { end = i; break; } depth--; }
      else if (depth === 0) {
        if (c === '?' && code[i + 1] !== '?' && code[i - 1] !== '?' && !(code[i + 1] === '.' && !/\d/.test(code[i + 2] || ''))) nested++;
        else if (c === ':') { if (nested > 0) nested--; else if (colon < 0) colon = i; else { end = i; break; } }
        else if ((c === ',' || c === ';') && colon >= 0) { end = i; break; }
        else if ((c === ',' || c === ';') && colon < 0) break;
      }
    }
    if (colon < 0) continue;
    if (end < 0) end = code.length;
    const a = text.slice(q + 1, colon), b = text.slice(colon + 1, end), tail = /\s*$/.exec(b)[0];
    add('branch', q, end, `? ${b.trim()} : ${a.trim()}${tail}`, '?: turned round');
  }
  out.sort((x, y) => x.from - y.from || x.to - y.to || (x.text < y.text ? -1 : 1));
  const seen = new Map();
  for (const s of out) {
    const key = `${s.fn}: ${s.what}`, n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    Object.assign(s, { id: `${key} #${n}`, ...placeOf(text, s.from) });
    delete s.what;
  }
  return out;
}

/** A text with one spoiling in it. */
export const spoiled = (text, s) => `${text.slice(0, s.from)}${s.text}${text.slice(s.to)}`;

/**
 * The list a lane's test keeps of the spoilings that change nothing: `export const CHANGES_NOTHING = { '<id>':
 * '<the reason>' };`, read from the test file's text (a test file is not loaded: loading one runs it). {} where the
 * file has none; throws where the list does not read or a reason is missing.
 */
export function changesNothingOf(testText) {
  const code = codeOf(testText), m = /\bexport\s+const\s+CHANGES_NOTHING\s*=\s*(?=\{)/.exec(code);
  if (!m) return {};
  const open = m.index + m[0].length, close = closeOf(code, open);
  if (close < 0) throw new Error('CHANGES_NOTHING is not closed');
  let list;
  try { list = new Function(`return (${testText.slice(open, close + 1)});`)(); } catch (e) { throw new Error(`CHANGES_NOTHING does not read: ${e.message}`); }
  for (const [id, why] of Object.entries(list)) if (typeof why !== 'string' || why.trim().length < 12) throw new Error(`CHANGES_NOTHING: ${inspect(id)} has no reason a reader can check`);
  return list;
}

// ---------------------------------------------------------------------------------------------- the command: cut, recut

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [what, arg, ...rest] = process.argv.slice(2), baseAt = rest.indexOf('--base'), base = baseAt >= 0 ? rest[baseAt + 1] : LEVERS_BASE;
  const repo = repoOf(process.cwd());
  const stop = (words) => { console.error(words); process.exit(2); };
  if (!repo) stop('no git repository here: the cut is made from git');
  if (!hasCommit(repo, base)) stop(`git has no commit ${base} here`);
  if (what === 'cut' && arg) {
    if (!fromOf(arg)) stop(`${arg} is no 'src/<file>.js:<line>', '<line>-<line>' or several (a,b-c)`);
    let text;
    try { text = cutText(repo, base, arg); } catch (e) { stop(e.message); }
    if (text === null) stop(`git has no ${fromOf(arg).file} at ${base}`);
    console.log(text);
  } else if (what === 'recut' && arg) {
    const file = path.resolve(arg);
    let r;
    try { r = recut(fs.readFileSync(file, 'utf8'), repo, base); } catch (e) { stop(`${arg}: ${e.message}`); }
    fs.writeFileSync(file, r.text);
    console.log(`${arg}: ${r.blocks} block${r.blocks === 1 ? '' : 's'}, ${r.filled} filled again from ${base}`);
  } else stop('node tools/lib/plan-proof.mjs cut src/<file>.js:<lines> [--base <commit>]\nnode tools/lib/plan-proof.mjs recut test/legacy/plan-<lane>.mjs [--base <commit>]\nThe steps of a lane are at the head of that file.');
}
