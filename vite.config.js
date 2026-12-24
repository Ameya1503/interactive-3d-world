import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { memoryManifestPlugin } from './scripts/memory-manifest.mjs';
import { musicManifestPlugin } from './scripts/music-manifest.mjs';

const entry = path => fileURLToPath(new URL(path, import.meta.url));
const townFile = entry('./worlds/town/index.html');

export default defineConfig({
  // The same dist works at a domain root or /any-repository-name/.
  base: './',
  plugins: [memoryManifestPlugin(), musicManifestPlugin()],
  build: {
    rollupOptions: {
      input: {
        home: entry('./index.html'),
        town: townFile,
        market: entry('./worlds/moonlight-market/index.html'),
      },
    },
  },
});
