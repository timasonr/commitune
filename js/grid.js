// The contribution grid: rendering, playhead, flashes, keyboard navigation.

import { formatDay } from './data.js';

const LEVEL_COLORS = ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'];
const FLASH = '#eafff0';
const SKELETON_WEEKS = 53;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function plural(n) {
  return `${n.toLocaleString('en-US')} contribution${n === 1 ? '' : 's'}`;
}

export function cellLabel(cell) {
  return `${plural(cell.count)} on ${formatDay(cell.date)}`;
}

/**
 * @param {HTMLElement} root  container element
 * @param {{ onCell(cell, row, col): void, onCue(col): void }} handlers
 */
export function createGrid(root, handlers) {
  const grid = document.createElement('div');
  grid.className = 'grid';
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'status');
  tip.hidden = true;
  root.replaceChildren(grid, tip);

  let weeks = [];
  let columns = []; // [{ el, cue, cells: [button|null] }]
  let playing = -1;
  let focusPos = null; // { col, row } row -1 = cue

  function showTip(el, text) {
    tip.textContent = text;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const host = root.getBoundingClientRect();
    const x = r.left + r.width / 2 - host.left;
    tip.style.left = `${Math.max(0, Math.min(host.width, x))}px`;
    tip.style.top = `${r.top - host.top}px`;
    tip.dataset.side = x < host.width * 0.2 ? 'left' : x > host.width * 0.8 ? 'right' : 'center';
  }

  function hideTip() {
    tip.hidden = true;
  }

  function focusable(col, row) {
    const c = columns[col];
    if (!c) return null;
    return row === -1 ? c.cue : c.cells[row];
  }

  function setRoving(col, row) {
    const prev = focusPos && focusable(focusPos.col, focusPos.row);
    if (prev) prev.tabIndex = -1;
    const next = focusable(col, row);
    if (next) {
      next.tabIndex = 0;
      focusPos = { col, row };
    }
    return next;
  }

  function firstFocusable() {
    for (let col = 0; col < columns.length; col++) {
      for (let row = 0; row < 7; row++) if (columns[col].cells[row]) return { col, row };
    }
    return null;
  }

  function move(col, row, dCol, dRow) {
    let c = col;
    let r = row;
    for (let i = 0; i < 400; i++) {
      c += dCol;
      r += dRow;
      if (r < -1 || r > 6 || c < 0 || c >= columns.length) return;
      if (focusable(c, r)) break;
      if (dCol === 0 && r === -1) return;
    }
    const el = setRoving(c, r);
    if (el) el.focus();
  }

  grid.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-col]');
    if (!t) return;
    const col = Number(t.dataset.col);
    const row = Number(t.dataset.row);
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      move(col, row, ...moves[e.key]);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const target = e.key === 'Home' ? 0 : columns.length - 1;
      const el = setRoving(target, focusable(target, row) ? row : -1);
      if (el) el.focus();
    } else if (e.key === 'Escape') {
      hideTip();
    }
  });

  grid.addEventListener('click', (e) => {
    const t = e.target.closest('[data-col]');
    if (!t) return;
    const col = Number(t.dataset.col);
    const row = Number(t.dataset.row);
    setRoving(col, row);
    if (row === -1) {
      handlers.onCue(col);
    } else {
      const cell = weeks[col][row];
      showTip(t, cellLabel(cell));
      handlers.onCell(cell, row, col);
    }
  });

  const tipFor = (e) => {
    const t = e.target.closest('.cell[data-col]');
    if (!t) return;
    showTip(t, cellLabel(weeks[Number(t.dataset.col)][Number(t.dataset.row)]));
  };
  grid.addEventListener('pointerover', tipFor);
  grid.addEventListener('focusin', tipFor);
  grid.addEventListener('pointerleave', hideTip);
  grid.addEventListener('focusout', (e) => {
    if (!grid.contains(e.relatedTarget)) hideTip();
  });

  function build(data, skeleton) {
    hideTip();
    weeks = data;
    playing = -1;
    focusPos = null;
    columns = [];
    grid.style.setProperty('--cols', String(data.length));
    const frag = document.createDocumentFragment();

    data.forEach((week, col) => {
      const el = document.createElement('div');
      el.className = 'week';
      let cue = null;
      if (skeleton) {
        const bar = document.createElement('span');
        bar.className = 'cue';
        el.append(bar);
      } else {
        cue = document.createElement('button');
        cue.type = 'button';
        cue.className = 'cue';
        cue.tabIndex = -1;
        cue.dataset.col = String(col);
        cue.dataset.row = '-1';
        const first = week.find(Boolean);
        cue.setAttribute('aria-label', first ? `Play from week of ${formatDay(first.date)}` : 'Play from here');
        el.append(cue);
      }
      const cells = week.map((cell, row) => {
        if (!cell || skeleton) {
          const blank = document.createElement('span');
          blank.className = cell || skeleton ? 'cell' : 'cell none';
          if (skeleton) blank.dataset.level = '0';
          el.append(blank);
          return null;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cell';
        b.tabIndex = -1;
        b.dataset.level = String(cell.level);
        b.dataset.col = String(col);
        b.dataset.row = String(row);
        b.setAttribute('aria-label', cellLabel(cell));
        el.append(b);
        return b;
      });
      columns.push({ el, cue, cells });
      frag.append(el);
    });

    grid.replaceChildren(frag);
    if (!skeleton) {
      const first = firstFocusable();
      if (first) setRoving(first.col, first.row);
    }
  }

  return {
    render(data) {
      root.classList.remove('loading', 'empty');
      build(data, false);
      grid.setAttribute('aria-label', 'Contribution grid. Arrow keys move, Enter plays a day.');
    },

    renderSkeleton(loading) {
      root.classList.toggle('loading', loading);
      root.classList.toggle('empty', !loading);
      const blank = Array.from({ length: SKELETON_WEEKS }, () => Array(7).fill(null));
      build(blank, true);
      grid.setAttribute('aria-label', loading ? 'Loading contributions' : 'No grid loaded');
    },

    get columns() {
      return columns.length;
    },

    setPlaying(col) {
      if (playing === col) return;
      if (columns[playing]) columns[playing].el.classList.remove('on');
      playing = col;
      if (columns[col]) columns[col].el.classList.add('on');
    },

    /** Flash every sounding cell in a column. */
    flash(col, durationMs) {
      const c = columns[col];
      if (!c) return;
      c.cells.forEach((el, row) => {
        if (el) flashCell(el, weeks[col][row].level, durationMs);
      });
    },

    flashCell(row, col, durationMs) {
      const el = focusable(col, row);
      if (el) flashCell(el, weeks[col][row].level, durationMs);
    },
  };
}

function flashCell(el, level, durationMs) {
  if (!level || !el.animate) return;
  const base = LEVEL_COLORS[level];
  if (reducedMotion.matches) {
    el.animate([{ backgroundColor: FLASH }, { backgroundColor: FLASH }], { duration: durationMs, easing: 'step-end' });
  } else {
    el.animate([{ backgroundColor: FLASH }, { backgroundColor: base }], {
      duration: Math.max(260, durationMs * 1.8),
      easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)',
    });
  }
}
