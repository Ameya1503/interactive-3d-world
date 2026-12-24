import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createGlobalMusic } from '../global-music.js';
import { defaultLetterSong } from '../src/music-settings.js';
import { musicManifest } from './music-manifest.mjs';

class Element {
  constructor(){this.handlers={};this.children=[];this.dataset={};this.hidden=true;this.classList={toggle(){}};}
  addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
  fire(name){for(const fn of this.handlers[name]??[])fn({detail:1});}
  click(){this.fire('click');}
  append(child){this.children.push(child);}
  replaceChildren(){this.children=[];}
  querySelectorAll(){return this.children;}
  setAttribute(){}
}
class Audio extends Element {
  constructor(){super();this.paused=true;this.ended=false;this.currentTime=0;this.readyState=1;this.plays=0;}
  set src(value){this.url=value;this.currentTime=0;this.paused=true;}
  get src(){return this.url;}
  async play(){this.plays++;if(this.blockOnce){this.blockOnce=false;throw Object.assign(new Error('Gesture required'),{name:'NotAllowedError'});}this.paused=false;this.fire('playing');}
  pause(){this.paused=true;this.fire('pause');}
}
const prefs=new Map();
globalThis.localStorage={getItem:key=>prefs.get(key)??null,setItem:(key,value)=>prefs.set(key,value)};
globalThis.document={baseURI:'http://localhost/project/',querySelector:()=>null,createElement:()=>new Element()};
let playlist=[{file:'other song.mp3',title:'Another song'},{file:defaultLetterSong,title:'Just the Way You Are'}];
globalThis.fetch=async()=>({ok:true,json:async()=>playlist});
function setup(){const elements=Object.fromEntries(['toggle','panel','list','status','stop','retry'].map(name=>[name,new Element()]));const audio=new Audio();return {...elements,audio,music:createGlobalMusic({...elements,audio})};}
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
const {music,audio,list,stop,retry,toggle}=setup();
await music.loadPlaylist();
assert.equal(audio.plays,0,'Loading the page must not autoplay');
list.children[0].click();await flush();audio.currentTime=47;
await music.beginLetter();
assert.ok(audio.src.endsWith(encodeURIComponent(defaultLetterSong)));
assert.equal(audio.currentTime,0);assert.equal(audio.volume,.65*.7);
await music.endLetter();
assert.ok(audio.src.endsWith('other%20song.mp3'));assert.equal(audio.currentTime,47);assert.equal(audio.paused,false);assert.equal(audio.volume,.65);
list.children[1].click();await flush();audio.currentTime=33;
await music.beginLetter();await music.endLetter();assert.equal(audio.currentTime,33,'Same-song letter must restore the original position');
stop.click();await music.beginLetter();await music.endLetter();assert.equal(audio.paused,true,'Silence before the letter must return to silence');
list.children[0].click();await flush();await music.beginLetter();stop.click();await music.endLetter();assert.equal(audio.paused,true,'Manual Stop must override automatic restoration');
await music.beginLetter();list.children[0].click();await flush();await music.endLetter();assert.ok(audio.src.endsWith('other%20song.mp3'),'Manual song choice must be respected');
music.setVolume(.4);assert.equal(audio.volume,.4);assert.equal(prefs.get('cyril-music-volume'),'0.4');
audio.blockOnce=true;await music.beginLetter();assert.equal(retry.hidden,false,'Blocked autoplay needs a visible retry');
retry.click();await flush();assert.equal(audio.paused,false);assert.equal(retry.hidden,true);await music.endLetter();
music.setLetterSong('');const playCount=audio.plays;await music.beginLetter();assert.equal(audio.plays,playCount,'No-song option must stay quiet');
playlist=[...playlist,{file:'new.mp3',title:'New song'}];toggle.click();await flush();assert.equal(list.children.length,3,'Reopening playlist must discover new files');
music.setLetterSong(defaultLetterSong);
let finishFetch;globalThis.fetch=()=>new Promise(resolve=>{finishFetch=resolve;});
const pending=setup();const entering=pending.music.beginLetter();pending.music.endLetter();
finishFetch({ok:true,json:async()=>playlist});await entering;assert.equal(pending.audio.plays,0,'Closing during metadata loading must cancel the letter song');
const generated=await musicManifest(fileURLToPath(new URL('../public',import.meta.url)));
assert.ok(generated.some(track=>track.file===defaultLetterSong&&track.title==='Just the Way You Are'));
assert.ok(generated.every(track=>track.file&&track.title));
console.log('PASS: folder playlist; no entry autoplay; letter takeover, quieter volume, previous-song restoration, Stop/manual override, blocked-autoplay retry and close-during-load cancellation.');
