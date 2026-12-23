// Loading and shaping contribution data.

const API = 'https://github-contributions-api.jogruber.de/v4/';
const CACHE_PREFIX = 'commitune:v1:';

export const EXAMPLES = ['torvalds', 'sindresorhus', 'gaearon'];

// GitHub usernames: letters, digits, single hyphens, no leading/trailing hyphen, max 39.
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export function isValidUsername(name) {
  return typeof name === 'string' && USERNAME_RE.test(name);
}

export class DataError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code; // 'invalid' | 'not-found' | 'unavailable'
  }
}

function cacheGet(key) {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function cacheSet(key, value) {
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full, disabled or private mode: caching is optional.
  }
}

function isValidPayload(json) {
  return (
    json &&
    Array.isArray(json.contributions) &&
    json.contributions.length > 0 &&
    json.contributions.every(
      (c) => c && typeof c.date === 'string' && Number.isFinite(c.count) && Number.isInteger(c.level),
    )
  );
}

async function fetchJson(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new DataError('unavailable');
  }
  if (res.status === 404) throw new DataError('not-found');
  if (!res.ok) throw new DataError('unavailable', `HTTP ${res.status}`);
  let json;
  try {
    json = await res.json();
  } catch {
    throw new DataError('unavailable', 'Bad JSON');
  }
  if (!isValidPayload(json)) throw new DataError('unavailable', 'Unexpected response');
  return json;
}

/** Load a user's last year from the API (cached per session). */
export async function loadUser(name) {
  if (!isValidUsername(name)) throw new DataError('invalid');
  const key = name.toLowerCase();
  const cached = cacheGet(key);
  if (isValidPayload(cached)) return shape(name, cached);
  const json = await fetchJson(API + encodeURIComponent(name) + '?y=last');
  cacheSet(key, json);
  return shape(name, json);
}

const examples = new Map();

/** Load a bundled example so the demo works without the service. */
export async function loadExample(name) {
  if (!examples.has(name)) {
    const p = fetchJson(new URL(`../data/${name}.json`, import.meta.url));
    examples.set(name, p);
    p.catch(() => examples.delete(name)); // retry later instead of caching a failure
  }
  return shape(name, await examples.get(name));
}

/** Fetch the bundled examples up front so they keep working if the network drops. */
export function preloadExamples() {
  for (const name of EXAMPLES) loadExample(name).catch(() => {});
}

function parseUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Turn the flat day list into week columns starting on Sunday (UTC).
 * Days before the first date and after the last are null.
 */
export function shape(name, json) {
  const days = json.contributions
    .map((c) => ({ date: c.date, count: c.count, level: Math.max(0, Math.min(4, c.level)) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const lead = parseUTC(days[0].date).getUTCDay();
  const cells = [...Array(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);

  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const total =
    json.total && Number.isFinite(json.total.lastYear)
      ? json.total.lastYear
      : days.reduce((s, d) => s + d.count, 0);

  return { user: name, total, weeks };
}

export function formatDay(dateStr) {
  return parseUTC(dateStr).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
