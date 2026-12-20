// Build the standalone viewer and keep the small teaching example runnable.
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runEsbuild, REPO_ROOT } from '../tools/lib/esbuild.mjs';

// Count whole source files, including comments, blank lines and imports
// later removed by tree shaking. Only the copied sections of the original
// navigation HTML and CSS belong to this viewer.
const lines = text => (text.match(/\n/g)?.length ?? 0) + Number(!!text && !text.endsWith('\n'));
export async function sourceSize(inputs, sections, read = file => readFile(join(REPO_ROOT,file),'utf8')) {
  const files = new Set(['minimal/page.html', ...Object.keys(inputs).filter(path =>
    !/^(<|data:)|(?:^|\/)tests?\/|\.test\./.test(path))]);
  const shared = sections.reduce((sum,text)=>sum+lines(text),0);
  const counts = await Promise.all([...files].map(async file=>lines(await read(file))));
  const total = counts.reduce((sum,n)=>sum+n,shared);
  return { total, shared, files:files.size, label:Math.round(total/1000)+'k lines' };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { catalog } = await import('./catalog.js');
  const dir = join(REPO_ROOT,'docs/orbiflow-minimal-slow');
  const scratch = await mkdtemp(join(tmpdir(),'minimal-'));
  const revision = execFileSync('git',['rev-parse','--short=7','HEAD'],{cwd:REPO_ROOT,encoding:'utf8'}).trim();
  try {
    await runEsbuild(['minimal/main.js','--bundle','--format=esm','--target=es2022',
      '--minify','--pure:Object.freeze','--legal-comments=none','--define:__BUILD__='+JSON.stringify(revision),
      '--define:__CATALOG__='+JSON.stringify(catalog),
      '--metafile='+join(scratch,'inputs.json'),'--outfile='+join(scratch,'app.js')]);
    // Keep the classic renderer, gallery and full-viewer shaders out of this build.
    const { inputs } = JSON.parse(await readFile(join(scratch,'inputs.json'),'utf8'));
    for (const path of ['src/famous-data.js','src/chain-gl-shaders.js','src/skip-log-capture.js',
      'src/vendor/motion/flow-blur.js','src/fluid-zoom-core.js','src/subtiling.js',
      ...['geometry','domain','camera','fluid'].map(name=>'docs/orbiflow-minimal-slow/'+name+'.js')]) {
      if (path in inputs) throw Error('Minimal Slow pulled in '+path+'. Import the shared helper instead.');
    }
    const asset = ext => readFile(join(scratch,'app.'+ext),'utf8');
    const js = await asset('js'), css = await asset('css');
    if (/dev_[0-9a-f]{16}/i.test(js)) throw Error('Unexpected device constant in bundle.');
    const page = await readFile(join(REPO_ROOT,'minimal/page.html'),'utf8');
    // Ship the original cards with their controllers. Fail loudly if the
    // full page moves a boundary, so the two viewers cannot drift silently.
    async function section(file, start, end) {
      const text = await readFile(join(REPO_ROOT,'src',file),'utf8');
      const a = text.indexOf(start), b = text.indexOf(end,a);
      if (a < 0 || b <= a) throw Error('Missing navigation cards in '+file);
      return text.slice(a,b);
    }
    const cards = await section('page.template.html','<div class="path-pop" id="path-pop"','<div class="tc-pop" id="tc-pop"');
    const styles = await section('page.css','#go2, #reset2 { -webkit-touch-callout','/* "Time + Color" (tc-ui.js)');
    const size = await sourceSize(inputs,[cards,styles]);
    const html = page.replace('<!-- Controls -->',()=>cards).replace('/* CSS */',()=>styles+css)
      .replace('/* JS */',()=>js.replaceAll('</script','<\\/script'))
      .replaceAll('__SOURCE_SIZE__',size.label);
    await writeFile(join(dir,'index.html'),html);
    console.log('Minimal Slow',revision,html.length,'characters,',size.total,'source lines',
      '('+(size.total-size.shared)+' in '+size.files+' files + '+size.shared+' shared HTML/CSS lines)');
  } finally { await rm(scratch,{ recursive:true }); }
}
