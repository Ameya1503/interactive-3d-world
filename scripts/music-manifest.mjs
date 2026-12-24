import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function musicManifest(publicDir) {
  const folder = join(publicDir, 'music');
  let entries = [];
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const files = entries
    .filter(entry => entry.isFile() && /\.(mp3|m4a|ogg|wav|aac|flac|webm)$/i.test(entry.name))
    .map(entry => entry.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  let overrides = [];
  try { overrides = JSON.parse(await readFile(join(folder, 'playlist.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!Array.isArray(overrides)) throw new Error('music/playlist.json must be an array of optional song titles.');
  const titles = new Map(overrides.filter(item => typeof item?.file === 'string').map(item => [item.file, item.title]));
  return files.map(file => ({ file, title: typeof titles.get(file) === 'string' && titles.get(file).trim()
    ? titles.get(file).trim() : file.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s*\(mp3\.pm\)/gi, '').replace(/\s+/g, ' ').trim() }));
}

export function musicManifestPlugin() {
  let publicDir;
  return {
    name: 'auto-music-playlist',
    configResolved(config) { publicDir = config.publicDir; },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'music/manifest.json', source: JSON.stringify(await musicManifest(publicDir), null, 2) });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/music/manifest.json') return next();
        try {
          res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(await musicManifest(publicDir)));
        } catch (error) { next(error); }
      });
    },
  };
}
