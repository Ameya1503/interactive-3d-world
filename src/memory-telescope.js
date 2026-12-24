// A separate screen keeps photos bright regardless of the world's night lighting.
export function createMemoryTelescope({ loadPhotos, onOpen, onClose }) {
  const overlay=document.createElement('section');
  overlay.className='memory-telescope';
  overlay.hidden=true;
  overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');
  overlay.setAttribute('aria-labelledby','telescope-title');
  overlay.innerHTML=`
    <div class="telescope-stars" aria-hidden="true"></div>
    <header class="telescope-header">
      <p class="telescope-kicker">THE MEMORY TELESCOPE</p>
      <h2 id="telescope-title">You are my favourite view.</h2>
      <p>A little us, beneath the same moon.</p>
    </header>
    <button class="telescope-close" type="button" aria-label="Close telescope">Back to the town <span aria-hidden="true">×</span></button>
    <div class="telescope-stage">
      <div class="telescope-moon" aria-hidden="true"></div>
      <div class="telescope-photo-stack">
        <img class="telescope-photo" alt="" aria-hidden="true" />
        <img class="telescope-photo" alt="" aria-hidden="true" />
      </div>
      <p class="telescope-status" role="status">Finding our little moments…</p>
    </div>
    <footer class="telescope-footer" hidden>
      <p class="telescope-count" aria-live="polite"></p>
      <div class="telescope-controls">
        <button class="telescope-prev" type="button" aria-label="Previous memory">←</button>
        <button class="telescope-pause" type="button">Pause slideshow</button>
        <button class="telescope-next" type="button" aria-label="Next memory">→</button>
      </div>
    </footer>`;
  document.body.append(overlay);
  const app=document.querySelector('#app');
  const images=[...overlay.querySelectorAll('.telescope-photo')];
  const status=overlay.querySelector('.telescope-status');
  const footer=overlay.querySelector('.telescope-footer');
  const counter=overlay.querySelector('.telescope-count');
  const pause=overlay.querySelector('.telescope-pause');
  const closeButton=overlay.querySelector('.telescope-close');
  let photos=[], index=0, layer=0, timer=null, paused=false, generation=0, frame=0, returnFocus=null;
  function clearTimer() { clearInterval(timer); timer=null; }
  function notifyVisibility() {
    document.documentElement.dataset.telescopeOpen=String(!overlay.hidden);
    window.dispatchEvent(new Event('telescope-view-change'));
  }
  function startTimer() {
    clearTimer();
    if (!paused && !overlay.hidden && !document.hidden && photos.length>1) timer=setInterval(()=>show(index+1),6500);
  }
  async function show(next) {
    if (!photos.length || overlay.hidden) return;
    index=(next+photos.length)%photos.length;
    const myFrame=++frame, currentGeneration=generation, targetIndex=index;
    const nextLayer=1-layer, image=images[nextLayer];
    image.src=photos[targetIndex];
    image.alt='Our memory '+(targetIndex+1);
    try { await image.decode(); } catch {
      if (!overlay.hidden && generation===currentGeneration && frame===myFrame) {
        status.hidden=false;
        status.textContent='This photo could not load. Try another memory, or reopen the telescope.';
      }
      return;
    }
    if (overlay.hidden || generation!==currentGeneration || frame!==myFrame) return;
    images[layer].classList.remove('is-current');
    images[layer].setAttribute('aria-hidden','true');
    image.classList.add('is-current'); image.setAttribute('aria-hidden','false');
    layer=nextLayer;
    counter.textContent=String(targetIndex+1).padStart(2,'0')+' / '+String(photos.length).padStart(2,'0');
    status.hidden=true;
  }
  function step(direction) { show(index+direction); startTimer(); }
  function close() {
    if(overlay.hidden)return;
    ++generation; ++frame; clearTimer();
    overlay.hidden=true; app.inert=false;
    notifyVisibility();
    images.forEach(image=>{image.classList.remove('is-current');image.setAttribute('aria-hidden','true');});
    onClose?.();
    if(returnFocus?.isConnected && returnFocus!==document.body) returnFocus.focus({preventScroll:true});
    else document.querySelector('#world').focus({preventScroll:true});
  }
  async function open() {
    if(!overlay.hidden)return;
    const currentGeneration=++generation;
    returnFocus=document.activeElement;
    photos=[]; index=0; paused=false;
    pause.textContent='Pause slideshow'; footer.hidden=true;
    status.textContent='Finding our little moments…'; status.hidden=false;
    overlay.hidden=false; app.inert=true;
    notifyVisibility();
    onOpen?.(); closeButton.focus({preventScroll:true});
    let loaded=[];
    try { loaded=(await loadPhotos()).filter(Boolean); }
    catch {
      if (!overlay.hidden && generation===currentGeneration) status.textContent='The album could not load. Close and reopen the telescope to try again.';
      return;
    }
    if(overlay.hidden || generation!==currentGeneration)return;
    photos=loaded;
    if(!photos.length){status.textContent='Our sky is waiting for its first memory.';return;}
    footer.hidden=false;
    overlay.querySelectorAll('.telescope-prev,.telescope-next,.telescope-pause').forEach(button=>{button.disabled=photos.length<2;});
    if(photos.length===1)pause.textContent='One lovely memory';
    await show(0);
    startTimer();
  }
  closeButton.addEventListener('click',close);
  overlay.querySelector('.telescope-prev').addEventListener('click',()=>step(-1));
  overlay.querySelector('.telescope-next').addEventListener('click',()=>step(1));
  pause.addEventListener('click',()=>{paused=!paused;pause.textContent=paused?'Play slideshow':'Pause slideshow';startTimer();});
  document.addEventListener('visibilitychange',startTimer);
  overlay.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();close();}
    if(event.key==='ArrowLeft'){event.preventDefault();step(-1);}
    if(event.key==='ArrowRight'){event.preventDefault();step(1);}
    if(event.key==='Tab'){
      const controls=[...overlay.querySelectorAll('button:not(:disabled)')].filter(button=>!button.closest('[hidden]'));
      const first=controls[0],last=controls.at(-1);
      if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
    }
    event.stopPropagation();
  });
  return { open, close, get isOpen(){return !overlay.hidden;} };
}
