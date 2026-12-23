// Interface wiring (stage 1: data and grid).

import { loadUser, loadExample, isValidUsername, EXAMPLES, DataError } from './data.js';
import { createGrid } from './grid.js';

const $ = (id) => document.getElementById(id);
const els = {
  form: $('search'),
  input: $('user'),
  message: $('message'),
  caption: $('caption'),
  examples: $('examples'),
};

const grid = createGrid($('grid'), {
  onCell() {},
  onCue() {},
});

let requestId = 0;

function setMessage(text) {
  els.message.textContent = text;
}

async function show(name, loader) {
  const id = ++requestId;
  setMessage('');
  els.caption.textContent = '';
  grid.renderSkeleton(true);
  try {
    const data = await loader(name);
    if (id !== requestId) return;
    grid.render(data.weeks);
    els.caption.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = data.user;
    els.caption.append(strong, ` · ${data.total.toLocaleString('en-US')} contributions in the last year`);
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
  show(name, loadUser);
});

for (const name of EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = name;
  b.addEventListener('click', () => {
    els.input.value = name;
    show(name, loadExample);
  });
  els.examples.append(b);
}

grid.renderSkeleton(false);
