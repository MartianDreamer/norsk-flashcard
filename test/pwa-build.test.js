import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pwaBuild } from '../scripts/pwa-build.js';

test('fingerprints copied scripts and precaches the shell and lazy assets from the same release', async t => {
  const root = await mkdtemp(join(tmpdir(), 'norsk-pwa-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const publicDir = join(root, 'public');
  const dir = join(root, 'dist');
  await Promise.all([
    mkdir(join(publicDir, 'ui'), { recursive: true }),
    mkdir(join(dir, 'ui'), { recursive: true }),
    mkdir(join(dir, 'assets'), { recursive: true })
  ]);
  const plugin = pwaBuild();
  plugin.configResolved({ publicDir });

  const source = '<head></head><script src="/norsk-flashcard/ui/read.js?v=18"></script>';
  const bundle = { 'index.html': {}, 'assets/lazy.js': {} };
  const build = async script => {
    await Promise.all([
      writeFile(join(publicDir, 'ui/read.js'), script),
      writeFile(join(dir, 'index.html'), source),
      writeFile(join(dir, 'assets/lazy.js'), 'export {};')
    ]);
    await copyFile(join(publicDir, 'ui/read.js'), join(dir, 'ui/read.js'));
    await plugin.writeBundle.handler({ dir }, bundle);
    const [html, worker] = await Promise.all(['index.html', 'sw.js'].map(file => readFile(join(dir, file), 'utf8')));
    const version = html.match(/name="app-version" content="([a-f0-9]+)"/)[1];
    const scriptUrl = html.match(/src="\/norsk-flashcard\/(ui\/read\.js\?v=[\w-]+)"/)[1];
    const [versionLine, assetsLine] = worker.split('\n');
    assert.equal(versionLine, `const VERSION = "${version}";`);
    const assets = new Map(JSON.parse(assetsLine.slice('const ASSETS = '.length, -1)));
    assert.deepEqual([...assets.keys()].sort(), ['assets/lazy.js', 'index.html', scriptUrl]);
    for (const [url, hash] of assets) {
      const content = await readFile(join(dir, url.split('?')[0]));
      assert.equal(hash, createHash('sha256').update(content).digest('base64'));
    }
    return { version, scriptUrl };
  };

  const first = await build('const reader = 1;');
  assert.deepEqual(await build('const reader = 1;'), first);
  const second = await build('const reader = 2;');
  assert.notEqual(second.version, first.version);
  assert.notEqual(second.scriptUrl, first.scriptUrl);
});
