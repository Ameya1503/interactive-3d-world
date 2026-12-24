// A lightweight DOM thumbstick: it feeds the same camera-relative movement and
// collision code as WASD. No extra 3D assets, rendering passes or dependencies.
export function joystickVector(dx, dy, radius = 44) {
  const distance = Math.hypot(dx, dy);
  const strength = Math.min(1, distance / radius);
  if (strength <= .14) return { x: 0, y: 0 };
  const speed = (strength - .14) / .86;
  return { x: dx / distance * speed, y: -dy / distance * speed };
}

export function createMobileControls({ onZoom, doc = document, win = window }) {
  const coarse = win.matchMedia('(any-pointer: coarse)');
  let touchCapable = coarse.matches || win.navigator.maxTouchPoints > 0;
  let enabled = false, pointer = null;
  const axis = { x: 0, y: 0 };
  const root = doc.createElement('div');
  root.className = 'mobile-controls'; root.hidden = true;
  root.setAttribute('aria-label', 'Touch exploration controls');
  root.innerHTML = `<div class="mobile-walk">
    <div class="mobile-joystick" role="group" aria-label="Movement joystick. Drag to walk.">
      <span class="joystick-directions" aria-hidden="true">✦</span>
      <span class="joystick-knob" aria-hidden="true"></span>
    </div><span class="mobile-control-label">WALK</span>
  </div><div class="mobile-camera">
    <p class="mobile-touch-hint">Drag to look<br>Tap a place to explore</p>
    <div class="mobile-zoom" role="group" aria-label="Camera zoom">
      <button type="button" data-zoom="1" aria-label="Zoom out">−</button>
      <button type="button" data-zoom="-1" aria-label="Zoom in">+</button>
    </div>
  </div>`;
  doc.querySelector('#app').append(root);
  const pad = root.querySelector('.mobile-joystick');
  const knob = root.querySelector('.joystick-knob');
  function reset() {
    const id = pointer?.id; pointer = null;
    axis.x = 0; axis.y = 0;
    knob.style.transform = 'translate(0px, 0px)';
    pad.classList.remove('is-held');
    if (id !== undefined && pad.hasPointerCapture?.(id)) pad.releasePointerCapture(id);
  }
  function update(event) {
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    const length = Math.hypot(dx, dy), scale = Math.min(1, pointer.radius / (length || 1));
    Object.assign(axis, joystickVector(dx, dy, pointer.radius));
    knob.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
  }
  function setEnabled(value) {
    enabled = Boolean(value);
    root.hidden = !enabled || !touchCapable;
    if (root.hidden) reset();
  }
  coarse.addEventListener('change', () => {
    touchCapable = coarse.matches || win.navigator.maxTouchPoints > 0;
    setEnabled(enabled);
  });
  // Also works on touch laptops whose primary input is reported as a mouse.
  win.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && !touchCapable) {
      touchCapable = true; setEnabled(enabled);
    }
  }, { capture: true, passive: true });
  pad.addEventListener('pointerdown', event => {
    if (!enabled || root.hidden || pointer || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const rect = pad.getBoundingClientRect();
    pointer = { id: event.pointerId, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, radius: rect.width * .34 };
    pad.setPointerCapture?.(event.pointerId); pad.classList.add('is-held'); update(event);
  });
  pad.addEventListener('pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    event.preventDefault(); event.stopPropagation(); update(event);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    pad.addEventListener(name, event => {
      if (event.pointerId !== pointer?.id) return;
      event.preventDefault(); event.stopPropagation(); reset();
    });
  }
  root.addEventListener('click', event => {
    event.stopPropagation();
    const button = event.target.closest('[data-zoom]');
    if (button && enabled) onZoom(Number(button.dataset.zoom));
  });
  root.addEventListener('contextmenu', event => event.preventDefault());
  win.addEventListener('blur', reset);
  win.addEventListener('resize', reset);
  win.addEventListener('pagehide', reset);
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) reset(); });
  return { axis, reset, setEnabled, get isTouch() { return touchCapable; } };
}
