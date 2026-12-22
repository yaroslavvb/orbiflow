import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = (path) => readFile(resolve(root, path), 'utf8');

export async function sourceSize(inputs, load = read) {
  const files = new Set(['page.html', ...Object.keys(inputs).filter((p) => !p.startsWith('<'))]);
  const texts = await Promise.all([...files].map(load));
  const total = texts.reduce((n, text) => n + (text.match(/[^\n]*\n|[^\n]+$/g)?.length ?? 0), 0);
  return { total, files: files.size, label: Math.round(total / 1000) + 'k lines' };
}

export async function bundle(revision = 'standalone') {
  const { build } = await import('esbuild');
  const { outputFiles, metafile } = await build({
    absWorkingDir: root,
    entryPoints: ['main.js'],
    outfile: 'app.js',
    metafile: true,
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    // Safari 16.4 and Chrome 111 need the nested style sheet flattened.
    supported: { nesting: false },
    minify: true,
    legalComments: 'none',
    define: { __BUILD__: JSON.stringify(revision) },
  });
  const inputs = Object.keys(metafile.inputs),
    outside = inputs.find((file) => /^\.\.|node_modules/.test(file));
  if (outside) throw Error('Outside standalone source: ' + outside);
  const asset = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
  const size = await sourceSize(metafile.inputs);
  const html = (await read('page.html'))
    .replace('/* CSS */', () => asset('.css'))
    .replace('/* JS */', () => asset('.js').replaceAll('</script', '<\\/script'))
    .replaceAll('__SOURCE_SIZE__', size.label);
  return { html, size, inputs };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: 'string' }, build: { type: 'string' } } });
  const target = values.out ?? resolve(root, 'dist/index.html');
  const { html, size } = await bundle(values.build);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
  console.log(target, html.length, 'characters,', size.total, 'lines in', size.files, 'files');
}
