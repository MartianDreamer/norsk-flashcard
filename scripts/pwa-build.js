import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';

const digest = content => createHash('sha256').update(content).digest('base64');

export function pwaBuild() {
  let publicDir;

  return {
    name: 'norsk-pwa',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir; },
    writeBundle: {
      order: 'post',
      async handler({ dir }, bundle) {
        const publicFiles = await readdir(publicDir, { recursive: true, withFileTypes: true });
        const names = new Set(Object.keys(bundle));
        for (const file of publicFiles) {
          const name = relative(publicDir, resolve(file.parentPath, file.name)).split(sep).join('/');
          if (file.isFile() && !name.split('/').some(part => part.startsWith('.'))) names.add(name);
        }

        const entries = new Map(await Promise.all([...names].sort().map(async name => {
          return [name, digest(await readFile(resolve(dir, name)))];
        })));
        const worker = await readFile(new URL('../src/service-worker.js', import.meta.url), 'utf8');
        const indexPath = resolve(dir, 'index.html');
        let html = await readFile(indexPath, 'utf8');
        const precache = new Map(entries);
        html = html.replace('</head>', '  <meta name="app-version" content="__APP_VERSION__">\n</head>');
        html = html.replace(/(src="[^"\s]*\/)(ui\/[^"?]+)(?:\?[^"\s]*)?"/g, (original, prefix, name) => {
          const hash = entries.get(name);
          if (!hash) return original;
          const revision = Buffer.from(hash, 'base64').toString('base64url');
          const url = `${name}?v=${revision}`;
          precache.set(url, hash);
          precache.delete(name);
          return `${prefix}${url}"`;
        });
        precache.set('index.html', digest(html));
        const version = createHash('sha256').update(JSON.stringify([...precache])).update(worker).digest('hex');
        html = html.replace('__APP_VERSION__', version);
        precache.set('index.html', digest(html));
        await Promise.all([
          writeFile(indexPath, html),
          writeFile(resolve(dir, 'sw.js'), `const VERSION = ${JSON.stringify(version)};\n` +
            `const ASSETS = ${JSON.stringify([...precache])};\n${worker}`)
        ]);
      }
    }
  };
}
