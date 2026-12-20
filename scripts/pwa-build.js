import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import ts from 'typescript';

const digest = content => createHash('sha256').update(content).digest('base64');

export async function buildWorker(output) {
  const dir = resolve(output);
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  const names = files.filter(file => file.isFile()).map(file => relative(dir, resolve(file.parentPath, file.name)))
    .filter(name => name !== 'sw.js' && !name.split(/[\\/]/).some(part => part.startsWith('.')))
    .map(name => name.replaceAll('\\', '/')).sort();
  const assets = new Map(await Promise.all(names.map(async name => [name, digest(await readFile(resolve(dir, name)))])));
  const workerSource = await readFile(new URL('../src/backend/service-worker.ts', import.meta.url), 'utf8');
  const worker = ts.transpileModule(workerSource, {
    fileName: 'service-worker.ts',
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None }
  }).outputText;
  const index = resolve(dir, 'index.html');
  const html = await readFile(index, 'utf8');
  const unversioned = html.replace(/\s*<meta name="app-version" content="[^"]+">\n?/, '\n');
  assets.set('index.html', digest(unversioned));
  const version = createHash('sha256').update(JSON.stringify([...assets])).update(worker).digest('hex');
  const page = unversioned.replace('</head>', `  <meta name="app-version" content="${version}">\n</head>`);
  assets.set('index.html', digest(page));
  await Promise.all([
    writeFile(index, page),
    writeFile(resolve(dir, 'sw.js'), `const VERSION = ${JSON.stringify(version)};\nconst ASSETS = ${JSON.stringify([...assets])};\n${worker}`)
  ]);
}
