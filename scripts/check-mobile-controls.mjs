import assert from 'node:assert/strict';
import { joystickVector, createMobileControls } from '../src/mobile-controls.js';
import { createCameraControls } from '../src/camera-controls.js';

assert.deepEqual(joystickVector(0, 0), { x: 0, y: 0 });
assert.deepEqual(joystickVector(3, 2), { x: 0, y: 0 });
assert.equal(joystickVector(44, 0).x, 1);
assert.equal(joystickVector(0, -44).y, 1);
assert.equal(joystickVector(0, 44).y, -1);
assert.ok(Math.abs(Math.hypot(...Object.values(joystickVector(200, -200))) - 1) < 1e-10);
assert.ok(joystickVector(22, 0).x > .3 && joystickVector(22, 0).x < .5);

class Target {
  constructor() { this.listeners = {}; this.style = {}; this.hidden = false; this.captured = null; this.classList = { add() {}, remove() {} }; }
  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  fire(type, data = {}) { const event = { button: 0, pointerId: 1, clientX: 63, clientY: 63, preventDefault() {}, stopPropagation() {}, ...data }; this.listeners[type]?.forEach(fn => fn(event)); }
  setAttribute() {}
  setPointerCapture(id) { this.captured = id; }
  hasPointerCapture(id) { return this.captured === id; }
  releasePointerCapture() { this.captured = null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 126, height: 126 }; }
}
const root = new Target(), pad = new Target(), knob = new Target(), win = new Target(), doc = new Target(), coarse = new Target();
coarse.matches = true; win.navigator = { maxTouchPoints: 5 }; win.matchMedia = () => coarse;
root.querySelector = selector => selector === '.mobile-joystick' ? pad : knob;
doc.createElement = () => root; doc.querySelector = () => ({ append() {} });
const zooms = [];
const controls = createMobileControls({ onZoom: value => zooms.push(value), doc, win });
assert.equal(root.hidden, true);
controls.setEnabled(true); assert.equal(root.hidden, false);
pad.fire('pointerdown'); pad.fire('pointermove', { clientY: 20 });
assert.equal(controls.axis.y, 1);
pad.fire('pointerup', { pointerId: 2 }); assert.equal(controls.axis.y, 1, 'Another finger released the joystick');
pad.fire('pointerdown', { pointerId: 2, clientY: 100 }); assert.equal(controls.axis.y, 1, 'Another finger stole the joystick');
pad.fire('pointerup'); assert.deepEqual(controls.axis, { x: 0, y: 0 });
for (const event of ['pointercancel', 'lostpointercapture']) {
  pad.fire('pointerdown', { clientX: 105 }); assert.ok(controls.axis.x > .9);
  pad.fire(event); assert.deepEqual(controls.axis, { x: 0, y: 0 });
}
for (const event of ['blur', 'resize', 'pagehide']) {
  pad.fire('pointerdown', { clientX: 105 }); win.fire(event); assert.deepEqual(controls.axis, { x: 0, y: 0 });
}
pad.fire('pointerdown', { clientX: 105 }); doc.hidden = true; doc.fire('visibilitychange');
assert.deepEqual(controls.axis, { x: 0, y: 0 }); doc.hidden = false;
pad.fire('pointerdown', { clientX: 105 }); controls.setEnabled(false);
assert.equal(root.hidden, true); assert.deepEqual(controls.axis, { x: 0, y: 0 });
pad.fire('pointermove', { clientX: 105 }); assert.equal(controls.axis.x, 0);
const zoom = { target: { closest: () => ({ dataset: { zoom: '1' } }) } };
root.fire('click', zoom); assert.equal(zooms.length, 0);
controls.setEnabled(true); root.fire('click', zoom); assert.deepEqual(zooms, [1]);
coarse.matches = false; win.navigator.maxTouchPoints = 0; coarse.fire('change');
assert.equal(root.hidden, true, 'Desktop-only pointers should not display the joystick');
win.fire('pointerdown', { pointerType: 'touch' });
assert.equal(root.hidden, false, 'Touch on a hybrid device should reveal the joystick');

const camera = createCameraControls();
const finger = (id, x) => ({ pointerId: id, pointerType: 'touch', isPrimary: false, button: 0, clientX: x, clientY: 200 });
assert.equal(camera.beginPointer(finger(2, 100)), true, 'Second finger must rotate while the joystick is held');
camera.movePointer(finger(2, 150)); assert.ok(camera.state.targetYaw < 0);
assert.equal(camera.beginPointer(finger(3, 100)), false, 'A third finger stole the camera');
assert.equal(camera.endPointer(finger(3, 100)), false); assert.equal(camera.pointerId, 2);
assert.equal(camera.endPointer(finger(2, 150)), false, 'Rotation opened a landmark');
camera.beginPointer(finger(2, 100)); camera.beginPointer(finger(3, 100));
assert.equal(camera.endPointer(finger(2, 100)), false, 'A two-finger gesture opened a landmark');
camera.nudgeZoom(-1); const distance = camera.state.distance;
camera.suspend('settings'); camera.nudgeZoom(-1); assert.equal(camera.state.distance, distance);
camera.resume('settings');
for (let i = 0; i < 30; i++) camera.nudgeZoom(-1);
assert.equal(camera.state.distance, 11.8);
for (let i = 0; i < 30; i++) camera.nudgeZoom(1);
assert.equal(camera.state.distance, 18);
console.log('PASS: analog touch input, dead zone, speed cap, independent fingers, release/cancel/blur/resize/overlay reset, safe zoom bounds.');
