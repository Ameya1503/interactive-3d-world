const steps = [
  { symbol: '←', name: 'Step left' }, { symbol: '↑', name: 'Reach up' },
  { symbol: '→', name: 'Step right' }, { symbol: '↻', name: 'Twirl' },
];
const flowers = [
  { name: 'Lavender', color: '#b39bc7' },
  { name: 'Peach', color: '#edb69b' },
  { name: 'Cream', color: '#eee2b4' },
];

export function createTownActivities({ content, open, discover }) {
  let timers = [];
  function cleanup() { timers.forEach(clearTimeout); timers = []; }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function button(label, action, className = 'town-play-button') {
    const node = element('button', className, label);
    node.type = 'button'; node.addEventListener('click', action); return node;
  }
  function start(title, kicker, intro) {
    cleanup(); open(title, kicker); content.replaceChildren();
    content.append(element('p', 'town-play-intro', intro));
  }
  function feedback() {
    const node = element('p', 'town-play-feedback');
    node.setAttribute('role', 'status'); content.append(node); return node;
  }
  function dance() {
    start('Your little dance studio.', 'CYRIL’S DANCE CORNER', 'Learn a tiny routine, hide the steps, then dance it back. Take your time — the music is yours to choose.');
    const stage = element('div', 'town-dance-stage');
    const dancer = element('div', 'town-dancer', '♪');
    const routine = element('div', 'town-dance-routine');
    stage.append(dancer, routine); content.append(stage);
    const status = feedback();
    const controls = element('div', 'town-dance-controls');
    const actions = element('div', 'town-play-actions');
    content.append(controls, actions);
    let pattern = [], index = 0, playing = false;
    const pads = steps.map((step, value) => {
      const pad = button(step.symbol, () => {
        if (!playing) return;
        dancer.textContent = step.symbol;
        if (value !== pattern[index]) {
          playing = false; pads.forEach(p => p.disabled = true);
          status.textContent = 'A little freestyle! Peek at the routine and try again.';
          actions.replaceChildren(button('Show the steps again', show)); return;
        }
        index++;
        if (index === pattern.length) {
          playing = false; pads.forEach(p => p.disabled = true); discover('dance');
          status.textContent = 'You did it! ' + pattern.length + ' steps, all yours.';
          actions.replaceChildren(button(pattern.length < 6 ? 'Add another step' : 'A new routine', next));
        } else status.textContent = index + ' of ' + pattern.length + ' steps. Keep going!';
      }, 'town-dance-pad');
      pad.setAttribute('aria-label', step.name); pad.title = step.name;
      controls.append(pad); return pad;
    });
    function show() {
      playing = false; index = 0; dancer.textContent = '♪';
      pads.forEach(p => p.disabled = true); routine.replaceChildren();
      pattern.forEach((value, i) => {
        const step = element('span', 'town-dance-step', steps[value].symbol);
        step.setAttribute('aria-label', (i + 1) + ': ' + steps[value].name); routine.append(step);
      });
      status.textContent = 'Read your routine from left to right.';
      actions.replaceChildren(button('Ready — hide the steps', () => {
        routine.replaceChildren(element('span', 'town-dance-hidden', 'Your turn to shine'));
        playing = true; pads.forEach(p => p.disabled = false);
        status.textContent = 'Tap the dance buttons in the same order.';
        actions.replaceChildren(button('Peek at the routine', show)); pads[0].focus();
      }));
    }
    function next() {
      if (pattern.length >= 6) pattern = [];
      while (pattern.length < 2) pattern.push(Math.floor(Math.random() * steps.length));
      pattern.push(Math.floor(Math.random() * steps.length)); show();
    }
    next();
  }
  function bouquet() {
    start('Something lovely, just because.', 'CYRIL’S LITTLE GARDEN', 'Pick five flowers, choose a ribbon, and make a bouquet for yourself. There is no wrong combination.');
    const vase = element('div', 'town-bouquet');
    const stems = element('div', 'town-bouquet-stems');
    const wrap = element('div', 'town-bouquet-wrap');
    const ribbon = element('span', 'town-bouquet-ribbon', '✧');
    wrap.append(ribbon); vase.append(stems, wrap); content.append(vase);
    const status = feedback();
    const choices = element('div', 'town-play-actions');
    const ribbons = element('div', 'town-play-actions');
    const actions = element('div', 'town-play-actions');
    content.append(choices, element('p', 'town-ribbon-label', 'Tie it with a ribbon'), ribbons, actions);
    let picked = [];
    const positions = [[-55, -20], [0, -30], [55, 20], [-28, -10], [28, 10]];
    function draw() {
      stems.replaceChildren();
      picked.forEach((value, i) => {
        const stem = element('div', 'town-flower-stem');
        stem.style.setProperty('--flower', flowers[value].color);
        stem.style.setProperty('--shift', positions[i][0] + 'px');
        stem.style.setProperty('--lean', positions[i][1] + 'deg');
        const bloom = element('span', 'town-flower-bloom', '✿');
        bloom.setAttribute('aria-label', flowers[value].name + ' flower'); stem.append(bloom); stems.append(stem);
      });
      choices.querySelectorAll('button').forEach(b => b.disabled = picked.length === 5);
      finish.disabled = picked.length !== 5;
      status.textContent = picked.length + ' / 5 flowers picked.';
      vase.classList.remove('is-finished');
    }
    flowers.forEach((flower, i) => {
      const choice = button('✿ ' + flower.name, () => { if (picked.length < 5) { picked.push(i); draw(); } });
      choice.style.setProperty('--swatch', flower.color); choices.append(choice);
    });
    for (const [name, color] of [['Sage', '#7b9e88'], ['Lilac', '#aa91bc'], ['Peach', '#dca085']]) {
      const choice = button(name, () => {
        ribbon.style.background = color;
        ribbons.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === choice)));
      });
      choice.setAttribute('aria-pressed', String(name === 'Sage')); ribbons.append(choice);
    }
    const finish = button('Tie my bouquet', () => {
      if (picked.length !== 5) return;
      discover('nurse'); vase.classList.add('is-finished');
      status.textContent = 'For Cyril. No occasion needed. You deserve lovely things, too.';
      finish.disabled = true;
    });
    actions.append(button('Undo a flower', () => { picked.pop(); draw(); }), button('Start fresh', () => { picked = []; draw(); }), finish);
    draw();
  }
  function cinema() {
    start('A cozy little intermission.', 'THE MOVIE HOUSE', 'Find the four matching pairs before movie night. No clock, no rush — just a little fun.');
    const board = element('div', 'town-pair-board'); content.append(board);
    const status = feedback();
    const cards = [
      { symbol: '🍿', name: 'Popcorn' }, { symbol: '☕', name: 'Cocoa' },
      { symbol: '🧦', name: 'Cozy socks' }, { symbol: '🐈', name: 'Cloud' },
    ].flatMap((card, id) => [{ ...card, id }, { ...card, id }]);
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    let first = null, busy = false, pairs = 0, turns = 0;
    status.textContent = 'Choose any two cards.';
    cards.forEach((card, index) => {
      const tile = button('✦', () => {
        if (busy || tile.disabled || first?.tile === tile) return;
        tile.textContent = card.symbol; tile.classList.add('is-revealed');
        tile.setAttribute('aria-label', card.name);
        if (!first) { first = { card, tile }; return; }
        turns++;
        const previous = first; first = null;
        if (previous.card.id === card.id) {
          pairs++; tile.disabled = previous.tile.disabled = true;
          tile.classList.add('is-matched'); previous.tile.classList.add('is-matched');
          status.textContent = pairs + ' / 4 pairs found.';
          if (pairs === 4) {
            discover('cinema'); status.textContent = 'All ready for movie night! Four pairs in ' + turns + ' turns.';
            content.append(button('Shuffle and play again', cinema));
          }
        } else {
          busy = true; status.textContent = 'Take a little look — then try another pair.';
          timers.push(setTimeout(() => {
            for (const node of [tile, previous.tile]) {
              node.textContent = '✦'; node.classList.remove('is-revealed');
              node.setAttribute('aria-label', 'Hidden card ' + node.dataset.number);
            }
            busy = false; status.textContent = pairs + ' / 4 pairs. Choose another two.';
          }, 1100));
        }
      }, 'town-pair-card');
      tile.dataset.number = String(index + 1); tile.setAttribute('aria-label', 'Hidden card ' + (index + 1)); board.append(tile);
    });
  }
  return {
    cleanup,
    open(key) {
      const activity = { dance, nurse: bouquet, cinema }[key];
      if (!activity) return false;
      activity(); content.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }); return true;
    },
  };
}
