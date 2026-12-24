import { publicUrl } from './public-url.js';

let manifestRequest;
export async function findMemoryPhoto(slot, folder = '/memories') {
  if (!manifestRequest) {
    manifestRequest = fetch(publicUrl('memories/manifest.json'))
      .then(response => {
        if (!response.ok) throw new Error('The memory album could not load.');
        return response.json();
      }).catch(error => { manifestRequest = null; throw error; });
  }
  const manifest = await manifestRequest;
  const album = folder.replace(/^\/+|\/+$/g, '');
  const file = manifest[album]?.[String(slot)];
  return file ? publicUrl(album + '/' + encodeURIComponent(file)) : null;
}
