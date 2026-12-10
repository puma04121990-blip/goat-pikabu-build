'use strict';

const progressKey = 'goat-slice-v09';
const progressBackupKey = progressKey + '-backup';
const progressLockName = 'goat-evolution-progress';

function freshProgress(now = Date.now()) {
  return {
    cab: 0, coin: 0, gem: 0, xp: 0, up: [0, 0, 0, 0],
    energy: 5, regen: now, gift: 0, exp: null, taps: 0, hits: 0,
    claims: {}, expDone: 0, sound: true, forms: [0], activeForm: 0,
    camps: [0], activeCamp: 0, herd: [], herdSlots: 2, training: {0: 0},
    trailStage: 0, trailExact: 0, trailRoutes: 0, expGear: 0, advanced: [0, 0, 0, 0], savedAt: now, offlinePending: 0,
    offlineSeconds: 0, day: new Date(now).toDateString()
  };
}

function saveObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function savedNumber(value, min, max, integer = false) {
  return Number.isFinite(value) && value >= min && value <= max &&
    (!integer || Number.isInteger(value));
}

function sameSaveValue(current, restored) {
  if (current === restored) return true;
  if (Array.isArray(current) && Array.isArray(restored)) {
    return current.length === restored.length &&
      current.every((value, index) => sameSaveValue(value, restored[index]));
  }
  if (!saveObject(current) || !saveObject(restored)) return false;
  const keys = Object.keys(current);
  return keys.length === Object.keys(restored).length &&
    keys.every(key => Object.hasOwn(restored, key) && sameSaveValue(current[key], restored[key]));
}

function normalizeProgress(raw, previous, catalog, now) {
  // Finite bounds also leave room for the game's arithmetic and price multipliers.
  const maxAmount = 1e250;
  const maxStamp = 8.64e15;
  const data = {};
  const number = (value, fallback, min, max, integer = false) =>
    savedNumber(value, min, max, integer) ? value : fallback;
  const numeric = (name, min, max, integer = false) => {
    data[name] = number(raw[name], previous[name], min, max, integer);
  };
  const ranks = (name, maximum) => {
    const values = Array.isArray(raw[name]) ? raw[name] : [];
    return previous[name].map((rank, index) => number(values[index], rank, 0, maximum, true));
  };
  const validIds = (name, maximum) => {
    const ids = Array.isArray(raw[name]) ? raw[name] : previous[name];
    return [...new Set(ids.filter(id => savedNumber(id, 0, maximum - 1, true)))];
  };

  for (const name of ['cab', 'coin', 'gem', 'xp', 'offlinePending']) numeric(name, 0, maxAmount);
  numeric('offlineSeconds', 0, Number.MAX_SAFE_INTEGER, true);
  data.up = ranks('up', 1000);
  data.advanced = ranks('advanced', 5);
  data.energy = Math.min(5 + data.up[2] * 2, number(raw.energy, previous.energy, 0, 2005, true));
  for (const name of ['regen', 'gift']) numeric(name, 0, maxStamp, true);
  numeric('savedAt', 1, maxStamp, true);
  data.regen = Math.min(data.regen, now);
  data.savedAt = Math.min(data.savedAt, now);
  const validDay = typeof raw.day === 'string' &&
    /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) [A-Z][a-z]{2} \d{2} \d{4}$/.test(raw.day) &&
    Number.isFinite(Date.parse(raw.day));
  data.day = validDay ? raw.day : previous.day;
  const sameDay = data.day === previous.day;
  for (const name of ['taps', 'hits', 'expDone']) {
    data[name] = number(raw[name], sameDay ? previous[name] : 0, 0, Number.MAX_SAFE_INTEGER, true);
  }
  data.claims = {};
  const claims = saveObject(raw.claims) ? raw.claims : sameDay ? previous.claims : {};
  for (const name of ['tap', 'ram', 'exp']) {
    const repairedClaim = Object.hasOwn(claims, name) && typeof claims[name] !== 'boolean' &&
      sameDay && previous.claims[name] === true;
    if (claims[name] === true || repairedClaim || (name === 'tap' && raw.quest === true)) data.claims[name] = true;
  }
  data.sound = typeof raw.sound === 'boolean' ? raw.sound : previous.sound;

  data.forms = [0, ...validIds('forms', catalog.forms).filter(id => id !== 0)];
  data.activeForm = data.forms.includes(raw.activeForm) ? raw.activeForm :
    data.forms.includes(previous.activeForm) ? previous.activeForm : 0;
  data.camps = [0];
  const camps = validIds('camps', catalog.camps);
  for (let id = 1; id < catalog.camps && camps.includes(id); id++) data.camps.push(id);
  data.activeCamp = data.camps.includes(raw.activeCamp) ? raw.activeCamp :
    data.camps.includes(previous.activeCamp) ? previous.activeCamp : 0;
  numeric('herdSlots', 2, 6, true);
  numeric('expGear', 0, 5, true);
  numeric('trailStage', 0, 5, true);
  numeric('trailExact', 0, 99, true);
  numeric('trailRoutes', 0, 99, true);
  data.herd = validIds('herd', catalog.forms).filter(id =>
    id !== data.activeForm && data.forms.includes(id)
  ).slice(0, data.herdSlots);
  data.training = Object.fromEntries(data.forms.map(id => [
    id, number(saveObject(raw.training) ? raw.training[id] : undefined, previous.training[id] || 0, 0, 5, true)
  ]));

  function expedition(trip) {
    if (trip === null) return null;
    if (!saveObject(trip) || !savedNumber(trip.i, 0, catalog.routes.length - 1, true) ||
        !savedNumber(trip.end, 1, maxStamp, true)) return undefined;
    const route = catalog.routes[trip.i];
    const start = number(trip.start, Math.max(0, trip.end - route.min * 60000), 0, trip.end - 1, true);
    const reward = Array.isArray(trip.reward) && trip.reward.length === 3 &&
      trip.reward.every(value => savedNumber(value, 0, maxAmount, true)) ? trip.reward.slice() : route.reward.slice();
    return {
      i: trip.i, start, end: trip.end, reward,
      xp: number(trip.xp, reward[0], 0, maxAmount),
      fast: typeof trip.fast === 'boolean' ? trip.fast : trip.end - start < 60000,
      gear: number(trip.gear, data.expGear, 0, 5, true),
      hero: data.forms.includes(trip.hero) ? trip.hero : data.activeForm
    };
  }

  const trip = expedition(raw.exp);
  data.exp = trip === undefined ? expedition(previous.exp) ?? null : trip;
  return data;
}

function readProgress(storage, catalog, now = Date.now()) {
  const keys = [progressKey, progressBackupKey, 'goat-slice-v08', 'goat-slice-v07', 'goat-slice-v06', 'goat-slice-v05'];
  const records = keys.map(key => {
    const text = storage.getItem(key);
    if (text === null) return { text, data: null };
    try {
      const data = JSON.parse(text);
      if (saveObject(data) && Object.keys(freshProgress(now)).some(name => Object.hasOwn(data, name))) {
        return { text, data };
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    return { text, data: null };
  });
  let state = freshProgress(now);
  for (const record of records.slice().reverse()) {
    if (record.data) state = normalizeProgress(record.data, state, catalog, now);
  }
  const primary = records[0];
  const recovered = primary.text !== null && (
    !primary.data || Object.keys(state).some(name => {
      if (!Object.hasOwn(primary.data, name)) return false;
      const value = primary.data[name];
      // Rebase a valid timestamp after a clock rollback without flagging data corruption.
      if ((name === 'savedAt' || name === 'regen') &&
          savedNumber(value, 1, 8.64e15, true) && value > now && state[name] === now) return false;
      return !sameSaveValue(value, state[name]);
    })
  );
  return { state, recovered };
}

function writeProgress(storage, state) {
  const snapshot = JSON.stringify(state);
  storage.setItem(progressKey, snapshot);
  try {
    storage.setItem(progressBackupKey, snapshot);
  } catch {
    // The primary write has already committed.
  }
}
