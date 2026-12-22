#!/usr/bin/env node
// build.mjs — make the tutorial's page: code/page.src.html → index.html.
//
// 1. The mathematics. The source holds LaTeX between \( … \) (in a line) and \[ … \] (on its own); this renders each
//    with KaTeX to HTML and MathML, so the page needs no script and no CDN for its mathematics (the stylesheet and fonts
//    are in assets/katex/, KaTeX 0.16.47). Nothing inside <script>, <style>, <pre>, <code> or <textarea> is touched. A
//    formula KaTeX refuses stops the build with its text.
// 2. The styles. code/page.css goes inline where the source says <!-- style -->.
// 3. The figures. code/figs/main.js and everything it imports (the figures, ui.js and code/law.js, the app's own time
//    law) are bundled by esbuild into one classic script, put where the source says <!-- figures --> (or before
//    </body>). So the page is one file beside assets/: it opens from GitHub Pages, from Spacesheep and from the disk.
//
//   npm install --prefix /tmp/katex-env katex@0.16.47
//   node docs/reports/time-reversal/code/build.mjs --katex /tmp/katex-env/node_modules/katex
//
// esbuild comes from the repository's node_modules (npm install at its root), or ESBUILD=<folder of the package>. The
// figures' comment in index.html names the version that bundled them; another version writes the same code its own way.
// --check: build, compare with index.html and say whether it is current (exit 1 if not), writing nothing. When all
// but the figures' script is current and another esbuild bundled that script, it says so and exits 3.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
// --src and --out build another page from the same parts (code/dev.src.html, the figures alone, for their makers)
const SRC = path.resolve(opt('--src') || path.join(HERE, 'page.src.html'));
const OUT = path.resolve(opt('--out') || path.join(HERE, '..', 'index.html'));
const katexDir = opt('--katex') || process.env.KATEX_DIR;
if (!katexDir) {
  console.error('build.mjs: say where KaTeX is: --katex <folder of the katex package> (npm install --prefix /tmp/katex-env katex@0.16.47)');
  process.exit(2);
}
const katex = createRequire(path.join(path.resolve(katexDir), 'package.json'))(path.resolve(katexDir));
if (katex.version !== '0.16.47') console.warn(`build.mjs: KaTeX ${katex.version}; the page's stylesheet is 0.16.47's`);

const macros = {
  '\\ink': '\\operatorname{ink}',
  '\\flow': '\\operatorname{flow}',
  '\\lag': '\\operatorname{lag}',
  '\\R': '\\mathbb{R}',
  '\\Z': '\\mathbb{Z}',
};

let count = 0;
function tex(src, display) {
  count++;
  try {
    return katex.renderToString(src, { displayMode: display, output: 'htmlAndMathml', throwOnError: true, strict: 'error', macros: { ...macros } });
  } catch (e) {
    throw new Error(`KaTeX refused ${display ? '\\[ … \\]' : '\\( … \\)'} number ${count}: ${src}\n${e.message}`);
  }
}

const html = fs.readFileSync(SRC, 'utf8');
// split off the parts that are never typeset
const KEEP = /<(script|style|pre|code|textarea)\b[\s\S]*?<\/\1>/gi;
let out = '', last = 0;
for (const m of html.matchAll(KEEP)) {
  out += typeset(html.slice(last, m.index)) + m[0];
  last = m.index + m[0].length;
}
out += typeset(html.slice(last));

function typeset(part) {
  return part
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => tex(t.trim(), true))
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => tex(t.trim(), false));
}

// the styles: code/page.css, where the source says <!-- style -->
const css = fs.readFileSync(path.join(HERE, 'page.css'), 'utf8');
if (out.includes('<!-- style -->')) out = out.replace('<!-- style -->', () => `<style>\n${css}</style>`);

// the figures, bundled
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const esbuildDir = process.env.ESBUILD || path.join(ROOT, 'node_modules', 'esbuild');
const esbuild = createRequire(path.join(path.resolve(esbuildDir), 'package.json'))(path.resolve(esbuildDir));
const bundle = esbuild.buildSync({
  entryPoints: [path.join(HERE, 'figs', 'main.js')], bundle: true, format: 'iife', target: ['es2020'],
  write: false, charset: 'utf8', legalComments: 'none', logLevel: 'silent',
  // the bundle names each file in a comment, by its path from here: the repository's root, wherever the build is run
  absWorkingDir: ROOT,
});
let js = bundle.outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1');
const figures = `<script>\n// The figures: code/figs/*.js and code/law.js, bundled by code/build.mjs (esbuild ${esbuild.version}). Edit those.\n${js}</script>`;
if (out.includes('<!-- figures -->')) out = out.replace('<!-- figures -->', () => figures);
else out = out.replace(/<\/body>/i, () => `${figures}\n</body>`);

const stamp = `<!-- Built from code/page.src.html by code/build.mjs (KaTeX ${katex.version}, ${count} formulas; figures bundled from code/figs/). Edit the source, not this file. -->\n`;
const result = out.replace(/^(<!doctype html>\n?)/i, `$1${stamp}`);

// Which esbuild bundled the page that is there now. Another version writes the same code its own way, so the figures'
// script is compared byte for byte only with the version that made it (ESBUILD=<folder> picks one).
const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
const made = (/bundled by code\/build\.mjs \(esbuild ([^)\s]+)\)/.exec(now) || [])[1];
const script = /<script>\n\/\/ The figures: [^\n]*\n[\s\S]*?<\/script>/;
const withoutScript = (s) => s.replace(script, '<script>(the figures)</script>');

if (argv.includes('--check')) {
  if (now === result) { console.log(`index.html is current (${count} formulas)`); process.exit(0); }
  if (made && made !== esbuild.version && withoutScript(now) === withoutScript(result)) {
    console.log(`index.html is current but for the figures' script: esbuild ${made} bundled it, and this esbuild ${esbuild.version} writes it another way (${count} formulas)`);
    process.exit(3);
  }
  console.log('index.html is not what code/page.src.html builds to'); process.exit(1);
}
if (made && made !== esbuild.version) console.warn(`build.mjs: esbuild ${esbuild.version}; index.html was bundled by ${made}, so its figures' script changes form`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, result);
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${count} formulas, figures ${Buffer.byteLength(js)} bytes, ${Buffer.byteLength(result)} bytes in all`);
