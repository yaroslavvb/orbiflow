import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = (path) => readFile(join(root, path), 'utf8');
const lines = (text) => (text.match(/\n/g)?.length ?? 0) + Number(!!text && !text.endsWith('\n'));

export async function sourceSize(inputs, load = read) {
  const files = new Set(['page.html', ...Object.keys(inputs).filter((p) => !p.startsWith('<'))]);
  const counts = await Promise.all([...files].map(async (file) => lines(await load(file))));
  const total = counts.reduce((a, b) => a + b, 0);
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
    minify: true,
    legalComments: 'none',
    define: { __BUILD__: JSON.stringify(revision) },
    plugins: [
      {
        name: 'local-files',
        setup(b) {
          b.onResolve({ filter: /.*/ }, ({ path, resolveDir, kind }) => {
            if (
              (kind !== 'entry-point' && !path.startsWith('.')) ||
              !resolve(resolveDir, path).startsWith(root)
            )
              throw Error('Outside standalone source: ' + path);
          });
        },
      },
    ],
  });
  for (const file of Object.keys(metafile.inputs))
    if (!resolve(root, file).startsWith(root)) throw Error('External input ' + file);
  const asset = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
  const size = await sourceSize(metafile.inputs);
  const html = (await read('page.html'))
    .replace('/* CSS */', () => asset('.css'))
    .replace('/* JS */', () => asset('.js').replaceAll('</script', '<\\/script'))
    .replaceAll('__SOURCE_SIZE__', size.label);
  return { html, size, inputs: Object.keys(metafile.inputs) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flag = (name) => process.argv.find((s) => s.startsWith('--' + name + '='))?.slice(name.length + 3);
  const target = flag('out') ?? join(root, 'dist/index.html');
  const { html, size } = await bundle(flag('build'));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
  console.log(target, html.length, 'characters,', size.total, 'lines in', size.files, 'files');
}
