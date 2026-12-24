import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Real Chromium touch events against the local development preview. Position
// snapshots exist only in DEV builds and never ship in the published JavaScript.
export async function checkMobileBrowser({ url, call, evaluate, until, artifactDir }) {
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const viewport = (width, height) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  await viewport(390, 844);
  const town = 'document.querySelector("#town-frame").contentDocument';
  const market = 'document.querySelector("#market-frame").contentDocument';
  const state = doc => evaluate(`${doc}.defaultView.__explorationTestState?.() ?? null`);
  const frames = (doc, count = 12) => evaluate(`new Promise(resolve=>{let n=${count};const w=${doc}.defaultView;function tick(){if(--n<=0)resolve(true);else w.requestAnimationFrame(tick);}w.requestAnimationFrame(tick);})`);
  const center = (selector, doc = 'document') => evaluate(`(()=>{const r=${doc}.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  const touch = (type, points = []) => call('Input.dispatchTouchEvent', { type, touchPoints: points.map(point => ({ radiusX: 7, radiusY: 7, force: 1, ...point })) });
  const tap = async (selector, doc = 'document') => { await touch('touchStart', [{ id: 1, ...await center(selector, doc) }]); await touch('touchEnd'); };
  const capture = async name => {
    await mkdir(artifactDir, { recursive: true });
    const shot = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(artifactDir, name + '.png'), Buffer.from(shot.data, 'base64'));
  };
  const open = async (doc, key) => evaluate(`(()=>{const d=${doc};const b=d.createElement('button');b.dataset.openModal=${JSON.stringify(key)};d.body.append(b);b.click();b.remove();})()`);
  const fits = async (selector, doc = 'document') => assert.ok(await evaluate(`(()=>{const d=${doc},r=d.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=d.defaultView.innerWidth+.5&&r.top>=0&&r.bottom<=d.defaultView.innerHeight+.5;})()`), selector + ' leaves the mobile viewport');

  console.log('Browser: mobile portrait, actual touch events and simultaneous fingers.');
  await call('Page.navigate', { url });
  await until(`${town}?.documentElement.dataset.worldStatus==='ready' && document.querySelector('#world-loading').hidden`, 'mobile Home');
  assert.equal(await evaluate(`${town}.querySelector('.mobile-controls').hidden`), true);
  await fits('#enter-world', town);
  await tap('#enter-world', town);
  await until(`${town}.documentElement.dataset.letterOpen==='true'`, 'touch entry letter');
  assert.equal(await evaluate(`${town}.querySelector('.mobile-controls').hidden`), true);
  await fits('#letter-close', town);
  assert.ok(await evaluate(`parseFloat(${town}.defaultView.getComputedStyle(${town}.querySelector('#letter-close')).height)>=44`), 'Letter close is too small for touch');
  await capture('mobile-letter');
  await tap('#letter-close', town);
  await until(`!${town}.querySelector('.mobile-controls').hidden`, 'Town joystick after letter');

  for (const [name, doc] of [['town', town], ['market', market]]) {
    if (name === 'market') {
      await tap('[data-world="market"]');
      await until(`${market}?.documentElement.dataset.worldStatus==='ready' && document.querySelector('#world-loading').hidden && !${market}.querySelector('.mobile-controls').hidden`, 'mobile Moonlight Market');
    }
    await frames(doc);
    await fits('.mobile-joystick', doc); await fits('.mobile-zoom', doc);
    await capture('mobile-' + name);
    const before = await state(doc);
    const stick = await center('.mobile-joystick', doc);
    const held = { id: 1, x: stick.x, y: stick.y - 43 };
    await touch('touchStart', [{ id: 1, ...stick }]);
    await touch('touchMove', [held]);
    await frames(doc);
    const walking = await state(doc);
    if (before) assert.ok(Math.hypot(walking.x - before.x, walking.z - before.z) > .08, name + ' thumbstick did not move Cyril');
    const cameraFinger = { id: 2, x: 330, y: 430 };
    await touch('touchStart', [held, cameraFinger]);
    await touch('touchMove', [held, { ...cameraFinger, x: 280 }]);
    await frames(doc);
    if (before) assert.ok(Math.abs((await state(doc)).yaw - before.yaw) > .05, name + ' second finger did not rotate');
    await touch('touchEnd');
    const released = await state(doc); await frames(doc);
    const resting = await state(doc);
    if (resting) {
      assert.deepEqual(resting.axis, { x: 0, y: 0 });
      assert.ok(Math.hypot(resting.x - released.x, resting.z - released.z) < .001, 'Cyril kept walking after release');
    }
    assert.equal(await evaluate(`${doc}.querySelector('#modal').classList.contains('is-open')`), false, 'Joystick/camera touch opened an activity');
    await tap('[data-zoom="1"]', doc);
    const zoomed = await state(doc); if (zoomed) assert.ok(zoomed.distance > before.distance, 'Mobile zoom button did not work');

    // Opening a shell menu while still holding a thumb cancels movement.
    await touch('touchStart', [{ id: 1, ...stick }]); await touch('touchMove', [held]);
    await evaluate(`document.querySelector('#settings-toggle').click()`);
    assert.equal(await evaluate(`${doc}.querySelector('.mobile-controls').hidden`), true);
    if (before) {
      assert.deepEqual((await state(doc)).axis, { x: 0, y: 0 });
      assert.equal((await state(doc)).blocked, true);
    }
    await touch('touchEnd');
    await fits('#settings-panel');
    await tap('#settings-close');
    await until(`!${doc}.querySelector('.mobile-controls').hidden`, 'controls after settings');
    await tap('#global-music-toggle');
    assert.equal(await evaluate(`${doc}.querySelector('.mobile-controls').hidden`), true, 'Playlist leaves movement enabled');
    await tap('#global-music-toggle');
    assert.equal(await evaluate(`${doc}.querySelector('.mobile-controls').hidden`), false);
    const saved = await state(doc);
    await open(doc, name === 'town' ? 'dance' : 'tea');
    assert.equal(await evaluate(`${doc}.querySelector('.mobile-controls').hidden`), true);
    await frames(doc); await fits('.modal-card', doc); await fits('.modal-close', doc);
    assert.ok(await evaluate(`parseFloat(${doc}.defaultView.getComputedStyle(${doc}.querySelector('.modal-close')).height)>=44`), 'Activity close is too small for touch');
    await capture('mobile-' + name + '-activity');
    await tap('.modal-close', doc);
    if (saved) assert.equal((await state(doc)).distance, saved.distance, 'Activity changed touch zoom');
    console.log('PASS mobile ' + name + ': ' + (before ? 'walking, release, two-finger camera, zoom, ' : 'production layout and touch gestures, ') + 'activities, settings/music blocking.');
  }

  await open(market, 'telescope');
  await until(`!!${market}.querySelector('.telescope-photo.is-current')`, 'mobile telescope photo');
  await fits('.telescope-close', market); await fits('.telescope-controls', market);
  await capture('mobile-telescope'); await tap('.telescope-close', market);
  await until(`!${market}.querySelector('.mobile-controls').hidden`, 'controls after telescope');
  await viewport(320, 568); await frames(market);
  await fits('.mobile-joystick', market); await fits('.mobile-zoom', market); await fits('.world-switch');
  await capture('mobile-small');
  await viewport(844, 390); await frames(market);
  await fits('.mobile-joystick', market); await fits('.mobile-zoom', market); await fits('.world-switch');
  await capture('mobile-landscape');
  await tap('[data-world="town"]');
  await until(`!document.querySelector('#town-frame').hidden && !${town}.querySelector('.mobile-controls').hidden`, 'return to Town on touch');
  if (await state(town)) assert.deepEqual((await state(town)).axis, { x: 0, y: 0 });
  await tap('[data-world="home"]');
  await until(`${town}.querySelector('.mobile-controls').hidden`, 'Home hides movement controls');
  console.log('PASS mobile: telescope, 320px portrait, 844px landscape, world switching and Home.');
}
