import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { filesIn, projectDir } from './check-public-assets.mjs';
import { publicUrl } from '../src/public-url.js';

const root = join(projectDir, 'dist');
const files = await filesIn(root), names = new Set(files);
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream' };
// Strict static hosting: no SPA fallback, no Windows case-insensitive lookup.
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.startsWith('/deployment-test/')) path = path.slice('/deployment-test'.length);
    if (path.endsWith('/')) path += 'index.html';
    path = path.replace(/^\/+/, '');
    if (!names.has(path)) { res.writeHead(404); res.end('Not found'); return; }
    res.setHeader('Content-Type', mime[posix.extname(path)] ?? 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    const body = await readFile(join(root, path));
    if (req.headers.range) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      const start = range ? +range[1] : -1, end = range?.[2] ? Math.min(+range[2], body.length - 1) : body.length - 1;
      if (start < 0 || start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + body.length }); res.end(); return; }
      res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Content-Length': end - start + 1 });
      res.end(body.subarray(start, end + 1)); return;
    }
    res.end(body);
  } catch { res.writeHead(500); res.end('Read failed'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
try {
  for (const mount of ['/', '/deployment-test/']) {
    let requests = 0;
    const checked = new Set();
    async function get(url) {
      const response = await fetch(url);
      assert.equal(response.status, 200, 'Missing deployed URL: ' + url);
      requests++; checked.add(url);
      // Drain each body, including dependency existence checks, so outstanding
      // streams do not tie up local connections during the browser test.
      return new Response(await response.arrayBuffer(), { status: response.status, headers: response.headers });
    }
    for (const file of files) {
      const url = origin + mount + file.split('/').map(encodeURIComponent).join('/');
      const response = await get(url);
      const bytes = new Uint8Array(await response.arrayBuffer());
      assert.equal(bytes.length, (await readFile(join(root, file))).length, 'Truncated response: ' + file);
    }
    for (const entry of ['index.html', 'worlds/town/index.html', 'worlds/moonlight-market/index.html']) {
      const url = origin + mount + entry;
      const html = await (await get(url)).text();
      const appRoot = /name="app-root" content="([^"]+)"/.exec(html)?.[1];
      assert.ok(appRoot, 'Entry is missing its site root');
      const doc = { baseURI: url, querySelector: () => ({ content: appRoot }) };
      for (const path of ['assets/models/duomaomao/village.glb', 'assets/models/japanese/ToriGate.gltf', 'memories/manifest.json', 'music/manifest.json']) {
        const target = publicUrl(path, doc);
        assert.equal(target, origin + mount + path, 'Runtime URL escaped its deployment directory');
        await get(target);
      }
      for (const [, reference] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        if (reference.startsWith('#') || /^https?:/.test(reference)) continue;
        const target = new URL(reference, url).href;
        assert.ok(target.startsWith(origin + mount), 'Entry reference escaped the repository');
        await get(target);
      }
    }
    const manifest = await (await get(origin + mount + 'memories/manifest.json')).json();
    for (const [album, slots] of Object.entries(manifest)) for (const file of Object.values(slots)) await get(origin + mount + album + '/' + encodeURIComponent(file));
    const playlist = await (await get(origin + mount + 'music/manifest.json')).json();
    for (const track of playlist) await get(origin + mount + 'music/' + encodeURIComponent(track.file));
    for (const file of files.filter(f => f.endsWith('.gltf'))) {
      const url = origin + mount + file;
      const model = await (await get(url)).json();
      for (const dependency of [...(model.buffers ?? []), ...(model.images ?? [])]) {
        if (dependency.uri && !dependency.uri.startsWith('data:')) await get(new URL(dependency.uri, url));
      }
    }
    assert.equal((await fetch(origin + mount + 'assets/does-not-exist.glb')).status, 404, 'Missing assets must not return HTML');
    console.log(`PASS: ${mount} — ${requests} static requests; both world entries, model dependencies, album and music URLs stay within the deployment.`);
  }
  if (process.argv.includes('--browser')) {
    const { browserSmoke } = await import('./browser-smoke.mjs');
    await browserSmoke([origin + '/', origin + '/deployment-test/'], join(projectDir, 'artifacts/deployment'));
  }
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
