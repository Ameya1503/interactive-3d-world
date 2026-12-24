# Cyril's Cozy World

Two independent 3D villages built with Vite and Three.js. Use the top navigation
to move between Home, the original daytime Town, and Moonlight Market. Cloud,
the original Memory Tree and the anniversary letter remain in Town; the
separate telescope and activities are in Moonlight Market.
The selected village receives keyboard focus automatically. Entering Moonlight
Market shows a short lantern transition that stays visible until its models
finish loading; if loading fails, the transition offers a retry. Town also waits
for its village model, meadow texture and collision map before allowing entry.
Only the visible village renders, reducing GPU work after switching worlds.

On phones/tablets, enter either village to reveal the bottom-left thumbstick.
Hold and drag it to walk (a gentle push walks slowly); release to stop. Drag the
village with another finger to rotate the camera, tap landmarks to open them,
and use the bottom-right − / + buttons to zoom. Portrait and landscape work.
Controls pause and reset when opening menus, letters, activities, switching
worlds or interrupting a touch. Desktop WASD/arrow keys are unchanged.
Touch devices use a slightly lower render resolution to reduce GPU load.

The eastern end of the crossroads has a brass Memory Telescope. Click it to see
its own album as a moon-backed slideshow. Photos advance every 6.5 seconds;
use Pause, the previous/next controls or the arrow keys, and Escape to return.
Two garden trees continuously shed petals. The north path ends at a wishing
pavilion; the market and vegetable garden use additional models from the pack.

The river flows gently around the village, with textured grassy slopes, scattered
pebble pockets and small reed clusters. The Town-style meadow and inner bank are
one continuous mesh, with shared grass texture coordinates and shading instead
of overlapping circular platforms. A rounded rear outline fills the old gaps;
the existing walkable area, river route and model positions are unchanged.
The crossroads uses warm sandstone paving with broad, subtly varied slabs,
slightly uneven margins and soft contact shading against the grass. It uses four
draw calls, no extra downloaded textures or lights, and the same walkable layout.
Stars are drawn directly into the normal sky; small meteor clusters appear
roughly every 24 seconds. Click the market to stack dango, the tea table to brew
a cup, or the pavilion to release a floating wish lantern. Wishes are not saved.

Moonlight Market's areas have separate visual identities: a softly lit vermilion
entrance, an amber-lit dango market with colourful skewers and steam, a quieter
sage-and-bamboo tea nook, and a gold celestial compass/orbit around the telescope.
Petals drift from the left tree onto the river, settle flat and follow its curve
downstream; a smaller breeze crosses the entrance. Effects use fixed particle
pools and reuse the existing eight point lights, with no new model downloads.
The dango stall has a small wooden Japanese sign (月夜の屋台, "moonlit food stalls")
and a more visible steam plume, still using the same particle pool. Both villages
share Cloud's low-poly model: little paws, pink inner ears, a curled tail and a sage collar.

## Current version and backup

The working project contains both villages. The verified daytime backup remains
in the sibling folder `cyrils-cozy-world-backup-world-foundation-2026-11-07`.
That folder contains the November 8 snapshot despite its older name. The
integrated Town has the newer camera fix; the backup has not been modified.

## Preview locally

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1
```

Open the address printed by Vite (normally http://127.0.0.1:4173).
The preview serves `dist`, so run `npm.cmd run build` again after changing
code, photos, or music, then refresh the browser. Keep the preview terminal open.
For live development, `npm.cmd run dev` serves the source directly.

## Add photos and music

Memory Tree photos go in `public/memories/`.
Night telescope photos go in `public/memories/night-village/`.
Both folders use `memory-01.jpg` through `memory-12.jpg`.
JPEG, PNG and WebP also work. Use one extension per number.
The build generates `memories/manifest.json` from the actual filenames, including
their exact letter casing. Rebuild/redeploy after adding or replacing photos;
do not edit the generated manifest. The development server updates it directly.
The night folder starts with independent copies of the same photos; changing
one album never changes the other.
The hanging frames stay blank; clicking the Memory Tree opens the album.

Drop songs directly into `public/music/` (MP3 recommended). The music menu lists
them automatically; close/reopen it or refresh the live preview after adding a file.
`public/music/playlist.json` is optional for custom display titles. The build
generates `music/manifest.json`; rebuild/redeploy after adding files to a hosted site.
The separate music button controls one player across both villages, so songs
continue through world switches. Songs play once; Stop song rewinds the track.

The top-right Settings menu contains Cloud, volume, the anniversary-letter song
and a confirmed reset of both discovery counters. It does not delete photos,
letters or songs. Volume and letter-song preferences are local to this browser.
The letter defaults to "Just the Way You Are" (`src/music-settings.js`), plays at
a softer volume, and restores the previous track/position when closed. If no song
was playing before, closing returns to silence. A play button appears if browser
autoplay permission is needed. Settings pauses walking/camera input while open.

Use the Cloud button to switch between following and staying in place. The choice
applies to both villages and is remembered in the browser when possible.

## Where to make changes

- `src/night-village.js`: model placement, lanterns, moonlight, terrain and collisions.
- `src/night-terrain.js`: continuous meadow, sloping riverbanks and shared grass mapping.
- `src/night-districts.js`: district accents, steam, telescope orbits and tree-to-river petals.
- `src/cloud-companion.js`: Cloud's shared appearance; following controls remain in each world.
- `src/night-theme.css`: night palette for menus and panels.
- `src/memory-telescope.js`: slideshow, photo loading, timing and keyboard controls.
- `src/night-activities.js`: dango, tea and wish activities.
- `src/world-settings.js`: separate album paths and world-specific settings.
- `src/main.js`: Moonlight Market's character, movement, camera and player controls.
- `worlds/town/src/`: the integrated daytime Town's source and letter.
- `worlds/town/src/town-activities.js` and `town-activities.css`: dance routines,
  flower bouquets and the movie-house matching game. Play at the existing dance
  corner, Nurse Cyril's garden/treehouse, and movie house. Completing an activity
  counts toward the existing six discoveries; games restart when reopened.
- `worlds/town/index.html` and `worlds/moonlight-market/index.html`: the two entry pages.
- `portal.js`, `portal.css`, and the root `index.html`: the shared navigation.
- `global-settings.js`, `global-music.js`: shared settings, playlist and letter-music handoff.
- `scripts/music-manifest.mjs`: automatic music folder indexing in development/builds.
- `src/camera-controls.js`: camera safeguards used by both worlds.
- `worlds/town/src/anniversary-letter.js`: Town's anniversary letter.
  Moonlight Market's `entryLetter: false` setting disables its entry popup.
- `public/assets/models/japanese/`: GLTF models, binary data and texture atlas.

The village keeps the original 10.35-unit walking radius. Movement uses WASD
or the arrow keys relative to the camera. Drag to rotate; scroll to change
distance without going underneath the ground.
Activities and viewers preserve the camera view and ignore leftover scroll
momentum when closed. The Reset view buttons have been removed from both worlds;
scroll zoom works normally, and **R** remains an optional keyboard shortcut to
restore the normal distance and front-facing angle.

## Checks

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run check:deploy
```

These checks cover models and dependencies, exact filename casing, photo albums,
playlist files, discovery targets, collisions, activities, camera safeguards,
world readiness and navigation. The deployment check serves `dist` with strict
case-sensitive paths at both `/` and `/deployment-test/`, checking the HTML
entries, model binaries/textures, photos and music over HTTP without SPA fallbacks.

Optional local browser check (uses installed Chrome/Edge; no browser download):

```powershell
$env:BROWSER_EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
npm.cmd run check:deploy -- --browser
```

It opens both 3D worlds, the letter, both albums, Town activities, shared music
and the telescope. Screenshots go to ignored `artifacts/deployment/`. This is a
desktop smoke test, not a guarantee for every phone/GPU or network connection.

## Deploy to GitHub Pages or Netlify

This is a static site: the 3D models run in the visitor's browser. No Node server,
database or separate model-hosting service is needed. Publish the **contents of
`dist`**, never the source folder. Relative build URLs and each world's explicit
site-root metadata support both domain roots and GitHub repository subfolders
without changing the repository name in code.

Use **this `cyrils-cozy-world` folder as the Git repository root**: `package.json`,
`index.html`, `netlify.toml` and `.github/` should be directly at its top level.
Include `public/`, `src/`, `worlds/`, `scripts/`, the lockfile and configuration.
Keep the sibling backup and `base model` folders out; the required models are
already copied into `public/assets/models/`. Keep `node_modules`, `dist` and
test artifacts out of Git (covered by `.gitignore`).

### GitHub Pages

1. Push this project to a repository with a `main` branch.
2. In the repository's Settings → Pages, set Source to **GitHub Actions**.
3. Run the included **Build and deploy Cyril's world** workflow, or push to `main`.
   It installs the locked dependencies on Node 22, runs the checks, builds and
   publishes `dist`. If a check fails, deployment stops with its error message.
4. Open the Pages URL shown by the workflow; for a project repository it ends in
   `/your-repository-name/`. The included `.nojekyll` prevents Jekyll processing.

### Netlify

Import that repository. `netlify.toml` sets Node 22, the verification/build
command and `dist` as the publish directory. Leave the base directory empty
when this app is the repository root. If you intentionally keep the app inside
a larger repository, set Netlify's base directory to `cyrils-cozy-world`.

For a manual Netlify deploy, run the checks and build locally, then upload `dist`.
Do not add a catch-all `/* → /index.html` rewrite: this app has real HTML entries
for its worlds and must return actual model/image data, not the Home page.

The music begins after a user chooses a track (browser autoplay rules), plays
once, and continues while switching worlds. Photos and music in `public/` are
part of the published site; there is no private storage or sign-in.

Host references: [Vite static deployments](https://vite.dev/guide/static-deploy),
[Netlify Vite configuration](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/).
