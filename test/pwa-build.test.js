import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildWorker } from '../scripts/pwa-build.js';

test('precaches the Angular shell, route chunks and offline audio from the same release', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'norsk-pwa-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'audio'));
  const build = async chunk => {
    await Promise.all([
      writeFile(join(dir, 'index.html'), '<head>\n</head><script type="module" src="main-ABC.js"></script>'),
      writeFile(join(dir, 'main-ABC.js'), 'import("./chunk-DEF.js");'),
      writeFile(join(dir, 'chunk-DEF.js'), chunk),
      writeFile(join(dir, 'audio/breeze-1.m4a'), 'audio fixture')
    ]);
    await buildWorker(dir);
    const [html, worker] = await Promise.all(['index.html', 'sw.js'].map(file => readFile(join(dir, file), 'utf8')));
    const version = html.match(/name="app-version" content="([a-f0-9]+)"/)[1];
    const [versionLine, assetsLine] = worker.split('\n');
    assert.equal(versionLine, `const VERSION = "${version}";`);
    const assets = new Map(JSON.parse(assetsLine.slice('const ASSETS = '.length, -1)));
    assert.deepEqual([...assets.keys()].sort(), ['audio/breeze-1.m4a', 'chunk-DEF.js', 'index.html', 'main-ABC.js']);
    for (const [name, hash] of assets) {
      assert.equal(hash, createHash('sha256').update(await readFile(join(dir, name))).digest('base64'));
    }
    return version;
  };

  const first = await build('export const page = 1;');
  assert.equal(await build('export const page = 1;'), first);
  assert.notEqual(await build('export const page = 2;'), first);
});
