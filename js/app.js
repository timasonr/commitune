// Interface wiring.

import { loadUser, loadExample, isValidUsername, EXAMPLES, DataError } from './data.js';
import { createGrid } from './grid.js';
import { Engine } from './audio.js';

const $ = (id) => document.getElementById(id);
const els = {
  form: $('search'),
  input: $('user'),
  message: $('message'),
  caption: $('caption'),
  examples: $('examples'),
  toggle: $('toggle'),
};

const engine = new Engine();
let current = null; // { user, total, weeks }
let requestId = 0;

const grid = createGrid($('grid'), {
  onCell(cell, row, col) {
    engine.playNote(row, cell.level);
    grid.flashCell(row, col, engine.stepDur * 1000);
  },
  onCue(col) {
    if (!current) return;
    if (engine.playing) engine.seek(col);
    else play(col);
  },
});

function setMessage(text) {
  els.message.textContent = text;
}

/* Playback */

function play(fromCol = 0) {
  if (!current) return;
  if (!engine.start(current.weeks, fromCol)) {
    setMessage('This browser cannot play Web Audio.');
    return;
  }
  setPlayingUI(true);
}

function stop() {
  engine.stop();
  grid.setPlaying(-1);
  setPlayingUI(false);
}

function setPlayingUI(on) {
  els.toggle.textContent = on ? 'Stop' : 'Play';
  els.toggle.setAttribute('aria-pressed', String(on));
}

function frame() {
  for (const ev of engine.due()) {
    if (ev.col === -1) {
      grid.setPlaying(-1);
      setPlayingUI(false);
    } else {
      grid.setPlaying(ev.col);
      grid.flash(ev.col, engine.stepDur * 1000);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

els.toggle.addEventListener('click', () => {
  if (engine.playing) stop();
  else play(0);
});

/* Loading */

async function show(name, loader, autoplay) {
  const id = ++requestId;
  stop();
  current = null;
  els.toggle.disabled = true;
  setMessage('');
  els.caption.textContent = '';
  grid.renderSkeleton(true);
  try {
    const data = await loader(name);
    if (id !== requestId) return;
    current = data;
    grid.render(data.weeks);
    const strong = document.createElement('strong');
    strong.textContent = data.user;
    els.caption.replaceChildren(strong, ` · ${data.total.toLocaleString('en-US')} contributions in the last year`);
    els.toggle.disabled = false;
    if (autoplay) play(0);
  } catch (err) {
    if (id !== requestId) return;
    grid.renderSkeleton(false);
    const code = err instanceof DataError ? err.code : 'unavailable';
    setMessage(code === 'not-found' ? 'No such user' : 'Could not reach the contributions service.');
  }
}

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = els.input.value.trim().replace(/^@/, '');
  if (!isValidUsername(name)) {
    setMessage('Usernames use letters, digits and single hyphens, up to 39 characters.');
    return;
  }
  engine.ensure(); // unlock audio inside the gesture, before the network wait
  show(name, loadUser, true);
});

for (const name of EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.addEventListener('click', () => {
    els.input.value = name;
    engine.ensure();
    show(name, loadExample, true);
  });
  els.examples.append(b);
}

grid.renderSkeleton(false);
