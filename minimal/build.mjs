// Build the standalone viewer and keep the small teaching example runnable.
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runEsbuild, REPO_ROOT } from '../tools/lib/esbuild.mjs';

const dir = join(REPO_ROOT,'docs/orbiflow-minimal-slow');
const scratch = await mkdtemp(join(tmpdir(),'minimal-'));
const revision = execFileSync('git',['rev-parse','--short=7','HEAD'],{cwd:REPO_ROOT,encoding:'utf8'}).trim();
try {
  await runEsbuild(['minimal/main.js','--bundle','--format=esm','--target=es2022',
    '--minify','--pure:Object.freeze','--legal-comments=none','--define:__BUILD__='+JSON.stringify(revision),
    '--outfile='+join(scratch,'app.js')]);
  const asset = ext => readFile(join(scratch,'app.'+ext),'utf8');
  const js = await asset('js'), css = await asset('css');
  if (/dev_[0-9a-f]{16}/i.test(js)) throw Error('Unexpected device constant in bundle.');
  const page = await readFile(join(REPO_ROOT,'minimal/page.html'),'utf8');
  const html = page.replace('/* CSS */',()=>css).replace('/* JS */',()=>js.replaceAll('</script','<\\/script'));
  await writeFile(join(dir,'index.html'),html);
  console.log('Minimal Slow',revision,html.length,'characters');
} finally { await rm(scratch,{ recursive:true }); }
