// Interface wiring.

import { loadUser, loadExample, preloadExamples, isValidUsername, EXAMPLES, DataError } from './data.js';
import { createGrid } from './grid.js';
import { Engine, SOUNDS } from './audio.js';

const BPM_MIN = 80;
const BPM_MAX = 160;

const $ = (id) => document.getElementById(id);
const els = {
  form: $('search'),
  input: $('user'),
  message: $('message'),
  caption: $('caption'),
  examples: $('examples'),
  examplesBox: document.querySelector('.examples'),
  toggle: $('toggle'),
  loop: $('loop'),
  bpm: $('bpm'),
  bpmOut: $('bpm-out'),
  copy: $('copy'),
};

const MESSAGES = {
  invalid: 'Usernames use letters, digits and single hyphens, up to 39 characters.',
  'not-found': 'No such user',
  unavailable: 'The contributions service is not answering right now. The examples below still play.',
  quiet: 'A quiet year. Try one of these',
  noAudio: 'This browser cannot play Web Audio.',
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
    if (!isPlayable()) return;
    if (engine.playing) engine.seek(col);
    else play(col);
  },
});

function setMessage(key) {
  els.message.textContent = key ? MESSAGES[key] : '';
  els.examplesBox.classList.toggle('hint', key === 'quiet' || key === 'unavailable');
}

function isPlayable() {
  return !!current && current.weeks.some((w) => w.some((c) => c && c.level > 0));
}

/* Playback */

function play(fromCol = 0) {
  if (!isPlayable()) return;
  if (!engine.start(current.weeks, fromCol)) {
    setMessage('noAudio');
    return;
  }
  setPlayingUI(true);
}

function stop() {
  engine.stop();
  grid.setPlaying(-1);
  setPlayingUI(false);
}

function toggle() {
  if (engine.playing) stop();
  else play(0);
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

els.toggle.addEventListener('click', toggle);

els.loop.addEventListener('click', () => {
  engine.loop = !engine.loop;
  els.loop.setAttribute('aria-pressed', String(engine.loop));
});

function setBpm(value) {
  const bpm = Math.round(Math.min(BPM_MAX, Math.max(BPM_MIN, Number(value) || 120)));
  engine.bpm = bpm;
  els.bpm.value = String(bpm);
  els.bpmOut.textContent = String(bpm);
}
els.bpm.addEventListener('input', () => setBpm(els.bpm.value));

function setSound(sound) {
  if (!SOUNDS.includes(sound)) return;
  engine.sound = sound;
  const radio = document.querySelector(`input[name="sound"][value="${sound}"]`);
  if (radio) radio.checked = true;
}
document.querySelectorAll('input[name="sound"]').forEach((r) =>
  r.addEventListener('change', () => r.checked && setSound(r.value)),
);

document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.closest && t.closest('input, textarea, select, button, [contenteditable="true"]')) return;
  if (!isPlayable()) return;
  e.preventDefault();
  toggle();
});

/* Share link */

function shareUrl() {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('user', current.user);
  url.searchParams.set('bpm', String(engine.bpm));
  url.searchParams.set('sound', engine.sound);
  return url.toString();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

let copyTimer = 0;
els.copy.addEventListener('click', async () => {
  if (!current) return;
  const ok = await copyText(shareUrl());
  els.copy.textContent = ok ? 'Copied' : 'Copy failed';
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (els.copy.textContent = 'Copy link'), 1600);
});

/* Loading */

async function show(name, loader, autoplay) {
  const id = ++requestId;
  stop();
  current = null;
  els.toggle.disabled = true;
  els.copy.disabled = true;
  setMessage(null);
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
    els.copy.disabled = false;
    if (!isPlayable()) {
      setMessage('quiet');
      return;
    }
    els.toggle.disabled = false;
    if (autoplay) play(0);
  } catch (err) {
    if (id !== requestId) return;
    grid.renderSkeleton(false);
    setMessage(err instanceof DataError ? err.code : 'unavailable');
  }
}

/** Live data, falling back to the bundled copy for example profiles. */
async function loadLive(name) {
  try {
    return await loadUser(name);
  } catch (err) {
    const example = EXAMPLES.find((x) => x.toLowerCase() === name.toLowerCase());
    if (example && err instanceof DataError && err.code === 'unavailable') return loadExample(example);
    throw err;
  }
}

function cleanName(value) {
  return value.trim().replace(/^@/, '');
}

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = cleanName(els.input.value);
  if (!isValidUsername(name)) {
    stop();
    setMessage('invalid');
    return;
  }
  engine.ensure(); // unlock audio inside the gesture, before the network wait
  if (current && current.user.toLowerCase() === name.toLowerCase()) {
    play(0);
    return;
  }
  show(name, loadLive, true);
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

preloadExamples();

/* Start from the URL: load the grid, wait for Play. */

const params = new URLSearchParams(location.search);
if (params.has('bpm')) setBpm(params.get('bpm'));
else setBpm(els.bpm.value);
setSound(params.get('sound') || document.querySelector('input[name="sound"]:checked').value);

const linked = cleanName(params.get('user') || '');
if (linked && isValidUsername(linked)) {
  els.input.value = linked;
  show(linked, loadLive, false);
} else {
  grid.renderSkeleton(false);
  if (linked) setMessage('invalid');
}
