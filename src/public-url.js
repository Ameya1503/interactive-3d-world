// Each HTML entry declares its location relative to the published site root.
// Keep runtime assets independent of the domain and GitHub repository name.
export function publicUrl(path, doc = globalThis.document) {
  const relative = path.replace(/^\/+/, '');
  if (!doc?.baseURI) return '/' + relative; // Geometry checks run without a browser.
  const root = doc.querySelector('meta[name="app-root"]')?.content ?? './';
  return new URL(relative, new URL(root, doc.baseURI)).href;
}
