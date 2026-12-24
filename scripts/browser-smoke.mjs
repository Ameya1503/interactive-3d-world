import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { checkMobileBrowser } from './mobile-browser-check.mjs';

// Optional local browser smoke test. Uses installed Chromium/Edge, no packages
// or browser downloads. Not required on hosted CI machines without a browser.
export async function browserSmoke(urls, artifactDir) {
  const candidates = [process.env.BROWSER_EXE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
  let executable;
  for (const candidate of candidates) { try { await access(candidate); executable = candidate; break; } catch {} }
  assert.ok(executable, 'Set BROWSER_EXE to an installed Chromium browser');
  const profile = await mkdtemp(join(tmpdir(), 'cyril-browser-check-'));
  const browser = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--disable-background-networking', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  browser.on('error', error => { launchError = error; });
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  let socket, send;
  try {
    let portData;
    for (let i = 0; i < 100; i++) {
      if (launchError) throw launchError;
      try { portData = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/); break; } catch {}
      await delay(150);
    }
    assert.ok(portData, 'Headless browser did not expose its debugging port');
    socket = new WebSocket('ws://127.0.0.1:' + portData[0] + portData[1]);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    const pending = new Map(); let serial = 0, currentSession;
    let errors = [], failedRequests = [];
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const callback = pending.get(message.id); if (!callback) return;
        pending.delete(message.id); clearTimeout(callback.timer);
        if (message.error) callback.reject(new Error(message.error.message)); else callback.resolve(message.result);
      } else if (message.sessionId === currentSession) {
        if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
        if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
          const text = message.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ');
          if (/THREE.WebGLProgram|VALIDATE_STATUS|shader error/i.test(text)) errors.push(text);
        }
        if (message.method === 'Network.responseReceived') {
          const response = message.params.response;
          if (response.status >= 400 && urls.some(url => new URL(response.url).origin === new URL(url).origin) && !response.url.endsWith('/favicon.ico')) failedRequests.push(response.status + ' ' + response.url);
        }
      }
    };
    send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++serial;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Browser command timed out: ' + method + ' ' + (params.expression ?? '').slice(0,180))); }, 45000);
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const retryOnly = process.argv.includes('--retry-only');
    const detailsOnly = process.argv.includes('--details-only');
    const settingsOnly = process.argv.includes('--settings-only');
    const mobileOnly = process.argv.includes('--mobile-only');
    const roadOnly = process.argv.includes('--road-visual');
    const terrainOnly = process.argv.includes('--terrain-visual');
    const nightVisual = process.argv.includes('--night-visual') || detailsOnly || roadOnly || terrainOnly;
    for (const url of retryOnly ? urls.slice(-1) : nightVisual || settingsOnly ? urls.slice(0, 1) : urls) {
      errors = []; failedRequests = [];
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }); currentSession = sessionId;
      const call = (method, params) => send(method, params, sessionId);
      await call('Runtime.enable'); await call('Network.enable'); await call('Page.enable');
      await call('Network.setCacheDisabled', { cacheDisabled: true });
      await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
      const evaluate = async expression => {
        const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
        return result.result.value;
      };
      const until = async (expression, label, timeout = 90000) => {
        const start = Date.now();
        do { if (await evaluate(expression)) return; await delay(150); } while (Date.now() - start < timeout);
        throw new Error('Timed out: ' + label + '\n' + errors.join('\n'));
      };
      const town = 'document.querySelector("#town-frame")?.contentDocument';
      const market = 'document.querySelector("#market-frame")?.contentDocument';
      const openActivity = (doc, key) => evaluate(`(()=>{const d=${doc};const b=d.createElement('button');b.dataset.openModal=${JSON.stringify(key)};d.body.append(b);b.click();b.remove();})()`);
      if (mobileOnly) {
        await checkMobileBrowser({ url, call, evaluate, until, artifactDir });
        assert.deepEqual(errors, [], 'Mobile runtime errors');
        assert.deepEqual(failedRequests, [], 'Missing mobile assets');
        await send('Target.closeTarget', { targetId });
        continue;
      }
      if (settingsOnly) {
        console.log('Browser: focused settings and letter-music check.');
        await call('Page.navigate', { url });
        await until(`${town}?.documentElement.dataset.worldStatus==='ready' && document.querySelector('#world-loading').hidden`, 'Town preview');
        await until(`document.querySelectorAll('.global-track').length>=1`, 'automatic playlist');
        await evaluate(`document.querySelector('#global-music-toggle').click()`);
        await evaluate(`document.querySelectorAll('.global-track')[document.querySelectorAll('.global-track').length-1].click()`);
        await until(`document.querySelector('#global-music').currentTime>.1 && !document.querySelector('#global-music').paused`, 'previous song');
        const previous = await evaluate(`({src:document.querySelector('#global-music').currentSrc,time:document.querySelector('#global-music').currentTime})`);
        await evaluate(`document.querySelector('[data-world="town"]').click()`);
        await until(`${town}.documentElement.dataset.letterOpen==='true'`, 'letter opening');
        await until(`!document.querySelector('#global-music').paused && document.querySelector('#global-music').currentSrc.includes('Bruno_Mars')`, 'letter soundtrack');
        assert.ok(Math.abs(await evaluate(`document.querySelector('#global-music').volume`)-.455)<.0001);
        await evaluate(`${town}.querySelector('#letter-close').click()`);
        await until(`document.querySelector('#global-music').currentSrc===${JSON.stringify(previous.src)} && !document.querySelector('#global-music').paused && ${town}.querySelector('#anniversary-letter').hidden`, 'previous soundtrack restored');
        assert.ok(await evaluate(`document.querySelector('#global-music').currentTime`) >= previous.time-.15);
        await openActivity(town, 'comfort');
        await evaluate(`${town}.querySelector('.modal-close').click()`);
        assert.equal(await evaluate(`${town}.querySelector('#progress-count').textContent`),'1 / 6');
        await evaluate(`document.querySelector('#settings-toggle').click()`);
        await until(`!document.querySelector('#letter-song').disabled`, 'letter-song choices');
        await evaluate(`const slider=document.querySelector('#music-volume');slider.value='35';slider.dispatchEvent(new Event('input'));document.querySelector('#cloud-toggle').click();`);
        assert.equal(await evaluate(`document.querySelector('#global-music').volume`),.35);
        assert.equal(await evaluate(`document.querySelector('#cloud-toggle').getAttribute('aria-pressed')`),'false');
        await evaluate(`document.querySelector('#reset-discoveries').click();document.querySelector('#reset-cancel').click()`);
        assert.equal(await evaluate(`${town}.querySelector('#progress-count').textContent`),'1 / 6');
        await evaluate(`document.querySelector('#reset-discoveries').click();document.querySelector('#reset-confirm').click()`);
        assert.equal(await evaluate(`${town}.querySelector('#progress-count').textContent`),'0 / 6');
        await mkdir(artifactDir, { recursive: true });
        const capture = async name => {
          const shot = await call('Page.captureScreenshot', { format:'png' });
          await writeFile(join(artifactDir,name+'.png'),Buffer.from(shot.data,'base64'));
        };
        await capture('settings-desktop');
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        assert.ok(await evaluate(`(()=>{const r=document.querySelector('#settings-panel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()`),'Settings overflow on a phone');
        await capture('settings-mobile');
        await evaluate(`document.querySelector('#settings-close').click()`);
        assert.equal(await evaluate(`document.querySelector('#settings-backdrop').hidden`),true);
        await evaluate(`document.querySelector('#global-music-stop').click()`);
        assert.deepEqual(errors, [], 'Settings runtime errors');assert.deepEqual(failedRequests, [], 'Missing preview files');
        await send('Target.closeTarget',{targetId});
        console.log('PASS: real letter audio/restore, automatic playlist, volume, Cloud, confirmed discovery reset, desktop/mobile settings.');
        continue;
      }
      if (nightVisual) {
        await call('Page.navigate', { url: new URL('worlds/moonlight-market/', url).href });
        console.log('Browser: checking Moonlight Market district effects.');
        await until(`document.documentElement.dataset.worldStatus==='ready'`, 'night district models');
        if (!detailsOnly && !terrainOnly) await evaluate(`document.querySelector('#enter-world').click()`);
        const frames = count => evaluate(`new Promise(resolve=>{let n=${count};function tick(){if(--n<=0)resolve(true);else requestAnimationFrame(tick);}requestAnimationFrame(tick);})`);
        const capture = async name => {
          await mkdir(artifactDir, { recursive: true });
          const screenshot = await call('Page.captureScreenshot', { format: 'png' });
          await writeFile(join(artifactDir, name + '.png'), Buffer.from(screenshot.data, 'base64'));
        };
        if (roadOnly || terrainOnly) {
          if (terrainOnly) {
            await evaluate(`document.querySelector('#home-panel').style.visibility='hidden'`);
            await frames(8);
          } else {
          await evaluate(`for(let i=0;i<9;i++)document.querySelector('#world').dispatchEvent(new WheelEvent('wheel',{deltaY:100,bubbles:true}));`);
          await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
          await frames(35);
          await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
          await frames(10);
          }
          // Freeze only this disposable test tab while capturing on software GPUs.
          await evaluate(`window.setWorldVisible(false)`);
          await capture(terrainOnly ? 'riverbank-blend' : 'sandstone-road');
          assert.deepEqual(failedRequests, [], 'Missing road preview assets');
          assert.deepEqual(errors, [], 'Road preview runtime or shader errors');
          await send('Target.closeTarget', { targetId });
          console.log('PASS: focused ' + (terrainOnly ? 'continuous terrain' : 'sandstone road') + ' render and shader compilation; no deployment audit.');
          continue;
        }
        if (detailsOnly) {
          // Focused live-development review, not the deployment audit. Keep the
          // overview camera and then render the shared cat by itself for a close-up.
          await evaluate(`document.querySelector('#home-panel').style.visibility='hidden'`);
          await frames(8);
          await capture('market-details');
          await evaluate(`(async()=>{
            window.setWorldVisible(false);
            const source=await (await fetch('/src/cloud-companion.js')).text();
            const threeUrl=source.split('from "')[1].split('"')[0];
            const THREE=await import(threeUrl);
            const {createCloudCompanion}=await import('/src/cloud-companion.js');
            const scene=new THREE.Scene();scene.background=new THREE.Color('#c5d3c9');
            scene.add(new THREE.HemisphereLight('#ffffff','#a3a893',2));
            const light=new THREE.DirectionalLight('#fff1dc',2.6);light.position.set(-2,4,3);scene.add(light);
            const root=createCloudCompanion({world:scene,register(){}});root.position.set(0,0,0);
            const camera=new THREE.PerspectiveCamera(32,1280/850,.1,20);camera.position.set(1.15,1.1,2.5);camera.lookAt(0,.45,0);
            const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(1280,850);
            renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.outputColorSpace=THREE.SRGBColorSpace;
            document.body.replaceChildren(renderer.domElement);renderer.render(scene,camera);
          })()`);
          await capture('cloud-details');
          assert.deepEqual(failedRequests, [], 'Missing live-preview assets');
          assert.deepEqual(errors, [], 'Detail preview runtime or shader errors');
          await send('Target.closeTarget', { targetId });
          console.log('PASS: focused live-preview render of market details and shared Cloud; no deployment scan.');
          continue;
        }
        await frames(16);
        await capture('night-entrance');
        await evaluate(`for(let i=0;i<9;i++)document.querySelector('#world').dispatchEvent(new WheelEvent('wheel',{deltaY:100,bubbles:true}));`);
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
        await frames(40);
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
        await frames(12);
        await capture('night-districts');
        await frames(25);
        await capture('night-districts-later');
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 600, y: 650, button: 'left', buttons: 1, clickCount: 1 });
        await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 760, y: 650, button: 'left', buttons: 1 });
        await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 760, y: 650, button: 'left', buttons: 0, clickCount: 1 });
        await frames(16);
        await capture('night-river');
        for (const key of ['dango', 'tea', 'wish']) {
          await openActivity('document', key);
          assert.ok(await evaluate(`document.querySelector('#modal').classList.contains('is-open')`));
          await evaluate(`document.querySelector('.modal-close').click()`);
        }
        await openActivity('document', 'telescope');
        await until(`!!document.querySelector('.telescope-photo.is-current')`, 'night telescope photo');
        await evaluate(`document.querySelector('.telescope-close').click()`);
        assert.deepEqual(failedRequests, [], 'Missing night assets');
        assert.deepEqual(errors, [], 'Night effects have runtime or shader errors');
        await send('Target.closeTarget', { targetId });
        console.log('PASS browser: Moonlight districts, camera orbit, 3 activities, telescope and shader compilation; 4 visual captures.');
        continue;
      }
      const checkRetry = async () => {
        await call('Network.setBlockedURLs', { urls: ['*duomaomao-world.json'] });
        await call('Page.navigate', { url });
        await until(`${town}?.documentElement?.dataset.worldStatus==='error' && !document.querySelector('#loading-retry').hidden`, 'missing collision map failure');
        assert.ok(await evaluate(`${town}.querySelector('#enter-world').disabled`));
        await call('Network.setBlockedURLs', { urls: [] });
        errors = []; failedRequests = [];
        await evaluate(`document.querySelector('#loading-retry').click()`);
        await until(`${town}?.documentElement?.dataset.worldStatus==='ready' && document.querySelector('#world-loading').hidden`, 'retry after network recovery');
        assert.equal(await evaluate(`${town}.querySelector('#enter-world').disabled`), false);
        assert.deepEqual(errors, [], 'Retry produced runtime errors');
        console.log('PASS browser: failed collision download prevents entry; Retry loads Town successfully.');
      };
      if (retryOnly) { await checkRetry(); await send('Target.closeTarget', { targetId }); continue; }
      await call('Page.navigate', { url });
      console.log('Browser: loading ' + url);
      await until(`${town}?.documentElement?.dataset.worldStatus==='ready' && document.querySelector('#world-loading').hidden`, 'Town and collision readiness');
      console.log('Browser: Town ready; checking letter, album and activities.');
      await evaluate(`document.querySelector('[data-world="town"]').click()`);
      await until(`${town}.querySelector('#anniversary-letter').classList.contains('is-open')`, 'anniversary letter');
      await evaluate(`${town}.querySelector('#letter-close').click()`);
      await until(`${town}.querySelector('#anniversary-letter').hidden`, 'letter close');
      await openActivity(town, 'gallery');
      await until(`${town}.querySelectorAll('.photo-tile img').length>0 && [...${town}.querySelectorAll('.photo-tile img')].every(i=>i.complete&&i.naturalWidth>0)`, 'Town album images');
      await evaluate(`${town}.querySelector('.modal-close').click()`);
      for (const [key, selector] of [['dance', '.town-dance-stage'], ['nurse', '.town-bouquet'], ['cinema', '.town-pair-board']]) {
        await openActivity(town, key); assert.ok(await evaluate(`!!${town}.querySelector('${selector}')`));
        await evaluate(`${town}.querySelector('.modal-close').click()`);
      }
      await evaluate(`document.querySelector('#global-music-toggle').click()`);
      console.log('Browser: checking playlist and world switching.');
      await until(`!!document.querySelector('.global-track')`, 'playlist');
      await evaluate(`document.querySelector('.global-track').click()`);
      try {
        await until(`document.querySelector('#global-music').currentTime>0 && !document.querySelector('#global-music').paused`, 'audio playback', 45000);
      } catch (error) {
        const state = await evaluate(`(()=>{const a=document.querySelector('#global-music');return {src:a.currentSrc,ready:a.readyState,network:a.networkState,paused:a.paused,error:a.error?.message,status:document.querySelector('#global-music-status').textContent};})()`);
        throw new Error(error.message + '\nAudio state: ' + JSON.stringify(state));
      }
      await evaluate(`document.querySelector('#global-music-toggle').click();document.querySelector('[data-world="market"]').click()`);
      await until(`${market}?.documentElement?.dataset.worldStatus==='ready' && !document.querySelector('#market-frame').hidden && document.querySelector('#world-loading').hidden`, 'Moonlight models and transition');
      console.log('Browser: Moonlight ready; checking telescope.');
      assert.ok(await evaluate(`!document.querySelector('#global-music').paused`), 'World switching interrupted music');
      await openActivity(market, 'telescope');
      await until(`!!${market}.querySelector('.telescope-photo.is-current')`, 'Telescope image');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.global-controls')).visibility`), 'hidden', 'Telescope back button is obstructed by shell');
      await evaluate(`${market}.querySelector('.telescope-close').click()`);
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.global-controls')).visibility`), 'visible');
      await evaluate(`document.querySelector('#global-music-stop').click()`);
      assert.ok(await evaluate(`document.querySelector('#global-music').paused`));
      await mkdir(artifactDir, { recursive: true });
      const screenshot = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(artifactDir, url.endsWith('/deployment-test/') ? 'nested-market.png' : 'root-market.png'), Buffer.from(screenshot.data, 'base64'));
      assert.deepEqual(failedRequests, [], 'Missing deployed assets');
      assert.deepEqual(errors, [], 'Browser runtime errors');
      if (url.endsWith('/deployment-test/')) {
        // A missing collision map must keep Town closed, then recover through
        // the real Retry button when the network becomes available again.
        await checkRetry();
      }
      await send('Target.closeTarget', { targetId });
      console.log('PASS browser: ' + url + ' — both 3D worlds, letter, both albums, games, audio continuity and telescope controls.');
    }
  } finally {
    if (send && socket?.readyState === WebSocket.OPEN) { try { await send('Browser.close'); } catch {} socket.close(); }
    if (browser.exitCode === null) browser.kill();
    await delay(400);
    // Only remove the exact disposable profile created by this test.
    if (dirname(resolve(profile)) === resolve(tmpdir()) && basename(profile).startsWith('cyril-browser-check-')) {
      await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 }).catch(() => {});
    }
  }
}
