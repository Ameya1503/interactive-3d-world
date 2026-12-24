import assert from 'node:assert/strict';

// Exercise the integration shell against lightweight same-origin frame stubs.
// Visual layout, WebGL and native browser events still require browser testing.
class Button {
  constructor(world) { this.dataset={world}; this.attributes={}; this.clicks=0; this.disabled=false; this.hidden=false; this.children=[]; this.textContent=''; this.handlers={}; this.classList={toggle(){}}; this.label={textContent:''}; }
  setAttribute(key,value) { this.attributes[key]=value; }
  removeAttribute(key) { delete this.attributes[key]; }
  addEventListener(type,listener) { this.handlers[type]=listener; }
  querySelector() { return this.label; }
  querySelectorAll() { return this.children; }
  replaceChildren() { this.children=[]; }
  append(child) { this.children.push(child); }
  focus() { document.activeElement=this; }
  click() { this.clicks++; this.handlers.click?.({detail:1}); }
}
function world(isMarket=false) {
  const home=new Button(),town=new Button(),enter=new Button(),stop=new Button(),pause=new Button();
  stop.disabled=true; stop.click=()=>{stop.clicks++;stop.disabled=true;};
  pause.textContent='Pause slideshow'; pause.click=()=>{pause.clicks++;pause.textContent='Play slideshow';};
  const canvas={focuses:0,focus(){this.focuses++;}};
  const elements={'[data-room="home"]':home,'[data-room="town"]':town,'#enter-world':enter,'#music-stop':stop,'.telescope-pause':pause,'#world':canvas};
  const doc={documentElement:{dataset:{worldStatus:isMarket?'loading':'ready'}},head:{append(){}},querySelector:key=>elements[key]??null,createElement:()=>({}),addEventListener(type,listener){this[type]=listener;}};
  const callbacks=new Map();
  const frame={hidden:false,dataset:{},contentDocument:doc,contentWindow:{
    Event:class {constructor(type){this.type=type;}},
    dispatchEvent(event){callbacks.get(event.type)?.();},
    addEventListener(type,handler){callbacks.set(type,handler);},
    removeEventListener(type){callbacks.delete(type);},
    focus(){},
    setCloudFollowing(value){if(!frame.url)throw new Error('Not loaded');frame.cloudFollowing=value;},
    setWorldVisible(value){frame.rendering=value;},
    setShellInputBlocked(value){frame.blocked=value;},
    resetDiscoveries(){frame.resets=(frame.resets??0)+1;},
  }};
  frame.addEventListener=(type,listener)=>{frame[type]=listener;};
  Object.defineProperty(frame,'src',{set(value){frame.url=value;queueMicrotask(()=>frame.load());}});
  return {frame,doc,home,town,enter,stop,pause,canvas,ready(){doc.documentElement.dataset.worldStatus='ready';frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('world-status-change'));}};
}
const town=world(),market=world(true);
town.doc.documentElement.dataset.worldStatus='loading';
market.frame.hidden=true;
const buttons=['home','town','market'].map(key=>new Button(key));
const loading={hidden:true,dataset:{}};
const loadingKicker={},loadingTitle={},loadingMessage={},loadingRetry=new Button();
const cloudToggle=new Button(), musicToggle=new Button(), musicStop=new Button();
const musicPanel={hidden:true}, musicStatus={dataset:{},textContent:''};
const musicList={children:[],replaceChildren(){this.children=[];},append(child){this.children.push(child);},querySelectorAll(){return this.children;}};
const audio={
  paused:true,ended:false,readyState:1,currentTime:0,handlers:{},
  addEventListener(type,handler){this.handlers[type]=handler;},
  async play(){this.paused=false;this.handlers.playing?.();},
  pause(){this.paused=true;this.handlers.pause?.();},
};
const prefs=new Map();
globalThis.localStorage={getItem:key=>prefs.get(key)??null,setItem:(key,value)=>prefs.set(key,value)};
globalThis.fetch=async()=>({ok:true,json:async()=>[{title:'Our song',file:'song.mp3'}]});
const settingsElements=Object.fromEntries(['settings-toggle','settings-panel','settings-backdrop','settings-close','music-volume','music-volume-value','letter-song','letter-song-status','reset-discoveries','reset-confirmation','reset-cancel','reset-confirm','settings-status','letter-music-retry'].map(id=>['#'+id,new Button()]));
for(const id of ['settings-panel','settings-backdrop','reset-confirmation','letter-music-retry'])settingsElements['#'+id].hidden=true;
globalThis.document={
  baseURI:'http://localhost:4173/',
  querySelector:selector=>({'#town-frame':town.frame,'#market-frame':market.frame,'#world-loading':loading,'#loading-kicker':loadingKicker,'#loading-title':loadingTitle,'#loading-message':loadingMessage,'#loading-retry':loadingRetry,'#cloud-toggle':cloudToggle,'#global-music-toggle':musicToggle,'#global-music-panel':musicPanel,'#global-music-list':musicList,'#global-music-status':musicStatus,'#global-music-stop':musicStop,'#global-music':audio})[selector]??settingsElements[selector],
  addEventListener(){},
  querySelectorAll:()=>buttons,
  createElement:()=>new Button(),
};
await import('../portal.js');
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
await flush();
assert.equal(town.home.clicks,0,'Town must wait for its model and collision map');
assert.equal(loading.hidden,false);
town.ready(); await flush();
assert.equal(town.home.clicks,1);
assert.equal(town.frame.hidden,false);
assert.equal(market.frame.hidden,true);
buttons[1].click(); await flush();
assert.equal(town.enter.clicks,1,'Town should enter via its original button');
assert.equal(town.canvas.focuses,1,'Town should accept keyboard movement without a screen click');
assert.equal(town.frame.cloudFollowing,true);
cloudToggle.click();
assert.equal(town.frame.cloudFollowing,false,'Cloud should stop following in the current world');
assert.equal(prefs.get('cyril-cloud-following'),'false');
musicToggle.click(); await flush();
assert.equal(town.frame.blocked,true,'Playlist must suspend movement in Town');
assert.equal(musicList.children.length,1,'The global playlist did not load');
musicList.children[0].click(); await flush();
audio.currentTime=47;
assert.equal(audio.paused,false,'The selected song should be playing');
town.stop.disabled=false;
const start=Date.now();
buttons[2].click(); await flush();
assert.equal(loading.hidden,false,'Moonlight transition should appear immediately');
assert.equal(loading.dataset.theme,'moonlight');
assert.equal(market.enter.clicks,0,'The transition must wait for the models');
await new Promise(resolve=>setTimeout(resolve,1450));
assert.equal(loading.hidden,false,'Transition ended before the models were ready, after its minimum duration');
market.ready();
await flush();
assert.ok(Date.now()-start>=1300,'Moonlight transition should remain visible for its minimum duration');
assert.equal(town.stop.clicks,0,'World switching should not control a separate village player');
assert.equal(audio.paused,false,'Switching worlds must not stop the global song');
assert.equal(audio.currentTime,47,'Switching worlds must not restart the global song');
assert.equal(market.frame.cloudFollowing,false,'Newly loaded worlds must receive the shared Cloud setting');
assert.equal(market.enter.clicks,1,'Moonlight Market should enter via its original button');
assert.equal(town.frame.hidden,true);
assert.equal(market.frame.hidden,false);
assert.equal(town.frame.rendering,false,'Hidden Town should stop rendering');
assert.equal(market.frame.rendering,true);
assert.equal(market.frame.blocked,false,'World must unlock after the loading transition');
assert.equal(market.canvas.focuses,1,'Moonlight Market should accept keyboard movement after loading');
market.doc.documentElement.dataset.telescopeOpen='true';
market.frame.contentWindow.dispatchEvent(new market.frame.contentWindow.Event('telescope-view-change'));
assert.equal(market.frame.dataset.telescopeOpen,'true','The shell must know when the telescope owns the screen');
assert.equal(audio.paused,false,'Opening the telescope must not stop music');
market.doc.documentElement.dataset.telescopeOpen='false';
market.frame.contentWindow.dispatchEvent(new market.frame.contentWindow.Event('telescope-view-change'));
assert.equal(market.frame.dataset.telescopeOpen,'false','Closing the telescope must restore shell controls');
buttons[1].click(); await flush();
assert.equal(market.pause.clicks,1,'Leaving the telescope should pause its slideshow');
assert.equal(town.enter.clicks,1,'Returning should not re-enter Town or reopen its letter');
assert.equal(town.town.clicks,1);
assert.equal(town.canvas.focuses,4,'Returning to Town should restore keyboard focus');
cloudToggle.click();
assert.equal(town.frame.cloudFollowing,true);
assert.equal(market.frame.cloudFollowing,true,'Cloud toggle must update both loaded worlds');
buttons[2].click(); await flush();
assert.equal(loading.hidden,false,'Returning to cached Moonlight Market should still show the transition');
await new Promise(resolve=>setTimeout(resolve,1350));
assert.equal(loading.hidden,true,'Cached transition should finish after its minimum duration');
buttons[0].click(); await flush();
assert.equal(town.home.clicks,2);
assert.equal(buttons[0].attributes['aria-current'],'page');
assert.equal(loading.hidden,true,'Loading screen should be dismissed');
assert.equal(town.frame.url,'http://localhost:4173/worlds/town/index.html');
assert.equal(market.frame.url,'http://localhost:4173/worlds/moonlight-market/index.html');
assert.equal(audio.paused,false,'The song should still play after visiting both worlds and Home');
musicStop.click();
assert.equal(audio.paused,true);
assert.equal(audio.currentTime,0,'Stop song should rewind the shared player');
settingsElements['#settings-toggle'].click(); await flush();
assert.equal(town.frame.blocked,true,'Settings must suspend Town input');
assert.equal(market.frame.blocked,true,'Settings must suspend Moonlight input');
settingsElements['#music-volume'].value='35';settingsElements['#music-volume'].handlers.input();
assert.equal(audio.volume,.35);
settingsElements['#reset-discoveries'].click();
assert.equal(town.frame.resets,undefined,'Reset must require confirmation');
settingsElements['#reset-cancel'].click();
assert.equal(town.frame.resets,undefined);
settingsElements['#reset-discoveries'].click();settingsElements['#reset-confirm'].click();
assert.equal(town.frame.resets,1);assert.equal(market.frame.resets,1);
settingsElements['#settings-close'].click();
assert.equal(town.frame.blocked,false);assert.equal(market.frame.blocked,false);
assert.equal(settingsElements['#settings-backdrop'].hidden,true);
console.log('PASS: world navigation and focus; moonlight readiness; shared Cloud preference; uninterrupted shared music; Stop song; telescope pause.');
