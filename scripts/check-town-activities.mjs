import assert from 'node:assert/strict';
import { createTownActivities } from '../worlds/town/src/town-activities.js';

// Exercise game interactions and cleanup without a renderer; appearance needs
// browser review. Keep time deterministic to test closing a mismatched pair.
class Element {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.dataset = {}; this.attributes = {};
    this.textContent = ''; this.disabled = false; this.handlers = {};
    this.style = { setProperty() {} };
    this.classes = new Set();
    this.classList = { add: c => this.classes.add(c), remove: c => this.classes.delete(c) };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(event, fn) { this.handlers[event] = fn; }
  focus() {}
  click() { if (!this.disabled) this.handlers.click?.(); }
  querySelectorAll(selector) {
    const nodes = this.children.flatMap(c => [c, ...c.querySelectorAll('*')]);
    if (selector === '*') return nodes;
    if (selector.startsWith('.')) return nodes.filter(c => c.className === selector.slice(1));
    return nodes.filter(c => c.tagName === 'button' && (!selector.includes(':not') || !c.disabled));
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
}
globalThis.document = { createElement: tag => new Element(tag) };
Math.random = () => .25;
const timers = new Map(); let timerId = 0;
globalThis.setTimeout = fn => { timers.set(++timerId, fn); return timerId; };
globalThis.clearTimeout = id => timers.delete(id);
const flush = () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); };
const content = new Element('div');
const discovered = new Set();
let opens = 0;
const activities = createTownActivities({ content, open: () => opens++, discover: id => discovered.add(id) });
const button = label => {
  const found = content.querySelectorAll('button').find(b => b.textContent === label);
  assert.ok(found, 'Missing button: ' + label); return found;
};
assert.equal(activities.open('gallery'), false, 'Memory Tree must keep its existing viewer');

activities.open('dance');
let routine = content.querySelectorAll('.town-dance-step').map(s => s.textContent);
button('Ready — hide the steps').click();
assert.equal(content.querySelectorAll('.town-dance-step').length, 0, 'Routine must hide before replay');
const pads = content.querySelectorAll('.town-dance-pad');
pads.find(p => p.textContent !== routine[0]).click();
assert.ok(!discovered.has('dance'), 'Wrong routine must not complete the game');
button('Show the steps again').click(); button('Ready — hide the steps').click();
routine.forEach(step => pads.find(p => p.textContent === step).click());
assert.ok(discovered.has('dance'));
button('Add another step').click();
assert.equal(content.querySelectorAll('.town-dance-step').length, routine.length + 1);

activities.open('nurse');
assert.ok(button('Tie my bouquet').disabled);
for (let i = 0; i < 5; i++) button('✿ Lavender').click();
assert.equal(content.querySelectorAll('.town-flower-stem').length, 5);
button('Undo a flower').click(); assert.ok(button('Tie my bouquet').disabled);
button('✿ Peach').click(); button('Lilac').click();
assert.equal(button('Lilac').attributes['aria-pressed'], 'true');
button('Tie my bouquet').click(); assert.ok(discovered.has('nurse'));
button('Start fresh').click(); assert.equal(content.querySelectorAll('.town-flower-stem').length, 0);

activities.open('cinema');
// Reveal all card identities by playing normally, allowing mismatches to close.
let tiles = content.querySelectorAll('.town-pair-card');
const identities = new Map();
for (const tile of tiles) {
  if (tile.disabled) continue;
  tile.click(); identities.set(tile, tile.textContent);
  const other = tiles.find(t => t !== tile && !t.disabled);
  if (other) { other.click(); identities.set(other, other.textContent); flush(); }
}
for (const tile of tiles) {
  if (tile.disabled) continue;
  const other = tiles.find(t => t !== tile && !t.disabled && identities.get(t) === identities.get(tile));
  assert.ok(other, 'Pair must exist'); tile.click(); other.click();
}
assert.ok(discovered.has('cinema'));
assert.ok(tiles.every(t => t.disabled), 'Matched cards must not be selectable again');
button('Shuffle and play again').click();
tiles = content.querySelectorAll('.town-pair-card');
assert.ok(tiles.every(t => !t.disabled && t.textContent === '✦'));
// Find a mismatch, then close. Its delayed callback must not survive into a new activity.
tiles[0].click();
for (let i = 1; i < tiles.length && !timers.size; i++) {
  tiles[i].click();
  if (tiles[i].disabled && i + 1 < tiles.length) tiles[++i].click();
}
assert.ok(timers.size > 0);
activities.cleanup(); assert.equal(timers.size, 0);
activities.open('dance'); flush();
assert.ok(content.querySelector('.town-dance-stage'));
assert.ok(opens >= 5);
console.log('PASS: dance retry and progression; bouquet selection, ribbon and undo; card matching, replay and timer cleanup; existing album routing preserved.');
