import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoryManifest } from './memory-manifest.mjs';
import { musicManifest } from './music-manifest.mjs';

export const projectDir = fileURLToPath(new URL('../', import.meta.url));
export async function filesIn(root, prefix = '') {
  const files = [];
  for (const item of await readdir(join(root, prefix), { withFileTypes: true })) {
    const name = posix.join(prefix, item.name);
    if (item.isDirectory()) files.push(...await filesIn(root, name));
    else if (item.isFile()) files.push(name);
  }
  return files;
}

export async function checkPublicAssets() {
  const root = join(projectDir, 'public');
  const files = await filesIn(root), names = new Set(files), lower = new Set();
  let bytes = 0, models = 0;
  function reference(file, uri) {
    if (!uri || uri.startsWith('data:')) return;
    assert.ok(!/^(https?:|\/)/.test(uri), 'Model dependency must ship with the site: ' + uri);
    const path = posix.normalize(posix.join(posix.dirname(file), decodeURIComponent(uri)));
    assert.ok(names.has(path), 'Missing or incorrectly cased dependency: ' + path + ' from ' + file);
  }
  for (const file of files) {
    assert.ok(!lower.has(file.toLowerCase()), 'Case-conflicting asset name: ' + file); lower.add(file.toLowerCase());
    const size = (await stat(join(root, file))).size; bytes += size;
    assert.ok(size < 100 * 1024 * 1024, 'Asset exceeds normal GitHub file size: ' + file);
    let model;
    if (file.endsWith('.gltf')) model = JSON.parse(await readFile(join(root, file), 'utf8'));
    if (file.endsWith('.glb')) {
      const binary = await readFile(join(root, file));
      assert.equal(binary.readUInt32LE(0), 0x46546c67, 'Invalid GLB: ' + file);
      assert.equal(binary.readUInt32LE(8), binary.length, 'Truncated GLB: ' + file);
      const jsonLength = binary.readUInt32LE(12);
      model = JSON.parse(binary.subarray(20, 20 + jsonLength).toString('utf8').trim());
    }
    if (model) {
      models++;
      for (const item of [...(model.buffers ?? []), ...(model.images ?? [])]) reference(file, item.uri);
      for (const buffer of model.buffers ?? []) {
        if (buffer.uri && !buffer.uri.startsWith('data:')) {
          const path = posix.join(posix.dirname(file), decodeURIComponent(buffer.uri));
          assert.equal((await stat(join(root, path))).size, buffer.byteLength, 'Truncated model buffer: ' + file);
        }
      }
    }
  }
  const playlist = await musicManifest(root);
  assert.ok(Array.isArray(playlist), 'Playlist must be an array');
  for (const track of playlist) {
    assert.equal(typeof track.title, 'string');
    assert.ok(typeof track.file === 'string' && !/[\\/]/.test(track.file), 'Track must be a filename');
    assert.ok(names.has('music/' + track.file), 'Missing or incorrectly cased music file: ' + track.file);
  }
  const manifest = await memoryManifest(root);
  const photos = Object.values(manifest).reduce((n, album) => n + Object.keys(album).length, 0);
  for (const key of ['assets/models/duomaomao/village.glb', 'assets/duomaomao-world.json', 'assets/textures/duomaomao-meadow.png']) assert.ok(names.has(key));
  const collision = JSON.parse(await readFile(join(root, 'assets/duomaomao-world.json'), 'utf8'));
  assert.ok(collision.radius > 0 && collision.solids.length > 0);
  console.log(`PASS: ${models} model files and their dependencies; exact filename casing; ${photos} album photos; ${playlist.length} music track; ${(bytes / 1048576).toFixed(1)} MiB of public files.`);
}
if (process.argv[1] && dirname(fileURLToPath(import.meta.url)) === dirname(process.argv[1]) && process.argv[1].endsWith('check-public-assets.mjs')) await checkPublicAssets();
