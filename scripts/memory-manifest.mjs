import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function memoryManifest(publicDir) {
  const manifest = {};
  for (const album of ['memories', 'memories/night-village']) {
    const slots = {};
    try {
      const files = await readdir(join(publicDir, album));
      for (const file of files.sort()) {
        const match = /^memory-(\d{2})\.(jpg|jpeg|png|webp)$/i.exec(file);
        if (!match || +match[1] < 1 || +match[1] > 12) continue;
        const slot = String(+match[1]);
        if (slots[slot]) throw new Error(`Two photos use slot ${slot} in ${album}: ${slots[slot]} and ${file}. Keep one.`);
        slots[slot] = file;
      }
    } catch {}
    manifest[album] = slots;
  }
  return manifest;
}

export function memoryManifestPlugin() {
  let publicDir;
  return {
    name: 'memory-albums',
    configResolved(config) { publicDir = config.publicDir; },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'memories/manifest.json', source: JSON.stringify(await memoryManifest(publicDir), null, 2) });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/memories/manifest.json') return next();
        try {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(await memoryManifest(publicDir)));
        } catch (error) { next(error); }
      });
    },
  };
}
